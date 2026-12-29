/**
 * How long the built game takes for a picture, and what the time goes into.
 *
 *   npm run build
 *   npm run test:speed                              every quality at every place
 *   npm run test:speed -- --quality low,medium      only some
 *   npm run test:speed -- --place harrow --parts    leave out one part after the other
 *   npm run test:speed -- --size 1440x900@2         the window, and how sharp the screen is
 *   npm run test:speed -- --gl metal                metal, d3d11, d3d11-warp, gl, vulkan or swiftshader
 *   npm run test:speed -- --browser webkit          Safari's engine instead of Chrome
 *
 * Needs Playwright, see tests/e2e/run.mjs. Numbers from a computer without a graphics card only compare parts with each other.
 */
import { execSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { preview } from 'vite';

const args = process.argv.slice(2),
  opt = (name, d) => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
  },
  [, W, H, SHARP = '1'] = /^(\d+)x(\d+)(?:@([\d.]+))?$/.exec(opt('size', '1440x900')),
  gl = opt('gl', { darwin: 'metal', win32: 'd3d11' }[process.platform] ?? 'swiftshader'),
  qualities = opt('quality', 'low,medium,high').split(','),
  PLACES = {
    // where one stands and what one looks at
    harrow: [4, 44, 0, 0],
    woods: [-262, -20, -252, -76],
    moor: [-112, -186, -190, -250],
    loch: [214, 98, 326, 76],
  },
  places = opt('place', Object.keys(PLACES).join()).split(','),
  out = opt('out', '');
if (!existsSync('dist/index.html')) {
  console.error('There is no build to measure yet. Run `npm run build` first.');
  process.exit(2);
}
async function playwright() {
  try {
    return (await import('playwright')).default;
  } catch {
    return createRequire(join(execSync('npm root -g', { encoding: 'utf8' }).trim(), '/'))('playwright');
  }
}

/** Everything below runs in the page. */
async function measure({ quality, places, parts, seconds }) {
  const { app, ui } = game,
    g = app.game,
    { renderer: r, world: w, sim } = g,
    c = r.gl.getContext(),
    timer = c.getExtension('EXT_disjoint_timer_query_webgl2'),
    px = new Uint8Array(4),
    pause = (ms) => new Promise((f) => setTimeout(f, ms)),
    /** wait until everything has been drawn */
    sync = () => c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px),
    middle = (a) => a.sort((x, y) => x - y)[a.length >> 1] ?? 0,
    round = (v) => Math.round(v * 100) / 100,
    draw = () => r.render(1 / 60);
  if (g.qualityId !== quality) {
    g.auto = false;
    g.forced = true;
    r.scale = 1;
    g.setQuality(quality);
    await g.ready();
  }
  r.scale = 1;
  g.resize();
  /** Milliseconds for a picture: as fast as pictures can follow each other, and what the graphics card says itself. */
  const time = async (f = draw, limit = seconds) => {
    f();
    f();
    sync();
    const t0 = performance.now(),
      asked = [];
    let n = 0;
    while (n < 4 || (performance.now() - t0 < limit * 1000 && n < 60)) {
      if (timer) {
        const q = c.createQuery();
        c.beginQuery(timer.TIME_ELAPSED_EXT, q);
        f();
        c.endQuery(timer.TIME_ELAPSED_EXT);
        asked.push(q);
      } else f();
      n++;
      if (n % 3 === 0) sync();
    }
    sync();
    const all = (performance.now() - t0) / n,
      card = [];
    for (const q of asked) {
      for (let i = 0; i < 100 && !c.getQueryParameter(q, c.QUERY_RESULT_AVAILABLE); i++) await pause(4);
      if (!c.getParameter(timer.GPU_DISJOINT_EXT)) card.push(c.getQueryParameter(q, c.QUERY_RESULT) / 1e6);
      c.deleteQuery(q);
    }
    return { all: round(all), card: card.length ? round(middle(card)) : null };
  };
  const result = { quality, size: 0, places: {} };
  for (const [name, [x, z, lx, lz]] of Object.entries(places)) {
    const me = sim.player,
      put = (a, x, z) => {
        a.pos.set(x, w.physics.floor(x, w.valley.field.at(x, z) + 1.5, z, 0.4, 6), z);
        a.vel.set(0, 0, 0);
        a.fallFrom = a.pos.y;
      };
    me.invulnerable = true;
    put(me, x, z);
    sim.actors.filter((a) => a !== me && a.team === me.team).forEach((a, i) => put(a, x + (i ? 2 : -2), z + 1.5));
    g.rig.yaw = me.yaw = Math.atan2(lx - x, lz - z);
    g.rig.pitch = -0.06;
    g.step(1 / 30, 45, false);
    g.step(1 / 60, 3, true);
    sync();
    const own = [],
      hand = [];
    for (let i = 0; i < 40; i++) {
      const t = performance.now();
      g.frame(1 / 60, false);
      own.push(performance.now() - t);
    }
    for (let i = 0; i < 12; i++) {
      const t = performance.now();
      draw();
      hand.push(performance.now() - t);
      sync();
    }
    const t = await time();
    result.size = [c.drawingBufferWidth, c.drawingBufferHeight].join('x');
    const at = (result.places[name] = {
      ...t,
      own: round(middle(own)),
      worst: round(own.at(-1)),
      hand: round(middle(hand)),
      calls: r.gl.info.render.calls,
      triangles: Math.round(r.gl.info.render.triangles / 1000),
      people: sim.actors.filter((a) => a.view?.seen).length,
    });
    if (!parts) continue;
    at.parts = {};
    const one = async (k, off, on) => {
        off();
        at.parts[k] = await time(draw, seconds * 0.6);
        on();
      },
      hide = (k, ...o) => {
        const was = o.map((q) => q.visible);
        return one(
          k,
          () => o.forEach((q) => (q.visible = false)),
          () => o.forEach((q, i) => (q.visible = was[i])),
        );
      };
    const ps = r.composer.passes,
      full = r.scale;
    await one(
      'everything',
      () => {},
      () => {},
    );
    await one(
      'shadow pictures',
      () => (r.gl.shadowMap.autoUpdate = false),
      () => (r.gl.shadowMap.autoUpdate = true),
    );
    await hide('grass', w.grass.group);
    await hide('ground', w.terrain.mesh);
    await hide('leaves', w.scenery.leaf);
    await hide('buildings, trunks and rocks', w.scenery.solid);
    await hide('water', w.water.mesh);
    await hide('mountains', w.range.group);
    await hide('sky', w.sky.dome);
    await hide('people', sim.root);
    for (let i = 1; i < ps.length - 1; i++)
      if (ps[i].enabled)
        await one(
          `effects: ${ps[i].name} ${i}`,
          () => (ps[i].enabled = false),
          () => (ps[i].enabled = true),
        );
    await one(
      'at half the width and height',
      () => {
        r.scale = full / 2;
        g.resize();
      },
      () => {
        r.scale = full;
        g.resize();
      },
    );
    await one(
      'at a tenth',
      () => {
        r.scale = full / 10;
        g.resize();
      },
      () => {
        r.scale = full;
        g.resize();
      },
    );
    await one(
      'everything, once more',
      () => {},
      () => {},
    );
  }
  void ui;
  return result;
}

