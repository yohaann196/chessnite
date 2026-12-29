/** Broken masonry: a wall that ends where its bond gave way, brick by brick, with what is left of the plaster on it. */
import * as THREE from 'three';
import { createNoise2D, createNoise3D } from 'simplex-noise';
import { seeded } from './debris.ts';
import { type Kit, P, type Paint, type V3 } from './kit.ts';

type P2 = [number, number];
/** An opening: middle, foot, width, height. */
export interface Gap {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** A course and half a brick, as they are in the photograph (src/data/surfaces.json: brick). */
const COURSE = 2.75 / 42,
  HALF = 0.118;
const ease = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const v2 = (q: P2[]) => q.map(([x, y]) => new THREE.Vector2(x, y));

/** Where the wall stands: fields between lines, a row for every course. */
class Bond {
  readonly nx: number;
  readonly ny: number;
  readonly xs: number[];
  readonly ys: number[];
  private on: Uint8Array;
  constructor(xs: number[], ys: number[]) {
    this.xs = xs;
    this.ys = ys;
    this.nx = xs.length - 1;
    this.ny = ys.length - 1;
    this.on = new Uint8Array(this.nx * this.ny);
  }
  at(i: number, j: number) {
    return i >= 0 && j >= 0 && i < this.nx && j < this.ny && this.on[j * this.nx + i] > 0;
  }
  set(i: number, j: number, v: boolean) {
    this.on[j * this.nx + i] = v ? 1 : 0;
  }
  copy() {
    const b = new Bond(this.xs, this.ys);
    b.on.set(this.on);
    return b;
  }
  /** what stands here and not there */
  less(o: Bond) {
    const b = new Bond(this.xs, this.ys);
    this.on.forEach((v, i) => (b.on[i] = v && !o.on[i] ? 1 : 0));
    return b;
  }
  /** column or row a coordinate lies in */
  col(x: number) {
    const i = this.xs.findIndex((q) => q > x);
    return i < 0 ? this.nx - 1 : Math.max(0, i - 1);
  }
  row(y: number) {
    const j = this.ys.findIndex((q) => q > y);
    return j < 0 ? this.ny : Math.max(0, j - 1);
  }
  /** how high a column goes */
  height(i: number) {
    let j = this.ny - 1;
    while (j > 0 && !this.at(i, j)) j--;
    return this.ys[j + 1];
  }
  cut(gaps: Gap[]) {
    for (let j = 0; j < this.ny; j++)
      for (let i = 0; i < this.nx; i++) {
        const x = (this.xs[i] + this.xs[i + 1]) / 2,
          y = (Math.max(0, this.ys[j]) + this.ys[j + 1]) / 2;
        if (gaps.some((g) => Math.abs(x - g.x) < g.w / 2 && y > g.y && y < g.y + g.h)) this.set(i, j, false);
      }
    return this;
  }
  /** What nothing holds falls: a course may stand out by one brick, or span an opening between two sides. */
  settle(over: number) {
    for (let j = 1; j < this.ny; j++)
      for (let i = 0; i < this.nx; i++) {
        if (!this.at(i, j)) continue;
        let e = i;
        while (this.at(e + 1, j)) e++;
        let a = i,
          b = e;
        while (a <= e && !this.at(a, j - 1)) a++;
        while (b >= i && !this.at(b, j - 1)) b--;
        for (let q = i; q <= e; q++)
          if (a > e || this.xs[a] - this.xs[q] > over + 0.01 || this.xs[q + 1] - this.xs[b + 1] > over + 0.01) this.set(q, j, false);
        i = e;
      }
    // no two bricks that only touch at a corner
    for (let again = true; again;) {
      again = false;
      for (let j = 0; j < this.ny - 1; j++)
        for (let i = 0; i < this.nx - 1; i++) {
          const a = this.at(i, j),
            b = this.at(i + 1, j),
            c = this.at(i + 1, j + 1),
            d = this.at(i, j + 1);
          if (a !== b && a === c && b === d) {
            this.set(a ? i + 1 : i, j + 1, false);
            again = true;
          }
        }
    }
    return this;
  }
  /** Outlines of the columns from..to, the wall on the left-hand side. Corners stay where the next columns have one too. */
  loops(from = 0, to = this.nx): P2[][] {
    const W = this.nx + 1,
      next = new Map<number, number>(),
      on = (i: number, j: number) => i >= from && i < to && this.at(i, j);
    for (let j = 0; j < this.ny; j++)
      for (let i = from; i < to; i++) {
        if (!on(i, j)) continue;
        const a = j * W + i;
        if (!on(i, j - 1)) next.set(a, a + 1);
        if (!on(i + 1, j)) next.set(a + 1, a + 1 + W);
        if (!on(i, j + 1)) next.set(a + 1 + W, a + W);
        if (!on(i - 1, j)) next.set(a + W, a);
      }
    const out: P2[][] = [];
    while (next.size) {
      const loop: number[] = [];
      let q = next.keys().next().value as number;
      while (next.has(q)) {
        loop.push(q);
        const n = next.get(q)!;
        next.delete(q);
        q = n;
      }
      const n = loop.length;
      out.push(
        loop
          .filter((v, i) => {
            const a = loop[(i + n - 1) % n],
              b = loop[(i + 1) % n],
              c = v % W,
              r = Math.floor(v / W);
            if (v - a !== b - v) return true;
            const s = +this.at(c - 1, r - 1) + +this.at(c, r - 1) + +this.at(c - 1, r) + +this.at(c, r);
            return r > 0 && s !== 4 && s !== 2 && c > 0 && c < this.nx;
          })
          .map((v): P2 => [this.xs[v % W], this.ys[Math.floor(v / W)]]),
      );
    }
    return out;
  }
}

/** Outer outlines with the holes that lie in them. */
function shapes(loops: P2[][]) {
  const area = (q: P2[]) => THREE.ShapeUtils.area(v2(q)),
    outer = loops.filter((q) => area(q) > 0).map((q) => ({ q, holes: [] as P2[][] })),
    within = ([x, y]: P2, q: P2[]) => {
      let c = false;
      for (let i = 0, j = q.length - 1; i < q.length; j = i++)
        if (q[i][1] > y !== q[j][1] > y && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) c = !c;
      return c;
    };
  for (const h of loops) {
    if (area(h) >= 0) continue;
    const m: P2 = [(h[0][0] + h[1][0]) / 2, (h[0][1] + h[1][1]) / 2],
      o = outer.filter((s) => within(m, s.q)).sort((a, b) => area(a.q) - area(b.q))[0];
    o?.holes.push(h);
  }
  return outer;
}
/** A flat piece at depth z, seen from the front (1) or from behind (-1). */
function face(k: Kit, { q, holes }: { q: P2[]; holes: P2[][] }, z: number, side: 1 | -1, paint: Paint) {
  const t = THREE.ShapeUtils.triangulateShape(v2(q), holes.map(v2)).flat();
  if (side < 0) for (let i = 0; i < t.length; i += 3) [t[i + 1], t[i + 2]] = [t[i + 2], t[i + 1]];
  k.poly(
    [...q, ...holes.flat()].map(([x, y]): V3 => [x, y, z]),
    paint,
    { tris: t, nor: [0, 0, side], ux: [1, 0, 0], uy: [0, 1, 0] },
  );
}
/** The narrow side along an outline, from z0 back to z1; `of` says what it is made of, or nothing at all. */
function rim(k: Kit, loop: P2[], z0: number, z1: number, of: (a: P2, b: P2) => Paint | null) {
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i],
      b = loop[(i + 1) % loop.length],
      p = of(a, b);
    if (p)
      k.poly(
        [
          [a[0], a[1], z0],
          [a[0], a[1], z1],
          [b[0], b[1], z1],
          [b[0], b[1], z0],
        ],
        p,
        { cut: false },
      );
  }
}

