/**
 * The mountains round the glen. They rise slowly while rivers cut into them and their slopes slip to the angle that
 * rock and scree can hold (stream power law, solved the way Braun and Willett describe), so ridges, side glens and
 * gullies come out where water would have put them.
 *   node tools/world/range.ts preview.png    draws the result
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import * as W from '../../src/data/world.ts';

const { fbm, noise, smooth, lerp } = W;
/** corners per side, and metres between them */
export const RN = 1025,
  CELL = 6.4,
  HALF = ((RN - 1) * CELL) / 2;
const ROOT = path.join(import.meta.dirname, '../..');

export interface Range {
  h: Float32Array;
  /** ground that drains through each point, square metres */
  area: Float32Array;
}

/** metres to the foot of the mountains, also far outside: negative on the slopes */
const outside = (x: number, z: number) => {
  const H = W.TERRAIN / 2 - 2;
  if (Math.abs(x) < H && Math.abs(z) < H) return W.rim(x, z);
  const f = W.OUTLINE;
  let best = 1e9;
  for (let i = 0, j = f.length - 1; i < f.length; j = i++) {
    const [ax, az] = f[i],
      [bx, bz] = f[j],
      ex = bx - ax,
      ez = bz - az,
      t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez))),
      d = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (d < best) best = d;
  }
  return -best;
};
/** metres to the ground that stays as it is: the glen, the dam and the ravine below it */
export const kept = (x: number, z: number, c: number) => {
  const g = Math.min(...W.GORGE.slice(1).map((b, i) => W.segDist(x, z, [W.GORGE[i], b]).d)) - lerp(30, 16, smooth(350, 420, x)),
    dam = Math.max(Math.abs(x - 330) - 36, Math.abs(z - W.DAM.z) - W.DAM.half - 18);
  return Math.min(-c - 3, x > 340 ? g : 1e9, dam, Math.hypot(x - W.PEAK.x, z - W.PEAK.z) - 58);
};

/** Fills every hollow up to its lowest rim, a little tilted, so that water always finds a way out. */
function fill(n: number, cell: number, h: Float32Array, fixed: Uint8Array) {
  const N = n * n,
    done = new Uint8Array(N),
    heap = new Int32Array(N + 1),
    di = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1],
    tilt = cell * 0.0035;
  let m = 0;
  const push = (i: number) => {
      let a = m++;
      const v = h[i];
      while (a > 0) {
        const b = (a - 1) >> 1;
        if (h[heap[b]] <= v) break;
        heap[a] = heap[b];
        a = b;
      }
      heap[a] = i;
    },
    pop = () => {
      const top = heap[0],
        i = heap[--m],
        v = h[i];
      let a = 0;
      for (;;) {
        let b = a * 2 + 1;
        if (b >= m) break;
        if (b + 1 < m && h[heap[b + 1]] < h[heap[b]]) b++;
        if (h[heap[b]] >= v) break;
        heap[a] = heap[b];
        a = b;
      }
      heap[a] = i;
      return top;
    };
  for (let i = 0; i < N; i++)
    if (fixed[i]) {
      done[i] = 1;
      push(i);
    }
  while (m) {
    const i = pop(),
      k = i % n,
      j = (i - k) / n;
    for (let q = 0; q < 8; q++) {
      if ((k === 0 && (q === 1 || q === 5 || q === 7)) || (k === n - 1 && (q === 0 || q === 4 || q === 6))) continue;
      if ((j === 0 && (q === 3 || q === 6 || q === 7)) || (j === n - 1 && (q === 2 || q === 4 || q === 5))) continue;
      const o = i + di[q];
      if (done[o]) continue;
      done[o] = 1;
      if (h[o] < h[i] + tilt) h[o] = h[i] + tilt;
      push(o);
    }
  }
}

