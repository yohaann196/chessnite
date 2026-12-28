/**
 * Writes the icons that dev/icons.ts draws: node tools/ui/icons.mjs [address of the dev server]
 * → src/data/signs.json          simple signs, part of the program
 *   public/assets/ui/icons.json  silhouettes of weapons and equipment, loaded with the game
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '../lib/playwright.mjs';

const root = path.join(import.meta.dirname, '../..'),
  base = process.argv[2] ?? 'http://localhost:5173',
  b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }),
  p = await b.newPage();
p.on('pageerror', (e) => console.log(e.message));
await p.goto(`${base}/dev/icons.html`);
await p.waitForFunction(() => globalThis.ready, null, { timeout: 100000 });
const { icons, signs } = await p.evaluate(() => ({ icons: globalThis.icons, signs: globalThis.signs }));
await b.close();
/** Drawn by hand and used before the game has loaded. */
const small = [
    'task',
    'camp',
    'leader',
    'relay',
    'store',
    'place',
    'friend',
    'foe',
    'talk',
    'drop',
    'exfil',
    'pin',
    'bed',
    'fall',
    'person',
    'lock',
    'check',
    'next',
    'shut',
    'mark',
  ],
  row = ([k, i]) => `  ${JSON.stringify(k)}: ${JSON.stringify([i.w, i.h, i.d])}`,
  file = (l) => `{\n${l.map(row).join(',\n')}\n}\n`,
  out = path.join(root, 'public/assets/ui/icons.json');
for (const k of small) if (!signs.includes(k)) throw new Error(`${k} is not a sign`);
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(path.join(root, 'src/data/signs.json'), file(Object.entries(icons).filter(([k]) => small.includes(k))));
// what is taller than it is wide lies on its side, so that it fits where the rifles go: a quarter turn of `M x y`, `l dx dy…` and `z`
const lay = (i) => {
  let abs = false,
    odd = null;
  const d = i.d.replace(/([a-zA-Z])|(-?\d+(?:\.\d+)?)/g, (_, c, n) => {
    if (c) {
      abs = c === 'M';
      return c;
    }
    if (odd === null) {
      odd = Number(n);
      return '';
    }
    const [x, y] = [odd, Number(n)];
    odd = null;
    return abs ? `${y} ${i.w - x} ` : `${y} ${-x} `;
  });
  return {
    w: i.h,
    h: i.w,
    d: d
      .replace(/\s+/g, ' ')
      .replace(/ (?=[-a-zA-Z])/g, '')
      .trim(),
  };
};
for (const [k, i] of Object.entries(icons)) if (i.w !== 1000 && i.h > i.w * 1.15) icons[k] = lay(i);
// outfits often share the shape of a weapon and differ in paint
const known = new Map();
for (const [k, i] of Object.entries(icons)) {
  if (known.has(i.d)) icons[k] = known.get(i.d);
  else known.set(i.d, k);
}
writeFileSync(
  out,
  `{\n${Object.entries(icons)
    .filter(([k]) => !small.includes(k))
    .map(([k, i]) => (typeof i === 'string' ? `  ${JSON.stringify(k)}: ${JSON.stringify(i)}` : row([k, i])))
    .join(',\n')}\n}\n`,
);
console.log(Object.keys(icons).length, 'icons,', Math.round(statSync(out).size / 1024), 'KB');