/**
 * Where `f` is above 0, as outlines with straight pieces. Ends sharply at the edge of the field [x0, x1, y0, y1], and at the
 * lines in `own` as well.
 */
function contour(
  [x0, x1, y0, y1]: number[],
  own: [number[], number[]],
  step: number,
  slack: number,
  f: (x: number, y: number) => number,
): P2[][] {
  const line = (a: number, b: number, own: number[]) => {
      const n = Math.ceil((b - a) / step),
        even = Array.from({ length: n - 1 }, (_, i) => a + ((b - a) * (i + 1)) / n).filter((v) =>
          own.every((w) => Math.abs(v - w) > step * 0.3),
        ),
        mine = own.filter((v) => v > a + 0.001 && v < b - 0.001);
      return [a - 1e-4, a, ...[...even, ...mine].sort((c, d) => c - d), b, b + 1e-4];
    },
    X = line(x0, x1, own[0]),
    Y = line(y0, y1, own[1]),
    N = X.length,
    F = Y.map((y, j) => X.map((x, i) => (i && j && i < N - 1 && j < Y.length - 1 ? f(x, y) || 1e-6 : -1))),
    next = new Map<number, number>(),
    go: Record<number, [number, number][]> = {
      1: [[0, 3]],
      2: [[1, 0]],
      3: [[1, 3]],
      4: [[2, 1]],
      5: [
        [0, 3],
        [2, 1],
      ],
      6: [[2, 0]],
      7: [[2, 3]],
      8: [[3, 2]],
      9: [[0, 2]],
      10: [
        [1, 0],
        [3, 2],
      ],
      11: [[1, 2]],
      12: [[3, 1]],
      13: [[0, 1]],
      14: [[3, 0]],
    };
  for (let j = 0; j < Y.length - 1; j++)
    for (let i = 0; i < N - 1; i++) {
      const id = [2 * (j * N + i), 2 * (j * N + i + 1) + 1, 2 * ((j + 1) * N + i), 2 * (j * N + i) + 1],
        c = +(F[j][i] > 0) + 2 * +(F[j][i + 1] > 0) + 4 * +(F[j + 1][i + 1] > 0) + 8 * +(F[j + 1][i] > 0);
      for (const [a, b] of go[c] ?? []) next.set(id[a], id[b]);
    }
  const point = (e: number): P2 => {
    const q = e >> 1,
      i = q % N,
      j = Math.floor(q / N),
      [a, b] = e & 1 ? [F[j][i], F[j + 1][i]] : [F[j][i], F[j][i + 1]],
      t = a / (a - b);
    return e & 1 ? [X[i], Y[j] + (Y[j + 1] - Y[j]) * t] : [X[i] + (X[i + 1] - X[i]) * t, Y[j]];
  };
  // without the points that hardly matter
  const thin = (q: P2[]): P2[] => {
    if (q.length < 3) return q;
    const [a, b] = [q[0], q[q.length - 1]],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    let far = 0,
      at = 0;
    for (let i = 1; i < q.length - 1; i++) {
      const d = Math.abs((b[0] - a[0]) * (a[1] - q[i][1]) - (a[0] - q[i][0]) * (b[1] - a[1])) / l;
      if (d > far) [far, at] = [d, i];
    }
    return far > slack ? [...thin(q.slice(0, at + 1)).slice(0, -1), ...thin(q.slice(at))] : [a, b];
  };
  const out: P2[][] = [];
  while (next.size) {
    const loop: P2[] = [];
    let q = next.keys().next().value as number;
    while (next.has(q)) {
      loop.push(point(q));
      const n = next.get(q)!;
      next.delete(q);
      q = n;
    }
    if (loop.length < 4) continue;
    const m = loop.length >> 1,
      s = [...thin(loop.slice(0, m + 1)).slice(0, -1), ...thin([...loop.slice(m), loop[0]]).slice(0, -1)];
    if (s.length > 2 && Math.abs(THREE.ShapeUtils.area(v2(s))) > 0.03) out.push(s);
  }
  return out;
}

