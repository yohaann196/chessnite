import * as THREE from 'three';
import { mulberry } from '../data/world';

/** Tileable noise: r soft clouds, g fine clouds, b cells, a white. Built once at load. */
export function noiseTexture(size = 256) {
  const r = mulberry(5),
    out = new Uint8Array(size * size * 4);
  const oct = (f0: number, n: number) => {
    const a = new Float32Array(size * size);
    let amp = 1,
      tot = 0;
    for (let o = 0, f = f0; o < n; o++, f *= 2) {
      const g = Float32Array.from({ length: f * f }, r);
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const u = (x / size) * f,
            v = (y / size) * f,
            i = Math.floor(u),
            j = Math.floor(v);
          let s = u - i,
            t = v - j;
          s = s * s * (3 - 2 * s);
          t = t * t * (3 - 2 * t);
          const p = (a1: number, b1: number) => g[(b1 % f) * f + (a1 % f)];
          a[y * size + x] += amp * ((p(i, j) * (1 - s) + p(i + 1, j) * s) * (1 - t) + (p(i, j + 1) * (1 - s) + p(i + 1, j + 1) * s) * t);
        }
      tot += amp;
      amp *= 0.55;
    }
    let lo = 1e9,
      hi = -1e9;
    for (const v of a) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    return a.map((v) => (v - lo) / (hi - lo));
  };
  const A = oct(4, 5),
    B = oct(16, 4),
    P = Array.from({ length: 64 }, (_, i) => [(i % 8) + r(), Math.floor(i / 8) + r()]);
  for (let y = 0, k = 0; y < size; y++)
    for (let x = 0; x < size; x++, k++) {
      const u = (x / size) * 8,
        v = (y / size) * 8;
      let d1 = 9,
        d2 = 9;
      const ci = Math.floor(u),
        cj = Math.floor(v);
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const p = P[((cj + b + 8) % 8) * 8 + ((ci + a + 8) % 8)],
            px = p[0] + (ci + a < 0 ? -8 : ci + a > 7 ? 8 : 0),
            py = p[1] + (cj + b < 0 ? -8 : cj + b > 7 ? 8 : 0),
            d = Math.hypot(u - px, v - py);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) d2 = d;
        }
      out[k * 4] = A[k] * 255;
      out[k * 4 + 1] = B[k] * 255;
      out[k * 4 + 2] = Math.min(1, (d2 - d1) * 1.6) * 255;
      out[k * 4 + 3] = r() * 255;
    }
  const t = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
