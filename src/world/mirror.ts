import * as THREE from 'three';
import SIZES from '../data/nature.json';
import type { Valley } from './valley';
import type { Physics } from './physics';
import type { Range } from './range';
import type { Item } from './scenery';

const N = 512, // two metres a cell
  AROUND = 5; // cells of 32 m
/** Ground colours by layer, the same as in terrain.ts; tints replace some of them. */
const FLAT = {
  path: [0.16, 0.135, 0.105],
  cobble: [0.225, 0.205, 0.18],
  snow: [0.74, 0.78, 0.84],
  soil: [0.1, 0.07, 0.044],
  litter: [0.2, 0.108, 0.046],
  needles: [0.15, 0.09, 0.05],
  shingle: [0.17, 0.15, 0.12],
} as const;
/** how tall a tree stands, and how wide */
const treeOf = (o: Item) => {
  const s = (SIZES as Record<string, { h: number; crown: number }>)[o.name];
  return s ? { h: s.h * o.s, crown: s.crown * o.s * 0.8 } : { h: o.size, crown: o.size * 0.3 };
};
const linear = new Float32Array(256).map((_, i) =>
  THREE.MathUtils.clamp(new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r, 0, 1),
);

/**
 * What water mirrors besides the sky. Drawing the valley a second time, upside down, would cost as much as the picture
 * itself; instead there is a plan of it with the height and colour of whatever is topmost, and a ray from the water
 * finds its way through that.
 */
