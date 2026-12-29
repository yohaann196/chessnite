/**
 * Bakes the glen: heights with weathering, roads and building pads, ground weights, tints, ambient occlusion,
 * plants and the walk grid.
 *   node tools/world/bake.ts [--preview out.png]
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import path from 'node:path';
import * as THREE from 'three';
import * as W from '../../src/data/world.ts';
import { GROUND, LAYOUT, chestSpots, type Patch } from '../../src/data/layout.ts';
import { NATURE, NATURE_IDS, PROPS } from '../../src/data/props.ts';
import SIZES from '../../src/data/nature.json' with { type: 'json' };
import { atOnce } from '../../src/core/turns.ts';
import { Heightfield } from '../../src/world/heightfield.ts';
import { Physics, newBody, type Shape } from '../../src/world/physics.ts';
import { isAbsolute, placeMatrix } from '../../src/world/place.ts';
import { parsePack } from '../../src/world/meshpack.ts';
import { addPropShape } from '../../src/world/propshape.ts';
import { BERM, bermAt } from '../scenery/berm.ts';
import { lampsOf } from '../scenery/lamps.ts';
import { CELL, HALF, RN, range, rangeAt } from './range.ts';

const t0 = performance.now();
const log = (s: string) => console.log(`${((performance.now() - t0) / 1000).toFixed(1)}s ${s}`);
const ROOT = path.join(import.meta.dirname, '../..');
const N = W.TERRAIN + 1,
  H2 = W.TERRAIN / 2;
const { smooth, lerp, fbm, noise } = W;
const pack = await (() => {
  const b = gunzipSync(readFileSync(path.join(ROOT, 'public/assets/world/structures.bin')));
  return parsePack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
})();
const P = W.POI;

// ---------------------------------------------------------------- 1. raw ground
const H = new Float32Array(N * N);
{
  // kept from the last run as long as the map's data has not changed
  const id = createHash('sha1')
      .update(readFileSync(path.join(ROOT, 'src/data/world.ts')))
      .digest('hex')
      .slice(0, 12),
    dir = path.join(ROOT, 'node_modules/.cache/scenery'),
    file = path.join(dir, `raw.${id}`);
  if (existsSync(file)) {
    const b = readFileSync(file);
    H.set(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
  } else {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = W.rawHeight(i - H2, j - H2);
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, Buffer.from(H.buffer));
  }
}
const field = new Heightfield(H, N, H2);
/** metres to the runway's level ground, negative on it */
const inStrip = (x: number, z: number) => Math.max(Math.abs(x - W.STRIP.x) - W.STRIP.w / 2, Math.abs(z - W.STRIP.z) - W.STRIP.d / 2);
log('raw heights');
const mountains = range();
/** metres into the mountains, negative in the glen */
const wild = (x: number, z: number) => W.kept(x, z);
for (let j = 0; j < N; j++)
  for (let i = 0; i < N; i++) {
    const x = i - H2,
      z = j - H2,
      k = wild(x, z);
    if (k > 0) H[j * N + i] = lerp(H[j * N + i], rangeAt(mountains.h, x, z), smooth(0, 16, k));
  }
log('mountains');

// ---------------------------------------------------------------- 2. weather: rain cuts gullies and washes them out below
{
  const before = H.slice(),
    free = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = i - H2,
        z = j - H2,
        q = j * N + i;
      let m = smooth(1.2, 5, H[q]);
      for (const p of W.POIS) m = Math.min(m, smooth(p.r + 1, p.r + p.fall + 6, Math.hypot(x - p.x, z - p.z)));
      for (const c of W.CAMPS) m = Math.min(m, smooth(12, 26, Math.hypot(x - c.x, z - c.z)));
      m = Math.min(
        m,
        smooth(20, 34, Math.hypot(x - W.FALLS.x, z - W.FALLS.z)),
        smooth(W.PEAK.r + 1, W.PEAK.r + 18, Math.hypot(x - W.PEAK.x, z - W.PEAK.z)),
      );
      m = Math.min(m, smooth(1, 16, inStrip(x, z)), smooth(56, 76, Math.hypot(x - W.DAM.x, z - W.DAM.z)));
      if (x < -264 && Math.abs(z - W.TUNNEL.z) < 16) m = 0;
      // the mountains have been rained on already
      free[q] = m * (1 - 0.8 * smooth(-4, 14, wild(x, z)));
    }
  const rnd = W.mulberry(4711),
    R = 3,
    brush: [number, number, number][] = [];
  let sum = 0;
  for (let b = -R; b <= R; b++)
    for (let a = -R; a <= R; a++) {
      const w = Math.max(0, R - Math.hypot(a, b));
      if (w) brush.push([a, b, w]);
      sum += w;
    }
  for (const b of brush) b[2] /= sum;
  for (let n = 0; n < 260000; n++) {
    let x = 12 + rnd() * (N - 25),
      z = 12 + rnd() * (N - 25),
      dx = 0,
      dz = 0,
      v = 1,
      water = 1,
      load = 0;
    for (let it = 0; it < 46; it++) {
      const i = Math.floor(x),
        j = Math.floor(z),
        u = x - i,
        w = z - j,
        q = j * N + i,
        a = H[q],
        b = H[q + 1],
        c = H[q + N],
        d = H[q + N + 1],
        gx = (b - a) * (1 - w) + (d - c) * w,
        gz = (c - a) * (1 - u) + (d - b) * u,
        h = a * (1 - u) * (1 - w) + b * u * (1 - w) + c * (1 - u) * w + d * u * w;
      if (h < 0.4) break;
      dx = dx * 0.12 - gx * 0.88;
      dz = dz * 0.12 - gz * 0.88;
      const l = Math.hypot(dx, dz);
      if (l < 1e-5) break;
      dx /= l;
      dz /= l;
      x += dx;
      z += dz;
      if (x < R + 1 || z < R + 1 || x > N - R - 3 || z > N - R - 3) break;
      const nh = field.at(x - H2, z - H2),
        dh = nh - h,
        cap = Math.max(-dh, 0.012) * v * water * 5;
      if (load > cap || dh > 0) {
        const s = dh > 0 ? Math.min(dh, load) : (load - cap) * 0.25;
        load -= s;
        H[q] += s * (1 - u) * (1 - w) * free[q];
        H[q + 1] += s * u * (1 - w) * free[q + 1];
        H[q + N] += s * (1 - u) * w * free[q + N];
        H[q + N + 1] += s * u * w * free[q + N + 1];
      } else {
        const s = Math.min((cap - load) * 0.28, -dh);
        for (const [ox, oz, k] of brush) {
          const t = (j + oz) * N + i + ox;
          H[t] -= s * k * free[t];
        }
        load += s;
      }
      v = Math.sqrt(Math.max(0, v * v - dh * 3));
      water *= 0.97;
    }
  }
  let most = 0;
  for (let q = 0; q < H.length; q++) {
    // much more in the mountains than in the glen
    const far = smooth(-4, 30, wild((q % N) - H2, Math.floor(q / N) - H2)),
      d = Math.max(-4 - 5 * far, Math.min(3 + 2 * far, H[q] - before[q]));
    H[q] = before[q] + d;
    most = Math.max(most, Math.abs(d));
  }
  log(`weather, at most ${most.toFixed(1)} m`);
  // steep ground breaks into ledges and faces along its beds
  const was = H.slice();
  for (let j = 1; j < N - 1; j++)
    for (let i = 1; i < N - 1; i++) {
      const q = j * N + i,
        x = i - H2,
        z = j - H2,
        s =
          Math.hypot(
            was[Math.min(N * N - 1, q + 2)] - was[Math.max(0, q - 2)],
            was[Math.min(N * N - 1, q + 2 * N)] - was[Math.max(0, q - 2 * N)],
          ) / 4,
        k = smooth(0.56, 0.86, s) * Math.min(1, free[q] * (1 + 1.8 * smooth(4, 14, wild(x, z))));
      if (k <= 0) continue;
      const bed = lerp(7, 13, smooth(-0.5, 0.5, fbm(noise.patch, x * 0.006 + 20, z * 0.006, 2))),
        up = smooth(4, 20, wild(x, z)),
        v = was[q] / bed + fbm(noise.warp, x * 0.013, z * 0.013, 4) * lerp(1.5, 2.6, up) + x * 0.016 + z * 0.009,
        f = v - Math.floor(v),
        d = (smooth(0.3, 0.7, f) - f) * bed,
        rough = fbm(noise.detail, x * 0.11, z * 0.11, 3) * 1.1;
      H[q] +=
        k *
        (d *
          lerp(0.3, 0.95, smooth(0.3, 0.7, fbm(noise.patch, x * 0.02 + 8, z * 0.02, 2) * 0.5 + 0.5)) *
          lerp(1, 0.6 * smooth(0.45, 0.7, fbm(noise.patch, x * 0.009 - 3, z * 0.009, 3) * 0.5 + 0.5), up) +
          rough * (1 + up));
    }
  log('ledges');
}

