/**
 * Photo-scanned surfaces (Poly Haven, CC0) for walls, roofs and ground, as listed in src/data/surfaces.json.
 *   node tools/scenery/surfaces.mjs <folder with <name>_{diff,nor,arm}.webp> <folder written by scans.mjs>
 * Writes one colour and one normal+roughness picture per surface at 1024 px, and small 512 px sheets of all of them.
 */
import sharp from 'sharp';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [SRC, SCANS] = process.argv.slice(2),
  ROOT = path.join(import.meta.dirname, '../..'),
  OUT = path.join(ROOT, 'public/assets/surfaces'),
  LIST = JSON.parse(readFileSync(path.join(ROOT, 'src/data/surfaces.json'), 'utf8')),
  S = 1024,
  COLS = 4;
mkdirSync(OUT, { recursive: true });
const raw = async (name, kind) => (await sharp(path.join(SRC, `${name}_${kind}.webp`)).resize(S, S).removeAlpha().flip().raw().toBuffer()), // first row at the bottom
  toLin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  toS = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055),
  LIN = Float32Array.from({ length: 256 }, (_, i) => toLin(i));

/** Plain paint and metal: hardly any structure, the colour comes from the mesh. */
function plain() {
  const c = Buffer.alloc(S * S * 3),
    n = Buffer.alloc(S * S * 3);
  let a = 7;
  for (let i = 0; i < S * S; i++) {
    a = (Math.imul(a, 1103515245) + 12345) >>> 0;
    const v = 226 + ((a >>> 24) % 9);
    c.fill(v, i * 3, i * 3 + 3);
    n[i * 3] = n[i * 3 + 1] = 128;
    n[i * 3 + 2] = 150;
  }
  return { c, n };
}
async function surface(s) {
  if (s.scan) {
    const [c, n] = await Promise.all(['c', 'n'].map((q) => sharp(path.join(SCANS, `${s.id}_${q}.png`)).removeAlpha().raw().toBuffer()));
    return { c, n };
  }
  if (!s.from) return plain();
  const [d, nor, arm] = await Promise.all([raw(s.from, 'diff'), raw(s.from, 'nor'), raw(s.from, 'arm')]),
    c = Buffer.alloc(S * S * 3),
    n = Buffer.alloc(S * S * 3);
  let sum = 0;
  const lum = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) {
    lum[i] = 0.2126 * LIN[d[i * 3]] + 0.7152 * LIN[d[i * 3 + 1]] + 0.0722 * LIN[d[i * 3 + 2]];
    sum += lum[i];
  }
  // surfaces that take any colour are stored grey, all equally bright on average
  const gain = s.grey ? toLin(s.grey * 255) / (sum / (S * S)) : 1;
  for (let i = 0; i < S * S; i++) {
    const k = i * 3,
      ao = 0.45 + 0.55 * (arm[k] / 255);
    for (let q = 0; q < 3; q++) c[k + q] = toS((s.grey ? lum[i] * gain : lum[i] + (LIN[d[k + q]] - lum[i]) * (s.sat ?? 1)) * ao);
    n[k] = nor[k];
    n[k + 1] = nor[k + 1];
    n[k + 2] = arm[k + 1];
  }
  return { c, n };
}
const rows = Math.ceil(LIST.length / COLS),
  small = { c: [], n: [] },
  mean = {};
let bytes = 0;
for (let at = 0; at < LIST.length; at += 4)
  await Promise.all(
    LIST.slice(at, at + 4).map(async (s, k) => {
      const t = await surface(s),
        o = { raw: { width: S, height: S, channels: 3 } };
      let r = 0,
        g = 0,
        b = 0;
      for (let i = 0; i < t.c.length; i += 3) {
        r += LIN[t.c[i]];
        g += LIN[t.c[i + 1]];
        b += LIN[t.c[i + 2]];
      }
      mean[s.id] = [r, g, b].map((v) => +(v / (S * S)).toFixed(3));
      for (const q of ['c', 'n']) {
        const big = await sharp(t[q], o)
          .webp({ quality: q === 'c' ? 80 : 84, effort: 5, smartSubsample: q === 'n' })
          .toBuffer();
        writeFileSync(path.join(OUT, `${s.id}_${q}.webp`), big);
        bytes += big.length;
        const i = at + k;
        small[q].push({
          input: await sharp(t[q], o).resize(S / 2, S / 2, { kernel: 'lanczos3' }).png({ compressionLevel: 1 }).toBuffer(),
          left: (i % COLS) * (S / 2),
          top: Math.floor(i / COLS) * (S / 2),
        });
      }
    }),
  );
const sizes = [];
for (const q of ['c', 'n']) {
  const p = path.join(OUT, `sheet_${q}.webp`),
    i = await sharp({ create: { width: (COLS * S) / 2, height: (rows * S) / 2, channels: 3, background: '#808080' } })
      .composite(small[q])
      .webp({ quality: q === 'c' ? 82 : 86, effort: 5, smartSubsample: q === 'n' })
      .toFile(p);
  sizes.push(`${i.width}x${i.height} ${(i.size / 1e6).toFixed(2)} MB`);
}
writeFileSync(path.join(ROOT, 'src/data/surfacemeans.json'), JSON.stringify(mean) + '\n');
console.log(LIST.length, 'surfaces', (bytes / 1e6).toFixed(1), 'MB at 1024;', 'sheets', sizes.join(', '));
