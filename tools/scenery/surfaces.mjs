/**
 * Photo-scanned surfaces (Poly Haven, CC0) for walls, roofs and ground, as listed in src/data/surfaces.json.
 *   node tools/scenery/surfaces.mjs <folder with <name>_{diff,nor,arm}.webp> <folder written by scans.mjs>
 * Writes one colour and one normal+roughness picture per surface at 1024 px, and small 512 px sheets of all of them.
 * In the list: `m` metres across, `sat` how much of its colour stays, `grey` no colour but this brightness, `metal`,
 * `mesh` wires to a side, `even` how far large patches are taken out, `fired` red brick burnt yellow instead, `mend` upright
 * strips of the photo covered with cloth from beside them: [from, to, how far away], as parts of its width.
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
const raw = async (name, kind) =>
    await sharp(path.join(SRC, `${name}_${kind}.webp`))
      .resize(S, S)
      .removeAlpha()
      .flip()
      .raw()
      .toBuffer(), // first row at the bottom
  toLin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  toS = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055),
  LIN = Float32Array.from({ length: 256 }, (_, i) => toLin(i)),
  light = (d, i) => 0.2126 * LIN[d[i * 3]] + 0.7152 * LIN[d[i * 3 + 1]] + 0.0722 * LIN[d[i * 3 + 2]];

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
    const [c, n] = await Promise.all(
      ['c', 'n'].map((q) =>
        sharp(path.join(SCANS, `${s.id}_${q}.png`))
          .removeAlpha()
          .raw()
          .toBuffer(),
      ),
    );
    return { c, n };
  }
  if (!s.from) return plain();
  const [d, nor, arm] = (await Promise.all([raw(s.from, 'diff'), raw(s.from, 'nor'), raw(s.from, 'arm')])).map((q) => mend(q, s.mend)),
    c = Buffer.alloc(S * S * 3),
    n = Buffer.alloc(S * S * 3);
  let sum = 0;
  const lum = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) {
    lum[i] = light(d, i);
    sum += lum[i];
  }
  if (s.even) even(d, lum, s.even);
  if (s.fired) fire(d, lum);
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
  if (s.mesh) wires(c, n, s.mesh);
  return { c, n };
}
/** The photo has seams where the game wants plain cloth. */
function mend(d, strips = []) {
  const F = S * 0.018;
  for (const [from, to, away] of strips) {
    const old = Buffer.from(d);
    for (let x = Math.floor(from * S - F); x < to * S + F; x++) {
      const t = Math.min(1, Math.max(0, (Math.min(x - from * S, to * S - x) + F) / F)),
        k = t * t * (3 - 2 * t),
        o = (x + Math.round(away * S) + S) % S;
      for (let y = 0; y < S; y++)
        for (let c = 0; c < 3; c++) d[(y * S + x) * 3 + c] = old[(y * S + x) * 3 + c] * (1 - k) + old[(y * S + o) * 3 + c] * k;
    }
  }
  return d;
}
/** Take large patches of another shade out of a photo, so that a wall does not show how often it repeats. */
function even(d, lum, much) {
  const N = 32,
    B = S / N;
  for (let c = 0; c < 3; c++) {
    const low = new Float32Array(N * N);
    for (let i = 0; i < S * S; i++) low[Math.floor(i / S / B) * N + Math.floor((i % S) / B)] += LIN[d[i * 3 + c]] / (B * B);
    const soft = low.map((_, i) => {
        let [v, w] = [0, 0];
        for (let y = -4; y <= 4; y++)
          for (let x = -4; x <= 4; x++) {
            const g = Math.exp(-(x * x + y * y) / 5);
            v += g * low[((Math.floor(i / N) + y + N) % N) * N + (((i % N) + x + N) % N)];
            w += g;
          }
        return v / w;
      }),
      mean = low.reduce((a, b) => a + b, 0) / (N * N),
      at = (a, b) => soft[(b % N) * N + (a % N)];
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const [u, v] = [(x + 0.5) / B - 0.5 + N, (y + 0.5) / B - 0.5 + N],
          [i, j] = [Math.floor(u), Math.floor(v)],
          [f, g] = [u - i, v - j],
          l = (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g,
          q = (y * S + x) * 3 + c;
        d[q] = toS(LIN[d[q]] * (mean / l) ** much);
      }
  }
  for (let i = 0; i < S * S; i++) lum[i] = light(d, i);
}
/** The same wall laid in yellow stocks: what is red in the photo is brick, and each brick comes out of the kiln in its own shade. */
function fire(d, lum) {
  const red = lum.map((_, i) => {
      const [r, g, b] = [LIN[d[i * 3]], LIN[d[i * 3 + 1]], LIN[d[i * 3 + 2]]];
      return (r - g) / (r + g + b + 1e-6);
    }),
    own = new Int32Array(S * S),
    step = (a, b, v) => Math.min(1, Math.max(0, (v - a) / (b - a))),
    luck = (n, k) => {
      const v = Math.sin(n * 127.1 + k * 311.7) * 43758.5453;
      return v - Math.floor(v);
    };
  let n = 0;
  for (let i = 0; i < S * S; i++) {
    if (own[i] || red[i] < 0.36) continue;
    n++;
    const todo = [i];
    own[i] = n;
    while (todo.length) {
      const q = todo.pop(),
        [x, y] = [q % S, Math.floor(q / S)];
      for (const [a, b] of [
        [x + 1, y],
        [x + S - 1, y],
        [x, y + 1],
        [x, y + S - 1],
      ]) {
        const w = (b % S) * S + (a % S);
        if (!own[w] && red[w] >= 0.36) {
          own[w] = n;
          todo.push(w);
        }
      }
    }
  }
  for (let i = 0; i < S * S; i++) {
    const brick = step(0.16, 0.36, red[i]),
      [a, b, c] = own[i] ? [luck(own[i], 1), luck(own[i], 2), luck(own[i], 3)] : [0.5, 0.5, 0.5],
      burnt = c > 0.9 ? 0.55 : 0,
      tone = [0.33 - 0.05 * b, 0.235 - 0.03 * b, 0.135 + 0.02 * b].map((v, q) => v * (0.72 + 0.5 * a) * (1 - burnt * [0.75, 0.8, 0.7][q])),
      k = Math.min(2, (lum[i] / 0.05) ** 0.7);
    for (let q = 0; q < 3; q++) {
      const joint = LIN[d[i * 3 + q]] * [1.25, 1.18, 1.1][q];
      d[i * 3 + q] = toS(joint + (tone[q] * k - joint) * brick);
    }
    lum[i] = light(d, i);
  }
}
/** Welded wire over the cloth, `count` squares to a side. The cloth swells between the wires. */
function wires(c, n, count) {
  const cell = S / count,
    r = 2.5;
  let a = 3;
  const rnd = () => (a = (Math.imul(a, 1103515245) + 12345) >>> 0) / 2 ** 32,
    jit = Array.from({ length: count * 2 }, () => (rnd() - 0.5) * 2.4),
    dull = Array.from({ length: count * count * 2 }, () => 0.72 + rnd() * 0.4);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const k = (y * S + x) * 3,
        gx = Math.floor(x / cell),
        gy = Math.floor(y / cell),
        // nearest upright and cross wire, a little out of true
        near = (q, g, j) => {
          let best = 1e9;
          for (const e of [g, g + 1]) {
            const d = q + 0.5 - (e * cell + jit[(e % count) + j]);
            if (Math.abs(d) < Math.abs(best)) best = d;
          }
          return best;
        },
        dx = near(x, gx, 0),
        dy = near(y, gy, count),
        u = ((x + 0.5) / cell - gx) * 2 - 1,
        v = ((y + 0.5) / cell - gy) * 2 - 1,
        up = Math.abs(dx) <= r,
        over = Math.abs(dy) <= r;
      if (up || over) {
        const d = over ? dy : dx,
          t = d / r,
          w = dull[gy * count + gx + (over ? count * count : 0)],
          knot = up && over ? 1.12 : 1;
        for (let q = 0; q < 3; q++) c[k + q] = Math.min(255, 196 * w * knot * (1 - 0.35 * t * t));
        n[k] = 128 + (over ? 0 : t * 92);
        n[k + 1] = 128 + (over ? t * 92 : 0);
        n[k + 2] = 120;
      } else {
        // the pressed line beside each wire lies in shade and holds dirt
        const e = Math.min(Math.abs(dx), Math.abs(dy)) - r,
          shade = 1 - 0.55 * Math.exp(-e / 3.2) - 0.1 * Math.max(Math.abs(u), Math.abs(v)) ** 4;
        for (let q = 0; q < 3; q++) c[k + q] *= shade;
        n[k] = Math.max(0, Math.min(255, n[k] + 58 * u ** 3 + 10 * u));
        n[k + 1] = Math.max(0, Math.min(255, n[k + 1] + 58 * v ** 3 + 10 * v));
      }
    }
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
          input: await sharp(t[q], o)
            .resize(S / 2, S / 2, { kernel: 'lanczos3' })
            .png({ compressionLevel: 1 })
            .toBuffer(),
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
writeFileSync(
  path.join(ROOT, 'src/data/surfacemeans.json'),
  JSON.stringify(Object.fromEntries(LIST.map((s) => [s.id, mean[s.id]]))) + '\n',
);
console.log(LIST.length, 'surfaces', (bytes / 1e6).toFixed(1), 'MB at 1024;', 'sheets', sizes.join(', '));
