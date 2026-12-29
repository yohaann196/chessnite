/** Four walls, floors, stairs, windows and doors, and the furniture that goes inside. */
import * as THREE from 'three';
import { Font } from 'three/addons/loaders/FontLoader.js';
import LETTERS from './letters.json' with { type: 'json' };
import { type Hole, type Kit, P, type Paint, type V3 } from './kit.ts';
import { beam, deck, door, type DoorStyle, mould, rail, shadeOf, stairs, WHITE, win, type WinStyle } from './parts.ts';

export const LIME = P('plaster', '#efe8da'),
  BOARDS = P('timber', '#cbb79c');

export interface Row {
  n?: number;
  xs?: number[];
  w?: number;
  h?: number;
  y?: number;
  arch?: Hole['arch'];
  style?: WinStyle;
}
export interface Shell {
  w: number;
  d: number;
  /** storey heights, ground floor first */
  h: number[];
  out: Paint | Paint[];
  inn?: Paint;
  t?: number;
  foot?: { h: number; p: Paint; by?: number };
  jamb?: Paint;
  /** sides: 0 front, 1 right, 2 back, 3 left */
  win?: (side: number, floor: number) => Row | null;
  doors?: { side: number; x: number; floor?: number; w?: number; h?: number; arch?: Hole['arch']; style?: DoorStyle }[];
  /** can be entered */
  open?: boolean;
  /** where every flight starts, and which way it climbs (0: towards the back) */
  stair?: { x: number; z: number; ry?: number; w?: number; run?: number; upto?: number; rail?: string };
  floor?: Paint;
  ceil?: Paint;
  /** no walls on these sides (a neighbour stands there) */
  shut?: number[];
  /** number of storeys one can walk into; the rest only shows windows */
  upto?: number;
  lights?: boolean;
}
const spread = (L: number, n: number) => Array.from({ length: n }, (_, i) => (L * (i + 0.5)) / n);
export function shell(k: Kit, o: Shell) {
  const { w, d, t = 0.3, open = true } = o,
    X = w / 2,
    Z = d / 2,
    C: [number, number][] = [
      [-X, Z],
      [X, Z],
      [X, -Z],
      [-X, -Z],
    ],
    top = o.h.reduce((a, b) => a + b, 0),
    rooms = open ? (o.upto ?? o.h.length) : 0;
  let y = 0;
  o.h.forEach((hh, i) => {
    const out = Array.isArray(o.out) ? o.out[Math.min(i, o.out.length - 1)] : o.out;
    for (let s = 0; s < 4; s++) {
      const L = s % 2 ? d : w,
        holes: Hole[] = (o.doors ?? [])
          .filter((q) => q.side === s && (q.floor ?? 0) === i)
          .map((q) => ({
            x: q.x,
            y: y + 0.02,
            w: q.w ?? 1.3,
            h: q.h ?? 2.3,
            arch: q.arch,
            jamb: o.jamb,
            fill: door({ open: open ? 105 : null, ...q.style }),
          })),
        v = o.win?.(s, i);
      if (v)
        for (const x of v.xs ?? spread(L, v.n ?? 2)) {
          const ww = v.w ?? 1.1;
          if (holes.some((q) => Math.abs(q.x - x) < (q.w + ww) / 2 + 0.15)) continue;
          holes.push({
            x,
            y: y + (v.y ?? 0.9),
            w: ww,
            h: v.h ?? 1.5,
            arch: v.arch,
            jamb: o.jamb,
            fill: win({ glass: i >= rooms, ...v.style }),
          });
        }
      if (!o.shut?.includes(s)) k.wall(C[s], C[(s + 1) % 4], i ? y : -1, y + hh, t, out, i < rooms ? (o.inn ?? LIME) : null, holes);
    }
    y += hh;
  });
  if (o.foot)
    band(
      k,
      X,
      Z,
      -1.1,
      o.foot.h,
      o.foot.by ?? 0.06,
      o.foot.p,
      (o.doors ?? []).filter((q) => !q.floor).map((q) => [q.side, q.x - (q.w ?? 1.3) / 2, q.x + (q.w ?? 1.3) / 2]),
    );
  if (rooms < o.h.length) {
    const y0 = o.h.slice(0, rooms).reduce((a, b) => a + b, 0);
    k.core([-X, rooms ? y0 + 0.02 : -1, -Z], [X, top, Z], t);
  }
  if (!open) return top;
  // floors
  const st = o.stair,
    fl = o.floor ?? BOARDS,
    ce = o.ceil ?? P('plaster', '#e4ddcf'),
    n = rooms;
  y = 0;
  for (let i = 0; i <= n; i++) {
    const a = i ? y : 0.02,
      flights = st ? Math.min(st.upto ?? n - 1, n) : 0;
    let hole: [number, number, number, number] | undefined;
    if (st && i > 0 && i <= flights) {
      const ww = (st.w ?? 1.1) / 2 + 0.03,
        run = st.run ?? 3.6,
        ry = (((st.ry ?? 0) % 360) + 360) % 360,
        a0 = run * 0.2,
        q: [number, number, number, number] =
          ry === 0
            ? [st.x - ww, st.x + ww, st.z - run, st.z - a0]
            : ry === 180
              ? [st.x - ww, st.x + ww, st.z + a0, st.z + run]
              : ry === 90
                ? [st.x - run, st.x - a0, st.z - ww, st.z + ww]
                : [st.x + a0, st.x + run, st.z - ww, st.z + ww];
      hole = q;
    }
    deck(k, -X + t, X - t, -Z + t, Z - t, a, i ? 0.22 : 0.3, i === n ? P('planks', '#b09a80') : fl, i ? ce : fl, hole);
    if (hole && k.lod < 2) {
      const [x0, x1, z0, z1] = hole,
        ry = (((st!.ry ?? 0) % 360) + 360) % 360,
        s = { post: st!.rail ?? WHITE },
        edge = (p: V3, q: V3) => rail(k, p, q, s),
        near = (v: number, lim: number) => Math.abs(Math.abs(v) - lim) < 0.35;
      // the side where one arrives stays open
      if (ry !== 180 && !near(z1, Z - t)) edge([x0, a, z1], [x1, a, z1]);
      if (ry !== 0 && !near(z0, Z - t)) edge([x0, a, z0], [x1, a, z0]);
      if (ry !== 270 && !near(x1, X - t)) edge([x1, a, z0], [x1, a, z1]);
      if (ry !== 90 && !near(x0, X - t)) edge([x0, a, z0], [x0, a, z1]);
    }
    if (st && i < flights)
      k.at(st.x, a, st.z, st.ry ?? 0, () =>
        stairs(k, {
          w: st.w ?? 1.1,
          rise: o.h[i] - (i ? 0 : 0.02),
          run: st.run ?? 3.6,
          paint: P('timber', '#b99d7e'),
          side: LIME,
          rail: st.rail ?? WHITE,
          closed: true,
          right: true,
          left: true,
        }),
      );
    if (o.lights !== false && i < n) {
      k.lamp(0, a + o.h[i] - 0.7, Z * 0.35, Math.min(6, Math.max(w, d) * 0.55));
      if (d > 9) k.lamp(0, a + o.h[i] - 0.7, -Z * 0.45, 5);
    }
    if (i < n) y += o.h[i];
  }
  return top;
}
/** A band around the walls: plinth, string course. `gaps`: [side, from, to] along the wall. */
export function band(
  k: Kit,
  X: number,
  Z: number,
  y0: number,
  y1: number,
  by: number,
  p: Paint,
  gaps: number[][] = [],
  sides = [0, 1, 2, 3],
) {
  const C: [number, number][] = [
    [-X - by, Z + by],
    [X + by, Z + by],
    [X + by, -Z - by],
    [-X - by, -Z - by],
  ];
  for (const s of sides) {
    const a = C[s],
      b = C[(s + 1) % 4],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      g = gaps.filter((q) => q[0] === s).sort((m, n) => m[1] - n[1]);
    let from = 0;
    const seg = (u: number, v: number) => {
      if (v - u < 0.02) return;
      const q = (f: number): [number, number] => [a[0] + ((b[0] - a[0]) * f) / L, a[1] + ((b[1] - a[1]) * f) / L];
      k.wall(q(u), q(v), y0, y1, by + 0.01, p, null, [], { top: true, ends: true, col: false });
    };
    for (const [, u, v] of g) {
      seg(from, u + by);
      from = v + by;
    }
    seg(from, L);
  }
}
/** A moulding right around a rectangular building. */
export function cornice(k: Kit, X: number, Z: number, y: number, prof: [number, number][], p: Paint, sides = [0, 1, 2, 3]) {
  const C: V3[] = [
      [-X, y, Z],
      [X, y, Z],
      [X, y, -Z],
      [-X, y, -Z],
    ],
    r = Math.max(...prof.map((q) => q[0]));
  for (const s of sides) {
    const a = C[s],
      b = C[(s + 1) % 4],
      l = Math.hypot(b[0] - a[0], b[2] - a[2]),
      ux = ((b[0] - a[0]) / l) * r,
      uz = ((b[2] - a[2]) / l) * r;
    mould(
      k,
      k.lod === 2 ? [prof[0], prof.reduce((m, q) => (q[0] > m[0] ? q : m)), prof.at(-1)!] : prof,
      [a[0] - ux, y, a[2] - uz],
      [b[0] + ux, y, b[2] + uz],
      p,
      { caps: true },
    );
  }
}
export const CROWN: [number, number][] = [
  [0, 0],
  [0.05, 0],
  [0.05, 0.08],
  [0.1, 0.12],
  [0.16, 0.2],
  [0.26, 0.24],
  [0.26, 0.3],
  [0.3, 0.34],
  [0.3, 0.38],
  [0, 0.42],
];
export const STRING: [number, number][] = [
  [0, 0],
  [0.07, 0.02],
  [0.07, 0.12],
  [0, 0.16],
];

