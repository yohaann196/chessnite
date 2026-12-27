/** Sherwood, Benbow Harbour, Howards End and Sleepy Hollow. */
import { type Hole, type Kit, P, type Paint, type Plan, type V3 } from './kit.ts';
import { beam, chimney, deck, door, IRON, mould, quoins, rail, roof, shadeOf, stairs, wallLamp, WHITE, win, type WinStyle } from './parts.ts';
import { band, bed, BOARDS, chair, cornice, counter, CROWN, hearth, joists, LIME, pendant, rug, shelf, shell, sign, stool, table, text } from './shell.ts';

export const OAKEN = '#a08c78',
  oak = P('planks', OAKEN),
  THATCHED = P('thatch', '#a58e63');

/** Triangles of wall under a roof whose ridge runs along x. */
export function gables(k: Kit, X: number, Z: number, y: number, rise: number, t: number, out: Paint, inn: Paint | null, w?: { w: number; h: number; y: number; style?: WinStyle; arch?: Hole['arch'] } | null, sides = [1, -1]) {
  for (const s of sides)
    k.at(s * X, 0, 0, s * 90, () => {
      if (!w) return k.gable(Z * 2, y, rise, t, out, inn);
      const a = w.w / 2,
        yy = y + w.y;
      k.gable(Z * 2, y, rise, t, out, inn, [[[-a, yy], [a, yy], [a, yy + w.h], [-a, yy + w.h]]]);
      k.at(0, yy, 0, 0, () => win({ glass: !inn, ...w.style })(k, { x: 0, y: yy, w: w.w, h: w.h }));
    });
}
/** A small roofed window on a slope that climbs towards -z by `slope`. The origin is where its front wall meets the tiles. */
export function dormer(k: Kit, o: { w: number; h: number; slope: number; roof: Paint; wall: Paint; style?: WinStyle; rise?: number; trim?: string }) {
  const { w, h, slope: s } = o,
    r = o.rise ?? w * 0.42,
    a = w / 2,
    v = 0.16,
    q = (r / a) * v,
    tr = P('paint', o.trim ?? WHITE);
  k.wall([-a, 0], [a, 0], -0.25, h, 0.12, o.wall, null, [{ x: a, y: 0.12, w: w - 0.34, h: h - 0.22, fill: win({ glass: true, nx: 2, ny: 2, recess: 0.05, ...o.style }) }], { col: false });
  k.poly([[-a, h, 0], [a, h, 0], [0, h + r, 0]], o.wall);
  for (const e of [-1, 1]) {
    const side: V3[] = [[e * a, -0.25, 0], [e * a, h, 0], [e * a, h, -h / s]];
    k.poly(e > 0 ? side.reverse() : side, o.wall);
    const p: V3[] = [[e * (a + v), h - q, v], [0, h + r, v], [0, h + r, -(h + r) / s], [e * (a + v), h - q, -(h - q) / s]];
    k.poly(e > 0 ? p : [...p].reverse(), o.roof, { ux: [0, 0, e], uy: [-e * a, r, 0].map((c) => c / Math.hypot(a, r)) as V3 });
    k.poly((e > 0 ? [...p].reverse() : p).map(([x, y, z]): V3 => [x, y - 0.05, z]), tr, { cut: false });
    if (k.lod < 2) beam(k, [e * (a + v), h - q - 0.02, v], [0, h + r - 0.02, v], 0.05, 0.13, tr);
  }
  if (k.solid) {
    k.cpoly([[-a, 0, 0], [a, 0, 0], [a, h, 0], [-a, h, 0]]);
    for (const e of [-1, 1]) k.cpoly([[e * a, h, 0], [0, h + r, 0], [0, h + r, -(h + r) / s], [e * a, h, -h / s]]);
  }
}
/** Posts, rails and braces in front of a plastered wall; `xs` are post positions from the wall's middle. */
function frame(k: Kit, L: number, y0: number, y1: number, xs: number[], braces: [number, number][] = [], rails: number[] = [], p = oak) {
  for (const x of xs) k.box([0.19, y1 - y0, 0.07], [x, (y0 + y1) / 2, 0.012], p, { skip: 'z' });
  k.box([L + 0.05, 0.19, 0.08], [0, y1 - 0.095, 0.014], p, { skip: 'z' });
  k.box([L + 0.05, 0.17, 0.08], [0, y0 + 0.085, 0.014], p, { skip: 'z' });
  for (const y of rails) k.box([L, 0.14, 0.066], [0, y, 0.01], p, { skip: 'z' });
  if (k.lod < 2) for (const [a, b] of braces) beam(k, [a, y0 + 0.1, 0.01], [b, y1 - 0.2, 0.01], 0.066, 0.15, p);
}