// ---------------------------------------------------------------- 3. roads
interface RP {
  x: number;
  z: number;
  h: number;
  skip: boolean;
}
const catmull = (p: [number, number][]) => {
  const out: [number, number][] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)],
      b = p[i],
      c = p[i + 1],
      d = p[Math.min(p.length - 1, i + 2)],
      n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 1.6));
    for (let k = 0; k < n; k++) {
      const t = k / n,
        f = (q: 0 | 1) =>
          0.5 *
          (2 * b[q] +
            (c[q] - a[q]) * t +
            (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
            (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
};
/** the bridge this point belongs to, if any */
const bridgeAt = (x: number, z: number, r: number) => W.BRIDGES.find((b) => Math.hypot(x - b.x, z - b.z) < r + (b.half ? b.half - 17 : 0));
const roads: RP[][] = [];
const roadD = new Float32Array(N * N).fill(1e9),
  roadH = new Float32Array(N * N);
for (const line of W.ROADS) {
  const pts: RP[] = catmull(line).map(([x, z]) => ({ x, z, h: 0, skip: !!bridgeAt(x, z, 16.2) }));
  const pin = (p: RP) => {
    let b = 3,
      h: number | null = null;
    for (const r of roads)
      for (const q of r) {
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d < b) {
          b = d;
          h = q.h;
        }
      }
    return h;
  };
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(pts.length - 1, i + 1)],
      l = Math.hypot(b.x - a.x, b.z - a.z) || 1,
      nx = -(b.z - a.z) / l,
      nz = (b.x - a.x) / l;
    p.h = Math.max(1.9, (field.at(p.x, p.z) * 2 + field.at(p.x + nx * 5, p.z + nz * 5) + field.at(p.x - nx * 5, p.z - nz * 5)) / 4);
  });
  const s = pin(pts[0]),
    e = pin(pts[pts.length - 1]),
    fixed = pts.map((p) => {
      const b = bridgeAt(p.x, p.z, 18.6);
      return b ? b.y + W.DECK : null;
    });
  if (s !== null) fixed[0] = s;
  if (e !== null) fixed[pts.length - 1] = e;
  const hold = () => fixed.forEach((h, i) => h !== null && (pts[i].h = h));
  for (let it = 0; it < 90; it++) {
    hold();
    const c = pts.map((p) => p.h);
    for (let i = 1; i < pts.length - 1; i++) pts[i].h = (c[i - 1] + c[i + 1]) * 0.5;
  }
  for (let it = 0; it < 60; it++) {
    hold();
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z) * 0.36;
      pts[i].h = Math.min(pts[i].h, pts[i - 1].h + d);
    }
    for (let i = pts.length - 2; i >= 0; i--) {
      const d = Math.hypot(pts[i].x - pts[i + 1].x, pts[i].z - pts[i + 1].z) * 0.36;
      pts[i].h = Math.min(pts[i].h, pts[i + 1].h + d);
    }
  }
  hold();
  roads.push(pts);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1];
    if (a.skip && b.skip) continue;
    const R = 17,
      x0 = Math.floor(Math.min(a.x, b.x) - R + H2),
      x1 = Math.ceil(Math.max(a.x, b.x) + R + H2),
      z0 = Math.floor(Math.min(a.z, b.z) - R + H2),
      z1 = Math.ceil(Math.max(a.z, b.z) + R + H2);
    const dx = b.x - a.x,
      dz = b.z - a.z,
      l2 = dx * dx + dz * dz || 1;
    for (let j = Math.max(0, z0); j <= Math.min(N - 1, z1); j++)
      for (let k = Math.max(0, x0); k <= Math.min(N - 1, x1); k++) {
        const t = Math.max(0, Math.min(1, ((k - H2 - a.x) * dx + (j - H2 - a.z) * dz) / l2)),
          d = Math.hypot(k - H2 - a.x - dx * t, j - H2 - a.z - dz * t),
          q = j * N + k;
        if (d < roadD[q]) {
          roadD[q] = d;
          roadH[q] = lerp(a.h, b.h, t);
        }
      }
  }
}
for (let j = 0; j < N; j++)
  for (let i = 0; i < N; i++) {
    const q = j * N + i;
    if (roadD[q] >= 17) continue;
    // under a bridge the banks end where the arch begins
    const b = bridgeAt(i - H2, j - H2, 17);
    H[q] = lerp(roadH[q] - 0.06, H[q], b ? smooth(1.5, 5, roadD[q]) : smooth(2.9, 13, roadD[q]));
  }
log('roads');
{
  // closed hollows have silted up: what the rain washed in had no way out, and nobody has to climb out of a hole
  const F = new Float32Array(N * N).fill(1e9),
    queue: number[][] = [],
    push = (q: number, h: number) => {
      F[q] = h;
      (queue[Math.max(0, Math.floor((h + 60) * 20))] ??= []).push(q);
    };
  for (let q = 0; q < N * N; q++) {
    const i = q % N,
      j = (q - i) / N;
    if (!i || !j || i === N - 1 || j === N - 1 || H[q] <= 0.1) push(q, H[q]);
  }
  // the height water would stand at, from the lakes and the edge of the map inwards
  for (let k = 0; k < queue.length; k++)
    for (const list = queue[k] ?? [], n = { i: 0 }; n.i < list.length; n.i++) {
      const q = list[n.i],
        i = q % N;
      for (const [t, ok] of [
        [q + 1, i < N - 1],
        [q - 1, i > 0],
        [q + N, q + N < N * N],
        [q - N, q >= N],
      ] as const)
        if (ok && F[t] > 1e8) push(t, Math.max(H[t], F[q]));
    }
  const wet = (x: number, z: number) => Math.min(W.along(x, z, W.FALLS.above).d, W.along(x, z, W.FALLS.below).d - 8) < 6,
    seen = new Uint8Array(N * N);
  let filled = 0,
    deepest = 0;
  for (let q = 0; q < N * N; q++) {
    if (seen[q] || F[q] - H[q] < 0.3) continue;
    const cells = [q];
    let at = q;
    seen[q] = 1;
    for (let n = 0; n < cells.length; n++) {
      const c = cells[n];
      if (F[c] - H[c] > F[at] - H[at]) at = c;
      for (const t of [c + 1, c - 1, c + N, c - N])
        if (t >= 0 && t < N * N && !seen[t] && F[t] - H[t] >= 0.3) {
          seen[t] = 1;
          cells.push(t);
        }
    }
    const x = (at % N) - H2,
      z = Math.floor(at / N) - H2,
      deep = F[at] - H[at];
    if (deep < 1 || cells.length > 6000 || wet(x, z) || W.POIS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r)) continue;
    // a wide one stays a dip in the ground, a small one hardly shows
    const most = lerp(0.3, 1.6, smooth(20, 1400, cells.length));
    for (const c of cells) H[c] = F[c] - most * (1 - Math.exp((H[c] - F[c]) / most));
    filled++;
    deepest = Math.max(deepest, deep);
  }
  log(`${filled} hollows silted up, the deepest had ${deepest.toFixed(1)} m`);
}
{
  const keep = (x: number, z: number, q: number) =>
    smooth(3.2, 5.5, roadD[q]) *
    smooth(44, 58, Math.hypot(x - W.DAM.x, z - W.DAM.z)) *
    smooth(14, 24, Math.hypot(x - W.FALLS.x, z - W.FALLS.z)) *
    smooth(0, 6, inStrip(x, z));
  const free = new Float32Array(N * N);
  for (let q = 0; q < N * N; q++) free[q] = keep((q % N) - H2, Math.floor(q / N) - H2, q);
  // which way a slope faces shows from a few steps away, not from one point of the grid to the next
  const way = new Heightfield(new Float32Array(N * N), N, H2),
    was = new Heightfield(new Float32Array(N * N), N, H2),
    blur = (from: Float32Array, to: Float32Array, step: number) => {
      for (let q = 2 * N + 2; q < N * N - 2 * N - 2; q++)
        to[q] = (from[q - 2 * step] + from[q - step] + from[q] + from[q + step] + from[q + 2 * step]) / 5;
    };
  blur(H, was.data, 1);
  blur(was.data, way.data, N);
  // the edge of a wall that runs across the grid looks like a saw. Its contours are drawn straight, those of its rim and its foot
  // as well, and it stays as steep as it is.
  for (const reach of [1, 1.42, 2, 1]) {
    was.data.set(H);
    for (let j = 6; j < N - 6; j++)
      for (let i = 6; i < N - 6; i++) {
        const q = j * N + i;
        if (!free[q]) continue;
        const gx = (way.data[q + 1] - way.data[q - 1]) / 2,
          gz = (way.data[q + N] - way.data[q - N]) / 2,
          g = Math.hypot(gx, gz);
        if (g < 0.4) continue;
        const x = i - H2,
          z = j - H2,
          tx = (-gz / g) * reach,
          tz = (gx / g) * reach,
          along = (was.at(x + tx, z + tz) + was.at(x - tx, z - tz)) / 2;
        H[q] += 0.5 * smooth(0.4, 0.8, g) * free[q] * (along - was.data[q]);
      }
  }
  // then frost takes the points off: neither a crest nor a crease is sharper than this
  const SHARP = 0.6,
    h = was.data;
  for (let n = 0; n < 40; n++) {
    h.set(H);
    for (let q = 6 * N; q < N * N - 6 * N; q++) {
      const i = q % N;
      if (i < 6 || i >= N - 6 || !free[q]) continue;
      const near = h[q + 1] + h[q - 1] + h[q + N] + h[q - N],
        far = h[q + N + 1] + h[q + N - 1] + h[q - N + 1] + h[q - N - 1],
        off = h[q] - (near * 4 + far) / 20,
        over = Math.abs(off) - SHARP;
      if (over > 0) H[q] -= Math.sign(off) * over * 0.7 * free[q];
    }
  }
  log('walls');
}

// ---------------------------------------------------------------- 4. level ground under buildings
const SMALL =
  /^(footbridge|pier|hedge|cart|haybale|reel|minecart|logs|sandbags|lobsterpots|fence|picket|ironfence|drystone|gate|track|seat|hesco2?|twall|nest|sandwall|wire|chainlink|chaingate|boom|crater|rubble2?|pallet|stores|truck\w*|mrap\w*|jeep\w*|apc|tankwreck|carwreck|howitzer|mortar|sam|mg|relay|windsock|signal|radioset|maptable|opsdesk|cot|heliwreck|heli_parked|mast|camonet\d?|lightpole|supply_point|buffer|shunter|boxcar|tanker|flatcar|barrier|iso|iso_open|uav|airlifter|dish|target)$/;