// ------------------------------------------------------------------ lettering
const fonts = { serif: new Font(LETTERS.serif as never), sans: new Font(LETTERS.sans as never) };
/**
 * Paint on something round. The flat triangles [x, y, x, y, x, y] are cut up small and laid onto what is behind or in front
 * of them, up to `deep` metres away.
 */
export function onto(k: Kit, tris: number[][], paint: Paint, deep = 0.12, step = 0.05) {
  const todo = tris.map((t) => [...t]),
    flat: number[][] = [];
  while (todo.length) {
    const t = todo.pop()!,
      len = [0, 1, 2].map((i) => Math.hypot(t[((i + 1) % 3) * 2] - t[i * 2], t[((i + 1) % 3) * 2 + 1] - t[i * 2 + 1])),
      i = len.indexOf(Math.max(...len));
    if (len[i] <= step) {
      flat.push(t);
      continue;
    }
    const P = (j: number) => [t[(j % 3) * 2], t[(j % 3) * 2 + 1]],
      [a, b, c] = [P(i), P(i + 1), P(i + 2)],
      m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    todo.push([...a, ...m, ...c], [...m, ...b, ...c]);
  }
  const [xs, ys] = [0, 1].map((h) => flat.flatMap((t) => [t[h], t[h + 2], t[h + 4]])),
    near = k.within([Math.min(...xs), Math.min(...ys), -deep], [Math.max(...xs), Math.max(...ys), deep]);
  const known = new Map<string, number>(),
    v: { p: V3; n: V3; u: number; v: number }[] = [],
    ix: number[] = [],
    corner = (x: number, y: number) => {
      const key = `${Math.round(x * 1e5)},${Math.round(y * 1e5)}`;
      let i = known.get(key);
      if (i !== undefined) return i;
      let z = -1e9;
      for (const [a, b, c] of near) {
        const D = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
        if (Math.abs(D) < 1e-9) continue;
        const r = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / D,
          w = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / D;
        if (r < -1e-6 || w < -1e-6 || r + w > 1 + 1e-6) continue;
        const h = r * a[2] + w * b[2] + (1 - r - w) * c[2];
        if (Math.abs(h) < deep) z = Math.max(z, h);
      }
      known.set(key, (i = v.length));
      v.push({ p: [x, y, z > -1e8 ? z + 0.006 : 0], n: [0, 0, 1], u: 0, v: 0 });
      return i;
    };
  for (const t of flat) ix.push(corner(t[0], t[1]), corner(t[2], t[3]), corner(t[4], t[5]));
  k.mesh(v, ix, paint);
}
/** Painted letters, centred on x, standing on y = 0, facing +z. `round` lays them onto a curved surface. */
export function text(
  k: Kit,
  s: string,
  size: number,
  paint: Paint,
  f: 'serif' | 'sans' = 'serif',
  wide?: number,
  o: { round?: number } = {},
) {
  if (k.lod) return;
  const g = new THREE.ShapeGeometry(fonts[f].generateShapes(s, size), 2);
  g.computeBoundingBox();
  const b = g.boundingBox!,
    mid = (b.min.x + b.max.x) / 2,
    q = wide && b.max.x - b.min.x > wide ? wide / (b.max.x - b.min.x) : 1,
    p = g.getAttribute('position'),
    // in a house that is built the other way round, letters still read from left to right
    way = k.mirrored ? -1 : 1,
    v: { p: V3; n: V3; u: number; v: number }[] = [];
  for (let i = 0; i < p.count; i++) v.push({ p: [(p.getX(i) - mid) * q * way, p.getY(i) * q, 0], n: [0, 0, 1], u: 0, v: 0 });
  const ix = [...g.index!.array];
  if (way < 0) ix.reverse();
  if (!o.round) return k.mesh(v, ix, paint);
  onto(
    k,
    Array.from({ length: ix.length / 3 }, (_, i) => [0, 1, 2].flatMap((j) => v[ix[i * 3 + j]].p.slice(0, 2))),
    paint,
    o.round,
  );
}
/** A board with a name on it, both sides if it hangs free. */
export function sign(
  k: Kit,
  s: string[],
  w: number,
  h: number,
  back: string,
  fore: string,
  o: { size?: number; both?: boolean; f?: 'serif' | 'sans' } = {},
) {
  const b = P('paint', back, { u: 0.7 });
  k.box([w, h, 0.05], [0, 0, 0], b, { cut: false });
  if (k.lod === 0)
    for (const y of [-1, 1]) k.box([w + 0.05, 0.035, 0.075], [0, (y * h) / 2, 0], P('paint', shadeOf(back, 0.75)), { cut: false });
  const size = o.size ?? (h / s.length) * 0.5;
  for (const r of o.both ? [0, 180] : [0])
    k.at(0, 0, 0, r, () =>
      s.forEach((line, i) =>
        k.at(0, h / 2 - ((i + 0.5) * h) / s.length - size * 0.36, 0.027, 0, () => text(k, line, size, P('flat', fore), o.f, w * 0.88)),
      ),
    );
}