// ------------------------------------------------------------------ Sherwood
/** Timber frame on a stone foot, lime plaster, clay tiles. One room and a loft. */
export const cottage: Plan = (k) => {
  const w = 7.6,
    l = 6.2,
    foot = 0.62,
    h = 3.0,
    t = 0.28,
    X = w / 2,
    Z = l / 2,
    fill = P('plaster', '#eadfc9'),
    stone = P('rubble', '#e2dacd'),
    rise = 3.3,
    FR = '#6d5a48',
    W = (x: number, ww = 1.25): Hole => ({ x, y: 0.98, w: ww, h: 1.25, jamb: oak, fill: win({ frame: FR, nx: ww > 1.4 ? 3 : 2, ny: 3, sill: oak, recess: 0.07 }) }),
    D: Hole = { x: 2.6, y: 0.02, w: 1.3, h: 2.25, jamb: oak, fill: door({ kind: 'plank', leaf: '#8f7c68', frame: '#7c6652', open: 105, step: P('granite', '#cfc9bd') }) };
  const walls: [[number, number], [number, number], Hole[]][] = [
    [[-X, Z], [X, Z], [D, W(5.6, 1.5)]],
    [[X, Z], [X, -Z], [W(l / 2, 1.3)]],
    [[X, -Z], [-X, -Z], [W(2.0), W(5.4)]],
    [[-X, -Z], [-X, Z], []],
  ];
  for (const [a, b, holes] of walls) k.wall(a, b, -1, h, t, fill, LIME, holes);
  band(k, X, Z, -1.1, foot, 0.07, stone, [[0, 1.95, 3.25]]);
  k.at(0, 0, Z, 0, () => frame(k, w, foot, h, [-X + 0.1, -1.95, -0.35, 0.92, 2.7, X - 0.1], [[-X + 0.2, -2.05]]));
  k.at(0, 0, -Z, 180, () => frame(k, w, foot, h, [-X + 0.1, -2.36, -0.95, 0.95, 2.36, X - 0.1], [[-X + 0.2, -2.46], [X - 0.2, 2.46]]));
  for (const s of [1, -1]) k.at(s * X, 0, 0, s * 90, () => frame(k, l, foot, h, [-Z + 0.1, -0.78, 0.78, Z - 0.1], [[-Z + 0.2, -0.88], [Z - 0.2, 0.88]]));
  gables(k, X, Z, h, rise * 0.985, t, P('siding', '#b3a08a'), P('siding', '#b3a08a'), { w: 0.9, h: 0.95, y: 0.75, style: { frame: FR, nx: 2, ny: 2, sill: oak, recess: 0.05 } });
  deck(k, -X + t, X - t, -Z + t, Z - t, 0.02, 0.2, BOARDS, stone);
  deck(k, -X + t, X - t, -Z + t, Z - t, h, 0.16, BOARDS, P('planks', '#c9b7a0'), [-X + t, -X + t + 1.15, -Z + 0.5, 1.25]);
  joists(k, -X + 1.6, X, -Z + t, Z - t, h - 0.16);
  k.at(-X + t + 0.58, 0.02, 1.95, 0, () => stairs(k, { w: 1.05, rise: h - 0.02, run: 3.6, paint: BOARDS, rail: '#8f7860', right: true }));
  rail(k, [-X + t + 1.15, h, 1.25], [-X + t + 1.15, h, -Z + 0.5], { post: '#8f7860' });
  roof(k, { l: w, w: l, y: h, rise, over: 0.55, verge: 0.38, paint: P('tiles', '#e6d3c4'), trim: '#6d5a48', gutter: null, under: P('planks', '#b9a690') });
  chimney(k, X - 0.75, -0.9, 0, h + rise + 0.95, { w: 0.95, d: 0.7, paint: P('brick', '#e6dcd2') });
  hearth(k, X - t - 0.42, -0.9, -90, 0.02, P('brick', '#d9cdc2'), false);
  k.box([1.7, h, 0.42], [X - t - 0.21, h / 2, -0.9], P('brick', '#d9cdc2'), { ry: 90, fix: true, skip: 'yYz', col: true });
  table(k, 0.3, 0.6, 90, 1.5, 0.8, '#a98a68', 0.02);
  chair(k, -0.35, 0.6, 90, '#8c6d4f', 0.02);
  chair(k, 0.95, 0.75, -90, '#8c6d4f', 0.02);
  shelf(k, 0.6, -Z + t + 0.18, 0, 0.02, 1.0, 1.8, '#8a6d50', 'jars');
  bed(k, 2.3, -1.6, -90, h, false, '#5c6b4a');
  rug(k, 1.6, -0.9, 1.4, 1.9, '#7a4a3a');
  pendant(k, 0.3, h - 0.16, 0.6, 0.5, 5);
  wallLamp(k, -0.35, 2.35, Z + 0.05);
  k.spot(2.6, 0.02, -2.3, 0);
  k.spot(2.6, h, 1.1, 180);
};
/** Rubble walls with dressed corners, slates, a dormer over the door. */
export const cottage2: Plan = (k) => {
  const X = 4.3,
    Z = 3.2,
    h = 2.85,
    rise = 3.0,
    st = P('rubble', '#d8d2c6'),
    dressed = P('sandstone', '#e9dfca'),
    fr = '#e8e4da',
    sl = rise / Z,
    sty: WinStyle = { frame: fr, nx: 2, ny: 2, sash: true, sill: dressed, lintel: P('blocks', '#e6ddc8') };
  shell(k, {
    w: X * 2,
    d: Z * 2,
    h: [h],
    t: 0.42,
    out: st,
    jamb: dressed,
    foot: undefined,
    win: (s) => (s === 0 ? { xs: [1.7, 6.9], w: 1.05, h: 1.25, style: sty } : s === 2 ? { xs: [2.2, 6.2], w: 1.05, h: 1.25, style: sty } : s === 1 ? { n: 1, w: 1.05, h: 1.25, style: sty } : null),
    doors: [{ side: 0, x: X, w: 1.3, h: 2.25, style: { kind: 'plank', leaf: '#46594d', frame: fr, step: P('granite', '#c8c2b6'), lintel: P('blocks', '#e6ddc8') } }],
    stair: { x: -X + 1.05, z: 1.85, run: 3.4, w: 1.05, upto: 1, rail: '#8f7860' },
  });
  for (const a of [-1, 1]) for (const b of [-1, 1]) quoins(k, a * X, b * Z, 0, h, a, b, dressed);
  gables(k, X, Z, h, rise * 0.985, 0.42, st, LIME, { w: 0.8, h: 1.0, y: 0.5, style: { ...sty, lintel: null } });
  roof(k, { l: X * 2, w: Z * 2, y: h, rise, over: 0.35, verge: 0.18, paint: P('slate', '#cfd2d2'), trim: '#d8d2c4', pipes: [[1, 1], [-1, -1]] });
  for (const x of [-1.9, 1.9]) k.at(x, h + 0.15 + sl * 0.2, Z - 0.35, 0, () => dormer(k, { w: 1.35, h: 1.15, slope: sl, roof: P('slate', '#cfd2d2'), wall: LIME, trim: fr }));
  for (const s of [-1, 1]) chimney(k, s * (X - 0.42), 0, h, h + rise + 0.85, { w: 0.62, d: 1.0, paint: P('rubble', '#d8d2c6'), pots: s > 0 ? 2 : 1 });
  // slate hood over the door
  k.box([1.9, 0.05, 0.75], [0, 2.72, Z + 0.34], P('slate', '#cfd2d2'), { rx: 14 });
  for (const s of [-1, 1]) beam(k, [s * 0.8, 2.25, Z + 0.02], [s * 0.8, 2.6, Z + 0.5], 0.07, 0.09, oak);
  hearth(k, X - 0.42, 0, -90, 0.02, dressed, true, h);
  table(k, 1.3, -1.2, 0, 1.6, 0.85, '#b39672', 0.02);
  for (const x of [0.9, 1.7]) chair(k, x, -0.5, 180, '#8c6d4f', 0.02);
  chair(k, 2.9, 1.3, -130, '#8c6d4f', 0.02);
  rug(k, 2.6, 0.2, 1.5, 2.2, '#4d5a4a');
  shelf(k, -1.0, -Z + 0.6, 0, 0.02, 1.2, 2.0, '#84664a', 'jars');
  bed(k, 2.2, -0.4, -90, h, true, '#8a5a3a');
  k.spot(-0.2, 0.02, -2.2, 0);
  k.spot(3.2, h, 1.2, 200);
};
/** The Blue Boar: a coaching inn with an upper floor that leans out over the street. */
export const inn: Plan = (k) => {
  const X = 6.6,
    Z = 4.4,
    h0 = 3.05,
    h1 = 2.8,
    j = 0.42,
    rise = 3.7,
    st = P('rubble', '#dcd4c6'),
    fill = P('plaster', '#f0e6d2'),
    FR = '#6d5a48',
    tiles = P('tiles', '#e0cdbd'),
    sty: WinStyle = { frame: FR, nx: 2, ny: 3, sill: oak, recess: 0.08 };
  shell(k, {
    w: X * 2,
    d: Z * 2,
    h: [h0],
    t: 0.4,
    out: st,
    jamb: oak,
    win: (s) => (s === 0 ? { xs: [1.8, 4.2, 9.4, 11.6], w: 1.3, h: 1.35, style: { ...sty, lintel: oak } } : s === 2 ? { xs: [3, 10], w: 1.3, h: 1.35, style: { ...sty, lintel: oak } } : { n: 1, w: 1.3, h: 1.35, style: { ...sty, lintel: oak } }),
    doors: [
      { side: 0, x: X, w: 1.6, h: 2.35, style: { kind: 'plank', leaf: '#5d4a3a', frame: '#6d5a48', two: false, step: P('granite', '#c8c2b6'), lintel: oak } },
      { side: 2, x: 6.6, w: 1.3, h: 2.25, style: { kind: 'plank', leaf: '#6d5a48', frame: '#6d5a48', lintel: oak } },
    ],
    stair: { x: -X + 1.1, z: 2.6, run: 3.8, w: 1.15, upto: 1, rail: '#7d6650' },
    ceil: P('plaster', '#d9cfba'),
  });
  // upper floor, wider than the one below
  const U = X + j,
    V = Z + j,
    t = 0.26,
    y1 = h0 + h1,
    W = (x: number): Hole => ({ x, y: h0 + 0.85, w: 1.35, h: 1.35, jamb: oak, fill: win({ ...sty, nx: 3 }) });
  k.wall([-U, V], [U, V], h0, y1, t, fill, LIME, [1.9, 4.9, 9.14, 12.14].map(W));
  k.wall([U, V], [U, -V], h0, y1, t, fill, LIME, [2.4, 7.2].map(W));
  k.wall([U, -V], [-U, -V], h0, y1, t, fill, LIME, [2.6, 7.0, 11.4].map(W));
  k.wall([-U, -V], [-U, V], h0, y1, t, fill, LIME, [2.4, 7.2].map(W));
  for (const [z, r] of [[V, 0], [-V, 180]]) k.at(0, 0, z, r, () => frame(k, U * 2, h0, y1, r ? [-U + 0.1, -5.4, -3.4, -1, 1, 3.4, 5.4, U - 0.1] : [-U + 0.1, -4.4, -2.9, -1.4, 0, 1.4, 2.9, 4.4, U - 0.1], r ? [] : [[-0.1, -1.3], [0.1, 1.3]], [h0 + 0.75]));
  for (const s of [1, -1]) k.at(s * U, 0, 0, s * 90, () => frame(k, V * 2, h0, y1, [-V + 0.1, -3.2, -1.6, 0, 1.6, 3.2, V - 0.1], [[-0.1, -1.5], [0.1, 1.5]], [h0 + 0.75]));
  for (const s of [1, -1]) {
    k.poly(s > 0 ? [[-U, h0, V], [-U, h0, Z - 0.1], [U, h0, Z - 0.1], [U, h0, V]] : [[-U, h0, -Z + 0.1], [-U, h0, -V], [U, h0, -V], [U, h0, -Z + 0.1]], P('planks', '#a89581'), { nor: [0, -1, 0] });
    k.poly(s > 0 ? [[X - 0.1, h0, V], [X - 0.1, h0, -V], [U, h0, -V], [U, h0, V]] : [[-U, h0, V], [-U, h0, -V], [-X + 0.1, h0, -V], [-X + 0.1, h0, V]], P('planks', '#a89581'), { nor: [0, -1, 0] });
    if (k.lod < 2) for (let i = 0; i < 12; i++) k.box([0.14, 0.17, j + 0.2], [-U + 0.55 + (i * (2 * U - 1.1)) / 11, h0 - 0.08, s * (Z + j / 2)], oak, { cut: false });
  }
  deck(k, -U + t, U - t, -V + t, V - t, h0 + 0.01, 0.03, BOARDS, P('plaster', '#d9cfba'), [-X + 0.5, -X + 1.7, -1.2, 1.84]);
  deck(k, -U + t, U - t, -V + t, V - t, y1, 0.18, P('planks', '#c0ae98'), P('plaster', '#e4ddcf'));
  gables(k, U, V, y1, rise * 0.985, t, P('siding', '#b3a08a'), null, { w: 1.1, h: 1.0, y: 0.7, style: { frame: FR, nx: 2, ny: 2, glass: true } });
  roof(k, { l: U * 2, w: V * 2, y: y1, rise, over: 0.5, verge: 0.4, paint: tiles, trim: '#6d5a48', gutter: '#4b4a47', under: P('planks', '#b9a690') });
  const sl = rise / V;
  for (const x of [-3.7, 0, 3.7]) k.at(x, y1 + 0.35, V - 0.35 / sl, 0, () => dormer(k, { w: 1.7, h: 1.25, slope: sl, roof: tiles, wall: fill, trim: '#6d5a48', style: { frame: FR } }));
  chimney(k, -X + 0.6, -1.6, h0, y1 + rise + 1.0, { w: 1.0, d: 1.2, paint: P('brick', '#e6dcd2'), pots: 3 });
  chimney(k, X - 0.6, 1.4, h0, y1 + rise + 0.6, { w: 1.0, d: 0.8, paint: P('brick', '#e6dcd2') });
  // taproom
  hearth(k, X - 0.42, 0, -90, 0.02, P('blocks', '#d8d0bf'), true, h0);
  counter(k, 1.2, -2.3, 0, 4.4, 0.02);
  for (const x of [-0.3, 0.8, 1.9, 2.9]) stool(k, x, -1.55, 0.02);
  shelf(k, 0.3, -Z + 0.58, 0, 0.02, 1.7, 2.1, '#6f543c', 'jars');
  shelf(k, 2.2, -Z + 0.58, 0, 0.02, 1.7, 2.1, '#6f543c', 'jars');
  for (const [x, z] of [[-2.4, 2.1], [2.7, 2.2], [-2.2, -2.6]]) {
    table(k, x, z, 0, 1.5, 0.85, '#8d6f52', 0.02);
    for (const a of [-0.4, 0.4]) {
      chair(k, x + a, z + 0.65, 180, '#7a5a3e', 0.02);
      chair(k, x + a, z - 0.65, 0, '#7a5a3e', 0.02);
    }
  }
  joists(k, -X + 1.8, X, -Z + 0.4, Z - 0.4, h0 - 0.2, OAKEN, 1.7);
  for (const x of [-2.2, 2.4]) pendant(k, x, h0 - 0.2, 0.6, 0.55, 6);
  // rooms above
  for (const [x, z, r] of [[3.4, -2.9, 0], [5.4, 2.6, 180], [0.2, -2.9, 0]]) bed(k, x, z, r, h0, true, k.pick(['#6d3b34', '#46586a', '#5d6a48']));
  shelf(k, 1.9, V - t - 0.2, 180, h0, 1.1, 1.9);
  rug(k, 1.4, 0.4, 3.2, 2.0, '#6a4238', h0);
  pendant(k, 1.5, y1 - 0.2, 0.4, 0.4, 6);
  // sign on an iron arm, and the name over the door
  k.at(-1.55, h0 + 0.35, V + 0.05, 0, () => {
    k.rod([0, 0.6, 0], [0, 0.6, 1.5], 0.022, P('paint', IRON), 6);
    k.rod([0, -0.1, 0], [0, 0.6, 0.8], 0.016, P('paint', IRON), 6);
    k.at(0, -0.12, 0.95, 90, () => sign(k, ['The', 'Blue Boar'], 1.15, 1.1, '#27405a', '#e2c078', { both: true, size: 0.23 }));
  });
  wallLamp(k, -1.05, 2.3, Z + 0.02);
  wallLamp(k, 1.05, 2.3, Z + 0.02);
  k.spot(4.9, 0.02, -3.3, -40);
  k.spot(6.2, h0, -3.8, -50);
  k.spot(-5.7, h0, -3.8, 40);
};

