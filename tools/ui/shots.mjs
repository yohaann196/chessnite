// Takes the pictures of the README: three places in the valley, photographed, and two pages of the menus as they are.
//
//   npx vite --port 5199 &
//   node tools/ui/shots.mjs http://localhost:5199 [town|dam|camp|operators|plan …]
//
// SAMPLES=2 gives a quick look, OUT=<folder> puts them somewhere else.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { photograph } from '../lib/photograph.mjs';
import { chromium } from '../lib/playwright.mjs';

const [base = 'http://localhost:5199', ...only] = process.argv.slice(2),
  N = Number(process.env.SAMPLES ?? 24),
  WORKERS = Number(process.env.WORKERS ?? 3),
  out = resolve(process.env.OUT ?? fileURLToPath(new URL('../../docs/images', import.meta.url)));
mkdirSync(out, { recursive: true });

/** Places: where the camera stands and looks, and who walks past it. */
const PLACES = {
  town: {
    page: 'mode=operation&op=market&outfit=mulan',
    hour: 9,
    eye: [1, 18.07, -8.8],
    look: [0.3, 18.47, -20],
    fov: 40,
    // who, from where, which way, how fast
    walk: [
      ['mulan', 0.4, -18.2, 0, 1, 0.42],
      ['hood', -2.4, -20.2, 0, 1, 0.42],
      ['red', 2.6, -21, 0, 1, 0.42],
    ],
    seconds: 1.1,
  },
  dam: { page: 'mode=campaign&mission=north', hour: 17.4, eye: [274, 18, 105], look: [326, 6, 70], fov: 42 },
  camp: { page: 'mode=campaign&mission=north', hour: 8.2, eye: [104, 20, 204], look: [52, 9, 250], fov: 42 },
};
/** Pages of the menus: what to do before the picture. */
const PAGES = {
  operators: (ui) => (ui.tab.value = 'operators'),
  plan: (ui) => (ui.plan.value = 'operation'),
};
const SAVE = {
  settings: { quality: 'high' },
  hero: 'frost',
  team: ['hood', 'red'],
  xp: 4200,
  cash: 3150,
  owned: ['mulan', 'hood', 'red', 'nemo', 'drac', 'frost', 'henry', 'bunyan', 'icarus', 'frost_2'],
  outfits: { frost: 'frost_2' },
};

/** Runs in the page: everybody in their places, the camera in its own. */
async function arrange(s) {
  const g = globalThis.__game,
    ui = globalThis.__ui,
    m = g.mode,
    V = g.rig.cam.position.constructor,
    field = g.world.island.field;
  for (let i = 0; i < 60 && (ui.film.value || ui.talk.value); i++) {
    m.skip?.();
    ui.talk.value?.next?.();
    g.step(1 / 30, 15, false);
  }
  g.hour(s.hour);
  g.overlay.show = false;
  g.rig.shot = { pos: new V(...s.eye), look: new V(...s.look), fov: s.fov };
  g.rig.shotK = 0;
  g.focus.set(s.look[0], 0, s.look[2]);
  g.step(1 / 60, 1, false);
  g.rig.shotK = 1;
  // what is near the camera now arrives in its finest shape
  for (let i = 0; i < 12; i++) {
    g.step(1 / 60, 20, false);
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!s.walk) {
    g.sim.player.hidden = true;
    return;
  }
  const squad = s.walk.map(([look, ...way]) => [g.sim.actors.find((a) => a.team === 1 && a.look.startsWith(look)), ...way]);
  for (const a of g.sim.actors) if (!squad.some(([b]) => a === b)) a.hidden = true;
  for (const [a, x, z] of squad) {
    a.pos.set(x, field.at(x, z) + 0.05, z);
    a.vel.set(0, 0, 0);
    a.brain = null;
  }
  g.player.update = () => {
    for (const [a, , , dx, dz, speed] of squad)
      Object.assign(a.intent, { mx: dx * speed, mz: dz * speed, yaw: Math.atan2(dx, dz), pitch: 0 });
  };
  g.step(1 / 60, Math.round(s.seconds * 60), false);
}

async function place(browser, id) {
  const s = PLACES[id],
    page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log(id, 'error', e.message));
  await page.goto(`${base}/dev/play.html?${s.page}&q=ultra&warm`);
  await page.waitForFunction('globalThis.ready', undefined, { timeout: 180000 });
  await page.evaluate(arrange, s);
  const png = Buffer.from(await page.evaluate(photograph, { n: N, open: 0 }), 'base64');
  await page.close();
  return sharp(png).resize(1600, 900);
}
async function menu(browser, id) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  // the engine never arrives, so the menus keep the photographs behind them
  await page.route('**/src/engine.ts*', () => {});
  await page.addInitScript((s) => localStorage.setItem('grid-north.save.v1', JSON.stringify(s)), SAVE);
  await page.goto(`${base}/`);
  await page.waitForFunction('globalThis.game?.ui', undefined, { timeout: 60000 });
  await page.evaluate(`(${PAGES[id]})(globalThis.game.ui)`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(3000);
  const png = await page.screenshot();
  await page.close();
  return sharp(png);
}

const list = [...Object.keys(PLACES), ...Object.keys(PAGES)].filter((id) => !only.length || only.includes(id));
await Promise.all(
  Array.from({ length: Math.min(WORKERS, list.length) }, async () => {
    const browser = await chromium.launch({
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    for (let id = list.shift(); id; id = list.shift()) {
      const t = Date.now(),
        picture = await (PLACES[id] ? place : menu)(browser, id),
        info = await picture.jpeg({ quality: 84, mozjpeg: true }).toFile(`${out}/${id}.jpg`);
      console.log(`${id} ${Math.round(info.size / 1024)} KB ${Math.round((Date.now() - t) / 1000)} s`);
    }
    await browser.close();
  }),
);