// ------------------------------------------------------------------ furniture (only close up)
const F = (c: string) => P('timber', c, { u: 0.8 });
export function table(k: Kit, x: number, z: number, ry = 0, l = 1.6, w = 0.8, c = '#a98a68', y = 0) {
  if (k.lod) return;
  k.at(x, y, z, ry, () => {
    k.box([l, 0.05, w], [0, 0.76, 0], F(c), { cut: false });
    for (const a of [-1, 1])
      for (const b of [-1, 1]) k.box([0.07, 0.74, 0.07], [a * (l / 2 - 0.07), 0.37, b * (w / 2 - 0.07)], F(c), { cut: false });
    k.box([l - 0.2, 0.09, 0.03], [0, 0.69, w / 2 - 0.07], F(c), { cut: false });
    k.box([l - 0.2, 0.09, 0.03], [0, 0.69, -w / 2 + 0.07], F(c), { cut: false });
    k.cbox([l, 0.78, w], [0, 0.39, 0]);
  });
}
export function chair(k: Kit, x: number, z: number, ry = 0, c = '#8c6d4f', y = 0) {
  if (k.lod) return;
  k.at(x, y, z, ry, () => {
    k.box([0.42, 0.035, 0.42], [0, 0.45, 0], F(c), { cut: false });
    for (const a of [-1, 1]) {
      k.box([0.04, 0.45, 0.04], [a * 0.18, 0.22, 0.18], F(c), { cut: false });
      k.box([0.04, 0.98, 0.04], [a * 0.18, 0.49, -0.19], F(c), { cut: false });
    }
    for (const h of [0.62, 0.76, 0.92]) k.box([0.34, 0.06, 0.022], [0, h, -0.19], F(c), { cut: false });
  });
}
export function bed(k: Kit, x: number, z: number, ry = 0, y = 0, two = true, cover = '#7a3b34') {
  if (k.lod) return;
  const w = two ? 1.5 : 0.95;
  k.at(x, y, z, ry, () => {
    k.box([w, 0.3, 1.95], [0, 0.3, 0], F('#7d624a'), { cut: false });
    k.box([w - 0.06, 0.2, 1.9], [0, 0.53, 0], P('cloth', '#e8e2d6'), { cut: false });
    k.box([w + 0.02, 0.09, 1.3], [0, 0.62, 0.32], P('cloth', cover), { cut: false });
    for (const a of two ? [-0.36, 0.36] : [0]) k.box([0.6, 0.13, 0.38], [a, 0.68, -0.72], P('cloth', '#f4f0e8'), { cut: false, rx: -8 });
    k.box([w + 0.04, 1.05, 0.06], [0, 0.55, -1.0], F('#7d624a'), { cut: false });
    k.box([w + 0.04, 0.55, 0.06], [0, 0.3, 1.0], F('#7d624a'), { cut: false });
    k.cbox([w, 0.65, 2], [0, 0.33, 0]);
  });
}
const CLOTHS = [
    '#3b2320',
    '#2a312a',
    '#252d3a',
    '#54442b',
    '#3a2c22',
    '#4b453c',
    '#4f2522',
    '#1f2527',
    '#5f5b4d',
    '#37453f',
    '#6a5232',
    '#7f7762',
  ],
  LABELS = ['#a88d52', '#b9b29e', '#857a60', '#1d1b19'];