export class Mirror {
  private constructor(
    /** colour, and height in a */ readonly plan: THREE.DataTexture,
    /** sine of the angle under which the skyline stands, by direction: mountains only, and with the hills around */
    readonly rim: THREE.DataTexture,
  ) {}
  static *make(valley: Valley, items: Item[], physics: Physics, range: Range) {
    const px = new Float32Array(N * N * 4),
      { m, t } = valley.head,
      [T0, T1, T2] = valley.tints,
      f = valley.field;
    // only what is near water has to be exact
    const C = 32,
      near = new Uint8Array(C * C);
    for (let j = 0; j < C; j++)
      for (let i = 0; i < C; i++) {
        let low = 1e9;
        for (let b = 0; b <= 4; b++) for (let a = 0; a <= 4; a++) low = Math.min(low, f.at(i * 32 - 512 + a * 8, j * 32 - 512 + b * 8));
        if (low > -0.3) continue;
        for (let b = -AROUND; b <= AROUND; b++)
          for (let a = -AROUND; a <= AROUND; a++) if (i + a >= 0 && j + b >= 0 && i + a < C && j + b < C) near[(j + b) * C + i + a] = 1;
      }
    const close = (x: number, z: number) =>
      near[Math.min(C - 1, Math.max(0, (z + 512) >> 5)) * C + Math.min(C - 1, Math.max(0, (x + 512) >> 5))];
    for (let j = 0, q = 0; j < N; j++) {
      yield;
      for (let i = 0; i < N; i++, q += 4) {
        const x = i * 2 - 511,
          z = j * 2 - 511,
          w = (Math.min(m - 1, Math.floor(((j + 0.5) * m) / N)) * m + Math.min(m - 1, Math.floor(((i + 0.5) * m) / N))) * 4,
          c = (Math.min(t - 1, Math.floor(((j + 0.5) * t) / N)) * t + Math.min(t - 1, Math.floor(((i + 0.5) * t) / N))) * 4,
          A = valley.weightsA,
          B = valley.weightsB,
          grass = Math.max(0, 255 - A[w] - A[w + 1] - A[w + 2] - A[w + 3] - B[w] - B[w + 1] - B[w + 2] - B[w + 3]);
        for (let k = 0; k < 3; k++)
          px[q + k] =
            (grass * linear[T0[c + k]] +
              A[w] * FLAT.path[k] +
              A[w + 1] * FLAT.cobble[k] +
              A[w + 2] * (f.at(x, z) < 3 ? FLAT.shingle[k] : linear[T1[c + k]] * 0.92) +
              A[w + 3] * linear[T2[c + k]] * 0.9 +
              B[w] * FLAT.snow[k] +
              B[w + 1] * FLAT.soil[k] +
              B[w + 2] * FLAT.litter[k] +
              B[w + 3] * FLAT.needles[k]) /
            255;
        px[q + 3] = f.at(x, z);
      }
    }
    const over = (x: number, z: number, r: number, set: (q: number, d: number) => void) => {
      const i0 = Math.max(0, Math.ceil((x - r + 511) / 2)),
        i1 = Math.min(N - 1, Math.floor((x + r + 511) / 2)),
        j0 = Math.max(0, Math.ceil((z - r + 511) / 2)),
        j1 = Math.min(N - 1, Math.floor((z + r + 511) / 2));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const d = Math.hypot(i * 2 - 511 - x, j * 2 - 511 - z);
          if (d <= r) set((j * N + i) * 4, d / r);
        }
    };
    for (const o of items) {
      if (!close(o.x, o.z)) continue;
      yield;
      if (o.kind === 'tree') {
        const { h, crown } = treeOf(o);
        over(o.x, o.z, Math.max(1.5, crown), (q, d) => {
          const top = o.y + h * (1 - 0.45 * d * d);
          if (top <= px[q + 3]) return;
          // leaves shade each other; a dead tree is bark
          px[q] = (o.look?.r ?? 0.12) * 0.7;
          px[q + 1] = (o.look?.g ?? 0.1) * 0.7;
          px[q + 2] = (o.look?.b ?? 0.08) * 0.7;
          px[q + 3] = top;
        });
      } else if (o.kind === 'rock' && o.size > 2.4) {
        over(o.x, o.z, o.size * 0.42, (q, d) => (px[q + 3] = Math.max(px[q + 3], o.y + o.size * 0.42 * (1 - 0.4 * d * d))));
      } else if (o.kind === 'building' && o.size > 4)
        over(o.x, o.z, o.size * 0.6, (q) => {
          const i = (q / 4) % N,
            j = Math.floor(q / 4 / N),
            top = physics.floor(i * 2 - 511, 160, j * 2 - 511, 0, 260);
          if (top < px[q + 3] + 0.8) return;
          px[q] = 0.24;
          px[q + 1] = 0.21;
          px[q + 2] = 0.165;
          px[q + 3] = top;
        });
    }
    // smaller plans with the highest of four each: where even those stay below the ray, it need not look closer
    const levels: { data: Uint16Array<ArrayBuffer>; width: number; height: number }[] = [];
    for (let a = px, n = N; ;) {
      yield;
      const half = new Uint16Array(a.length);
      for (let i = 0; i < a.length; i++) half[i] = THREE.DataUtils.toHalfFloat(a[i]);
      levels.push({ data: half, width: n, height: n });
      if (n === 1) break;
      const k = n >> 1,
        b = new Float32Array(k * k * 4);
      for (let j = 0, q = 0; j < k; j++)
        for (let i = 0; i < k; i++, q += 4) {
          const at = [
            (j * 2 * n + i * 2) * 4,
            (j * 2 * n + i * 2 + 1) * 4,
            ((j * 2 + 1) * n + i * 2) * 4,
            ((j * 2 + 1) * n + i * 2 + 1) * 4,
          ];
          const top = Math.max(a[at[0] + 3], a[at[1] + 3], a[at[2] + 3], a[at[3] + 3]);
          let sum = 0;
          for (const x of at) {
            const w = a[x + 3] === top ? 1 : 0.2;
            sum += w;
            for (let c = 0; c < 3; c++) b[q + c] += a[x + c] * w;
          }
          for (let c = 0; c < 3; c++) b[q + c] /= sum;
          b[q + 3] = top;
        }
      a = b;
      n = k;
    }
    const plan = new THREE.DataTexture(levels[0].data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
    plan.mipmaps = levels;
    plan.minFilter = THREE.LinearMipmapLinearFilter;
    plan.magFilter = THREE.LinearFilter;
    plan.needsUpdate = true;
    yield;

    // the loch lies at about 225, 40; seen from the falls or the river the skyline is much the same
    const R = 512,
      line = new Uint16Array(R * 4);
    for (let i = 0; i < R; i++) {
      const a = ((i + 0.5) / R - 0.5) * Math.PI * 2,
        cx = Math.cos(a),
        cz = Math.sin(a);
      let far = 0,
        all = 0;
      for (let d = 70; d < 2300; d += d < 400 ? 12 : 24) {
        const s = range.at(225 + cx * d, 40 + cz * d) / d;
        if (d > 420) far = Math.max(far, s);
        all = Math.max(all, s);
      }
      line[i * 4] = THREE.DataUtils.toHalfFloat(far / Math.hypot(1, far));
      line[i * 4 + 1] = THREE.DataUtils.toHalfFloat(all / Math.hypot(1, all));
    }
    const rim = new THREE.DataTexture(line, R, 1, THREE.RGBAFormat, THREE.HalfFloatType);
    rim.wrapS = THREE.RepeatWrapping;
    rim.minFilter = rim.magFilter = THREE.LinearFilter;
    rim.needsUpdate = true;
    return new Mirror(plan, rim);
  }
}
