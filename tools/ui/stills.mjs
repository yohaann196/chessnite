// Photographs every outfit for the menus: the scene of src/modes/lobby.ts, seen through a lens that is really open, so
// what lies behind the agent is out of focus as in a photograph. The picture is the average of many, each taken from
// another point of the lens.
//
//   npx vite --port 5199 &
//   node tools/ui/stills.mjs http://localhost:5199 [outfit…]
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { OUTFITS } from '../../src/data/outfits.ts';
import { photograph } from '../lib/photograph.mjs';
import { chromium } from '../lib/playwright.mjs';

const [base = 'http://localhost:5199', ...only] = process.argv.slice(2),
  N = Number(process.env.SAMPLES ?? 44),
  WORKERS = Number(process.env.WORKERS ?? 3),
  out = fileURLToPath(new URL('../../public/assets/ui/stills/', import.meta.url)),
  list = OUTFITS.filter((o) => !only.length || only.includes(o.id));
mkdirSync(out, { recursive: true });

let done = 0;
await Promise.all(
  Array.from({ length: Math.min(WORKERS, list.length) }, async () => {
    // one browser draws on one core, so everybody gets their own
    const browser = await chromium.launch({
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    for (let o = list.shift(); o; o = list.shift()) {
      const t = Date.now(),
        page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
      page.on('pageerror', (e) => console.log(o.id, 'error', e.message));
      await page.goto(`${base}/dev/play.html?mode=lobby&q=ultra&hero=${o.hero}&outfit=${o.id}`);
      await page.waitForFunction('globalThis.ready', undefined, { timeout: 180000 });
      // the first picture sets the size
      await page.evaluate(() => (globalThis.__game.step(1 / 60, 20, false), globalThis.__game.step(1e-5, 1, true)));
      const png = Buffer.from(await page.evaluate(photograph, { n: N, open: 0.021 }), 'base64');
      await page.close();
      const info = await sharp(png).webp({ quality: 80, effort: 6, smartSubsample: true }).toFile(`${out}${o.id}.webp`);
      console.log(`${++done} ${o.id} ${Math.round(info.size / 1024)} KB ${Math.round((Date.now() - t) / 1000)} s`);
    }
    await browser.close();
  }),
);
