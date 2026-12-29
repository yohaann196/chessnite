/**
 * Draws up the map sheet of the glen from the finished landscape: node tools/world/sheet.ts
 * → public/assets/world/sheet.json (lines and shapes, half metres, each point relative to the one before)
 *   public/assets/world/sheet.webp (the light on the hills)
 * Run it after tools/world/bake.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import sharp from 'sharp';
import { LAYOUT } from '../../src/data/layout.ts';
import { NATURE, NATURE_IDS } from '../../src/data/props.ts';
import { BRIDGES, dry, FALLS, RIVERS, ROADS, smooth } from '../../src/data/world.ts';
import { decodeValley } from '../../src/world/valley.ts';
import { parsePack } from '../../src/world/meshpack.ts';
import { type P, thin, trace } from '../lib/trace.ts';
import { range, rangeAt } from './range.ts';

const OUT = path.join(import.meta.dirname, '../../public/assets/world'),
  read = (f: string) => {
    const b = gunzipSync(readFileSync(path.join(OUT, f)));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  };
const valley = decodeValley(read('valley.bin')),
  pack = await parsePack(read('structures.bin')),
  far = range();
/** half the sheet, metres */
const W = 780,
  D = 474,
  C = 3,
  NX = (W * 2) / C + 1,
  NZ = (D * 2) / C + 1;
const ground = (x: number, z: number) => {
  const e = Math.max(Math.abs(x), Math.abs(z));
  if (e < 480) return valley.field.at(x, z);
  const r = rangeAt(far.h, x, z);
  if (e >= 508) return r;
  const t = smooth(480, 508, e);
  return valley.field.at(x, z) * (1 - t) + r * t;
};
const long = (l: P[]) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
/** Half metres, each point relative to the last. */
const pen = (l: P[]) => {
  const o: number[] = [];
  let x = 0,
    y = 0;
  for (const p of l) {
    const a = Math.round(p[0] * 2),
      b = Math.round(p[1] * 2);
    if (o.length && a === x && b === y) continue;
    o.push(a - x, b - y);
    x = a;
    y = b;
  }
  return o;
};
const blur = (v: Float32Array, nx: number, nz: number, r: number) => {
  const w = [Math.exp(-0.5 * (2 / r) ** 2), Math.exp(-0.5 * (1 / r) ** 2), 1, Math.exp(-0.5 * (1 / r) ** 2), Math.exp(-0.5 * (2 / r) ** 2)],
    s = w.reduce((a, b) => a + b),
    t = new Float32Array(v.length),
    o = new Float32Array(v.length);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let q = 0;
      for (let k = -2; k <= 2; k++) q += v[j * nx + Math.max(0, Math.min(nx - 1, i + k))] * w[k + 2];
      t[j * nx + i] = q / s;
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let q = 0;
      for (let k = -2; k <= 2; k++) q += t[Math.max(0, Math.min(nz - 1, j + k)) * nx + i] * w[k + 2];
      o[j * nx + i] = q / s;
    }
  return o;
};

// ---------------------------------------------------------------- heights
let H = new Float32Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) H[j * NX + i] = ground(i * C - W, j * C - D);
H = blur(blur(H, NX, NZ, 1.2), NX, NZ, 1.2);
const steep = new Float32Array(NX * NZ);
for (let j = 1; j < NZ - 1; j++)
  for (let i = 1; i < NX - 1; i++)
    steep[j * NX + i] = Math.hypot(H[j * NX + i + 1] - H[j * NX + i - 1], H[(j + 1) * NX + i] - H[(j - 1) * NX + i]) / (2 * C);