export interface Broken {
  /** its thickness */
  t: number;
  /** heights along it, evenly spread */
  top: number[];
  gaps?: Gap[];
  /** what lies on the bricks in front, none: bare; and behind, for each storey: paint, from, to */
  out?: Paint;
  inn?: [Paint, number, number][];
  brick?: Paint;
  /** half a brick more or less, metres */
  jag?: number;
  seed: number;
  /** walls that meet it at its ends, and go through the corner */
  ends?: [Bond, Bond];
  /** stone over and under the openings */
  stone?: Paint;
  /** paint on what is left of the window frames */
  frame?: string;
}
/** A wall from a to b that was hit. Front to the right-hand side. Gives back where it stands, for the walls next to it. */
export function broken(k: Kit, a: P2, b: P2, o: Broken): Bond {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    ry = (Math.atan2(-(b[1] - a[1]), b[0] - a[0]) * 180) / Math.PI,
    { t, top, gaps = [], jag = 0.34, brick = P('brick', '#e6cfc2') } = o,
    rows = [1, 3, 8][k.lod],
    dy = COURSE * rows,
    half = [HALF, HALF * 2, HALF * 4][k.lod],
    no = createNoise2D(seeded(o.seed * 977 + 13)),
    line = (x: number) => {
      const q = (Math.min(L, Math.max(0, x)) / L) * (top.length - 1),
        i = Math.min(top.length - 2, Math.floor(q));
      return Math.max(0.3, top[i] + (top[i + 1] - top[i]) * (q - i) + jag * (0.8 * no(x * 0.55, 3) + 0.45 * no(x * 1.9, 7)));
    },
    grid = (n: number, step: number, end: number, own: number[]) => {
      const q = Array.from({ length: n + 1 }, (_, i) => (i === n ? end : i * step)).filter((v) =>
        own.every((w) => v === 0 || v === end || Math.abs(v - w) > step * 0.3),
      );
      return [...new Set([...q, ...own.filter((v) => v > 0.001 && v < end - 0.001)])].sort((c, d) => c - d);
    },
    nx = Math.round(L / half),
    dx = L / nx,
    ny = Math.ceil((Math.max(...top) + jag * 1.4) / dy) + 1,
    corner = o.ends ? [t, L - t] : [],
    xs = grid(nx, dx, L, [...gaps.flatMap((g) => [g.x - g.w / 2, g.x + g.w / 2]), ...corner]),
    ys = grid(
      ny,
      dy,
      ny * dy,
      gaps.flatMap((g) => [g.y, g.y + g.h]).filter((y) => y > 0.1),
    );
  const leaf = (n: number) => {
    const w = new Bond(xs, ys);
    for (let j = 0; j < w.ny; j++)
      for (let i = 0; i < w.nx; i++) {
        const y = (ys[j] + ys[j + 1]) / 2,
          r = Math.floor(y / dy),
          m = Math.floor(((xs[i] + xs[i + 1]) / 2 / dx + (r & 1)) / 2), // which brick of its course
          x = (m * 2 + 1 - (r & 1)) * dx,
          loose = Math.sin(m * 91.7 + r * 47.3 + n * 13.1 + o.seed * 5.7) * 43758.5453;
        let on = line(x) + (n ? 0.1 * no(x * 1.3, 20 + n) : 0) + (loose - Math.floor(loose) - 0.5) * 0.24 * (k.lod ? 0 : 1) > y;
        if (o.ends) {
          const c = (xs[i] + xs[i + 1]) / 2;
          if (c < t) on = o.ends[0].at(o.ends[0].nx - 1, o.ends[0].row(y));
          else if (c > L - t) on = o.ends[1].at(0, o.ends[1].row(y));
        }
        w.set(i, j, on || j === 0);
      }
    return w;
  };
  const whole = leaf(0).settle(half * 2),
    front = whole
      .copy()
      .cut(gaps)
      .settle(half * 2),
    back = k.lod
      ? front
      : leaf(1)
          .cut(gaps)
          .settle(half * 2),
    [i0, i1] = o.ends ? [front.col(t + 0.01), front.col(L - t - 0.01) + 1] : [0, front.nx],
    edge = (v: number, w: number) => Math.abs(v - w) < 1e-6,
    ofGap = (p: P2, q: P2) =>
      gaps.some((g) => {
        const [x, y] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        return edge(p[0], q[0])
          ? (edge(x, g.x - g.w / 2) || edge(x, g.x + g.w / 2)) && y > g.y && y < g.y + g.h
          : (edge(y, g.y) || edge(y, g.y + g.h)) && Math.abs(x - g.x) < g.w / 2;
      }),
    // plaster and what is on it lie as far in front as a graphics card needs to tell them apart from a distance
    coated = [0.016, 0.027, 0.071][k.lod],
    sharp = (lo: (g: Gap) => number, size: (g: Gap) => number) =>
      gaps.flatMap((g) => [lo(g), lo(g) + 0.003, lo(g) + size(g) - 0.003, lo(g) + size(g)]),
    jamb = P('plaster', '#cfc5b2'),
    dust = { ...brick, c: '#cdb9a9' };
  k.at(a[0], 0, a[1], ry, () => {
    // bricks, in two leaves that did not break in the same place
    const bury = (loops: P2[][]) => loops.map((l) => l.map(([x, y]): P2 => [x, y === 0 ? -1 : y])),
      strip = (w: Bond, z: number, side: 1 | -1, p: Paint) => {
        const n = Math.max(1, Math.round((xs[i1] - xs[i0]) / 1.5));
        let from = i0;
        for (let s = 1; s <= n; s++) {
          const to = s === n ? i1 : w.col(xs[i0] + ((xs[i1] - xs[i0]) * s) / n);
          if (to > from) for (const q of shapes(bury(w.loops(from, to)))) face(k, q, z, side, p);
          from = Math.max(from, to);
        }
      },
      sides = (w: Bond, z0: number, z1: number) => {
        for (const l of bury(w.loops(i0, i1)))
          rim(k, l, z0, z1, (p, q) =>
            p[1] < 0 && q[1] < 0 ? null : ofGap(p, q) ? jamb : edge(p[0], q[0]) && (edge(p[0], 0) || edge(p[0], L)) ? brick : dust,
          );
      },
      mid = k.lod ? -t : -t / 2;
    strip(front, 0, 1, brick);
    sides(front, 0, mid);
    if (!k.lod) {
      strip(front.less(back), mid, -1, dust);
      strip(back.less(front), mid, 1, dust);
      sides(back, mid, -t);
    }
    strip(back, -t, -1, brick);

    // plaster: gone round the break, then at the foot of the wall, at its corners and beside the openings
    const cracks: [P2, P2][] = whole
        .loops()
        .flatMap((l) => l.map((p, i): [P2, P2] => [p, l[(i + 1) % l.length]]))
        .filter(([p, q]) => !(edge(p[1], q[1]) && p[1] === 0) && !(edge(p[0], q[0]) && (edge(p[0], 0) || edge(p[0], L)))),
      away = (x: number, y: number) => {
        let d = 9;
        for (const [[ax, ay], [bx, by]] of cracks) {
          const px = Math.min(Math.max(x, Math.min(ax, bx)), Math.max(ax, bx)),
            py = Math.min(Math.max(y, Math.min(ay, by)), Math.max(ay, by));
          d = Math.min(d, Math.hypot(x - px, y - py));
        }
        return whole.at(whole.col(x), whole.row(y)) || y <= 0 ? d : -d;
      },
      // the same all round the house, so that a patch goes on round the corner
      n3 = createNoise3D(seeded(971)),
      swirl = (x: number, y: number, f: number, by: number) =>
        n3((a[0] + ((b[0] - a[0]) * x) / L) * f + by, y * f, (a[1] + ((b[1] - a[1]) * x) / L) * f),
      fine = (x: number, y: number, by: number) => 0.55 * swirl(x, y, 1.3, by) + 0.3 * swirl(x, y, 3.4, by) + 0.15 * swirl(x, y, 8, by),
      coat = (p: Paint, z: number, side: 1 | -1, [x0, x1, y0, y1]: number[], n: number) => {
        const holds = (x: number, y: number) => {
            const hole = Math.min(...gaps.map((g) => Math.max(Math.abs(x - g.x) - g.w / 2, g.y - y, y - g.y - g.h)), 9);
            if (k.lod === 2) return Math.min(away(x, y), hole);
            const worn = Math.max(
                ease(0.7, 0, y),
                ease(0.5, 0, Math.min(x - x0, x1 - x)),
                ...gaps.map((g) =>
                  ease(0.8, 0.1, Math.hypot(Math.abs(x - g.x) - g.w / 2, Math.min(Math.abs(y - g.y), Math.abs(y - g.y - g.h)))),
                ),
              ),
              rough = fine(x, y, n * 11),
              bare = 0.14 + 0.5 * ease(-0.3, 0.8, swirl(x, y, 0.45, n * 7)) + 0.16 * rough,
              left = 0.62 - 0.62 * swirl(x, y, 0.3, 40 + n * 13) - 0.3 * worn - 0.3 * rough;
            return Math.min(away(x, y) - bare, left, hole);
          },
          out = shapes(
            contour(
              [x0, x1, y0, Math.min(y1, Math.max(...ys))],
              [
                sharp(
                  (g) => g.x - g.w / 2,
                  (g) => g.w,
                ),
                sharp(
                  (g) => g.y,
                  (g) => g.h,
                ),
              ],
              [0.09, 0.2, 0.45][k.lod],
              [0.012, 0.04, 0.1][k.lod],
              holds,
            ),
          );
        k.film(() => {
          for (const q of out) {
            face(k, q, z + side * coated, side, p);
            if (k.lod === 0)
              for (const l of [q.q, ...q.holes])
                rim(k, side > 0 ? l : [...l].reverse(), z + side * coated, z, (c, d) =>
                  ofGap(c, d) || Math.max(c[0], d[0]) < x0 + 0.01 || Math.min(c[0], d[0]) > x1 - 0.01 || Math.max(c[1], d[1]) < -0.1
                    ? null
                    : { ...p, c: '#e9e2d2' },
                );
          }
        });
        return holds;
      },
      // splinters flew at the openings: chips out of the face, in swarms
      chips = (z: number, holds: ((x: number, y: number) => number) | null) => {
        if (k.lod) return;
        const at = [
          ...gaps.map((g): P2 => [g.x + (k.rnd() < 0.5 ? -1 : 1) * (g.w / 2 + 0.5), g.y + g.h * 0.6]),
          [L * k.rnd(), 1.4],
          [L * k.rnd(), 4],
        ];
        k.film(() => {
          for (const [cx, cy] of at)
            for (let i = 0; i < 13; i++) {
              const u = k.rnd() * 6.283,
                r = 1.25 * k.rnd() ** 0.7,
                [x, y] = [cx + Math.cos(u) * r, cy + Math.sin(u) * r * 0.9],
                size = 0.018 + 0.045 * k.rnd() ** 2.4;
              if (x < 0.1 || x > L - 0.1 || y < 0.1 || away(x, y) < 0.15 || (o.ends && (x < t || x > L - t) && !holds)) continue;
              if (gaps.some((g) => Math.abs(x - g.x) < g.w / 2 + 0.08 && y > g.y - 0.12 && y < g.y + g.h + 0.2)) continue;
              const on = holds ? holds(x, y) : 1;
              if (on < 0.06) continue;
              const n = 7,
                turn = k.rnd() * 6;
              k.poly(
                Array.from({ length: n }, (_, q): V3 => {
                  const w = turn + (q / n) * 6.283,
                    l = size * (0.7 + k.rnd() * 0.6);
                  return [x + Math.cos(w) * l, y + Math.sin(w) * l, z];
                }),
                holds ? P('brick', '#a88a78') : P('plaster', k.pick(['#b98a72', '#a87c68', '#c29a82'])),
                { nor: [0, 0, 1], cut: false },
              );
            }
        });
      };
    if (o.out) chips(coated + 0.0025, coat(o.out, 0, 1, [-coated, L + coated, -0.2, 99], 1));
    else if (gaps.length) chips(0.003, null);
    o.inn?.forEach(([p, y0, y1], i) => coat(p, -t, -1, [t, L - t, y0, y1], 2 + i));

    // what is left in the openings
    if (k.lod < 2)
      for (const g of gaps) {
        const holds = (x: number, y: number) => front.at(front.col(x), front.row(y)),
          [l, r, h] = [g.x - g.w / 2, g.x + g.w / 2, g.y + g.h],
          stone = o.stone ?? P('concrete', '#c9c1b0');
        if ([l - 0.12, l - 0.05, g.x, r + 0.05, r + 0.12].every((x) => holds(x, h + 0.1)))
          k.box([g.w + 0.34, 0.16, t * 0.5], [g.x, h + 0.081, 0.03 - t * 0.25], stone, { cut: false });
        if (g.y > 0.3 && holds(l - 0.05, g.y - 0.1) && holds(r + 0.05, g.y - 0.1))
          k.box([g.w + 0.16, 0.07, t * 0.62], [g.x, g.y - 0.02, 0.07 - t * 0.31], stone, { cut: false });
        if (k.lod) continue;
        const wood = P('planks', o.frame ?? '#8c8678', { u: 0.5 }),
          z = -t * 0.4,
          up = (x: number, w: number) => {
            const to = Math.min(h, front.height(front.col(x < g.x ? l - 0.05 : r + 0.05)) - 0.1 - k.rnd() * 0.3);
            if (to > g.y + 0.3) k.box([w, to - g.y, 0.07], [x, (to + g.y) / 2, z], wood, { cut: false });
          };
        up(l + 0.035, 0.07);
        if (k.rnd() < 0.75) up(r - 0.035, 0.07);
        if (holds(g.x, h + 0.1)) k.box([g.w - 0.14, 0.07, 0.07], [g.x, h - 0.035, z], wood, { cut: false });
        if (g.y > 0.3) {
          k.box([g.w - 0.14, 0.06, 0.07], [g.x, g.y + 0.045, z], wood, { cut: false });
          // the glazing bars went with the glass, all but a few
          if (holds(g.x, h + 0.1) && k.rnd() < 0.8) {
            const n = 0.35 + k.rnd() * 0.5;
            k.box([0.035, g.h * n, 0.03], [g.x + 0.02, h - 0.07 - (g.h * n) / 2, z], wood, { cut: false, rz: k.rnd() * 6 - 3 });
            k.box([g.w * 0.45, 0.03, 0.03], [g.x - g.w * 0.24, h - g.h * 0.36, z], wood, { cut: false, rz: k.rnd() * 14 - 4 });
          }
        }
      }

    // simple blocks to bump into, a metre each
    if (k.solid) {
      const cuts = [...new Set([xs[i0], xs[i1], ...gaps.flatMap((g) => [g.x - g.w / 2, g.x + g.w / 2])])].sort((c, d) => c - d),
        all = cuts.flatMap((c, i) => {
          const d = cuts[i + 1] ?? c,
            n = Math.max(1, Math.round(d - c));
          return Array.from({ length: d > c ? n : 0 }, (_, q) => [c + ((d - c) * q) / n, c + ((d - c) * (q + 1)) / n]);
        });
      for (const [c, d] of all) {
        const m = (c + d) / 2,
          to = whole.height(whole.col(m));
        let from = -1;
        for (const g of gaps.filter((q) => Math.abs(m - q.x) < q.w / 2).sort((p, q) => p.y - q.y)) {
          if (g.y > 0.05) k.cbox([d - c, g.y - from, t], [m, (g.y + from) / 2, -t / 2]);
          from = g.y + g.h;
        }
        if (to > from + 0.15) k.cbox([d - c, to - from, t], [m, (to + from) / 2, -t / 2]);
      }
    }
  });
  return front;
}