function evolve(n: number, cell: number, h: Float32Array, fixed: Uint8Array, ksn: Float32Array, hold: Float32Array, steps: number, dt: number, creep: number, seed: number) {
  const N = n * n,
    rec = new Int32Array(N),
    len = new Float32Array(N),
    first = new Int32Array(N + 1),
    donor = new Int32Array(N),
    order = new Int32Array(N),
    A = new Float32Array(N),
    di = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1],
    dl = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2],
    // water finds its way a little by chance, or everything would run in eight directions
    luck = new Float32Array(4096);
  const rnd = W.mulberry(seed);
  for (let i = 0; i < luck.length; i++) luck[i] = 0.72 + rnd() * 0.56;
  for (let s = 0; s < steps; s++) {
    if (n < 400 || s < 4 || s % 12 === 0) fill(n, cell, h, fixed);
    first.fill(0);
    for (let j = 0, i = 0; j < n; j++)
      for (let k = 0; k < n; k++, i++) {
        rec[i] = i;
        len[i] = 1;
        if (fixed[i]) continue;
        let best = 0;
        for (let q = 0; q < 8; q++) {
          if ((k === 0 && (q === 1 || q === 5 || q === 7)) || (k === n - 1 && (q === 0 || q === 4 || q === 6))) continue;
          if ((j === 0 && (q === 3 || q === 6 || q === 7)) || (j === n - 1 && (q === 2 || q === 4 || q === 5))) continue;
          const o = i + di[q],
            v = ((h[i] - h[o]) / dl[q]) * luck[(Math.imul(i, 2654435761) + q * 977 + (i >>> 7) * 131) & 4095];
          if (v > best) {
            best = v;
            rec[i] = o;
            len[i] = dl[q] * cell;
          }
        }
      }
    for (let i = 0; i < N; i++) if (rec[i] !== i) first[rec[i] + 1]++;
    for (let i = 0; i < N; i++) first[i + 1] += first[i];
    const put = first.slice(0, N);
    for (let i = 0; i < N; i++) if (rec[i] !== i) donor[put[rec[i]]++] = i;
    let m = 0;
    for (let r = 0; r < N; r++)
      if (rec[r] === r) {
        order[m] = r;
        let at = m++;
        while (at < m) {
          const i = order[at++];
          for (let d = first[i]; d < first[i + 1]; d++) order[m++] = donor[d];
        }
      }
    A.fill(cell * cell);
    for (let t = N - 1; t >= 0; t--) {
      const i = order[t];
      if (rec[i] !== i) A[rec[i]] += A[i];
    }
    for (let t = 0; t < N; t++) {
      const i = order[t];
      if (fixed[i]) continue;
      const up = h[i] + dt * ksn[i];
      if (rec[i] === i) {
        h[i] = up;
        continue;
      }
      const f = (dt * Math.pow(A[i], 0.6)) / len[i],
        base = h[rec[i]];
      h[i] = Math.min((up + f * base) / (1 + f), base + hold[i] * len[i]);
      if (h[i] < base) h[i] = base + 0.001;
    }
    if (creep > 0) {
      const c = h.slice();
      for (let j = 1; j < n - 1; j++)
        for (let k = 1, i = j * n + 1; k < n - 1; k++, i++) if (!fixed[i]) h[i] += creep * (c[i - 1] + c[i + 1] + c[i - n] + c[i + n] - 4 * c[i]);
    }
  }
  return A;
}

/** the same picture with twice as many corners */
const finer = (a: Float32Array, n: number) => {
  const m = n * 2 - 1,
    b = new Float32Array(m * m);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const x = i >> 1,
        z = j >> 1,
        u = i & 1,
        v = j & 1;
      b[j * m + i] = (a[z * n + x] + a[z * n + x + u] + a[(z + v) * n + x] + a[(z + v) * n + x + u]) / 4;
    }
  return b;
};

function build(): Range {
  let h: Float32Array | null = null,
    area = new Float32Array(0);
  const LEVEL = [
    { n: 129, steps: 160, dt: 0.1, creep: 0.004 },
    { n: 257, steps: 80, dt: 0.07, creep: 0.01 },
    { n: 513, steps: 44, dt: 0.04, creep: 0.03 },
    { n: 1025, steps: 26, dt: 0.02, creep: 0.09 },
  ];
  for (const { n, steps, dt, creep } of LEVEL) {
    const cell = (HALF * 2) / (n - 1),
      fixed = new Uint8Array(n * n),
      ksn = new Float32Array(n * n),
      hold = new Float32Array(n * n);
    const first = !h;
    h = h ? finer(h, h.length ** 0.5) : new Float32Array(n * n);
    for (let j = 0, q = 0; j < n; j++)
      for (let i = 0; i < n; i++, q++) {
        const x = i * cell - HALF,
          z = j * cell - HALF,
          c = outside(x, z),
          k = kept(x, z, c);
        if (k <= 0 && Math.abs(x) < 620) {
          fixed[q] = 1;
          h[q] = W.rawHeight(x, z);
          continue;
        }
        const far = Math.max(0, -c),
          big = fbm(noise.warp, x * 0.0009 + 4, z * 0.0009 - 7, 3) * 0.5 + 0.5,
          mid = fbm(noise.patch, x * 0.0031, z * 0.0031 + 9, 3) * 0.5 + 0.5,
          hard = fbm(noise.detail, x * 0.0062 + 2, z * 0.0062, 3) * 0.5 + 0.5,
          // the evening sun comes in through a pass in the west, the morning sun over a lower ridge
          dir = Math.atan2(z - 60, x),
          gap = (at: number, wide: number) => {
            const d = Math.abs(Math.atan2(Math.sin(dir - at), Math.cos(dir - at)));
            return smooth(wide, wide * 0.35, d);
          },
          open = 1 - 0.62 * gap(2.76, 0.42) * smooth(2400, 900, far) - 0.3 * gap(0.56, 0.3);
        ksn[q] = lerp(120, 215, smooth(0, 700, far)) * lerp(0.5, 1.45, smooth(0.25, 0.75, big * 0.65 + mid * 0.35)) * open;
        hold[q] = lerp(0.6, 0.98, smooth(0.3, 0.72, hard)) * lerp(1.2, 1, smooth(0, 90, far));
        // a slope toward the glen to begin with, so that everything drains there
        if (first) h[q] = 20 + far * 0.2 + fbm(noise.warp, x * 0.0021, z * 0.0021 + 60, 4) * Math.min(110, far * 0.24);
        else h[q] += (fbm(noise.detail, (x / cell) * 0.37, (z / cell) * 0.37, 2) * cell) / 14;
      }
    area = evolve(n, cell, h, fixed, ksn, hold, steps, dt, creep, 77 + n);
  }
  // beds of harder rock stand out as steps and crags
  for (let j = 0, q = 0; j < RN; j++)
    for (let i = 0; i < RN; i++, q++) {
      const x = i * CELL - HALF,
        z = j * CELL - HALF,
        k = kept(x, z, outside(x, z));
      if (k <= 0) continue;
      const v = h![q] / 31 + fbm(noise.warp, x * 0.0016, z * 0.0016 + 3, 3) * 1.9 + x * 0.0021 - z * 0.0012,
        f = v - Math.floor(v),
        step = smooth(0, 0.72, f) * (1 - smooth(0.8, 1, f)) - 0.45,
        much = smooth(0.42, 0.72, fbm(noise.patch, x * 0.0042 + 40, z * 0.0042, 2) * 0.5 + 0.5);
      h![q] += step * 3.4 * much * smooth(4, 60, k) + fbm(noise.detail, x * 0.031, z * 0.031, 3) * 1.6 * smooth(4, 40, k);
    }
  return { h: h!, area };
}