const put = (l: P[]): P[] => l.map(([i, j]) => [i * C - W, j * C - D]);
const contours: [number, number[][]][] = [];
for (let y = -30; y <= 760; y += 5) {
  if (y === 0) continue;
  // where the lines would run into each other only every fifth is drawn, and half steps only on gentle ground
  const big = y % 50 === 0,
    half = y % 10 !== 0,
    most = half ? 0.55 : 1.9,
    l = trace(
      H,
      NX,
      NZ,
      y + 0.01,
      big
        ? undefined
        : (k) => steep[k] < most && (!half || (Math.abs((k % NX) * C - W) < 430 && Math.abs(Math.floor(k / NX) * C - D) < 430)),
    )
      .map((q) => put(q))
      .filter((q) => long(q) > (big ? 22 : half ? 60 : 30))
      .map((q) => pen(thin(q, 0.45)));
  if (l.length) contours.push([y, l]);
}
/** Tops worth a figure, highest first, never two next to each other. */
const tops: [number, number, number][] = [];
for (let j = 6; j < NZ - 6; j++)
  for (let i = 6; i < NX - 6; i++) {
    const h = H[j * NX + i];
    let top = true,
      low = h;
    for (let b = -16; b <= 16 && top; b += 2)
      for (let a = -16; a <= 16; a += 2) {
        const q = Math.max(0, Math.min(NZ - 1, j + b)) * NX + Math.max(0, Math.min(NX - 1, i + a));
        if (H[q] > h + 0.05) {
          top = false;
          break;
        }
        if (H[q] < low) low = H[q];
      }
    if (top && h - low > 14) tops.push([i * C - W, j * C - D, Math.round(ground(i * C - W, j * C - D))]);
  }
const spots: typeof tops = [];
for (const t of tops.sort((a, b) => b[2] - a[2])) if (!spots.some((s) => Math.hypot(s[0] - t[0], s[1] - t[1]) < 52)) spots.push(t);

// ---------------------------------------------------------------- water and woods
const n2 = 424,
  water = (() => {
    const v = new Float32Array(n2 * n2);
    for (let j = 1; j < n2 - 1; j++)
      for (let i = 1; i < n2 - 1; i++) {
        const x = i * 2 - n2,
          z = j * 2 - n2;
        v[j * n2 + i] = dry(x, z) ? 0 : Math.max(0, 5 - valley.field.at(x, z));
      }
    return trace(blur(v, n2, n2, 0.7), n2, n2, 5)
      .map((l) => l.map(([i, j]): P => [i * 2 - n2, j * 2 - n2]))
      .filter((l) => long(l) > 24)
      .map((l) => pen(thin(l, 0.4)));
  })(),
  woods = (() => {
    const n = 260,
      v = new Float32Array(n * n);
    for (const p of valley.plants) {
      const k = NATURE_IDS[p.type];
      if (NATURE[k].kind !== 'tree' || k.startsWith('dead')) continue;
      for (let j = Math.floor((p.z + 520 - 26) / 4); j <= (p.z + 520 + 26) / 4; j++)
        for (let i = Math.floor((p.x + 520 - 26) / 4); i <= (p.x + 520 + 26) / 4; i++) {
          if (i < 1 || j < 1 || i > n - 2 || j > n - 2) continue;
          const d = Math.hypot(i * 4 - 520 - p.x, j * 4 - 520 - p.z);
          v[j * n + i] += Math.exp(-0.5 * (d / 6.4) ** 2);
        }
    }
    return trace(v, n, n, 1.5)
      .map((l) => l.map(([i, j]): P => [i * 4 - 520, j * 4 - 520]))
      .filter((l) => long(l) > 70)
      .map((l) => pen(thin(l, 1)));
  })();

// ---------------------------------------------------------------- what people have built
const HOUSE =
    /^(farmhouse|barn|shed|silo|cottage2?|ruin[12]|church|colonial|pub|bookshop|baker[123]|tailor|barber|clocktower|vault|keep|manor|lodge|abbey|sawmill|depot|watertower|atc|hangar|hq|quonset|cabin|gp_tent|ops_tent|aid_tent|radome|booth|pillbox|intake|fueltank|platform|watchtower|ctower_i|cgate_i)$/,
  WALL = /^(cwall_i|hesco2?|twall|chainlink|drystone)$/,
  PAVED = /^(runway(_\d+)?|taxiway|apron|helipad|pave)$/;
