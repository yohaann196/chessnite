// Makes the icons for home screens from public/favicon.svg, and the picture that a shared link shows from docs/images/town.jpg.
//
//   node tools/ui/share.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { chromium } from '../lib/playwright.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url)),
  out = `${root}public/assets/ui/`,
  mark = readFileSync(`${root}public/favicon.svg`, 'utf8'),
  data = (file, type) => `data:${type};base64,${readFileSync(root + file).toString('base64')}`,
  icon = (svg, size, name) =>
    sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png({ palette: true }).toFile(`${out}${name}.png`);

await icon(mark, 192, 'icon-192');
await icon(mark, 512, 'icon-512');
await icon(mark, 180, 'icon-apple');
// some systems cut icons round, so the needle keeps away from the edge
await icon(mark.replace('translate(90 80) scale(.84)', 'translate(220 215) scale(.56)'), 512, 'icon-round');

const browser = await chromium.launch(),
  page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(`<style>
  @font-face { font-family: Archivo; font-weight: 400 700; font-stretch: 62% 100%; src: url(${data('public/assets/fonts/archivo.woff2', 'font/woff2')}); }
  body { margin: 0; height: 630px; color: #e8e8e3; font: 400 30px/1.2 Archivo;
    background: linear-gradient(0deg, rgba(10, 11, 10, .92), rgba(10, 11, 10, 0) 46%), url(${data('docs/images/town.jpg', 'image/jpeg')}) 50% 30% / cover; }
  div { position: absolute; left: 56px; bottom: 46px; }
  h1 { margin: 0 0 6px; font-size: 92px; line-height: 1; font-weight: 660; font-stretch: 80%; letter-spacing: -.01em; }
</style><div><h1>Grid North</h1>A free, open-source military shooter in your browser</div>`);
await page.evaluate(() => document.fonts.ready);
const { size } = await sharp(await page.screenshot())
  .jpeg({ quality: 86, mozjpeg: true })
  .toFile(`${out}share.jpg`);
console.log(`share.jpg ${Math.round(size / 1024)} KB`);
await browser.close();
