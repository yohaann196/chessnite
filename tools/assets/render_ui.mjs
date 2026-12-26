// Render the interface artwork with the running dev server (npm run dev): node tools/assets/render_ui.mjs <map|skins|cards> [url] [skin,skin]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  sharp = createRequire(root + '/')('sharp');
let pw;
try {
  pw = createRequire(root + '/')('playwright');
} catch {
  pw = createRequire('/usr/lib/node_modules/')('playwright');
}
const [what = 'map', url = 'http://localhost:5199', only = ''] = process.argv.slice(2),
  out = path.join(root, 'public/assets/ui');
fs.mkdirSync(path.join(out, 'skins'), { recursive: true });
const b = await pw.chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  }),
  S = 340;
const page = await b.newPage({
  viewport: what === 'map' ? { width: S, height: S } : what === 'cards' ? { width: 960, height: 750 } : { width: 420, height: 520 },
});
page.on('pageerror', (e) => console.log('ERR', e.message));
page.on('console', (m) => {
  if (m.type() === 'error') console.log(m.text().slice(0, 300));
});
await page.goto(`${url}/dev/bake.html`);
await page.waitForFunction('window.done', null, { timeout: 40000 });
console.log(await page.evaluate('window.done'));
if (what === 'map') {
  const N = 4,
    size = 880 / N,
    parts = [];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = -440 + (i + 0.5) * size,
        z = -440 + (j + 0.5) * size;
      await page.evaluate(([x, z, s]) => window.tile(x, z, s), [x, z, size]);
      parts.push({ input: await page.screenshot(), left: i * S, top: j * S });
    }
  const img = await sharp({ create: { width: S * N, height: S * N, channels: 3, background: '#000' } })
    .composite(parts)
    .png()
    .toBuffer();
  await sharp(img).resize(1280, 1280).webp({ quality: 82 }).toFile(path.join(out, 'map.webp'));
  await sharp(img).resize(512, 512).webp({ quality: 78 }).toFile(path.join(out, 'map_small.webp'));
} else if (what === 'cards') {
  // [name, hour, cast, camera eye (x, metres above ground, z), look-at, field of view, airship (x, y, z, yaw)], then the crop to keep
  const glide = (skin, x, z, up, yaw) => ({ skin, x, z, up, yaw, glide: true });
  const list = [
    [
      'adventure',
      [17.2, [{ skin: 'cavalier', x: 74.2, z: 62.4, yaw: 0.95 }], [75.9, 1.35, 65.2], [73.5, 1.85, 60], 50],
      [90, 90, 720, 560],
    ],
    [
      'royale',
      [
        9.8,
        [glide('recruit', 121.4, 209.8, 70.2, 0.3), glide('sovereign', 117.8, 207, 70.6, 0.4), glide('bulwark', 124.3, 206.4, 69.6, 0.1)],
        [121, 66.9, 216.2],
        [120.8, 71.7, 206],
        54,
        [107, 134, 140, 0.6],
      ],
      [90, 60, 780, 607],
    ],
  ];
  for (const [name, args, [left, top, width, height]] of list) {
    await page.evaluate((a) => window.card(...a), args);
    await sharp(await page.screenshot())
      .extract({ left, top, width, height })
      .resize(540, 420)
      .webp({ quality: 84 })
      .toFile(path.join(out, `${name}.webp`));
  }
} else {
  const ids = only
    ? only.split(',')
    : fs
        .readFileSync(path.join(root, 'src/data/skins.ts'), 'utf8')
        .match(/\{ id: '(\w+)', piece/g)
        .map((m) => m.match(/'(\w+)'/)[1]);
  for (const id of ids) {
    await page.evaluate((id) => window.portrait(id, 420, 520), id);
    await sharp(await page.locator('#shot').screenshot({ omitBackground: true }))
      .webp({ quality: 84, alphaQuality: 90 })
      .toFile(path.join(out, 'skins', `${id}.webp`));
  }
  console.log(ids.length, 'portraits');
}
await Promise.race([b.close(), new Promise((r) => setTimeout(r, 1500))]);
process.exit(0);