interface Rect {
  x: number;
  z: number;
  c: number;
  s: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  big: boolean;
  p: string;
  h?: number;
}
const rects: Rect[] = LAYOUT.filter((l) => l.tag !== 'blades').map((l) => {
  const e = pack.entries.get(l.p);
  if (!e) throw new Error(`no prefab ${l.p}`);
  const bb = (e.col ?? e.meshes[0]).boundingBox!,
    a = (l.ry * Math.PI) / 180,
    s = Array.isArray(l.s) ? l.s : [l.s ?? 1, 1, l.s ?? 1];
  return {
    x: l.x,
    z: l.z,
    c: Math.cos(a),
    s: Math.sin(a),
    x0: bb.min.x * s[0],
    x1: bb.max.x * s[0],
    z0: bb.min.z * s[2],
    z1: bb.max.z * s[2],
    big: !!e.col && !SMALL.test(l.p) && !isAbsolute(l),
    p: l.p,
  };
});
interface Box {
  x: number;
  z: number;
  c: number;
  s: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
const rectDist = (r: Box, x: number, z: number) => {
  const dx = x - r.x,
    dz = z - r.z,
    lx = r.c * dx - r.s * dz,
    lz = r.s * dx + r.c * dz;
  const ex = Math.max(r.x0 - lx, 0, lx - r.x1),
    ez = Math.max(r.z0 - lz, 0, lz - r.z1);
  return ex || ez ? Math.hypot(ex, ez) : -Math.min(lx - r.x0, r.x1 - lx, lz - r.z0, r.z1 - lz);
};
const eachCell = (r: Box, m: number, n: number, step: number, off: number, cb: (i: number, j: number, d: number) => void) => {
  const R = Math.hypot(Math.max(-r.x0, r.x1), Math.max(-r.z0, r.z1)) + m;
  for (let j = Math.max(0, Math.floor((r.z - R + H2) / step)); j <= Math.min(n - 1, Math.ceil((r.z + R + H2) / step)); j++)
    for (let i = Math.max(0, Math.floor((r.x - R + H2) / step)); i <= Math.min(n - 1, Math.ceil((r.x + R + H2) / step)); i++) {
      const d = rectDist(r, (i + off) * step - H2, (j + off) * step - H2);
      if (d < m) cb(i, j, d);
    }
};
/** How the ground falls round a point, cut down to what is still comfortable to stand on. */
const gentle = (x: number, z: number, g: number, max: number) => {
  const a = (field.at(x + g, z) - field.at(x - g, z)) / (2 * g),
    b = (field.at(x, z + g) - field.at(x, z - g)) / (2 * g),
    k = Math.min(1, max / (Math.hypot(a, b) || 1));
  return [a * k, b * k, Math.hypot(a, b)];
};
{
  // outposts have dug themselves a level piece of ground
  for (const c of W.CAMPS) {
    let h = 0,
      n = 0;
    for (let z = -9; z <= 9; z += 3)
      for (let x = -9; x <= 9; x += 3)
        if (Math.hypot(x, z) < 10) {
          h += field.at(c.x + x, c.z + z);
          n++;
        }
    h /= n;
    const [a, b] = gentle(c.x, c.z, 9, 0.07),
      o = { x: c.x, z: c.z, c: 1, s: 0, x0: 0, x1: 0, z0: 0, z1: 0 };
    eachCell(o, 16.5, N, 1, 0, (i, j, d) => {
      const q = j * N + i;
      H[q] = lerp(H[q], h + a * (i - H2 - c.x) + b * (j - H2 - c.z), 1 - smooth(12, 16.5, Math.abs(d)));
    });
  }
  const padT = new Float32Array(N * N),
    padW = new Float32Array(N * N);
  for (const r of rects)
    if (r.big) {
      // rows of houses share one level, and so does everything on the airfield
      const h = inStrip(r.x, r.z) < 2 ? W.STRIP.h : field.at(r.x, r.z);
      eachCell(r, 5, N, 1, 0, (i, j, d) => {
        const w = 1 - smooth(0.7, 5, d),
          q = j * N + i;
        if (w > padW[q]) {
          padW[q] = w;
          padT[q] = h;
        }
      });
    }
  for (let q = 0; q < N * N; q++) if (padW[q] > 0) H[q] = lerp(H[q], padT[q], padW[q]);
  // whatever has wheels or was put down by hand does not stand on a slope
  const old = H.slice();
  padW.fill(0);
  LAYOUT.filter((l) => l.tag !== 'blades').forEach((l, k) => {
    const r = rects[k];
    if (r.big || isAbsolute(l) || l.rake || /^(crater|rubble|logs|heliwreck|telegraph|boat|barrier)/.test(l.p)) return;
    const [a, b, g] = gentle(l.x, l.z, Math.max(1.2, Math.min(3, Math.min(r.x1 - r.x0, r.z1 - r.z0) / 2)), l.lie ? 0.2 : 0.12);
    if (g < 0.24) return;
    const h = field.at(l.x, l.z);
    eachCell(r, 3.4, N, 1, 0, (i, j, d) => {
      const q = j * N + i,
        w = 1 - smooth(0.4, 3.4, d);
      if (w > padW[q]) {
        padW[q] = w;
        padT[q] = h + a * (i - H2 - l.x) + b * (j - H2 - l.z);
      }
    });
  });
  for (let q = 0; q < N * N; q++) if (padW[q] > 0) H[q] = lerp(old[q], padT[q], padW[q]);
}
{
  // earth heaped against the command bunker
  const at = LAYOUT.find((l) => l.p === 'hq')!,
    base = field.at(at.x, at.z);
  for (let z = -40; z <= 0; z++)
    for (let x = -30; x <= 30; x++) {
      const h = bermAt(x, z);
      if (!h) continue;
      const q = (at.z + z + H2) * N + at.x + x + H2,
        rough = fbm(noise.detail, (at.x + x) * 0.12, (at.z + z) * 0.12, 3) * 0.7 * smooth(BERM.top, BERM.top - 1.2, h) * smooth(0, 1.5, h);
      H[q] = Math.max(H[q], base + h + rough);
    }
}
log('pads');
/** Where a floor, a slab or a heap covers the ground, one square metre at a time: nothing grows through it. */
const bare = new Uint8Array(1024 * 1024);
{
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    n = new THREE.Vector3(),
    area = new Float32Array(1024 * 1024);
  for (const l of LAYOUT) {
    const g = pack.entries.get(l.p)!.meshes.at(-1)!,
      m = placeMatrix(l, (x, z) => field.at(x, z)),
      p = g.attributes.position,
      ix = g.index!,
      // earth that has come up through a floor counts as well, as long as there is a roof over it
      sunk = new Map<number, number>(),
      roof = new Set<number>();
    for (let i = 0; i < ix.count; i += 3) {
      a.fromBufferAttribute(p, ix.getX(i)).applyMatrix4(m);
      b.fromBufferAttribute(p, ix.getX(i + 1))
        .applyMatrix4(m)
        .sub(a);
      c.fromBufferAttribute(p, ix.getX(i + 2))
        .applyMatrix4(m)
        .sub(a);
      const s = n.crossVectors(b, c).length() / 2,
        level = n.y >= s; // not steeper than 60 degrees, and no ceiling
      const k = Math.ceil(s / 0.02);
      for (let j = 0; j < k; j++) {
        // evenly spread points
        let u = (0.5 + j * 0.7548776662466927) % 1,
          v = (0.5 + j * 0.5698402909980532) % 1;
        if (u + v > 1) [u, v] = [1 - u, 1 - v];
        const x = a.x + u * b.x + v * c.x,
          z = a.z + u * b.z + v * c.z,
          h = a.y + u * b.y + v * c.y - field.at(x, z),
          q = Math.floor(z + H2) * 1024 + Math.floor(x + H2);
        if (h > 1.9) roof.add(q);
        if (!level || area[q] === undefined) continue;
        if (h > -0.08 && h < 0.45) area[q] += s / k;
        else if (h > -0.7 && h < 0) sunk.set(q, (sunk.get(q) ?? 0) + s / k);
      }
    }
    for (const [q, v] of sunk) if (roof.has(q)) area[q] += v;
  }
  area.forEach((v, q) => (bare[q] = +(v > 0.3)));
  log(`${bare.reduce((s, v) => s + v, 0)} square metres under floors`);
}
const isBare = (x: number, z: number) => !!bare[Math.floor(z + H2) * 1024 + Math.floor(x + H2)];

// ---------------------------------------------------------------- 5. what the ground is made of
const M = 512,
  S = W.TERRAIN / M;
const LAY = ['path', 'cobble', 'sand', 'rock', 'snow', 'soil', 'litter', 'needles'];
const wt = LAY.map(() => new Float32Array(M * M));
const [PATH, COB, SAND, ROCK, SNOW, SOIL, LIT, NEED] = [0, 1, 2, 3, 4, 5, 6, 7];
const bw = new Float32Array(7);
const bunker = LAYOUT.find((l) => l.p === 'hq')!;
const slopeAt = (x: number, z: number) =>
  Math.hypot(field.at(x + 1.5, z) - field.at(x - 1.5, z), field.at(x, z + 1.5) - field.at(x, z - 1.5)) / 3;
const patchBox = (g: Patch): Box => {
  const a = ((g.ry ?? 0) * Math.PI) / 180,
    w = g.r ?? (g.w ?? 0) / 2,
    d = g.r ?? (g.d ?? 0) / 2;
  return { x: g.x, z: g.z, c: Math.cos(a), s: Math.sin(a), x0: -w, x1: w, z0: -d, z1: d };
};
/** how much of a patch lies here, 0..1 */
const patchAt = (g: Patch, b: Box, x: number, z: number, n: number) => {
  const soft = g.soft ?? 1,
    d = (g.r !== undefined ? Math.hypot(x - g.x, z - g.z) - g.r : rectDist(b, x, z)) + n * soft * 1.1;
  return smooth(soft * 0.6, -soft * 0.6, d);
};
const T = 256,
  hex = (h: string) => {
    const v = parseInt(h.slice(1), 16);
    return [v >> 16, (v >> 8) & 255, v & 255];
  };
/** grass colour and height, and rock colour, by region */
const GT = ['#69743f', '#7a723f', '#93824e', '#596739', '#62663e', '#978155', '#6d6641'].map(hex),
  G2 = ['#7d7b45', '#8c7742', '#a5925c', '#6a6e41', '#545e37', '#a48b5d', '#66583d'].map(hex),
  GH = [0.72, 0.5, 0.8, 0.55, 0.9, 0.3, 0.42],
  RT = ['#89847a', '#847d72', '#94897a', '#7d7d7a', '#747161', '#b08a69', '#736e69'].map(hex);
for (let j = 0; j < M; j++)
  for (let i = 0; i < M; i++) {
    const x = (i + 0.5) * S - H2,
      z = (j + 0.5) * S - H2,
      q = j * M + i,
      h = field.at(x, z),
      sl = slopeAt(x, z);
    const b = W.biomeWeights(x, z, bw);
    const a = new Float32Array(8);
    const over = (k: number, w: number) => {
      w = Math.max(0, Math.min(1, w));
      for (let n = 0; n < 8; n++) a[n] *= 1 - w;
      a[k] += w;
    };
    const pa = fbm(noise.patch, x * 0.03, z * 0.03, 3) * 0.5 + 0.5,
      pb = fbm(noise.detail, x * 0.05 + 30, z * 0.05, 3) * 0.5 + 0.5,
      pc = fbm(noise.patch, x * 0.11 + 9, z * 0.11 - 4, 2) * 0.5 + 0.5,
      d = Math.min(1e3, roadD[Math.min(N - 1, Math.round(z + H2)) * N + Math.min(N - 1, Math.round(x + H2))]);
    over(LIT, b[1] * smooth(0.3, 0.52, pa) * 0.95);
    over(NEED, b[3] * smooth(0.3, 0.55, pa) * 0.92);
    over(SAND, smooth(0.5, 0.8, b[5]) * smooth(0.62, 0.42, pa));
    over(SOIL, b[4] * smooth(1.3, 0.35, h) * 0.95);
    over(SOIL, b[0] * smooth(0.8, 0.9, pc) * 0.35 + b[2] * smooth(0.72, 0.86, pc) * 0.5);
    const shore = h > -8 && !W.dry(x, z) ? 1 : 0;
    over(SAND, smooth(1.7 + pb * 0.9, 0.7 + pb * 0.4, h) * (1 - b[4] * 0.9) * 0.9 * shore);
    if (h < 0.4) over(SOIL, smooth(0.4, -0.6, h) * 0.7 * shore);
    const k = wild(x, z),
      deep = smooth(-6, 26, k),
      // crests are bare, hollows hold the soil
      curl = (field.at(x + 7, z) + field.at(x - 7, z) + field.at(x, z + 7) + field.at(x, z - 7)) / 4 - h,
      from =
        lerp(lerp(0.76, 0.54, b[5]), 0.72, deep) +
        (pb - 0.5) * 0.4 +
        (pc - 0.5) * 0.25 * deep +
        Math.max(-0.2, Math.min(0.25, curl * 0.09)) * deep;
    // what was heaped up is earth, however steep
    const heaped = bermAt(x - bunker.x, z - bunker.z) > 0;
    if (!heaped) over(ROCK, smooth(from, from + 0.3, sl));
    const pk = Math.hypot(x - W.PEAK.x, z - W.PEAK.z);
    over(ROCK, smooth(120, 60, pk) * smooth(72, 100, h + (pb - 0.5) * 34) * 0.7);
    // old snow in the hollows round the listening post
    over(
      SNOW,
      smooth(110, 50, pk) * smooth(84, 112, h) * smooth(0.5, 0.64, pa + Math.max(-0.1, Math.min(0.12, curl * 0.05))) * smooth(1.1, 0.7, sl),
    );
    over(PATH, smooth(3.1, 1.5, d + (pb - 0.5) * 1.6 + (pc - 0.5) * 1.2));
    for (let n = 0; n < 8; n++) wt[n][q] = a[n];
  }
for (const g of GROUND) {
  const b = patchBox(g),
    k = { path: PATH, cobble: COB, soil: SOIL, sand: SAND, litter: LIT, grass: -1, wheat: SOIL }[g.g];
  eachCell(b, (g.soft ?? 1) * 2 + 1, M, S, 0.5, (i, j) => {
    const x = (i + 0.5) * S - H2,
      z = (j + 0.5) * S - H2,
      q = j * M + i,
      full = patchAt(g, b, x, z, fbm(noise.detail, x * 0.16, z * 0.16, 2)) * (g.g === 'path' ? 0.92 : 1),
      n2 = g.green ? fbm(noise.patch, x * 0.075 + 40, z * 0.075, 3) * 0.5 + 0.5 : 1,
      road = g.green ? smooth(4.5, 9, roadD[Math.min(N - 1, Math.round(z + H2)) * N + Math.min(N - 1, Math.round(x + H2))]) : 0,
      // earth does not hold on a rock face
      w =
        full * (1 - 0.9 * road * smooth((g.green ?? 0) + 0.07, (g.green ?? 0) - 0.07, n2)) * smooth(1.1, 0.7, full > 0 ? slopeAt(x, z) : 0);
    if (w <= 0) return;
    for (let n = 0; n < 8; n++) wt[n][q] *= 1 - w;
    if (k >= 0) wt[k][q] += w;
  });
}
// trodden earth round the houses
for (const r of rects)
  if (r.big && !/wall|steps|roundtable|fountain|pave|temple|clocktower|statue|well|hq/.test(r.p))
    eachCell(r, 1.5, M, S, 0.5, (i, j, d) => {
      const q = j * M + i,
        k = (1 - smooth(-0.6, 1.3, d)) * 0.75;
      if (wt[COB][q] > 0.4) return;
      for (let n = 0; n < 8; n++) wt[n][q] *= 1 - k;
      wt[PATH][q] += k;
    });
const tint = [new Uint8Array(T * T * 4), new Uint8Array(T * T * 4), new Uint8Array(T * T * 4)];
for (let j = 0; j < T; j++)
  for (let i = 0; i < T; i++) {
    const x = (i + 0.5) * 4 - H2,
      z = (j + 0.5) * 4 - H2,
      q = (j * T + i) * 4,
      b = W.biomeWeights(x, z, bw),
      v = fbm(noise.patch, x * 0.018 + 70, z * 0.018, 3),
      v2 = fbm(noise.warp, x * 0.012, z * 0.012 + 20, 2);
    const g = [0, 0, 0],
      r = [0, 0, 0];
    let gh = 0;
    const mix = smooth(-0.35, 0.45, v + v2 * 0.5);
    for (let k = 0; k < 7; k++) {
      for (let c = 0; c < 3; c++) {
        g[c] += lerp(GT[k][c], G2[k][c], mix) * b[k];
        r[c] += RT[k][c] * b[k];
      }
      gh += GH[k] * b[k];
    }
    // mown lawns round the big house
    const lawn = Math.max(
      smooth(54, 44, Math.hypot(x - P.ardlair.x, z - P.ardlair.z)),
      smooth(18, 12, Math.hypot(x - P.intake.x, z - P.intake.z)),
    );
    g.forEach((_, c) => (g[c] = lerp(g[c], [112, 126, 66][c], lawn)));
    gh = lerp(gh, 0.05, lawn);
    const des = smooth(0.25, 0.7, b[5]);
    const sand = [lerp(212, 198, des), lerp(194, 158, des), lerp(160, 116, des)];
    const put = (t: Uint8Array, c: number[], al: number) => {
      for (let k = 0; k < 3; k++) t[q + k] = Math.max(0, Math.min(255, Math.round(c[k] * (1 + v * 0.05))));
      t[q + 3] = Math.round(Math.max(0, Math.min(1, al)) * 255);
    };
    put(tint[0], g, gh * (0.55 + 0.45 * smooth(-0.5, 0.5, v2 + v * 0.6)));
    // how wet the soil lies
    put(tint[1], sand, b[4]);
    put(tint[2], r, 1);
  }
log('ground and tints');

// ---------------------------------------------------------------- 6. plants
interface Plant {
  t: number;
  x: number;
  z: number;
  ry: number;
  s: number;
  v: number;
}
const plants: Plant[] = [];
const rnd = W.mulberry(20260);
const grid = new Map<number, Plant[]>();
const key = (x: number, z: number) => Math.floor((x + 512) / 8) * 1000 + Math.floor((z + 512) / 8);
const size = SIZES as Record<string, { h: number; r: number; crown: number }>;
const rad = (p: Plant) => {
  const n = NATURE_IDS[p.t],
    k = NATURE[n].kind;
  return (k === 'tree' ? Math.max(1.5, size[n].crown * 0.55) : k === 'bush' ? 1.0 : k === 'rock' ? size[n].crown * 0.9 : 0.3) * p.s;
};
const free = (p: Plant, pad = 1) => {
  const r = rad(p);
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++)
      for (const o of grid.get(key(p.x + a * 8, p.z + b * 8)) ?? [])
        if (Math.hypot(o.x - p.x, o.z - p.z) < (r + rad(o)) * pad) return false;
  return true;
};
const cellRects = new Map<number, Rect[]>();
for (const r of rects) {
  const R = Math.hypot(Math.max(-r.x0, r.x1), Math.max(-r.z0, r.z1)) + 6;
  for (let a = Math.floor((r.x - R + 512) / 8); a <= Math.floor((r.x + R + 512) / 8); a++)
    for (let b = Math.floor((r.z - R + 512) / 8); b <= Math.floor((r.z + R + 512) / 8); b++) {
      const k = a * 1000 + b;
      cellRects.set(k, [...(cellRects.get(k) ?? []), r]);
    }
}
const clearOf = (x: number, z: number, m: number) => {
  for (const r of cellRects.get(key(x, z)) ?? []) if (rectDist(r, x, z) < m) return false;
  return true;
};
const wAt = (k: number, x: number, z: number) =>
  wt[k][Math.max(0, Math.min(M - 1, Math.floor((z + H2) / S))) * M + Math.max(0, Math.min(M - 1, Math.floor((x + H2) / S)))];