// ------------------------------------------------------------------ Howards End
export const farmhouse: Plan = (k) => {
  const X = 5.4,
    Z = 3.9,
    h = [3.0, 2.75],
    y1 = h[0] + h[1],
    rise = 3.0,
    br = P('tanbrick', '#e9cfc0'),
    sty: WinStyle = { nx: 3, ny: 4, sash: true, sill: P('sandstone', '#e9e0cc'), lintel: P('tanbrick', '#e3a98d') };
  shell(k, {
    w: X * 2,
    d: Z * 2,
    h,
    t: 0.36,
    out: br,
    foot: { h: 0.45, p: P('brick', '#d8cbc0') },
    win: (s, f) => (s === 0 ? { xs: f ? [1.9, 5.4, 8.9] : [1.9, 8.9], w: 1.15, h: f ? 1.4 : 1.6, y: 0.8, style: sty } : s === 2 ? { xs: [2.2, 8.6], w: 1.15, h: 1.4, style: sty } : { xs: [2.1, 5.7], w: 0.95, h: 1.4, style: { ...sty, nx: 2 } }),
    doors: [
      { side: 0, x: X, w: 1.35, h: 2.55, style: { leaf: '#2f4a4a', light: 0.35, step: P('sandstone', '#e9e0cc') } },
      { side: 2, x: X, w: 1.25, h: 2.25, style: { kind: 'glazed', leaf: '#e6e2d8', lintel: P('tanbrick', '#e3a98d') } },
    ],
    stair: { x: 1.35, z: -0.4, run: 3.4 - 0.4, w: 1.05 },
  });
  if (k.lod < 2) cornice(k, X, Z, y1 - 0.3, [[0, 0], [0.06, 0.02], [0.06, 0.1], [0.12, 0.14], [0.12, 0.28], [0, 0.3]], br);
  gables(k, X, Z, y1, rise * 0.985, 0.36, br, null);
  roof(k, { l: X * 2, w: Z * 2, y: y1, rise, over: 0.42, verge: 0.16, paint: P('tiles', '#dcc9ba'), pipes: [[1, 1], [-1, 1], [1, -1]] });
  for (const s of [-1, 1]) chimney(k, s * (X - 0.5), 0, y1, y1 + rise + 1.0, { w: 0.75, d: 1.5, paint: br, pots: 3 });
  // porch
  const z1 = Z + 1.35;
  for (const s of [-1, 1]) {
    k.box([0.14, 2.6, 0.14], [s * 1.15, 1.3, z1 - 0.1], P('paint', WHITE), { col: true });
    rail(k, [s * 1.15, 0, z1 - 0.15], [s * 1.15, 0, Z + 0.05], { h: 0.85, bar: WHITE });
  }
  k.at(0, 0, Z + 0.68, 0, () => roof(k, { l: 1.35, w: 2.5, y: 2.6, rise: 0.75, over: 0.16, verge: 0.12, paint: P('slate', '#cfd2d2'), gutter: null, rafters: false, t: 0.08 }));
  k.box([2.6, 0.12, 1.5], [0, -0.03, Z + 0.7], P('slab', '#c9c2b4'), { col: true });
  // kitchen left, sitting room right
  for (const f of [0, 1]) {
    const y = f * h[0];
    k.wall([-1.35, Z - 0.36], [-1.35, -Z + 0.36], y, y + h[f] - 0.2, 0.12, LIME, LIME, [{ x: 2.1, y: y + 0.02, w: 1.15, h: 2.15, jamb: P('paint', WHITE), fill: door({ kind: 'none', frame: WHITE }) }]);
  }
  hearth(k, -X + 0.36, 0, 90, 0.02, P('brick', '#d8cbc0'), true, h[0]);
  hearth(k, X - 0.36, 0, -90, 0.02, P('marble', '#e6e0d4'), true, h[0]);
  table(k, -3.2, 1.7, 0, 1.9, 0.95, '#c0a37e', 0.02);
  for (const [x, z, r] of [[-3.7, 2.45, 180], [-2.7, 2.45, 180], [-3.7, 0.95, 0], [-2.7, 0.95, 0]]) chair(k, x, z, r, '#a0805e', 0.02);
  shelf(k, -3.4, -Z + 0.55, 0, 0.02, 1.9, 2.2, '#cfc6b2', 'jars');
  shelf(k, 3.4, -Z + 0.55, 0, 0.02, 2.2, 2.3, '#7a5d43');
  rug(k, 3.3, 0.9, 2.4, 2.8, '#5a4a5e');
  table(k, 3.3, 2.4, 0, 1.2, 0.6, '#7a5d43', 0.02);
  bed(k, -3.4, -1.5, 0, h[0], true, '#8a9a8c');
  bed(k, 4.0, -1.6, 0, h[0], true, '#8a5a4a');
  shelf(k, 4.2, Z - 0.55, 180, h[0], 1.4, 1.9);
  rug(k, -3.4, 0.6, 2.2, 1.5, '#6a5a44', h[0]);
  k.spot(-4.6, 0.02, 3.0, 140);
  k.spot(3.2, h[0], 2.9, 180);
  k.spot(-2.0, h[0], -3.0, 0);
  wallLamp(k, 1.0, 2.2, Z + 0.02);
};
/** Tarred boards on a brick foot, doors wide enough for a hay cart. */
export const barn: Plan = (k) => {
  const X = 7.2,
    Z = 4.6,
    h = 4.3,
    rise = 4.0,
    t = 0.18,
    out = P('siding', '#6a625a'),
    inn = P('siding', '#a8937c'),
    fr = P('planks', '#a48f7a'),
    gate = (x: number): Hole => ({
      x,
      y: 0.02,
      w: 3.6,
      h: 3.7,
      jamb: fr,
      fill: (q) => {
        for (const s of [-1, 1])
          q.at(s * 1.8, 0, 0.03, s * -(s > 0 ? 118 : 104), () => {
            const m = -s * 0.9;
            q.box([1.76, 3.55, 0.06], [m, 1.85, 0], P('planks', '#8d8175'), { fix: true });
            if (q.lod === 0) for (const y of [0.4, 1.9, 3.4]) q.box([1.7, 0.18, 0.04], [m, y, 0.05], fr);
            if (q.lod === 0) for (const y of [0.4, 1.9, 3.4]) q.box([1.7, 0.18, 0.04], [m, y, -0.05], fr);
          });
        q.box([4.0, 0.26, 0.14], [0, 3.84, 0.03], fr);
      },
    });
  k.wall([-X, Z], [X, Z], -1, h, t, out, inn, [gate(X), { x: 2.2, y: 1.6, w: 0.9, h: 0.9, jamb: fr, fill: win({ frame: '#8d8175', nx: 2, ny: 2 }) }, { x: 12.2, y: 1.6, w: 0.9, h: 0.9, jamb: fr, fill: win({ frame: '#8d8175', nx: 2, ny: 2 }) }]);
  k.wall([X, Z], [X, -Z], -1, h, t, out, inn, []);
  k.wall([X, -Z], [-X, -Z], -1, h, t, out, inn, [gate(X)]);
  k.wall([-X, -Z], [-X, Z], -1, h, t, out, inn, [{ x: 6.8, y: 0.02, w: 1.4, h: 2.3, jamb: fr, fill: door({ kind: 'plank', leaf: '#8d8175', frame: '#8d8175' }) }]);
  band(k, X, Z, -1.1, 0.7, 0.05, P('brick', '#d8cbc0'), [[0, X - 1.8, X + 1.8], [2, X - 1.8, X + 1.8], [3, 6.1, 7.5]]);
  gables(k, X, Z, h, rise * 0.985, t, out, inn, { w: 1.5, h: 1.6, y: 0.5, style: { frame: '#8d8175', nx: 1, ny: 1 } });
  roof(k, { l: X * 2, w: Z * 2, y: h, rise, over: 0.4, verge: 0.3, paint: P('corrugated', '#cdbcae'), trim: '#8d8175', ridge: '#7a6a5e', gutter: null, under: P('planks', '#b09c86') });
  k.poly([[-X, 0.03, Z], [X, 0.03, Z], [X, 0.03, -Z], [-X, 0.03, -Z]], P('soil', '#d9c7ad'));
  // frame and hay loft
  for (const x of [-4.8, -2.2, 2.2, 4.8])
    for (const s of [-1, 1]) {
      k.box([0.24, h, 0.24], [x, h / 2, s * 2.3], fr, { col: true });
      if (k.lod < 2) beam(k, [x, h - 1.2, s * 2.3], [x, h - 0.1, s * 1.1], 0.14, 0.16, fr);
    }
  for (const x of [-4.8, -2.2, 2.2, 4.8]) k.box([0.2, 0.26, Z * 2 - 0.4], [x, h - 0.12, 0], fr);
  deck(k, 2.1, X - t, -Z + t, Z - t, h - 2.0 + 0.9, 0.12, P('planks', '#c9b498'), P('planks', '#b09c86'));
  rail(k, [2.1, h - 1.1, -Z + 0.3], [2.1, h - 1.1, 2.2], { post: '#a48f7a', bar: '#a48f7a', gap: 0.6 });
  k.at(1.0 - 2.4, 0.03, 3.6, -90, () => stairs(k, { w: 1.1, rise: h - 1.13, run: 3.5, paint: P('planks', '#c9b498'), rail: null }));
  const bale = (x: number, y: number, z: number, r: number) => {
    k.box([1.15, 0.45, 0.55], [x, y + 0.225, z], P('thatch', '#cdb071', { t: true }), { ry: r, col: true });
    if (k.lod === 0) for (const s of [-0.3, 0.3]) k.at(x, y + 0.225, z, r, () => k.box([0.012, 0.456, 0.556], [s, 0, 0], P('flat', '#7d5f38'), { cut: false }));
  };
  if (k.lod < 2) {
    for (const [x, y, z, r] of [[-5.9, 0.03, -3.4, 4], [-5.9, 0.03, -2.7, -3], [-5.9, 0.48, -3.1, 2], [-4.7, 0.03, -3.5, 88], [5.6, h - 1.1, -3.6, 3], [5.6, h - 1.1, -2.9, -4], [5.7, h - 0.65, -3.3, 0], [4.4, h - 1.1, -3.5, 90]]) bale(x, y, z, r);
  }
  pendant(k, 0, h + 0.6, 0, 1.0, 8);
  k.spot(5.8, h - 1.1, 2.6, -120);
  k.spot(-6.2, 0.03, 0.5, 90);
};
export const windmill: Plan = (k) => {
  const white = P('siding', '#f0ebdf'),
    br = P('tanbrick', '#e3c9ba');
  k.lathe([[4.1, -1], [4.0, 2.6]], [0, 0, 0], br, 24, { col: true, cut: true });
  k.lathe([[4.35, 2.55], [4.35, 2.7], [3.55, 2.7]], [0, 0, 0], P('planks', '#b5a28c'), 24);
  k.lathe([[3.55, 2.7], [2.35, 11.4]], [0, 0, 0], white, 24, { cut: true });
  if (k.solid) k.ccyl(3.1, 8.8, [0, 7, 0]);
  k.lathe([[2.5, 11.3], [2.55, 11.7], [2.3, 12.7], [1.5, 13.6], [0.5, 13.95], [0, 14]], [0, 0, 0], P('slate', '#a9adb0'), 24);
  if (k.lod < 2) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      k.at(Math.sin(a) * 4.28, 2.7, Math.cos(a) * 4.28, (a * 180) / Math.PI, () => k.box([0.07, 0.95, 0.07], [0, 0.47, 0], P('paint', WHITE), { cut: false }));
    }
    k.lathe([[4.24, 3.6], [4.32, 3.6], [4.32, 3.67], [4.24, 3.67], [4.24, 3.6]], [0, 0, 0], P('paint', WHITE), 24);
  }
  for (const [a, y, r] of [[0, 5.2, 3.18], [120, 5.2, 3.18], [240, 7.6, 2.85], [0, 8.6, 2.72], [60, 1.0, 4.02], [300, 1.0, 4.02]])
    k.at(Math.sin((a * Math.PI) / 180) * r, y, Math.cos((a * Math.PI) / 180) * r, a, () => {
      k.box([1.1, 1.4, 0.3], [0, 0.7, 0], P('paint', WHITE), { cut: false });
      k.at(0, 0.1, 0.2, 0, () => win({ glass: true, nx: 2, ny: 3, recess: 0 })(k, { x: 0, y: 0, w: 0.9, h: 1.2 }));
    });
  k.at(0, 0, 4.0, 0, () => {
    k.box([1.6, 2.5, 0.3], [0, 1.25, 0], P('paint', WHITE), { cut: false });
    k.at(0, 0, 0.34, 0, () => door({ kind: 'plank', leaf: '#3f5a50', open: null })(k, { x: 0, y: 0, w: 1.3, h: 2.35 }));
  });
  k.rod([0, 12.3, 1.8], [0, 12.55, 3.5], 0.16, P('plating', '#7a7570'), 8, true);
  wallLamp(k, 1.1, 2.1, 4.05);
};
/** Turns around its own z axis. */
export const sails: Plan = (k) => {
  k.cyl(0.3, 0.4, [0, 0, 0], P('plating', '#7a7570'), 10, { rx: 90 });
  for (let i = 0; i < 4; i++)
    k.at(0, 0, 0.05 * (i % 2), 0, () => {
      k.box([0.2, 8.2, 0.16], [0, 4.1, 0], oak);
      for (const x of k.lod === 2 ? [0.85] : [0.45, 1.1, 1.75]) k.box([0.05, 6.4, 0.05], [x, 4.8, 0], P('paint', WHITE), { cut: false });
      if (k.lod < 2) for (let j = 0; j < 17; j++) k.box([1.75, 0.045, 0.04], [0.9, 1.7 + j * 0.39, 0], P('paint', WHITE), { cut: false });
      k.poly([[0.12, 1.7, -0.03], [1.72, 1.7, -0.03], [1.72, 6.4, -0.03], [0.12, 6.4, -0.03]], P('cloth', '#e9e1cf'));
      k.poly([[1.72, 1.7, -0.035], [0.12, 1.7, -0.035], [0.12, 6.4, -0.035], [1.72, 6.4, -0.035]], P('cloth', '#e9e1cf'));
    }, 0, i * 90);
};

