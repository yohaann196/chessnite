import * as THREE from 'three';
import { atOnce } from '../core/turns';
import { farU } from './light';

/** The map covers the glen, one texel a metre: above, the light that arrives; below, where it comes from. */
const HALF = 420,
  N = HALF * 2,
  REACH = 28,
  F = 9;
/**
 * Light of street lamps, floodlights and lit doorways. Which places each lamp can see was worked out by tools/world/bake.ts;
 * here it is added up into one picture that every surface reads, however many lamps there are.
 */
export class Lamps {
  private px = new Uint8Array(N * N * 8);
  readonly map = new THREE.DataTexture(this.px, N, N * 2, THREE.RGBAFormat);
  /** x, y, z, strength, reach, r, g, b, owner in the layout (-1 - owner for lamps in rooms, which are never off) */
  private f: Float32Array;
  private bits: Uint8Array;
  /** where each lamp's bits start */
  private from: Uint32Array;
  readonly count: number;
  private off = new Set<number>();
  private constructor(raw: Uint8Array, n: number) {
    this.count = n;
    this.f = new Float32Array(raw.slice(0, n * F * 4).buffer);
    this.bits = raw.subarray(n * F * 4);
    this.from = new Uint32Array(n + 1);
    for (let i = 0; i < n; i++) {
      const w = Lamps.box(this.f, i).w;
      this.from[i + 1] = this.from[i] + Math.ceil((w * w) / 8);
    }
    this.map.minFilter = this.map.magFilter = THREE.LinearFilter;
    this.map.colorSpace = THREE.NoColorSpace;
    this.map.needsUpdate = true;
    farU.uLampMap.value = this.map;
  }
  static *make(raw: Uint8Array, n: number) {
    const l = new Lamps(raw, n);
    yield* l.paint(0, 0, N, N);
    return l;
  }
  /** first texel and width of the square a lamp can reach */
  static box(f: ArrayLike<number>, i: number) {
    const r = f[i * F + 4];
    return { i: Math.floor(f[i * F] - r + HALF), j: Math.floor(f[i * F + 2] - r + HALF), w: Math.ceil(r * 2) + 1 };
  }
  private *paint(i0: number, j0: number, w: number, h: number) {
    const f = this.f,
      sum = new Float32Array(w * h * 8),
      c = new THREE.Color();
    for (let k = 0; k < this.count; k++) {
      const o = f[k * F + 8],
        room = o < 0;
      if (this.off.has(room ? -1 - o : o)) continue;
      yield;
      const [x, y, z, p, r] = f.subarray(k * F, k * F + 5),
        b = Lamps.box(f, k);
      c.setRGB(f[k * F + 5], f[k * F + 6], f[k * F + 7]);
      for (let j = Math.max(b.j, j0); j < Math.min(b.j + b.w, j0 + h); j++)
        for (let i = Math.max(b.i, i0); i < Math.min(b.i + b.w, i0 + w); i++) {
          const dx = x - (i + 0.5 - HALF),
            dz = z - (j + 0.5 - HALF),
            d2 = dx * dx + dz * dz,
            u = d2 / (r * r);
          if (u >= 1) continue;
          const n = (j - b.j) * b.w + i - b.i,
            seen = (this.bits[this.from[k] + (n >> 3)] >> (n & 7)) & 1,
            e = (p / (d2 + 16)) * (1 - u) ** 2,
            // in the dark beside a lamp its place still counts, so that edges stay clean
            v = seen ? e : e * 1e-3,
            q = ((j - j0) * w + i - i0) * 8;
          if (seen) {
            sum[q] += e * c.r;
            sum[q + 1] += e * c.g;
            sum[q + 2] += e * c.b;
          }
          sum[q + 3] += v;
          sum[q + 4] += v * dx;
          sum[q + 5] += v * dz;
          sum[q + 6] += v * y;
          if (room) sum[q + 7] += v;
        }
    }
    const px = this.px,
      B = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
    for (let j = 0; j < h; j++) {
      yield;
      for (let i = 0; i < w; i++) {
        const q = (j * w + i) * 8,
          o = ((j + j0) * N + i + i0) * 4,
          l = o + N * N * 4,
          v = sum[q + 3];
        for (let a = 0; a < 3; a++) px[o + a] = B(Math.sqrt(sum[q + a] / 16) * 255);
        px[o + 3] = v ? B(((sum[q + 6] / v + 48) / 176) * 255) : 96;
        px[l] = v ? B((sum[q + 4] / v / REACH) * 127.5 + 127.5) : 128;
        px[l + 1] = v ? B((sum[q + 5] / v / REACH) * 127.5 + 127.5) : 128;
        px[l + 2] = v ? B((sum[q + 7] / v) * 255) : 0;
      }
    }
  }
  /** Something in the layout was destroyed or put back: its lamps go out, or on again. */
  set(owner: number, on: boolean) {
    if (on === !this.off.has(owner)) return;
    for (let k = 0; k < this.count; k++) {
      const o = this.f[k * F + 8];
      if ((o < 0 ? -1 - o : o) !== owner) continue;
      if (on) this.off.delete(owner);
      else this.off.add(owner);
      const b = Lamps.box(this.f, k),
        i = Math.max(0, b.i),
        j = Math.max(0, b.j);
      atOnce(this.paint(i, j, Math.min(N, b.i + b.w) - i, Math.min(N, b.j + b.w) - j));
      this.map.needsUpdate = true;
    }
  }
  dispose() {
    this.map.dispose();
  }
}
