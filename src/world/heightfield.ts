/** Regular 1 m grid of heights over [-size/2, size/2]. Interpolates exactly like the rendered triangles. */
export class Heightfield {
  readonly data: Float32Array;
  readonly n: number;
  readonly half: number;
  constructor(data: Float32Array, n: number, half: number) {
    this.data = data;
    this.n = n;
    this.half = half;
  }
  at(x: number, z: number) {
    const n = this.n,
      u = Math.max(0, Math.min(n - 1.001, x + this.half)),
      v = Math.max(0, Math.min(n - 1.001, z + this.half)),
      i = Math.floor(u),
      j = Math.floor(v),
      fx = u - i,
      fz = v - j,
      k = j * n + i,
      d = this.data;
    const a = d[k],
      b = d[k + 1],
      c = d[k + n],
      e = d[k + n + 1];
    return fx > fz ? a + fx * (b - a) + fz * (e - b) : a + fz * (c - a) + fx * (e - c);
  }
  /** Smooth normal written to out; returns its y. */
  normal(x: number, z: number, out: { x: number; y: number; z: number }) {
    const dx = this.at(x - 0.6, z) - this.at(x + 0.6, z),
      dz = this.at(x, z - 0.6) - this.at(x, z + 0.6),
      l = 1 / Math.hypot(dx, 1.2, dz);
    out.x = dx * l;
    out.y = 1.2 * l;
    out.z = dz * l;
    return out.y;
  }
}