// ------------------------------------------------------------------ Benbow Harbour
const seaside = (o: { name?: string[]; shop?: boolean; storeys?: number; X?: number }): Plan => (k) => {
  const X = o.X ?? 3.7,
    Z = 3.6,
    h = [2.95, 2.65, 2.5].slice(0, o.storeys ?? 2),
    top = h.reduce((a, b) => a + b, 0),
    rise = 2.4,
    wall = P('stucco', '#f3efe6'),
    trim = '#f4f2ec',
    sty: WinStyle = { frame: trim, nx: 2, ny: 4, sash: true, sill: P('slab', '#b9b6ae') };
  shell(k, {
    w: X * 2,
    d: Z * 2,
    h,
    t: 0.34,
    out: wall,
    foot: { h: 0.4, p: P('stucco', '#6f7a80') },
    win: (s, f) =>
      s === 0
        ? f === 0
          ? o.shop
            ? { xs: [X * 2 - 2.2], w: 2.9, h: 1.85, y: 0.62, style: { frame: '#2f4f5a', nx: 4, ny: 2, sill: P('paint', '#2f4f5a') } }
            : { xs: [X * 2 - 2.0], w: 1.2, h: 1.55, y: 0.8, style: { ...sty, shutters: '#4f7484' } }
          : { xs: [1.7, X * 2 - 1.7], w: 1.05, h: 1.45, y: 0.7, style: { ...sty, shutters: o.shop ? null : '#4f7484' } }
        : s === 2
          ? { n: 2, w: 1.0, h: 1.4, style: sty }
          : f
            ? { n: 1, w: 0.9, h: 1.3, style: sty }
            : null,
    doors: [
      { side: 0, x: 1.6, w: 1.3, h: 2.3, style: { leaf: o.shop ? '#2f4f5a' : '#a2452f', frame: trim, kind: o.shop ? 'glazed' : 'panel', step: P('slab', '#c2beb4') } },
      { side: 2, x: X, w: 1.25, h: 2.25, style: { kind: 'plank', leaf: '#6f7a80', frame: trim } },
    ],
    stair: { x: -X + 1.0, z: 1.5, run: 3.3 - 0.3, w: 1.0 },
  });
  gables(k, X, Z, top, rise * 0.985, 0.34, wall, null);
  roof(k, { l: X * 2, w: Z * 2, y: top, rise, over: 0.3, verge: 0.12, paint: P('slate', '#c4c9cc'), trim, pipes: [[1, 1], [-1, -1]] });
  const sl = rise / Z;
  if (!o.shop) k.at(0.9, top + 0.3, Z - 0.45, 0, () => dormer(k, { w: 1.3, h: 1.05, slope: sl, roof: P('slate', '#c4c9cc'), wall }));
  chimney(k, X - 0.42, -0.6, top, top + rise + 0.8, { w: 0.6, d: 1.0, paint: P('brick', '#e0d3c8'), pots: 2 });
  if (o.name) {
    k.at(o.shop ? 0 : 0.7, 2.68, Z + 0.06, 0, () => sign(k, o.name!, o.shop ? X * 2 - 0.3 : 4.2, 0.46, o.shop ? '#2f4f5a' : '#23303a', '#efe3c4', { size: 0.24 }));
    if (o.shop) awning(k, 1.45 + 0.1, 2.5, Z + 0.04, 3.2, 1.2, '#e8e2d2', '#5d7f8a');
  }
  if (o.shop) {
    counter(k, 1.6, -0.9, 0, 2.6, 0.02, '#8d6f52');
    shelf(k, 1.0, -Z + 0.53, 0, 0.02, 1.8, 2.2, '#84664a', 'jars');
    shelf(k, X - 0.53, 1.2, -90, 0.02, 1.8, 2.2, '#84664a', 'jars');
  } else {
    hearth(k, X - 0.34, -0.6, -90, 0.02, P('slab', '#d0ccc2'), true, h[0]);
    table(k, 1.1, 1.3, 90, 1.4, 0.8, '#b39672', 0.02);
    chair(k, 0.4, 1.3, 90, '#8c6d4f', 0.02);
    chair(k, 1.8, 1.4, -90, '#8c6d4f', 0.02);
    rug(k, 1.4, -0.7, 1.8, 1.8, '#3f5a6a');
  }
  bed(k, X - 1.3, -1.7, 0, h[0], true, '#3f5a6a');
  shelf(k, 1.0, Z - 0.52, 180, h[0], 0.9, 1.8);
  if (h.length > 2) bed(k, X - 1.3, 1.4, 180, h[0] + h[1], true, '#8a5a3a');
  k.spot(X - 0.9, 0.02, Z - 0.9, 200);
  k.spot(0.3, h[0], -Z + 0.8, 0);
  wallLamp(k, 0.65 - X + 1.95, 2.15, Z + 0.02);
};
export const harbour = seaside({});
export const harbourshop = seaside({ shop: true, name: ['SHIP CHANDLER'] });
export const tavern = seaside({ storeys: 3, X: 4.8, name: ['Admiral Benbow'] });
/** Striped canvas over a shop window: centre x, top height, wall z, width, reach. */
export function awning(k: Kit, x: number, y: number, z: number, w: number, r: number, a: string, b: string) {
  const n = k.lod === 2 ? 1 : Math.round(w / 0.32),
    dy = r * 0.45;
  for (let i = 0; i < n; i++) {
    const x0 = x - w / 2 + (w * i) / n,
      x1 = x0 + w / n,
      p = P('cloth', i % 2 ? b : a);
    k.poly([[x0, y - dy, z + r], [x1, y - dy, z + r], [x1, y, z], [x0, y, z]], p);
    k.poly([[x1, y - dy, z + r], [x0, y - dy, z + r], [x0, y, z], [x1, y, z]], p, { nor: [0, -1, 0] });
    k.poly([[x0, y - dy - 0.2, z + r + 0.01], [x1, y - dy - 0.2, z + r + 0.01], [x1, y - dy, z + r], [x0, y - dy, z + r]], p);
    k.poly([[x1, y - dy - 0.2, z + r], [x0, y - dy - 0.2, z + r], [x0, y - dy, z + r], [x1, y - dy, z + r]], p, { nor: [0, 0, -1] });
  }
  if (k.lod === 0) for (const s of [-1, 1]) k.rod([x + (s * w) / 2, y - dy, z + r], [x + (s * w) / 2, y - 0.7, z], 0.013, P('paint', IRON), 5);
}
export const lighthouse: Plan = (k) => {
  const white = P('stucco', '#f4f1ea'),
    red = P('stucco', '#a5402f'),
    st = P('blocks', '#d9d4c8');
  k.lathe([[3.7, -1.5], [3.6, 0.9]], [0, 0, 0], st, 28, { col: true, cut: true });
  k.lathe([[3.7, 0.9], [3.7, 1.0], [3.1, 1.05]], [0, 0, 0], st, 28);
  const r = (y: number) => 3.1 - ((y - 1) / 17) * 1.05;
  for (const [a, b, p] of [[1, 6.6, white], [6.6, 12.2, red], [12.2, 18, white]] as [number, number, Paint][]) k.lathe([[r(a), a], [r(b), b]], [0, 0, 0], p, 28, { cut: true });
  if (k.solid) k.ccyl(2.6, 17, [0, 9.5, 0]);
  k.lathe([[2.05, 17.6], [2.3, 17.9], [2.9, 18], [2.9, 18.16], [1.2, 18.16]], [0, 0, 0], st, 28);
  if (k.solid) k.ccyl(2.9, 0.2, [0, 18.06, 0]);
  const n = k.lod === 0 ? 24 : 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    k.rod([Math.sin(a) * 2.78, 18.1, Math.cos(a) * 2.78], [Math.sin(a) * 2.78, 19.1, Math.cos(a) * 2.78], 0.022, P('paint', IRON), 5);
  }
  for (const y of k.lod === 2 ? [19.1] : [18.6, 19.1]) k.lathe([[2.755, y - 0.025], [2.81, y - 0.025], [2.81, y + 0.025], [2.755, y + 0.025], [2.755, y - 0.025]], [0, 0, 0], P('paint', IRON), 28);
  // lantern room
  k.lathe([[1.35, 18.16], [1.35, 18.8]], [0, 0, 0], white, 16);
  k.lathe([[1.3, 18.8], [1.3, 20.7]], [0, 0, 0], P('glass', '#8fa4a8', { g: 0.3 }), 16);
  for (let i = 0; i < 8 && k.lod < 2; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.rod([Math.sin(a) * 1.32, 18.8, Math.cos(a) * 1.32], [Math.sin(a) * 1.32, 20.7, Math.cos(a) * 1.32], 0.04, P('paint', IRON), 5);
  }
  k.lathe([[1.55, 20.7], [1.5, 20.85], [1.0, 21.5], [0.35, 21.9], [0.22, 22.1], [0.22, 22.35], [0.05, 22.5], [0.03, 23.4], [0, 23.4]], [0, 0, 0], P('paint', '#7c3226'), 20);
  for (const [a, y] of [[0, 5], [0, 10], [0, 14.6], [180, 7.5], [180, 12.4]])
    k.at(Math.sin((a * Math.PI) / 180) * (r(y) - 0.06), y, Math.cos((a * Math.PI) / 180) * (r(y) - 0.06), a, () => {
      k.box([0.95, 1.35, 0.22], [0, 0.67, 0], st, { cut: false });
      k.at(0, 0.12, 0.16, 0, () => win({ glass: true, nx: 2, ny: 3, recess: 0 })(k, { x: 0, y: 0, w: 0.7, h: 1.1 }));
    });
  k.at(0, 0.0, 3.56, 0, () => {
    k.box([1.9, 2.75, 0.34], [0, 1.35, 0], st, { cut: false });
    k.at(0, 0, 0.36, 0, () => door({ leaf: '#7c3226', open: null, light: 0.35 })(k, { x: 0, y: 0, w: 1.35, h: 2.5 }));
  });
};