const roadAt = (x: number, z: number) =>
  roadD[Math.max(0, Math.min(N - 1, Math.round(z + H2))) * N + Math.max(0, Math.min(N - 1, Math.round(x + H2)))];
/** Nothing with roots grows out of a yard. A boulder keeps clear of walls and roads, and never lies across a crest. */
const rests = (name: string, x: number, z: number, s: number) => {
  if (isBare(x, z)) return false;
  // what grows knee-high has been driven down where a road is in use
  if (NATURE[name].kind !== 'rock') return wAt(PATH, x, z) < 0.5 || (roadAt(x, z) < 4 && /^(weeds|tuft|stone)/.test(name));
  const r = size[name].crown * s * 0.85;
  if (!clearOf(x, z, r) || roadAt(x, z) < r + 1.5) return false;
  for (let a = 0; a < 4 && r > 0.7; a++) {
    const c = Math.cos((a * Math.PI) / 4) * r,
      d = Math.sin((a * Math.PI) / 4) * r;
    if ((field.at(x + c, z + d) + field.at(x - c, z - d)) / 2 < field.at(x, z) - 0.2 * r) return false;
  }
  return true;
};
const add = (name: string, x: number, z: number, s: number, pad = 1, near = 1.2) => {
  const t = NATURE_IDS.indexOf(name);
  if (t < 0) throw new Error(`no plant ${name}`);
  const p: Plant = { t, x, z, ry: rnd(), s, v: rnd() };
  if (!clearOf(x, z, near) || !free(p, pad) || !rests(name, x, z, s)) return false;
  plants.push(p);
  const k = key(x, z);
  (grid.get(k) ?? grid.set(k, []).get(k)!).push(p);
  return true;
};
const pick = <V>(a: V[]) => a[Math.floor(rnd() * a.length)];
const openAir = (x: number, z: number, r: number) => {
  for (const c of W.CAMPS) if (Math.hypot(x - c.x, z - c.z) < 11 + r) return false;
  for (const c of W.RELAYS) if (Math.hypot(x - c.x, z - c.z) < 5 + r) return false;
  if (inStrip(x, z) < 9 + r || (Math.abs(x - W.DAM.x) < 14 + r && Math.abs(z - W.DAM.z) < 52)) return false;
  if (x < -262 && Math.abs(z - W.TUNNEL.z) < 8 + r) return false;
  const f = Math.hypot(x - W.FALLS.x, z - W.FALLS.z);
  if (f < 15 + r || W.along(x, z, W.FALLS.above).d < 4 + r || W.along(x, z, W.FALLS.below).d < 3 + r) return false;
  return true;
};
const bio = (b: Float32Array) => {
  let m = 0;
  for (let k = 1; k < 7; k++) if (b[k] > b[m]) m = k;
  return W.BIOMES[m];
};
/** 1 in the open country, little inside places */
const poiCore = (x: number, z: number) => {
  let v = 1;
  for (const p of W.POIS) if (p.r > 16) v = Math.min(v, 0.16 + 0.84 * smooth(p.r * 0.72, p.r + 12, Math.hypot(x - p.x, z - p.z)));
  return v;
};
const fields = GROUND.filter((g) => g.g === 'wheat' || g.g === 'soil').map((g) => [g, patchBox(g)] as const);
const inField = (x: number, z: number) => fields.some(([, b]) => rectDist(b, x, z) < 1);
// wheat, in rows
for (const [g, b] of fields)
  if (g.g === 'wheat')
    for (let u = b.x0 + 1.5; u < b.x1 - 1; u += 2.7)
      for (let v = b.z0 + 1.5; v < b.z1 - 1; v += 2.7) {
        const x = g.x + b.c * u + b.s * v,
          z = g.z - b.s * u + b.c * v;
        if (roadAt(x, z) < 4 || !clearOf(x, z, 1)) continue;
        plants.push({
          t: NATURE_IDS.indexOf('wheat'),
          x,
          z,
          ry: ((g.ry ?? 0) / 360 + (rnd() < 0.5 ? 0 : 0.5) + 1) % 1,
          s: 0.96 + rnd() * 0.1,
          v: rnd(),
        });
      }