/**
 * Books on a board from x0 to x1: thin volumes with rounded backs, some in sets, some with a label, and here and
 * there a gap where the next one leans or a few lie flat.
 */
function books(k: Kit, x0: number, x1: number, y: number, room: number) {
  const paper = P('flat', '#9c937c');
  let x = x0,
    last: { x: number; h: number; d: number; c: string } | null = null;
  const side = (at: number, h: number, d: number, c: string, way: 1 | -1) =>
      k.poly(
        way < 0
          ? [
              [at, y, -0.06],
              [at, y, d],
              [at, y + h, d],
              [at, y + h, -0.06],
            ]
          : [
              [at, y, d],
              [at, y, -0.06],
              [at, y + h, -0.06],
              [at, y + h, d],
            ],
        P('cloth', c, { u: 0.5 }),
        { cut: false },
      ),
    end = () => {
      if (last) side(last.x, last.h, last.d, last.c, 1);
      last = null;
    },
    book = (w: number, h: number, d: number, c: string, label: string | null, lean = 0) => {
      const sn = Math.sin(lean),
        cs = Math.cos(lean),
        foot = x + h * sn,
        at = (a: number, b: number, z: number): [number, number, number] => [foot + a * cs - b * sn, y + a * sn + b * cs, z],
        // the back of a book is a little round, which only its light shows
        back = (b0: number, b1: number, col: string) =>
          k.mesh(
            [
              { p: at(0, b0, d), n: [-0.6, 0, 0.8], u: x, v: b0 },
              { p: at(w, b0, d), n: [0.6, 0, 0.8], u: x + w, v: b0 },
              { p: at(w, b1, d), n: [0.6, 0, 0.8], u: x + w, v: b1 },
              { p: at(0, b1, d), n: [-0.6, 0, 0.8], u: x, v: b1 },
            ],
            [0, 1, 2, 0, 2, 3],
            P('cloth', col, { u: 0.5 }),
          );
      if (label) {
        back(0, h * 0.64, c);
        back(h * 0.64, h * 0.8, label);
        back(h * 0.8, h, c);
      } else back(0, h, c);
      k.poly([at(0, h, d), at(w, h, d), at(w, h, -0.06), at(0, h, -0.06)], paper, { cut: false });
      if (lean) {
        end();
        for (const a of [0, w]) {
          const f: [number, number, number][] = [at(a, 0, -0.06), at(a, 0, d), at(a, h, d), at(a, h, -0.06)];
          k.poly(a ? f.reverse() : f, P('cloth', c, { u: 0.5 }), { cut: false });
        }
        x = foot + w * cs + 0.004;
        return;
      }
      if (last && (last.h > h + 0.004 || last.d > d + 0.004)) end();
      if (!last || last.h < h - 0.004 || last.d < d - 0.004) side(x, h, d, c, -1);
      last = { x: x + w, h, d, c };
      x += w + 0.0015;
    },
    c = () => k.pick(CLOTHS),
    some = (p: number) => (k.rnd() < p ? k.pick(LABELS) : null),
    size = (): [number, number, number] => [
      0.018 + k.rnd() ** 2 * 0.036,
      Math.min(room - 0.03, 0.18 + k.rnd() * 0.09),
      0.085 + k.rnd() * 0.035,
    ];
  while (x < x1 - 0.06) {
    const r = k.rnd();
    if (r < 0.06 && x < x1 - 0.3) {
      end();
      let up = y;
      for (let n = 2 + Math.floor(k.rnd() * 3); n > 0; n--) {
        const w = 0.2 + k.rnd() * 0.05,
          t = 0.022 + k.rnd() * 0.028;
        k.box([w, t, 0.17], [x + 0.15 + k.rnd() * 0.01, up + t / 2, 0.025], P('cloth', c(), { u: 0.5 }), { cut: false, skip: 'zy' });
        up += t;
      }
      x += 0.3;
    } else if (r < 0.13 && last && x < x1 - 0.2) {
      const [w, h, d] = size();
      book(w, Math.min(h, (last as { h: number }).h), d, c(), some(0.4), 0.14 + k.rnd() * 0.14);
    } else if (r > 0.76) {
      const [w, h, d] = size(),
        col = c(),
        label = some(0.8);
      for (let n = 3 + Math.floor(k.rnd() * 6); n > 0 && x < x1 - w - 0.02; n--) book(w + 0.012, h + 0.01, d, col, label);
    } else book(...size(), c(), some(0.4));
  }
  end();
}
export function shelf(
  k: Kit,
  x: number,
  z: number,
  ry = 0,
  y = 0,
  w = 1.2,
  h = 2.1,
  c = '#7a5d43',
  fill: 'books' | 'jars' | 'none' = 'books',
) {
  if (k.lod) return;
  k.at(x, y, z, ry, () => {
    k.box([w, h, 0.03], [0, h / 2, -0.15], F(c), { cut: false });
    for (const a of [-1, 1]) k.box([0.04, h, 0.32], [a * (w / 2), h / 2, 0], F(c), { cut: false });
    const n = Math.round(h / (fill === 'books' ? 0.34 : 0.4));
    for (let i = 0; i <= n; i++) {
      const yy = (i / n) * (h - 0.04) + 0.02;
      k.box([w, 0.03, 0.32], [0, yy, 0], F(c), { cut: false });
      if (i === n || fill === 'none') continue;
      if (fill === 'books') {
        books(k, -w / 2 + 0.03, w / 2 - 0.03, yy + 0.015, (h - 0.04) / n - 0.03);
        continue;
      }
      let xx = -w / 2 + 0.04;
      while (xx < w / 2 - 0.1) {
        const r = 0.045 + k.rnd() * 0.03,
          bh = 0.12 + k.rnd() * 0.14;
        if (k.rnd() > 0.25)
          k.lathe(
            [
              [r, 0],
              [r, bh * 0.7],
              [r * 0.4, bh * 0.85],
              [r * 0.4, bh],
              [0, bh],
            ],
            [xx + r, yy + 0.015, 0],
            P('glass', k.pick(['#4c5b3a', '#6a4a2a', '#b9b29c', '#39444c'])),
            7,
          );
        xx += r * 2 + 0.03;
      }
    }
    k.cbox([w, h, 0.34], [0, h / 2, 0]);
  });
}
export function hearth(k: Kit, x: number, z: number, ry = 0, y = 0, stone = P('marble', '#d8d2c4'), breast = true, H = 3) {
  // the origin is on the wall; a chimney breast stands in front of it
  const a = (ry * Math.PI) / 180,
    q = breast ? 0.42 : 0;
  k.at(x + Math.sin(a) * q, y, z + Math.cos(a) * q, ry, () => {
    if (breast) k.box([1.7, H, 0.42], [0, H / 2, -0.21], LIME, { fix: true, col: true, skip: 'zyY' });
    if (k.lod) return;
    for (const s of [-1, 1]) k.box([0.2, 1.05, 0.16], [s * 0.6, 0.52, 0.07], stone, { cut: false });
    k.box([1.4, 0.18, 0.16], [0, 1.12, 0.07], stone, { cut: false });
    k.box([1.62, 0.06, 0.27], [0, 1.24, 0.1], stone, { cut: false });
    k.box([1.5, 0.05, 0.5], [0, 0.025, 0.25], P('slab', '#6b6862'), { cut: false });
    k.poly(
      [
        [-0.5, 0.05, 0.006],
        [0.5, 0.05, 0.006],
        [0.5, 1.03, 0.006],
        [-0.5, 1.03, 0.006],
      ],
      P('flat', '#0f0c0a'),
      { cut: false },
    );
    for (let i = 0; i < 4; i++)
      k.rod(
        [-0.28 + i * 0.07, 0.12 + (i % 2) * 0.07, 0.06],
        [0.24 - i * 0.05, 0.14 + (i % 2) * 0.07, 0.09],
        0.04,
        P('bark', '#4a3626'),
        5,
        true,
      );
    k.box([0.5, 0.03, 0.1], [0, 0.1, 0.07], P('flat', '#ff7a2a', { g: 0.95 }), { cut: false });
    k.lamp(0, 0.6, 0.7, 4.5);
  });
}
export function rug(k: Kit, x: number, z: number, w: number, d: number, c = '#8a3f35', y = 0.02, ry = 0) {
  if (k.lod) return;
  k.at(x, y, z, ry, () => {
    k.box([w, 0.014, d], [0, 0.008, 0], P('carpet', shadeOf(c, 0.6)), { cut: false, skip: 'y' });
    k.box([w - 0.24, 0.016, d - 0.24], [0, 0.009, 0], P('carpet', c), { cut: false, skip: 'y' });
  });
}
export function counter(k: Kit, x: number, z: number, ry: number, l: number, y = 0, c = '#6d4d36') {
  if (k.lod) return;
  k.at(x, y, z, ry, () => {
    k.box([l, 1.0, 0.5], [0, 0.5, 0], F(c), { cut: false });
    k.box([l + 0.12, 0.06, 0.66], [0, 1.03, 0.02], F(shadeOf(c, 0.8)), { cut: false });
    const n = Math.round(l / 0.7);
    for (let i = 0; i < n; i++)
      k.box([l / n - 0.12, 0.7, 0.02], [-l / 2 + ((i + 0.5) * l) / n, 0.5, 0.255], F(shadeOf(c, 1.15)), { cut: false });
    k.cbox([l, 1.06, 0.6], [0, 0.53, 0]);
  });
}
export function stool(k: Kit, x: number, z: number, y = 0, h = 0.7, c = '#7a5a3e') {
  if (k.lod) return;
  k.cyl(0.17, 0.045, [x, y + h, z], F(c), 10);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.6;
    k.rod([x + Math.sin(a) * 0.17, y, z + Math.cos(a) * 0.17], [x + Math.sin(a) * 0.1, y + h, z + Math.cos(a) * 0.1], 0.017, F(c), 5);
  }
}
/** Ring of candles or a glass lamp from the ceiling. */
export function pendant(k: Kit, x: number, y: number, z: number, len = 0.8, r = 6) {
  if (k.lod === 0) {
    k.rod([x, y, z], [x, y - len, z], 0.012, P('paint', '#2a2927'), 5);
    k.lathe(
      [
        [0.02, 0.1],
        [0.19, 0],
        [0.2, -0.01],
      ],
      [x, y - len, z],
      P('paint', '#34453a'),
      12,
    );
    k.lathe(
      [
        [0, -0.09],
        [0.05, -0.06],
        [0.06, 0],
        [0.03, 0.05],
      ],
      [x, y - len, z],
      P('flat', '#ffe0ae', { g: 1 }),
      8,
    );
  }
  k.lamp(x, y - len - 0.2, z, r);
}
/** Coat of beams under a ceiling. */
export function joists(k: Kit, x0: number, x1: number, z0: number, z1: number, y: number, c = '#8a7462', gap = 1.5) {
  if (k.lod === 2) return;
  const n = Math.max(1, Math.round((x1 - x0) / gap));
  for (let i = 1; i < n; i++)
    k.box([0.18, 0.2, z1 - z0], [x0 + ((x1 - x0) * i) / n, y - 0.1, (z0 + z1) / 2], P('planks', c), { skip: 'YzZ' });
}
void beam;
