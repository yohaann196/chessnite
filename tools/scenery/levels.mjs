/**
 * From how far away each coarser shape is the better bargain: node tools/scenery/levels.mjs [address of the dev server] [name…]
 * → src/data/levels.json. dev/levels.ts draws every thing at several distances and says by how much each shape is off. A
 * finer one is worth its triangles where they set enough pixels right, so a large house keeps its windows for longer than
 * a pile of sandbags its seams. With names only those are looked at again.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '../lib/playwright.mjs';

const FILE = path.join(import.meta.dirname, '../../src/data/levels.json'),
  /** what one triangle has to set right: pixels times the square of how far they were off, out of 255 */ PRICE = 300,
  /** nothing fills more than a screen */ SCREEN = 1.3e6,
  [base = 'http://localhost:5173', ...only] = process.argv.slice(2);
/** Between the distances looked at, straight over their logarithms; nearer it stays the same, and further away it fades. */
function off(away, y, x) {
  if (x <= away[0]) return y[0];
  const i = away.findIndex((a) => x <= a);
  if (i < 0) return (y.at(-1) * away.at(-1)) / x;
  const t = Math.log(x / away[i - 1]) / Math.log(away[i] / away[i - 1]);
  return y[i - 1] * (1 - t) + y[i] * t;
}
export function levels(m) {
  const from = m.faces.slice(1).map(() => 4000);
  let least = from.length;
  for (let x = 3000; x > 2; x /= 1.03) {
    const pixels = Math.min(SCREEN, m.pixels[0] * (m.away[0] / x) ** 2),
      cost = m.faces.map((f, l) => PRICE * f + (l ? off(m.away, m.off[l - 1], x) * pixels : 0));
    least = Math.min(least, cost.indexOf(Math.min(...cost)));
    for (let l = 0; l < least; l++) from[l] = Math.round(x);
  }
  // right in front of it there is more to see than from where the pictures were taken
  return from.map((d) => Math.max(d, Math.round(5 + m.size * 1.5)));
}
if (import.meta.filename === process.argv[1]) {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }),
    N = 3,
    all = only.length ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  await Promise.all(
    Array.from({ length: N }, async (_, w) => {
      const p = await b.newPage();
      p.on('pageerror', (e) => console.log(e.message));
      await p.goto(`${base}/dev/levels.html`);
      await p.waitForFunction(() => globalThis.ready, null, { timeout: 100000 });
      const names = (await p.evaluate(() => globalThis.names)).filter((n) => !only.length || only.includes(n));
      for (const n of names.filter((_, i) => i % N === w)) all[n] = levels(await p.evaluate((n) => globalThis.measure(n), n));
    }),
  );
  await b.close();
  const list = Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1));
  writeFileSync(FILE, `{\n${list.map(([n, l]) => `  ${JSON.stringify(n)}: ${JSON.stringify(l)}`).join(',\n')}\n}\n`);
  console.log(list.length, 'things');
}