// ------------------------------------------------------------------ Sleepy Hollow
export const colonial: Plan = (k) => {
  const X = 4.7,
    Z = 3.7,
    h = [2.75, 2.55],
    y1 = h[0] + h[1],
    rise = 3.0,
    wall = P('siding', '#c9cdc6'),
    trim = '#ece8dd',
    sty: WinStyle = { frame: trim, nx: 3, ny: 4, sash: true, shutters: '#3c4a44', sill: P('paint', trim) };
  shell(k, {
    w: X * 2,
    d: Z * 2,
    h,
    t: 0.26,
    out: wall,
    foot: { h: 0.35, p: P('rubble', '#d0cabf') },
    win: (s, f) => (s === 0 ? { xs: f ? [1.6, 4.7, 7.8] : [1.6, 7.8], w: 1.0, h: 1.4, y: 0.75, style: f ? { ...sty, ny: 4 } : sty } : s === 2 ? { xs: [2, 7.4], w: 1.0, h: 1.4, y: 0.75, style: { ...sty, shutters: null } } : { xs: [2.2, 5.2], w: 0.95, h: 1.4, y: 0.75, style: { ...sty, shutters: null } }),
    doors: [
      { side: 0, x: X, w: 1.3, h: 2.35, style: { leaf: '#5d2a26', frame: trim, step: P('granite', '#c2bcb0') } },
      { side: 2, x: X, w: 1.25, h: 2.2, style: { leaf: '#5d5a52', frame: trim } },
    ],
    stair: { x: 1.3, z: 1.2, run: 3.2, w: 1.0 },
  });
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box([0.2, y1, 0.2], [a * (X - 0.06), y1 / 2, b * (Z - 0.06)], P('paint', trim), { skip: 'yY' });
  if (k.lod < 2) cornice(k, X, Z, y1 - 0.24, [[0, 0], [0.05, 0], [0.05, 0.12], [0.14, 0.2], [0, 0.24]], P('paint', trim), [0, 2]);
  gables(k, X, Z, y1, rise * 0.985, 0.26, wall, null, { w: 0.85, h: 1.1, y: 0.7, style: { ...sty, shutters: null } });
  roof(k, { l: X * 2, w: Z * 2, y: y1, rise, over: 0.28, verge: 0.14, paint: P('slate', '#a7a39c'), trim, gutter: null });
  chimney(k, -0.4, 0, y1, y1 + rise + 1.1, { w: 1.4, d: 1.0, paint: P('brick', '#d3c4b8'), pots: 2 });
  // pilasters and a little gable over the door
  for (const s of [-1, 1]) k.box([0.2, 2.5, 0.1], [s * 0.85, 1.25, Z + 0.03], P('paint', trim), { cut: false });
  if (k.lod < 2) {
    k.box([2.15, 0.26, 0.2], [0, 2.63, Z + 0.07], P('paint', trim), { cut: false });
    k.at(0, 0, Z + 0.17, 0, () => k.slab([[-1.15, 2.76], [1.15, 2.76], [0, 3.35]], 0.22, P('paint', trim)));
  }
  hearth(k, -0.4, -0.5, 180, 0.02, P('brick', '#cfc0b4'), false);
  k.box([1.8, h[0], 0.9], [-0.4, h[0] / 2, 0], LIME, { fix: true, col: true, skip: 'yY' });
  table(k, -3.0, -1.6, 0, 1.8, 0.9, '#8d6f52', 0.02);
  for (const x of [-3.5, -2.5]) {
    chair(k, x, -0.9, 180, '#6f543c', 0.02);
    chair(k, x, -2.3, 0, '#6f543c', 0.02);
  }
  shelf(k, 3.6, -Z + 0.46, 0, 0.02, 1.5, 2.1);
  rug(k, 3.1, 0.3, 1.9, 2.8, '#5d3a30');
  bed(k, -3.1, 1.6, 180, h[0], true, '#8a4a3a');
  bed(k, 3.3, -2.0, 0, h[0], true, '#4a5a6a');
  rug(k, -2.2, -0.8, 2.6, 1.6, '#5a5a44', h[0]);
  k.spot(-3.9, 0.02, 2.7, 140);
  k.spot(-0.2, h[0], -3.0, 0);
};
/** White boards, a tall steeple, a graveyard to go with it. */
export const church: Plan = (k) => {
  const X = 4.7,
    Z = 8.2,
    h = 5.2,
    rise = 4.4,
    wall = P('siding', '#efece4'),
    trim = P('paint', '#f3f0e9'),
    foot = P('rubble', '#d0cabf'),
    sl = P('slate', '#a7a9aa'),
    W: WinStyle = { frame: '#f3f0e9', nx: 3, ny: 6, sill: trim };
  shell(k, {
    w: X * 2,
    d: Z * 2,
    h: [h],
    t: 0.3,
    out: wall,
    foot: { h: 0.5, p: foot },
    win: (s) => (s % 2 ? { xs: [2.6, 6.2, 9.8, 13.4], w: 1.2, h: 3.0, y: 1.2, arch: 'round', style: W } : null),
    doors: [{ side: 0, x: X, w: 1.9, h: 2.9, style: { leaf: '#4a3a30', frame: '#f3f0e9', two: true } }],
    lights: false,
    ceil: P('plaster', '#ece6da'),
    floor: P('planks', '#bca68c'),
  });
  // nave roof: ridge along z
  k.at(0, 0, 0, 90, () => {
    gables(k, Z, X, h, rise * 0.985, 0.3, wall, null);
    roof(k, { l: Z * 2, w: X * 2, y: h, rise, over: 0.35, verge: 0.1, paint: sl, trim: '#f3f0e9', gutter: null });
  });
  // steeple
  const T = 2.1,
    z = Z + T - 0.35,
    H = 10.6;
  k.at(0, 0, z, 0, () => {
    const g = (a: [number, number], b: [number, number], holes: Hole[]) => k.wall(a, b, -1, H, 0.28, wall, LIME, holes);
    g([-T, T], [T, T], [
      { x: T, y: 0.02, w: 1.7, h: 2.9, arch: 'round', jamb: trim, fill: door({ leaf: '#4a3a30', frame: '#f3f0e9', two: true, open: 100, step: P('granite', '#c2bcb0') }) },
      { x: T, y: 5.3, w: 1.1, h: 2.0, arch: 'round', fill: win({ ...W, ny: 5, glass: true }) },
      { x: T, y: 8.4, w: 1.4, h: 1.6, arch: 'round', fill: louvre },
    ]);
    g([T, T], [T, -T], [{ x: T, y: 8.4, w: 1.4, h: 1.6, arch: 'round', fill: louvre }]);
    g([T, -T], [-T, -T], [{ x: T, y: 0.02, w: 1.7, h: 2.6 }, { x: T, y: 8.4, w: 1.4, h: 1.6, arch: 'round', fill: louvre }]);
    g([-T, -T], [-T, T], [{ x: T, y: 8.4, w: 1.4, h: 1.6, arch: 'round', fill: louvre }]);
    deck(k, -T + 0.28, T - 0.28, -T + 0.28, T - 0.28, 0.02, 0.3, P('planks', '#bca68c'), foot);
    deck(k, -T + 0.28, T - 0.28, -T + 0.28, T - 0.28, 4.4, 0.2, P('planks', '#bca68c'), LIME);
    band(k, T, T, -1.1, 0.5, 0.06, foot, [[0, T - 0.85, T + 0.85]], [0, 1, 3]);
    for (const y of [4.7, 7.9]) band(k, T, T, y, y + 0.16, 0.06, trim);
    cornice(k, T, T, H - 0.1, CROWN, trim);
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      k.box([0.22, H, 0.22], [a * (T - 0.06), H / 2, b * (T - 0.06)], trim, { skip: 'yY' });
      k.lathe([[0.16, 0], [0.16, 0.5], [0.05, 1.2], [0, 1.25]], [a * (T - 0.1), H + 0.3, b * (T - 0.1)], trim, 4, { ry: 45 });
    }
    k.lathe([[T * 1.22, H + 0.3], [1.5, H + 1.5], [0.14, H + 9.2], [0, H + 9.3]], [0, 0, 0], sl, 8, { ry: 22.5, col: false });
    if (k.solid) k.ccyl(1.3, 5, [0, H + 2.6, 0], 8);
    k.rod([0, H + 9.2, 0], [0, H + 10.6, 0], 0.035, P('plating', '#c9a45a'), 6);
    k.box([0.62, 0.07, 0.07], [0, H + 10.15, 0], P('plating', '#c9a45a'), { cut: false });
    k.lathe([[0, -0.12], [0.12, 0], [0, 0.12]], [0, H + 9.5, 0], P('plating', '#c9a45a'), 8);
    k.lamp(0, 3.2, 0, 4);
  });
  // pews, pulpit
  if (k.lod === 0)
    for (let i = 0; i < 6; i++)
      for (const s of [-1, 1]) {
        const zz = 5.4 - i * 1.55;
        k.box([2.9, 0.06, 0.42], [s * 2.35, 0.46, zz], P('timber', '#8d6d50'), { cut: false });
        k.box([2.9, 0.55, 0.05], [s * 2.35, 0.72, zz + 0.22], P('timber', '#8d6d50'), { cut: false, rx: 8 });
        for (const q of [0.9, 3.8]) k.box([0.06, 0.98, 0.5], [s * q, 0.49, zz + 0.02], P('timber', '#7d5f45'), { cut: false });
        k.cbox([2.95, 0.95, 0.5], [s * 2.35, 0.48, zz + 0.05]);
      }
  k.box([X * 2 - 0.6, 0.32, 3.0], [0, 0.16, -Z + 1.8], P('planks', '#a8927a'), { col: true });
  k.box([1.9, 1.0, 0.75], [0, 0.82, -Z + 1.4], P('timber', '#7d5f45'), { col: true, cut: false });
  k.box([2.1, 0.07, 0.9], [0, 1.35, -Z + 1.4], P('cloth', '#e9e1cf'), { cut: false });
  k.lathe([[0.62, 0], [0.62, 1.0], [0.7, 1.05], [0.7, 1.12], [0, 1.12]], [2.9, 0.32, -Z + 2.2], P('timber', '#7d5f45'), 8, { col: true });
  k.at(0, 3.6, -Z + 0.32, 0, () => {
    k.box([0.16, 1.9, 0.08], [0, 0, 0], P('timber', '#6a4e38'), { cut: false });
    k.box([1.1, 0.16, 0.08], [0, 0.4, 0], P('timber', '#6a4e38'), { cut: false });
  });
  for (const zz of [4, 0, -4]) pendant(k, 0, h - 0.22, zz, 1.1, 7);
  k.spot(-3.4, 0.34, -Z + 1.0, 30);
  k.spot(3.3, 0.02, 7.0, 210);
};
function louvre(k: Kit, h: Hole) {
  k.poly([[-h.w / 2, 0, -0.2], [h.w / 2, 0, -0.2], [h.w / 2, h.h, -0.2], [-h.w / 2, h.h, -0.2]], P('flat', '#2a2623'), { cut: false });
  if (k.lod === 0) for (let i = 0; i < 9; i++) k.box([h.w, 0.03, 0.15], [0, 0.1 + i * 0.17, -0.09], P('paint', '#e9e5dc'), { cut: false, rx: 32 });
}
void [mould, shadeOf, text, door] as unknown;
