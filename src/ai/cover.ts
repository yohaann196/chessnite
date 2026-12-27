import * as THREE from 'three';
import { newHit, type Physics } from '../world/physics';
import type { Nav } from './nav';

const N = 400,
  CELL = 2,
  HALF = 400,
  /** metres within which something counts as next to one */ REACH = 1.9;
const o = new THREE.Vector3(),
  d = new THREE.Vector3(),
  e = new THREE.Vector3(),
  hit = newHit(),
  side = [1, -1];

/** Somewhere to hide from one direction, and to shoot in that direction from. */
export interface Cover {
  x: number;
  y: number;
  z: number;
  /** stand up to shoot; behind anything taller one steps out */ low: boolean;
  /** where one stands while shooting */ px: number;
  pz: number;
  /** nobody can be seen from here */ blind: boolean;
}
export interface CoverWish {
  /** how far to look around */ r: number;
  /** distances from the threat that suit the weapon */ lo: number;
  hi: number;
  /** look around this place instead of where one stands */ at?: { x: number; z: number };
  /** nothing of use without a view */ view?: boolean;
}

/**
 * Which of eight directions are blocked at chest and at head height, for every two-metre cell of the valley.
 * Looked up the first time somebody needs a cell and then remembered.
 */
export class CoverMap {
  private low = new Uint8Array(N * N);
  private high = new Uint8Array(N * N);
  private known = new Uint8Array(N * N);
  private floors = new Float32Array(N * N);
  /** who hides where */
  private taken = new Map<number, Cover>();
  /** new cells that may be measured this frame */ budget = 24;
  constructor(
    private nav: Nav,
    private ph: Physics,
  ) {}
  clear() {
    this.taken.clear();
  }
  leave(id: number) {
    this.taken.delete(id);
  }
  /** Something was built, felled or blown up here. */
  forget(x: number, z: number, r = 4) {
    const c = Math.floor((x + HALF) / CELL),
      w = Math.floor((z + HALF) / CELL),
      k = Math.ceil(r / CELL);
    for (let i = -k; i <= k; i++)
      for (let j = -k; j <= k; j++) {
        const a = c + i,
          b = w + j;
        if (a >= 0 && b >= 0 && a < N && b < N) this.known[b * N + a] = 0;
      }
  }
  private measure(i: number) {
    this.known[i] = 1;
    const x = ((i % N) + 0.5) * CELL - HALF,
      z = (Math.floor(i / N) + 0.5) * CELL - HALF,
      y = this.ph.floor(x, this.ph.field.at(x, z) + 0.9, z, 0.5, 3);
    this.floors[i] = y;
    let lo = 0,
      hi = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      d.set(Math.sin(a), 0, Math.cos(a));
      if (!this.ph.raycast(o.set(x, y + 0.92, z), d, REACH, hit)) continue;
      lo |= 1 << k;
      if (this.ph.raycast(o.setY(y + 1.56), d, REACH + 0.2, hit)) hi |= 1 << k;
    }
    this.low[i] = lo;
    this.high[i] = hi;
  }
  /** Does somebody crouching here stay hidden from there? */
  hides(c: { x: number; y: number; z: number }, eye: THREE.Vector3) {
    return !this.ph.clear(o.set(c.x, c.y + 0.84, c.z), eye);
  }
  /** The best place for `id`, who stands at `me`, against somebody whose eyes are at `eye`. */
  find(id: number, me: { x: number; z: number }, eye: THREE.Vector3, w: CoverWish): Cover | null {
    const at = w.at ?? me,
      c0 = Math.floor((at.x + HALF) / CELL),
      r0 = Math.floor((at.z + HALF) / CELL),
      k = Math.ceil(w.r / CELL),
      best: { i: number; s: number }[] = [];
    for (let j = -k; j <= k; j++)
      for (let h = -k; h <= k; h++) {
        const c = c0 + h,
          r = r0 + j;
        if (c < 0 || r < 0 || c >= N || r >= N || h * h + j * j > k * k) continue;
        const i = r * N + c;
        if (!this.nav.grid[i]) continue;
        const x = (c + 0.5) * CELL - HALF,
          z = (r + 0.5) * CELL - HALF,
          tx = eye.x - x,
          tz = eye.z - z,
          far = Math.hypot(tx, tz);
        if (far < 4 || far < w.lo * 0.6 || far > w.hi * 1.35) continue;
        if (!this.known[i]) {
          if (this.budget <= 0) continue;
          this.budget--;
          this.measure(i);
        }
        const q = ((Math.round(Math.atan2(tx, tz) / (Math.PI / 4)) % 8) + 8) % 8;
        if (!(this.low[i] & (1 << q))) continue;
        let s = Math.hypot(x - me.x, z - me.z) * 0.8 + Math.max(0, w.lo - far) * 0.9 + Math.max(0, far - w.hi) * 0.7 + Math.random() * 3;
        // not across the line of fire
        const mx = eye.x - me.x,
          mz = eye.z - me.z,
          ml = Math.hypot(mx, mz) || 1;
        if (((x - me.x) * mx + (z - me.z) * mz) / ml > ml * 0.7) s += 14;
        let free = true;
        for (const [who, t] of this.taken) if (who !== id && Math.abs(t.x - x) < 2.4 && Math.abs(t.z - z) < 2.4) free = false;
        if (free) best.push({ i, s });
      }
    best.sort((a, b) => a.s - b.s);
    for (const b of best.slice(0, 7)) {
      const c = this.fit(b.i, eye);
      if (!c || (w.view && c.blind)) continue;
      this.taken.set(id, c);
      return c;
    }
    return null;
  }
  /** Close up behind whatever stands there, and find where to shoot from. */
  private fit(i: number, eye: THREE.Vector3): Cover | null {
    let x = ((i % N) + 0.5) * CELL - HALF,
      z = (Math.floor(i / N) + 0.5) * CELL - HALF;
    const y = this.floors[i],
      l = Math.hypot(eye.x - x, eye.z - z) || 1,
      dx = (eye.x - x) / l,
      dz = (eye.z - z) / l;
    d.set(dx, 0, dz);
    const h = this.ph.raycast(o.set(x, y + 0.92, z), d, REACH + 0.5, hit);
    if (!h) return null;
    const step = h.dist - 0.62;
    x += dx * step;
    z += dz * step;
    const c: Cover = { x, y, z, low: true, px: x, pz: z, blind: false };
    if (this.ph.clear(e.set(x, y + 0.84, z), eye)) return null;
    // over the top
    if (this.ph.clear(e.set(x, y + 1.55, z), eye)) return c;
    c.low = false;
    // or around one of the corners
    const s = Math.random() < 0.5 ? 0 : 1;
    for (let k = 0; k < 2; k++)
      for (const far of [0.95, 1.6]) {
        const g = side[(s + k) % 2] * far,
          px = x - dz * g,
          pz = z + dx * g;
        if (!this.nav.walkable(px, pz) || !this.ph.clear(e.set(px, y + 1.45, pz), eye)) continue;
        if (!this.ph.clear(o.set(x, y + 0.9, z), e.setY(y + 0.9))) continue;
        c.px = px;
        c.pz = pz;
        return c;
      }
    c.blind = true;
    return c;
  }
}