const corners = (l: (typeof LAYOUT)[number]) => {
  const e = pack.entries.get(l.p)!,
    b = (e.col ?? e.meshes[0]).boundingBox!,
    a = (l.ry * Math.PI) / 180,
    s = Array.isArray(l.s) ? l.s : [l.s ?? 1, 1, l.s ?? 1];
  return (
    [
      [b.min.x, b.min.z],
      [b.max.x, b.min.z],
      [b.max.x, b.max.z],
      [b.min.x, b.max.z],
    ] as P[]
  ).map(([x, z]): P => [l.x + Math.cos(a) * x * s[0] + Math.sin(a) * z * s[2], l.z - Math.sin(a) * x * s[0] + Math.cos(a) * z * s[2]]);
};
const along = (l: (typeof LAYOUT)[number], h: number): P[] => {
  const a = (l.ry * Math.PI) / 180,
    s = Array.isArray(l.s) ? l.s[0] : (l.s ?? 1);
  return [-1, 1].map((k): P => [l.x + Math.cos(a) * h * s * k, l.z - Math.sin(a) * h * s * k]);
};
const sheet = {
  half: [W, D],
  contours,
  spots,
  water,
  woods,
  roads: ROADS.map((r) => pen(r as P[])),
  streams: [pen([...FALLS.above, ...FALLS.below].map(([x, z]): P => [x, z]))],
  river: pen(RIVERS[0] as P[]),
  rails: LAYOUT.filter((l) => l.p === 'track').map((l) => pen(along(l, 5))),
  walls: LAYOUT.filter((l) => WALL.test(l.p)).map((l) => pen(along(l, l.p === 'cwall_i' ? 6 : 2))),
  paved: LAYOUT.filter((l) => PAVED.test(l.p)).map((l) => pen(corners(l))),
  houses: LAYOUT.filter((l) => HOUSE.test(l.p)).map((l) => pen(corners(l))),
  bridges: BRIDGES.map((b) => {
    const a = (b.ry * Math.PI) / 180,
      h = b.half ?? 17;
    return pen([
      [b.x - Math.sin(a) * h, b.z - Math.cos(a) * h],
      [b.x + Math.sin(a) * h, b.z + Math.cos(a) * h],
    ]);
  }),
};
writeFileSync(path.join(OUT, 'sheet.json'), JSON.stringify(sheet));

// ---------------------------------------------------------------- light from the north-west, as on every map
{
  const c = 2,
    nx = (W * 2) / c,
    nz = (D * 2) / c;
  let h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = ground((i + 0.5) * c - W, (j + 0.5) * c - D);
  h = blur(blur(blur(h, nx, nz, 1.4), nx, nz, 1.4), nx, nz, 1.4);
  const px = Buffer.alloc(nx * nz),
    L = [-0.52, 0.68, -0.52];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const q = (a: number, b: number) => h[Math.max(0, Math.min(nz - 1, j + b)) * nx + Math.max(0, Math.min(nx - 1, i + a))],
        x = (q(-1, 0) - q(1, 0)) / (2 * c),
        z = (q(0, -1) - q(0, 1)) / (2 * c),
        n = Math.hypot(x, 1, z),
        s = (x * L[0] + L[1] + z * L[2]) / n / Math.hypot(...L);
      px[j * nx + i] = Math.max(0, Math.min(255, Math.round(s * 188)));
    }
  await sharp(px, { raw: { width: nx, height: nz, channels: 1 } })
    .webp({ quality: 92, effort: 6 })
    .toFile(path.join(OUT, 'sheet.webp'));
}
const kb = (f: string) => Math.round(readFileSync(path.join(OUT, f)).length / 1024);
console.log(
  `sheet.json ${kb('sheet.json')} KB, sheet.webp ${kb('sheet.webp')} KB; ${contours.reduce((s, c) => s + c[1].length, 0)} contour lines, ${contours.reduce((s, c) => s + c[1].reduce((a, l) => a + l.length / 2, 0), 0)} points, ${spots.length} tops, ${water.length} waters, ${woods.length} woods, ${sheet.houses.length} houses`,
);
