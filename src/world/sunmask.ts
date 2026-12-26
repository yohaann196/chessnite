import * as THREE from 'three';
import type { Heightfield } from './heightfield';

/** Soft shadows cast by the terrain itself, marched on the CPU a few rows per frame. */
export class SunMask {
  readonly size = 256;
  readonly texture: THREE.DataTexture;
  private work: Uint8Array;
  private row = 1e9;
  private dir = new THREE.Vector3();
  constructor(private f: Heightfield) {
    const n = this.size,
      d = new Uint8Array(n * n).fill(255);
    this.work = new Uint8Array(n * n);
    this.texture = new THREE.DataTexture(d, n, n, THREE.RedFormat);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }
  update(sun: THREE.Vector3, rows = 12) {
    if (this.row >= this.size) {
      if (this.dir.dot(sun) > 0.99985) return;
      this.dir.copy(sun);
      this.row = 0;
    }
    const n = this.size,
      c = 1024 / n,
      h = Math.hypot(this.dir.x, this.dir.z) || 1e-4,
      dx = this.dir.x / h,
      dz = this.dir.z / h,
      k = this.dir.y / h;
    const end = Math.min(n, this.row + rows);
    for (let j = this.row; j < end; j++)
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * c - 512,
          z = (j + 0.5) * c - 512,
          y = Math.max(0, this.f.at(x, z)) + 0.9;
        let v = 1;
        for (let t = 5; t < 260 && v > 0; t += 3.5 + t * 0.09) {
          const X = x + dx * t,
            Z = z + dz * t;
          if (Math.abs(X) > 511 || Math.abs(Z) > 511 || y + k * t > 120) break;
          const g = (y + k * t - this.f.at(X, Z)) / (t * 0.1 + 1);
          if (g < v) v = Math.max(0, g);
        }
        this.work[j * n + i] = 255 * v;
      }
    this.row = end;
    if (end >= n) {
      (this.texture.image.data as Uint8Array).set(this.work);
      this.texture.needsUpdate = true;
    }
  }
}
