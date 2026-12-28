/**
 * Portraits for the interface: node tools/ui/pictures.mjs <address of the dev server> [who …]
 * → public/assets/ui/people/<who>.webp
 */
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { chromium } from '../lib/playwright.mjs';

const root = path.join(import.meta.dirname, '../..'),
  [base = 'http://localhost:5173', ...some] = process.argv.slice(2),
  out = path.join(root, 'public/assets/ui/people'),
  all = readdirSync(path.join(root, 'public/assets/people'))
    .filter((f) => f.endsWith('.glb') && f !== 'anims.glb')
    .map((f) => f.slice(0, -4))
    .filter((f) => !/^(rifleman|scout|bomber|marksman|heavy|officer)$/.test(f)),
  who = some.length ? some : all;
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let sum = 0;
const parts = [who.filter((_, i) => i % 2 === 0), who.filter((_, i) => i % 2 === 1)].filter((l) => l.length);
await Promise.all(
  parts.map(async (l) => {
    const p = await b.newPage();
    p.on('pageerror', (e) => console.log(e.message));
    await p.goto(`${base}/dev/portrait.html?who=${l.join(',')}`);
    await p.waitForFunction(() => globalThis.ready, null, { timeout: 100000 });
    const pictures = await p.evaluate(() => globalThis.pictures);
    for (const [id, url] of Object.entries(pictures)) {
      const f = path.join(out, `${id}.webp`);
      await sharp(Buffer.from(url.split(',')[1], 'base64'))
        .resize(320, 320, { kernel: 'lanczos3' })
        .sharpen(0.5)
        .webp({ quality: 82, effort: 6 })
        .toFile(f);
      sum += statSync(f).size;
    }
  }),
);
await b.close();
console.log(who.length, 'portraits,', Math.round(sum / 1024), 'KB');