const pw = await playwright(),
  server = await preview({ logLevel: 'error', preview: { port: 4900 + Math.floor(Math.random() * 90), host: '127.0.0.1' } }),
  url = `http://127.0.0.1:${server.httpServer.address().port}/`,
  engine = opt('browser', 'chrome'),
  soft = /swiftshader|warp/.test(gl),
  browser =
    engine === 'webkit'
      ? await pw.webkit.launch({ headless: false })
      : await pw.chromium.launch({
          headless: soft,
          channel: opt('channel', undefined),
          args: ['--use-gl=angle', `--use-angle=${gl}`, '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
        }),
  page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: +SHARP }),
  all = [];
page.setDefaultTimeout(400000);
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.addInitScript(([q]) => localStorage.setItem('grid-north.save.v1', JSON.stringify({ settings: { quality: q } })), [qualities[0]]);
const t0 = Date.now(),
  took = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
await page.goto(url);
await page.locator('.home .go').click();
await page.waitForFunction(() => globalThis.game?.app.game?.mode?.id === 'operation');
const loaded = took();
await page.waitForFunction(() => game.ui.screen.value === 'game' && !game.ui.starting.value);
console.log(`the engine was there after ${loaded}, the operation after ${took()}`);
const about = await page.evaluate(() => {
  const g = game.app.game,
    c = g.renderer.gl.getContext();
  g.halt();
  // press through the film of the landing
  for (let i = 0; i < 80 && game.ui.film.value; i++) {
    g.input.press('jump', i % 2 === 0);
    g.step(1 / 30, 15, false);
  }
  g.input.press('jump', false);
  g.step(1 / 30, 45, false);
  return {
    card: g.renderer.card,
    browser: navigator.userAgent,
    timer: !!c.getExtension('EXT_disjoint_timer_query_webgl2'),
    film: !!game.ui.film.value,
  };
});
console.log(`${about.card}\n${about.browser}\nthe graphics card ${about.timer ? 'tells its own time' : 'does not tell its own time'}`);
if (about.film) console.log('the film is still running');
for (const quality of qualities) {
  const r = await page.evaluate(measure, {
    quality,
    places: Object.fromEntries(places.map((p) => [p, PLACES[p]])),
    parts: !!opt('parts', false),
    seconds: Number(opt('seconds', soft ? 4 : 1.2)),
  });
  all.push(r);
  console.log(`\n${quality}, ${r.size}`);
  for (const [name, t] of Object.entries(r.places)) {
    const card = t.card === null ? '' : `, graphics card ${t.card} ms`;
    console.log(
      `  ${name.padEnd(9)} ${String(t.all).padStart(7)} ms a picture${card}, own code ${t.own} (at most ${t.worst}) + ${t.hand} ms, ${t.calls} calls, ${t.triangles} k triangles, ${t.people} people`,
    );
    for (const [k, v] of Object.entries(t.parts ?? {})) {
      const a = t.card === null ? t.all : t.card,
        b = v.card === null ? v.all : v.card;
      console.log(
        `      without ${k.padEnd(30)} ${String(b).padStart(7)} ms, saves ${(a - b).toFixed(2).padStart(6)} (${Math.round(((a - b) / a) * 100)} %)`,
      );
    }
  }
}
if (out) writeFileSync(out, JSON.stringify({ about, all }, null, 1));
await browser.close();
await server.close();
