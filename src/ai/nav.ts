import type { Vector3 } from 'three';

const N = 400,
  CELL = 2,
  HALF = 400;
const DX = [1, -1, 0, 0, 1, 1, -1, -1],
  DZ = [0, 0, 1, -1, 1, -1, 1, -1],
  DC = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];
export interface P2 {
  x: number;
  z: number;
}

/** A* over the baked two-metre walkability grid. */
export class Nav {
  private g = new Float32Array(N * N);
  private from = new Int32Array(N * N);
  private seen = new Uint16Array(N * N);
  private shut = new Uint16Array(N * N);
  private stamp = 0;
  private heap = new Int32Array(N * N);
  private key = new Float32Array(N * N);
  private n = 0;
  budget = 4;
  readonly grid: Uint8Array;
  /** ways out of a cell that a wall shuts, one bit each: east, south, south-east, south-west */
  private shutWays: Uint8Array;
  constructor(grid: Uint8Array, shut?: Uint8Array) {
    this.grid = grid;
    this.shutWays = shut ?? new Uint8Array(N * N);
  }
  /** seconds since the start, for what is only shut for a while */ now = 0;
  private jams = new Map<number, number>();
  /** Somebody could not get on from here towards `to`: everybody goes another way for a while. */
  jammed(x: number, z: number, to: P2) {
    const i = this.i(x, z);
    if (i < 0) return;
    const q = Math.round(Math.atan2(to.z - z, to.x - x) / (Math.PI / 4)),
      // east, south-east, south, …
      k = [0, 4, 2, 6, 1, 7, 3, 5][(q + 8) % 8];
    this.jams.set(i * 8 + k, this.now + 90);
  }
  /** Is the way from a cell to its neighbour in direction `k` open? */
  private open(i: number, k: number) {
    if (this.jams.size && (this.jams.get(i * 8 + k) ?? 0) > this.now) return false;
    const s = this.shutWays;
    switch (k) {
      case 0:
        return !(s[i] & 1);
      case 1:
        return !(s[i - 1] & 1);
      case 2:
        return !(s[i] & 2);
      case 3:
        return !(s[i - N] & 2);
      case 4:
        return !(s[i] & 4);
      case 5:
        return !(s[i - N + 1] & 8);
      case 6:
        return !(s[i] & 8);
      default:
        return !(s[i - N - 1] & 4);
    }
  }
  /** The cell a point is in and those around it, nearest first. */
  around(x: number, z: number): P2[] {
    const out: [number, P2][] = [];
    for (let r = -2; r <= 2; r++)
      for (let c = -2; c <= 2; c++) {
        const i = this.i(x + c * CELL, z + r * CELL);
        if (i < 0 || !this.grid[i]) continue;
        const p = this.xz(i);
        out.push([Math.hypot(p.x - x, p.z - z), p]);
      }
    return out.sort((a, b) => a[0] - b[0]).map((o) => o[1]);
  }
  private i(x: number, z: number) {
    const c = Math.floor((x + HALF) / CELL),
      r = Math.floor((z + HALF) / CELL);
    return c < 0 || r < 0 || c >= N || r >= N ? -1 : r * N + c;
  }
  walkable(x: number, z: number) {
    const i = this.i(x, z);
    return i >= 0 && this.grid[i] > 0;
  }
  private xz(i: number): P2 {
    return { x: ((i % N) + 0.5) * CELL - HALF, z: (Math.floor(i / N) + 0.5) * CELL - HALF };
  }
  /** Closest walkable cell centre, searching outward. */
  nearest(x: number, z: number, r = 30): P2 | null {
    const i = this.i(x, z);
    if (i >= 0 && this.grid[i]) return { x, z };
    const c = Math.floor((x + HALF) / CELL),
      w = Math.floor((z + HALF) / CELL);
    for (let k = 1; k < r; k++) {
      let b = -1,
        bd = 1e9;
      for (let a = -k; a <= k; a++)
        for (const [u, v] of [
          [a, -k],
          [a, k],
          [-k, a],
          [k, a],
        ]) {
          const cc = c + u,
            rr = w + v;
          if (cc < 0 || rr < 0 || cc >= N || rr >= N || !this.grid[rr * N + cc]) continue;
          const d = u * u + v * v;
          if (d < bd) {
            bd = d;
            b = rr * N + cc;
          }
        }
      if (b >= 0) return this.xz(b);
    }
    return null;
  }
  /** Walk a straight line on the grid. */
  straight(ax: number, az: number, bx: number, bz: number) {
    const d = Math.hypot(bx - ax, bz - az),
      n = Math.ceil(d / 0.9);
    let was = this.i(ax, az);
    for (let k = 1; k <= n; k++) {
      const i = this.i(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
      if (i < 0 || !this.grid[i] || this.grid[i] > 40) return false;
      if (i !== was && was >= 0) {
        const c = (i % N) - (was % N),
          r = Math.floor(i / N) - Math.floor(was / N);
        if (!this.open(was, r ? (c ? (r > 0 ? (c > 0 ? 4 : 6) : c > 0 ? 5 : 7) : r > 0 ? 2 : 3) : c > 0 ? 0 : 1)) return false;
      }
      was = i;
    }
    return true;
  }
  private push(i: number, k: number) {
    let c = this.n++;
    const { heap: h, key: q } = this;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (q[h[p]] <= k) break;
      h[c] = h[p];
      c = p;
    }
    h[c] = i;
    q[i] = k;
  }
  private pop() {
    const h = this.heap,
      q = this.key,
      top = h[0],
      last = h[--this.n],
      k = q[last];
    let c = 0;
    for (;;) {
      let m = c * 2 + 1;
      if (m >= this.n) break;
      if (m + 1 < this.n && q[h[m + 1]] < q[h[m]]) m++;
      if (q[h[m]] >= k) break;
      h[c] = h[m];
      c = m;
    }
    h[c] = last;
    return top;
  }
  /** Waypoints from a to b; the closest reachable point when b itself cannot be reached. */
  path(ax: number, az: number, bx: number, bz: number, limit = 14000): P2[] {
    const a = this.nearest(ax, az),
      b = this.nearest(bx, bz);
    if (!a || !b) return [{ x: bx, z: bz }];
    if (this.straight(a.x, a.z, b.x, b.z)) return [b];
    const s = this.i(a.x, a.z),
      t = this.i(b.x, b.z),
      st = (this.stamp = (this.stamp + 1) % 65000 || 1);
    const tc = t % N,
      tr = Math.floor(t / N);
    const H = (i: number) => {
      const x = Math.abs((i % N) - tc),
        y = Math.abs(Math.floor(i / N) - tr);
      return (x + y - 0.586 * Math.min(x, y)) * 1.15;
    };
    this.n = 0;
    this.g[s] = 0;
    this.from[s] = -1;
    this.seen[s] = st;
    this.push(s, H(s));
    let best = s,
      bh = H(s),
      steps = 0;
    while (this.n && steps++ < limit) {
      const i = this.pop();
      if (this.shut[i] === st) continue;
      this.shut[i] = st;
      if (i === t) {
        best = t;
        break;
      }
      const c = i % N,
        r = Math.floor(i / N);
      for (let k = 0; k < 8; k++) {
        const cc = c + DX[k],
          rr = r + DZ[k];
        if (cc < 0 || rr < 0 || cc >= N || rr >= N) continue;
        const j = rr * N + cc;
        if (!this.grid[j] || this.shut[j] === st) continue;
        if (k > 3 && (!this.grid[r * N + cc] || !this.grid[rr * N + c])) continue;
        if (!this.open(i, k)) continue;
        const g = this.g[i] + DC[k] * (0.6 + this.grid[j] * 0.04);
        if (this.seen[j] === st && g >= this.g[j]) continue;
        this.seen[j] = st;
        this.g[j] = g;
        this.from[j] = i;
        const h = H(j);
        if (h < bh) {
          bh = h;
          best = j;
        }
        this.push(j, g + h);
      }
    }
    const raw: P2[] = [];
    for (let i = best; i >= 0 && raw.length < 2000; i = this.from[i]) raw.push(this.xz(i));
    raw.reverse();
    if (best === t) raw[raw.length - 1] = b;
    const out: P2[] = [];
    let c = 0;
    while (c < raw.length - 1) {
      let f = c + 1;
      for (let k = Math.min(raw.length - 1, c + 26); k > c + 1; k--)
        if (this.straight(raw[c].x, raw[c].z, raw[k].x, raw[k].z)) {
          f = k;
          break;
        }
      out.push(raw[f]);
      c = f;
    }
    return out.length ? out : [b];
  }
}
export const flat = (v: Vector3): P2 => ({ x: v.x, z: v.z });