/** Smooth height between the corners. */
export function rangeAt(h: Float32Array, x: number, z: number) {
  const u = (x + HALF) / CELL,
    v = (z + HALF) / CELL,
    i = Math.floor(u),
    j = Math.floor(v),
    f = u - i,
    g = v - j,
    b = (t: number) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6],
    bx = b(f),
    bz = b(g);
  let s = 0;
  for (let a = 0; a < 4; a++) for (let c = 0; c < 4; c++) s += h[Math.max(0, Math.min(RN - 1, j - 1 + a)) * RN + Math.max(0, Math.min(RN - 1, i - 1 + c))] * bz[a] * bx[c];
  return s;
}

/** Made once for each state of the map's data, then read from the cache. */
export function range(): Range {
  const id = createHash('sha1')
      .update(readFileSync(path.join(ROOT, 'src/data/world.ts')))
      .update(readFileSync(import.meta.filename))
      .digest('hex')
      .slice(0, 12),
    dir = path.join(ROOT, 'node_modules/.cache/scenery'),
    file = path.join(dir, `range.${id}`);
  if (!existsSync(file)) {
    const r = build();
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, Buffer.concat([Buffer.from(r.h.buffer), Buffer.from(r.area.buffer)]));
  }
  const b = readFileSync(file),
    a = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  return { h: a.subarray(0, RN * RN), area: a.subarray(RN * RN) };
}

if (process.argv[1] === import.meta.filename) {
  const t = performance.now(),
    r = range();
  let top = 0;
  for (const v of r.h) top = Math.max(top, v);
  console.log(`${((performance.now() - t) / 1000).toFixed(1)}s, highest ${top.toFixed(0)} m`);
  const sharp = (await import('sharp')).default,
    px = new Uint8Array(RN * RN * 3);
  for (let j = 0; j < RN; j++)
    for (let i = 0; i < RN; i++) {
      const at = (a: number, b: number) => r.h[Math.max(0, Math.min(RN - 1, b)) * RN + Math.max(0, Math.min(RN - 1, a))],
        dx = (at(i + 1, j) - at(i - 1, j)) / (2 * CELL),
        dz = (at(i, j + 1) - at(i, j - 1)) / (2 * CELL),
        l = 1 / Math.hypot(dx, dz, 1),
        s = Math.max(0, (dx * 0.6 + dz * 0.5 + 0.62) * l),
        v = at(i, j),
        c = v > 330 && Math.hypot(dx, dz) < 1 ? [240, 243, 248] : Math.hypot(dx, dz) > 0.95 ? [140, 136, 130] : [104, 112, 72];
      for (let k = 0; k < 3; k++) px[(j * RN + i) * 3 + k] = Math.min(255, c[k] * (0.25 + s * 1.05));
    }
  await sharp(px, { raw: { width: RN, height: RN, channels: 3 } }).png().toFile(process.argv[2] ?? 'range.png');
}