const wheat = plants.length;
const OAK = ['oak1', 'oak2', 'oak3', 'oak4', 'oak5'],
  BEECH = ['beech1', 'beech2', 'beech3'],
  PINE = ['pine1', 'pine2', 'pine4', 'pine1', 'pine3'];
for (let gz = -500; gz < 500; gz += 4.8)
  for (let gx = -500; gx < 500; gx += 4.8) {
    // trees; behind the first slopes only as many as are seen from below
    const back = W.rim(gx, gz);
    if (back < -74 || (back < -24 && rnd() < 0.45)) continue;
    const x = gx + rnd() * 4.8,
      z = gz + rnd() * 4.8,
      h = field.at(x, z),
      r = rnd();
    if (
      h < 1.5 ||
      roadAt(x, z) < 4.4 ||
      slopeAt(x, z) > (W.biomeWeights(x, z, bw)[3] > 0.5 ? 1.05 : 0.8) ||
      !openAir(x, z, 0) ||
      inField(x, z)
    )
      continue;
    const b = bio(W.biomeWeights(x, z, bw)),
      clump = smooth(0.45, 0.72, fbm(noise.patch, x * 0.016 + 5, z * 0.016 - 3, 3) * 0.5 + 0.5),
      core = poiCore(x, z);
    if (wAt(COB, x, z) > 0.2 || (wAt(SOIL, x, z) > 0.6 && b !== 'mire')) continue;
    const hi = smooth(76, 44, h);
    if (b === 'meadow') {
      if (r < (0.018 + 0.3 * clump) * core) add(rnd() < 0.08 ? 'beech3' : pick(OAK), x, z, 0.72 + rnd() * 0.42, 0.85, 4);
    } else if (b === 'beech') {
      if (r < (0.14 + 0.44 * clump) * core)
        add(rnd() < 0.14 ? pick(OAK) : rnd() < 0.24 ? 'beech4' : pick(BEECH), x, z, 0.72 + rnd() * 0.42, 0.72, 4.4);
    } else if (b === 'dry') {
      if (r < (0.022 + 0.24 * clump) * core) add(rnd() < 0.2 ? 'pine5' : pick(OAK), x, z, 0.62 + rnd() * 0.42, 0.9, 3.6);
    } else if (b === 'pine') {
      if (r < (0.34 + 0.6 * clump) * core * hi) add(rnd() < 0.16 ? 'pine5' : pick(PINE), x, z, 0.7 + rnd() * 0.5, 0.74, 3.4);
    } else if (b === 'mire') {
      if (r < 0.085 * core) add(pick(['dead1', 'dead2', 'dead3', 'dead1', 'oak5']), x, z, 0.7 + rnd() * 0.5, 0.95, 3);
    } else if (b === 'quarry') {
      if (r < 0.03 * core) add(pick(['pine5', 'pine5', 'dead3']), x, z, 0.5 + rnd() * 0.45, 1, 3);
    } else if (r < (0.012 + 0.06 * clump) * core * hi) add(pick(['pine5', 'dead1', 'pine5', 'dead3']), x, z, 0.55 + rnd() * 0.4, 1, 3.4);
  }
const trees = plants.length;
for (let gz = -440; gz < 440; gz += 6.5)
  for (let gx = -440; gx < 440; gx += 6.5) {
    if (W.rim(gx, gz) < -36) continue;
    // boulders and bushes
    const x = gx + rnd() * 6.5,
      z = gz + rnd() * 6.5,
      h = field.at(x, z),
      r = rnd(),
      sl = slopeAt(x, z);
    if (h < -0.8 || roadAt(x, z) < 4 || !openAir(x, z, -2) || wAt(COB, x, z) > 0.2 || inField(x, z)) continue;
    const b = bio(W.biomeWeights(x, z, bw)),
      core = poiCore(x, z),
      rk = wAt(ROCK, x, z);
    const pr =
      { quarry: 0.07, moor: 0.055, pine: 0.05, mire: 0.012, meadow: 0.012, beech: 0.022, dry: 0.018 }[b] + (h < 2.4 ? 0.05 : 0) + rk * 0.07;
    if (r < pr * core && sl < 1.15) {
      const big = rnd() < (b === 'quarry' || b === 'moor' || b === 'pine' ? 0.2 : 0.06);
      add(
        big ? pick(['crag1', 'crag2']) : pick(['rock1', 'rock2', 'rock3']),
        x,
        z,
        big ? 0.7 + rnd() * 0.8 : 0.4 + rnd() * rnd() * 1.5,
        0.8,
        big ? 3.4 : 2.2,
      );
      continue;
    }
    if (h < 1.6 || sl > 0.75) continue;
    const pb = { meadow: 0.1, beech: 0.1, dry: 0.2, pine: 0.05, mire: 0.12, quarry: 0.09, moor: 0.24 }[b];
    if (rnd() < pb * (0.35 + core * 0.65)) {
      const n = 1 + Math.floor(rnd() * 2.6),
        what = b === 'moor' || b === 'quarry' || b === 'dry' ? ['gorse', 'gorse', 'gorse', 'bush1'] : ['bush1', 'bush2'];
      for (let k = 0; k < n; k++) add(pick(what), x + (rnd() - 0.5) * 3.6, z + (rnd() - 0.5) * 3.6, 0.6 + rnd() * 0.7, 0.62, 1.6);
    }
  }
const mid = plants.length;
for (let gz = -400; gz < 400; gz += 5.2)
  for (let gx = -400; gx < 400; gx += 5.2) {
    // what grows below the knee
    const x = gx + rnd() * 5.2,
      z = gz + rnd() * 5.2,
      h = field.at(x, z),
      sl = slopeAt(x, z),
      rd = roadAt(x, z);
    if (wAt(COB, x, z) > 0.1 || inField(x, z)) continue;
    const b = bio(W.biomeWeights(x, z, bw)),
      r = rnd(),
      some = (names: string[], n: number, s0: number, s1: number, spread = 2.4, near = 0.6) => {
        for (let k = 0; k < n; k++)
          add(pick(names), x + (rnd() - 0.5) * spread, z + (rnd() - 0.5) * spread, s0 + rnd() * (s1 - s0), 0.4, near);
      },
      few = (n: number) => 1 + Math.floor(rnd() * n);
    // the edge of still water
    if (h > -0.55 && h < 0.45 && r < (b === 'mire' ? 0.75 : 0.34) && openAir(x, z, -3)) {
      some(['reeds', 'reeds', 'reeds', 'horsetail'], 2 + few(4), 0.7, 1.15, 2.8, 1);
      continue;
    }
    if (h < 0.5 || sl > 0.8) continue;
    if (wAt(SNOW, x, z) > 0.28) {
      if (r < 0.12) some(['stone1', 'straw'], 1, 0.6, 1);
      continue;
    }
    if (rd < 3.2) {
      if (rd > 1.6 && r < 0.14) some(['stone1', 'stone2'], 1, 0.4, 1);
      else if (rd > 2.2 && r < 0.3) some(['weeds', 'tuft'], 1, 0.6, 1);
      continue;
    }
    if (rd < 5 && r < 0.42 && b !== 'quarry' && b !== 'pine') {
      some(b === 'moor' ? ['straw', 'horsetail'] : ['chervil', 'yarrow', 'tuft', 'horsetail'], few(3), 0.7, 1.15);
      continue;
    }
    const fl = smooth(0.48, 0.7, fbm(noise.warp, x * 0.02 + 80, z * 0.02, 2) * 0.5 + 0.5);
    if (b === 'meadow') {
      if (r < 0.1 + 0.5 * fl)
        some(
          fl > 0.3 ? [pick(['poppy', 'daisy', 'buttercup', 'cornflower']), 'daisy', 'weeds'] : ['tuft', 'weeds', 'yarrow'],
          few(4),
          0.7,
          1.15,
        );
    } else if (b === 'beech') {
      if (r < 0.34) some(['fern', 'fern', 'fern', 'weeds', 'stone2'], few(3), 0.7, 1.3);
    } else if (b === 'dry') {
      if (r < 0.5) some(['straw', 'straw', 'yarrow', 'tuft', fl > 0.4 ? 'poppy' : 'straw'], few(3), 0.7, 1.2);
    } else if (b === 'pine') {
      if (r < 0.34) some(['fern', 'fern', 'stone1', 'horsetail'], few(3), 0.6, 1.2);
    } else if (b === 'mire') {
      if (r < 0.6) some(['horsetail', 'reeds', 'tuft', 'fern'], few(4), 0.7, 1.15);
    } else if (b === 'quarry') {
      if (r < 0.2) some(['straw', 'stone1', 'stone2', 'weeds'], few(3), 0.6, 1.2);
    } else if (r < 0.42) some(['straw', 'tuft', 'fern', 'stone1'], few(3), 0.6, 1.1);
  }
log(`plants: ${wheat} wheat, ${trees - wheat} trees, ${mid - trees} rocks and bushes, ${plants.length - mid} small`);

// ---------------------------------------------------------------- 7. ambient occlusion
const A = new Float32Array(1024 * 1024).fill(1);
const blob = (x: number, z: number, r: number, k: number) => {
  for (let j = Math.max(0, Math.floor(z - r + H2)); j <= Math.min(1023, Math.ceil(z + r + H2)); j++)
    for (let i = Math.max(0, Math.floor(x - r + H2)); i <= Math.min(1023, Math.ceil(x + r + H2)); i++) {
      const d = Math.hypot(i + 0.5 - H2 - x, j + 0.5 - H2 - z) / r;
      if (d < 1) A[j * 1024 + i] *= 1 - k * (1 - d * d) ** 2;
    }
};
for (const p of plants) {
  const n = NATURE_IDS[p.t],
    k = NATURE[n].kind;
  if (k === 'tree') {
    blob(p.x, p.z, (n.startsWith('dead') ? 1.6 : size[n].crown * 1.15) * p.s, n.startsWith('dead') ? 0.25 : 0.42);
    blob(p.x, p.z, 1.3 * p.s, 0.35);
  } else if (k === 'bush') blob(p.x, p.z, 1.8 * p.s, 0.45);
  else if (k === 'rock') blob(p.x, p.z, size[n].crown * 1.5 * p.s, 0.5);
}
for (const r of rects) {
  if (/^(bridge|pave|track)$/.test(r.p)) continue;
  const w = r.big ? 2.8 : 0.9;
  eachCell(r, w, 1024, 1, 0.5, (i, j, d) => {
    A[j * 1024 + i] *= 1 - (r.big ? 0.52 : 0.36) * (1 - smooth(-0.6, w, d));
  });
}
{
  const wide = new Float32Array(256 * 256);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) wide[j * 256 + i] = field.at(i * 4 + 2 - H2, j * 4 + 2 - H2);
  let a = wide;
  for (let it = 0; it < 6; it++) {
    const b = new Float32Array(a.length);
    for (let j = 0; j < 256; j++)
      for (let i = 0; i < 256; i++) {
        const g = (u: number, v: number) => a[Math.max(0, Math.min(255, v)) * 256 + Math.max(0, Math.min(255, u))];
        b[j * 256 + i] = (g(i, j) * 2 + g(i - 1, j) + g(i + 1, j) + g(i, j - 1) + g(i, j + 1)) / 6;
      }
    a = b;
  }
  const wf = new Heightfield(a, 256, 128);
  for (let j = 0; j < 1024; j++)
    for (let i = 0; i < 1024; i++) {
      const x = i + 0.5 - H2,
        z = j + 0.5 - H2,
        d = wf.at((x - 2) / 4, (z - 2) / 4) - field.at(x, z);
      A[j * 1024 + i] *= Math.max(0.55, Math.min(1.12, 1 - d * 0.075));
    }
}
log('ambient occlusion');

// ---------------------------------------------------------------- 8. walk grid
const phys = new Physics(field);
const shapes = new Map<number, Shape | null>();
const statics: { geo: THREE.BufferGeometry; m: THREE.Matrix4; owner: number }[] = [],
  nets: typeof statics = [];
LAYOUT.forEach((l, i) => {
  const e = pack.entries.get(l.p)!,
    m = placeMatrix(l, (x, z) => field.at(x, z));
  if (PROPS[l.p]) shapes.set(i, addPropShape(phys, l.p, e, m, i));
  else {
    if (e.col) statics.push({ geo: e.col, m, owner: i });
    if (e.net) nets.push({ geo: e.net, m, owner: i });
  }
});
atOnce(phys.setStatic(statics, nets));
for (const p of plants) {
  const n = NATURE[NATURE_IDS[p.t]];
  if (n.r && n.kind !== 'bush') phys.addCylinder(p.x, field.at(p.x, p.z) - 0.5, p.z, n.r * p.s, n.h * p.s + 0.5, n.mat, null);
}
const G = 400,
  nav = new Uint8Array(G * G);
const body = newBody(0.5, 1.7),
  stand = new Float32Array(G * G),
  // where in the cell there is room for somebody
  roomX = new Float32Array(G * G),
  roomZ = new Float32Array(G * G);
let open_ = 0;
for (let j = 0; j < G; j++)
  for (let i = 0; i < G; i++) {
    const x = (i + 0.5) * 2 - 400,
      z = (j + 0.5) * 2 - 400,
      h = field.at(x, z);
    // nobody has business in the mountains
    if (wild(x, z) > 5) continue;
    if (h < -0.85 || slopeAt(x, z) > 0.86) {
      // decks above water: bridges, the quay, jetties
      const y = phys.floor(x, 9, z, 0.5, 12);
      if (y < 0.3 || y > 9) continue;
      body.pos.set(x, y + 0.02, z);
      body.vel.set(0, 0, 0);
      body.grounded = true;
      if (phys.resolve(body, false) && Math.hypot(body.pos.x - x, body.pos.z - z) > 0.4) continue;
      nav[j * G + i] = 12;
      stand[j * G + i] = y;
      roomX[j * G + i] = body.pos.x;
      roomZ[j * G + i] = body.pos.z;
      open_++;
      continue;
    }
    const fl = phys.floor(x, h, z, 0.8, 0.5);
    if (Math.abs(fl - h) > 0.7) continue;
    body.pos.set(x, fl + 0.02, z);
    body.vel.set(0, 0, 0);
    body.grounded = true;
    const ox = x;
    if (phys.resolve(body, false) && Math.hypot(body.pos.x - ox, body.pos.z - z) > 0.55) continue;
    const rd = roadAt(x, z);
    stand[j * G + i] = fl;
    roomX[j * G + i] = body.pos.x;
    roomZ[j * G + i] = body.pos.z;
    nav[j * G + i] = Math.min(254, 14 + (rd < 3 ? -4 : 0) + (h < -0.1 ? 26 : 0) + Math.round(slopeAt(x, z) * 14));
    open_++;
  }
for (let j = 1; j < G - 1; j++)
  for (let i = 1; i < G - 1; i++) {
    const q = j * G + i;
    if (nav[q] && (!nav[q - 1] || !nav[q + 1] || !nav[q - G] || !nav[q + G])) nav[q] = Math.min(254, nav[q] + 9);
  }
log(`walkable ${((open_ / G / G) * 100).toFixed(0)}%`);
// Walls are thinner than a cell: for each cell, one bit for each of four ways out of it that is shut (east, south, south-east, south-west)
const shut = new Uint8Array(G * G);
{
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    at = (i: number, j: number, up: number, out: THREE.Vector3) => out.set(roomX[j * G + i], stand[j * G + i] + up, roomZ[j * G + i]),
    x0 = (i: number) => (i + 0.5) * 2 - 400,
    walker = newBody(0.4, 1.7);
  /** Somebody walks from one point to another and slides along what is in the way. */
  const walk = (pts: THREE.Vector3[]) => {
    walker.pos.copy(pts[0]);
    walker.grounded = true;
    phys.resolve(walker, false);
    for (const p of pts.slice(1)) {
      let far = 1e9;
      for (let s = 0; s < 34; s++) {
        const dx = p.x - walker.pos.x,
          dz = p.z - walker.pos.z;
        far = Math.hypot(dx, dz);
        if (far < 0.3) break;
        const k = Math.min(0.16, far) / far;
        walker.pos.x += dx * k;
        walker.pos.z += dz * k;
        phys.resolve(walker, false);
        const y = phys.floor(walker.pos.x, walker.pos.y, walker.pos.z, 0.76, 1.3);
        if (Math.abs(y - walker.pos.y) > 0.8) return false;
        walker.pos.y = y;
      }
      // near enough, but perhaps on the other side of a fence
      if (far > 0.75 || !phys.clear(a.copy(walker.pos).setY(walker.pos.y + 0.8), b.copy(p).setY(walker.pos.y + 0.8), null, true))
        return false;
    }
    return true;
  };
  let n = 0;
  for (let j = 0; j < G - 1; j++)
    for (let i = 1; i < G - 1; i++) {
      const q = j * G + i;
      if (!nav[q]) continue;
      [
        [1, 0],
        [0, 1],
        [1, 1],
        [-1, 1],
      ].forEach(([u, w], k) => {
        const t = (j + w) * G + i + u;
        if (!nav[t]) return;
        // too steep to climb, whatever the middle of the cells says
        if (Math.abs(stand[q] - field.at(x0(i), x0(j))) < 0.4 && Math.abs(stand[t] - field.at(x0(i + u), x0(j + w))) < 0.4) {
          let top = 0;
          for (let s = 0; s < 6; s++) {
            const f = (k: number) => field.at(x0(i) + (u * 2 * k) / 6, x0(j) + (w * 2 * k) / 6);
            top = Math.max(top, Math.abs(f(s + 1) - f(s)) / ((Math.hypot(u, w) * 2) / 6));
          }
          if (top > 1.15) {
            shut[q] |= 1 << k;
            n++;
            return;
          }
        }
        const free = [0.55, 1.25].every((up) => phys.clear(at(i, j, up, a), at(i + u, j + w, up, b), null, true));
        if (free && Math.abs(stand[q] - stand[t]) < 1.6) return;
        const A = at(i, j, 0.02, new THREE.Vector3()),
          B = at(i + u, j + w, 0.02, new THREE.Vector3()),
          mid = (o: number) =>
            A.clone()
              .lerp(B, 0.5)
              .add(new THREE.Vector3(-w * o, 0, u * o));
        if (walk([A, B]) || walk([A, mid(0.7), B]) || walk([A, mid(-0.7), B])) return;
        shut[q] |= 1 << k;
        n++;
      });
    }
  log(`walls: ${n} ways shut`);
}
/** Can one get from cell q to its neighbour in direction k (0 east, 1 west, 2 south, 3 north)? */
const passes = (q: number, k: number) => !(k === 0 ? shut[q] & 1 : k === 1 ? shut[q - 1] & 1 : k === 2 ? shut[q] & 2 : shut[q - G] & 2);
{
  // everything important must be reachable from the start
  const seen = new Uint8Array(G * G),
    st = [Math.floor((P.anvil.z + 2 + 400) / 2) * G + Math.floor((P.anvil.x + 6 + 400) / 2)];
  if (!nav[st[0]]) throw new Error('the start is blocked');
  seen[st[0]] = 1;
  while (st.length) {
    const q = st.pop()!;
    [1, -1, G, -G].forEach((d, k) => {
      if (nav[q + d] && !seen[q + d] && passes(q, k)) {
        seen[q + d] = 1;
        st.push(q + d);
      }
    });
  }
  const reach = (x: number, z: number, r: number) => {
    for (let a = -r; a <= r; a++)
      for (let b = -r; b <= r; b++) if (seen[(Math.floor((z + 400) / 2) + a) * G + Math.floor((x + 400) / 2) + b]) return true;
    return false;
  };
  const bad = [
    ...W.POIS.map((p) => [p.name, p.x, p.z, 5] as const),
    ...W.CAMPS.map((p) => [p.id, p.x, p.z, 1] as const),
    ...W.RELAYS.map((p) => [p.id, p.x, p.z, 1] as const),
  ].filter(([, x, z, r]) => !reach(x, z, r));
  console.log('unreachable on foot:', bad.map((b) => b[0]).join(', ') || 'none');
  let lost = 0;
  for (let q = 0; q < nav.length; q++)
    if (nav[q] && !seen[q]) {
      nav[q] = 0;
      lost++;
    }
  log(`${lost} cells cannot be reached`);
}

// ---------------------------------------------------------------- 9. lamps: what each of them can see
const lampSec: { f: number[]; bits: number[] } = { f: [], bits: [] };
{
  const L = 840,
    base = new Float32Array(L * L).fill(NaN),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    dir = new THREE.Vector3(),
    col = new THREE.Color();
  let n = 0;
  LAYOUT.forEach((l, owner) => {
    const all = lampsOf(l.p);
    if (!all.length) return;
    const m = placeMatrix(l, (x, z) => field.at(x, z));
    for (const q of all) {
      a.copy(q.at).applyMatrix4(m);
      if (Math.max(Math.abs(a.x), Math.abs(a.z)) > 418) continue;
      const i0 = Math.floor(a.x - q.r + 420),
        j0 = Math.floor(a.z - q.r + 420),
        w = Math.ceil(q.r * 2) + 1,
        at = lampSec.bits.length;
      for (let k = 0; k < Math.ceil((w * w) / 8); k++) lampSec.bits.push(0);
      if (q.d) dir.copy(q.d).transformDirection(m);
      let any = 0;
      for (let j = 0; j < w; j++)
        for (let i = 0; i < w; i++) {
          const u = i + i0,
            v = j + j0;
          if (u < 0 || v < 0 || u >= L || v >= L) continue;
          const x = u + 0.5 - 420,
            z = v + 0.5 - 420,
            c = v * L + u;
          if (Math.hypot(x - a.x, z - a.z) > q.r) continue;
          if (Number.isNaN(base[c])) base[c] = phys.floor(x, field.at(x, z) + 0.4, z, 0.9, 1.2);
          b.set(x, base[c] + 0.9, z);
          if (q.d && dir.dot(new THREE.Vector3().subVectors(b, a).normalize()) < 0.42) continue;
          if (b.y > a.y + 1.5 || !phys.clear(b, a, shapes.get(owner))) continue;
          lampSec.bits[at + ((j * w + i) >> 3)] |= 1 << ((j * w + i) & 7);
          any++;
        }
      if (!any) {
        lampSec.bits.length = at;
        continue;
      }
      col.set(q.c);
      lampSec.f.push(a.x, a.y, a.z, q.p, q.r, col.r, col.g, col.b, q.in ? -1 - owner : owner);
      n++;
    }
  });
  log(`lamps: ${n}`);
}
const lampBytes = new Uint8Array(lampSec.f.length * 4 + lampSec.bits.length);
lampBytes.set(new Uint8Array(Float32Array.from(lampSec.f).buffer));
lampBytes.set(lampSec.bits, lampSec.f.length * 4);

// ---------------------------------------------------------------- 10. write
const q16 = new Uint16Array(N * N);
let mn = 1e9,
  mx = -1e9;
for (const h of H) {
  mn = Math.min(mn, h);
  mx = Math.max(mx, h);
}
mn = Math.floor(mn);
for (let q = 0; q < H.length; q++) q16[q] = Math.round((H[q] - mn) * 100);
const lo8 = new Uint8Array(N * N),
  hi8 = new Uint8Array(N * N);
for (let j = 0; j < N; j++)
  for (let i = 0; i < N; i++) {
    const q = j * N + i,
      l = i ? q16[q - 1] : 0,
      u = j ? q16[q - N] : 0,
      ul = i && j ? q16[q - N - 1] : 0,
      r = (q16[q] - (l + u - ul)) & 0xffff,
      z = (((r << 17) >> 16) ^ ((r << 16) >> 31)) & 0xffff;
    lo8[q] = z & 255;
    hi8[q] = z >> 8;
  }
const planes = new Uint8Array(M * M * 8);
wt.forEach((w, k) => {
  for (let q = 0; q < M * M; q++) planes[k * M * M + q] = Math.round(Math.max(0, Math.min(1, w[q])) * 31) * 8;
});
const ao = new Uint8Array(1024 * 1024);
let last = 0;
for (let q = 0; q < ao.length; q++) {
  const v = Math.max(0, Math.min(63, Math.round(A[q] * 50)));
  ao[q] = (v - last) & 255;
  last = v;
}
const tp = new Uint8Array(T * T * 12);
tint.forEach((t, k) => {
  for (let c = 0; c < 4; c++) {
    let l = 0;
    for (let q = 0; q < T * T; q++) {
      const v = t[q * 4 + c];
      tp[(k * 4 + c) * T * T + q] = (v - l) & 255;
      l = v;
    }
  }
});
const np = plants.length,
  pp = new Uint8Array(np * 8);
plants.forEach((p, i) => {
  const x = Math.round((p.x + 512) * 63),
    z = Math.round((p.z + 512) * 63);
  [p.t, x & 255, x >> 8, z & 255, z >> 8, Math.floor(p.ry * 255), Math.min(255, Math.round(p.s * 80)), Math.floor(p.v * 255)].forEach(
    (v, k) => (pp[k * np + i] = v),
  );
});
const bits = new Uint8Array(bare.length / 8);
bare.forEach((v, q) => (bits[q >> 3] |= v << (q & 7)));
const secs: Record<string, Uint8Array> = { lo8, hi8, weights: planes, ao, bare: bits, tint: tp, plants: pp, nav, shut, lamps: lampBytes };
const head = Buffer.from(
  JSON.stringify({
    min: mn,
    n: N,
    m: M,
    t: T,
    plants: np,
    g: G,
    lamps: lampSec.f.length / 9,
    chests: chestSpots(pack.spots).length,
    order: Object.entries(secs).map(([k, v]) => [k, v.length]),
  }),
);
const len = Buffer.alloc(4);
len.writeUInt32LE(head.length);
const raw = Buffer.concat([len, head, ...Object.values(secs).map((s) => Buffer.from(s.buffer, s.byteOffset, s.byteLength))]);
const gz = gzipSync(raw, { level: 9 });
writeFileSync(path.join(ROOT, 'public/assets/world/valley.bin'), gz);
log(`height ${mn}..${mx.toFixed(1)}  chests ${chestSpots(pack.spots).length}  valley.bin ${(gz.length / 1024).toFixed(0)} KB`);
console.log(
  ' ',
  Object.entries(secs)
    .map(([k, v]) => `${k} ${(gzipSync(v).length / 1024).toFixed(0)}`)
    .join(', '),
  'KB',
);

// ---------------------------------------------------------------- 11. the ranges beyond the map
{
  const h = mountains.h.slice(),
    tile = RN - 1,
    err = new Float32Array(RN * RN);
  for (let j = 0, q = 0; j < RN; j++)
    for (let i = 0; i < RN; i++, q++) {
      const x = i * CELL - HALF,
        z = j * CELL - HALF;
      if (Math.max(Math.abs(x), Math.abs(z)) <= H2) h[q] = field.at(x, z);
    }
  let top = 0;
  for (const v of h) top = Math.max(top, v);
  /** how far the mesh may miss the ground: more where nobody comes near */
  const allowed = (i: number, j: number) => {
    const x = Math.abs(i * CELL - HALF),
      z = Math.abs(j * CELL - HALF),
      d = Math.max(x, z);
    return d < H2 - CELL * 3 ? 1e6 : d < H2 + CELL * 1.5 ? 1e-6 : lerp(1.8, 11, smooth(0, 2300, d - H2));
  };
  const total = tile * tile * 2 - 2,
    parents = total - tile * tile;
  for (let t = total - 1; t >= 0; t--) {
    let id = t + 2,
      ax = 0,
      ay = 0,
      bx = 0,
      by = 0,
      cx = 0,
      cy = 0;
    if (id & 1) bx = by = cx = tile;
    else ax = ay = cy = tile;
    while ((id >>= 1) > 1) {
      const mx = (ax + bx) >> 1,
        my = (ay + by) >> 1;
      if (id & 1) {
        bx = ax;
        by = ay;
        ax = cx;
        ay = cy;
      } else {
        ax = bx;
        ay = by;
        bx = cx;
        by = cy;
      }
      cx = mx;
      cy = my;
    }
    const mx = (ax + bx) >> 1,
      my = (ay + by) >> 1,
      m = my * RN + mx;
    let e = Math.max(err[m], Math.abs((h[ay * RN + ax] + h[by * RN + bx]) / 2 - h[m] + 1e-3) / allowed(mx, my));
    if (t < parents) e = Math.max(e, err[((ay + cy) >> 1) * RN + ((ax + cx) >> 1)], err[((by + cy) >> 1) * RN + ((bx + cx) >> 1)]);
    err[m] = e;
  }
  const bits: number[] = [];
  let leaves = 0;
  const visit = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => {
    const mx = (ax + bx) >> 1,
      my = (ay + by) >> 1,
      split = Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && err[my * RN + mx] > 1;
    bits.push(split ? 1 : 0);
    if (!split) return void leaves++;
    visit(cx, cy, ax, ay, mx, my);
    visit(bx, by, cx, cy, mx, my);
  };
  visit(0, 0, tile, tile, tile, 0);
  visit(tile, tile, 0, 0, 0, tile);
  const flags = new Uint8Array(Math.ceil(bits.length / 8));
  bits.forEach((b, i) => (flags[i >> 3] |= b << (i & 7)));
  const q = new Int32Array(RN * RN),
    lo = new Uint8Array(RN * RN),
    hi = new Uint8Array(RN * RN);
  for (let j = 0, k = 0; j < RN; j++)
    for (let i = 0; i < RN; i++, k++) {
      const inside = Math.max(Math.abs(i * CELL - HALF), Math.abs(j * CELL - HALF)) < H2 - CELL,
        guess = (i ? q[k - 1] : 0) + (j ? q[k - RN] : 0) - (i && j ? q[k - RN - 1] : 0);
      // the game knows the ground inside the map better
      q[k] = inside ? guess : Math.round((h[k] + 64) * 5);
      const r = q[k] - guess,
        z = (r << 1) ^ (r >> 31);
      lo[k] = z & 255;
      hi[k] = z >> 8;
    }
  const hd = Buffer.from(JSON.stringify({ n: RN, cell: CELL, step: 0.2, base: -64, bits: bits.length, leaves })),
    l4 = Buffer.alloc(4);
  l4.writeUInt32LE(hd.length);
  const out = gzipSync(Buffer.concat([l4, hd, lo, hi, flags]), { level: 9 });
  writeFileSync(path.join(ROOT, 'public/assets/world/range.bin'), out);
  log(`ranges: highest ${top.toFixed(0)} m, ${leaves} triangles, range.bin ${(out.length / 1024).toFixed(0)} KB`);
}

const pi = process.argv.indexOf('--preview');
if (pi > 0) {
  const sharp = (await import('sharp')).default,
    R = 1024,
    px = new Uint8Array(R * R * 3);
  const LC = [[166, 140, 106], [150, 144, 134], null, null, [236, 240, 244], [98, 78, 56], [134, 96, 54], [112, 90, 62]] as (
    number[] | null
  )[];
  for (let j = 0; j < R; j++)
    for (let i = 0; i < R; i++) {
      const x = i + 0.5 - H2,
        z = j + 0.5 - H2,
        h = field.at(x, z),
        t = (Math.min(255, j >> 2) * T + Math.min(255, i >> 2)) * 4,
        q = (j >> 1) * M + (i >> 1);
      let c = [0, 0, 0],
        sum = 0;
      for (let k = 0; k < 8; k++) {
        const w = wt[k][q],
          col = LC[k] ?? [tint[k === 2 ? 1 : 2][t], tint[k === 2 ? 1 : 2][t + 1], tint[k === 2 ? 1 : 2][t + 2]];
        sum += w;
        for (let n = 0; n < 3; n++) c[n] += col[n] * w;
      }
      for (let n = 0; n < 3; n++) c[n] += tint[0][t + n] * Math.max(0, 1 - sum);
      const dx = field.at(x + 1, z) - field.at(x - 1, z),
        dz = field.at(x, z + 1) - field.at(x, z - 1);
      const nn = new THREE.Vector3(-dx, 2, -dz).normalize(),
        l = (0.45 + 0.75 * Math.max(0, nn.dot(new THREE.Vector3(-0.5, 0.75, -0.45).normalize()))) * A[j * 1024 + i];
      c = c.map((v) => v * l);
      if (h < 0) {
        const d = smooth(0, -7, h);
        c = [lerp(c[0], 44, 0.45 + d * 0.5), lerp(c[1], 78, 0.45 + d * 0.5), lerp(c[2], 92, 0.45 + d * 0.5)];
      }
      for (let n = 0; n < 3; n++) px[(j * R + i) * 3 + n] = Math.min(255, c[n]);
    }
  for (const p of plants) {
    const id = NATURE_IDS[p.t],
      n = NATURE[id];
    if (n.kind === 'plant' && id !== 'wheat') continue;
    const r = Math.max(1, id === 'wheat' ? 1.4 : n.kind === 'tree' ? size[id].crown * 0.75 * p.s : rad(p) * 0.7),
      cc =
        n.kind === 'rock'
          ? [128, 124, 116]
          : id === 'wheat'
            ? [196, 164, 92]
            : id.startsWith('beech')
              ? [150, 92, 38]
              : id.startsWith('pine')
                ? [42, 62, 38]
                : id.startsWith('dead')
                  ? [80, 72, 62]
                  : id === 'gorse'
                    ? [110, 104, 48]
                    : [74, 92, 42];
    for (let j = Math.floor(p.z - r); j <= p.z + r; j++)
      for (let i = Math.floor(p.x - r); i <= p.x + r; i++)
        if (Math.hypot(i - p.x, j - p.z) < r) {
          const q = (Math.min(R - 1, Math.max(0, j + H2)) * R + Math.min(R - 1, Math.max(0, i + H2))) * 3;
          px[q] = cc[0];
          px[q + 1] = cc[1];
          px[q + 2] = cc[2];
        }
  }
  for (const r of rects)
    eachCell(r, 0.3, R, 1, 0.5, (i, j) => {
      const q = (j * R + i) * 3,
        c = /pave|track|boardwalk/.test(r.p) ? [178, 172, 162] : r.big ? [150, 74, 52] : [112, 88, 62];
      c.forEach((v, n) => (px[q + n] = v));
    });
  await sharp(px, { raw: { width: R, height: R, channels: 3 } })
    .extract({ left: 90, top: 90, width: 844, height: 844 })
    .resize(1400)
    .png()
    .toFile(process.argv[pi + 1]);
}
