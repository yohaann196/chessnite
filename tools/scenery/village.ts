/** Farms, cottages, the pub and the church. */
import { type Hole, type Kit, P, type Paint, type Plan, type V3 } from './kit.ts';
import {
  beam,
  chimney,
  deck,
  door,
  IRON,
  mould,
  quoins,
  rail,
  roof,
  shadeOf,
  stairs,
  wallLamp,
  WHITE,
  win,
  type WinStyle,
} from './parts.ts';
import { band, bed, BOARDS, chair, cornice, CROWN, hearth, joists, LIME, pendant, rug, shelf, shell, table, text } from './shell.ts';

export const OAKEN = '#a08c78',
  oak = P('planks', OAKEN),
  THATCHED = P('thatch', '#a58e63');

/** Triangles of wall under a roof whose ridge runs along x. */
export function gables(
  k: Kit,
  X: number,
  Z: number,
  y: number,
  rise: number,
  t: number,
  out: Paint,
  inn: Paint | null,
  w?: { w: number; h: number; y: number; style?: WinStyle; arch?: Hole['arch'] } | null,
  sides = [1, -1],
) {
  for (const s of sides)
    k.at(s * X, 0, 0, s * 90, () => {
      if (!w) return k.gable(Z * 2, y, rise, t, out, inn);
      const a = w.w / 2,
        yy = y + w.y;
      k.gable(Z * 2, y, rise, t, out, inn, [
        [
          [-a, yy],
          [a, yy],
          [a, yy + w.h],
          [-a, yy + w.h],
        ],
      ]);
      k.at(0, yy, 0, 0, () => win({ glass: !inn, ...w.style })(k, { x: 0, y: yy, w: w.w, h: w.h }));
    });
}
/** A small roofed window on a slope that climbs towards -z by `slope`. The origin is where its front wall meets the tiles. */
export function dormer(
  k: Kit,
  o: { w: number; h: number; slope: number; roof: Paint; wall: Paint; style?: WinStyle; rise?: number; trim?: string },
) {
  const { w, h, slope: s } = o,
    r = o.rise ?? w * 0.42,
    a = w / 2,
    v = 0.16,
    q = (r / a) * v,
    tr = P('paint', o.trim ?? WHITE);
  k.wall(
    [-a, 0],
    [a, 0],
    -0.25,
    h,
    0.12,
    o.wall,
    null,
    [{ x: a, y: 0.12, w: w - 0.34, h: h - 0.22, fill: win({ glass: true, nx: 2, ny: 2, recess: 0.05, ...o.style }) }],
    { col: false },
  );
  k.poly(
    [
      [-a, h, 0],
      [a, h, 0],
      [0, h + r, 0],
    ],
    o.wall,
  );
  for (const e of [-1, 1]) {
    const side: V3[] = [
      [e * a, -0.25, 0],
      [e * a, h, 0],
      [e * a, h, -h / s],
    ];
    k.poly(e > 0 ? side.reverse() : side, o.wall);
    const p: V3[] = [
      [e * (a + v), h - q, v],
      [0, h + r, v],
      [0, h + r, -(h + r) / s],
      [e * (a + v), h - q, -(h - q) / s],
    ];
    k.poly(e > 0 ? p : [...p].reverse(), o.roof, { ux: [0, 0, e], uy: [-e * a, r, 0].map((c) => c / Math.hypot(a, r)) as V3 });
    k.poly(
      (e > 0 ? [...p].reverse() : p).map(([x, y, z]): V3 => [x, y - 0.05, z]),
      tr,
      { cut: false },
    );
    if (k.lod < 2) beam(k, [e * (a + v), h - q - 0.02, v], [0, h + r - 0.02, v], 0.05, 0.13, tr);
  }
  if (k.solid) {
    k.cpoly([
      [-a, 0, 0],
      [a, 0, 0],
      [a, h, 0],
      [-a, h, 0],
    ]);
    for (const e of [-1, 1])
      k.cpoly([
        [e * a, h, 0],
        [0, h + r, 0],
        [0, h + r, -(h + r) / s],
        [e * a, h, -h / s],
      ]);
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

// ------------------------------------------------------------------ farm, lodge and sheds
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
    W = (x: number, ww = 1.25): Hole => ({
      x,
      y: 0.98,
      w: ww,
      h: 1.25,
      jamb: oak,
      fill: win({ frame: FR, nx: ww > 1.4 ? 3 : 2, ny: 3, sill: oak, recess: 0.07 }),
    }),
    D: Hole = {
      x: 2.6,
      y: 0.02,
      w: 1.3,
      h: 2.25,
      jamb: oak,
      fill: door({ kind: 'plank', leaf: '#8f7c68', frame: '#7c6652', open: 105, step: P('granite', '#cfc9bd') }),
    };
  const walls: [[number, number], [number, number], Hole[]][] = [
    [
      [-X, Z],
      [X, Z],
      [D, W(5.6, 1.5)],
    ],
    [[X, Z], [X, -Z], [W(l / 2, 1.3)]],
    [
      [X, -Z],
      [-X, -Z],
      [W(2.0), W(5.4)],
    ],
    [[-X, -Z], [-X, Z], []],
  ];
  for (const [a, b, holes] of walls) k.wall(a, b, -1, h, t, fill, LIME, holes);
  band(k, X, Z, -1.1, foot, 0.07, stone, [[0, 1.95, 3.25]]);
  k.at(0, 0, Z, 0, () => frame(k, w, foot, h, [-X + 0.1, -1.95, -0.35, 0.92, 2.7, X - 0.1], [[-X + 0.2, -2.05]]));
  k.at(0, 0, -Z, 180, () =>
    frame(
      k,
      w,
      foot,
      h,
      [-X + 0.1, -2.36, -0.95, 0.95, 2.36, X - 0.1],
      [
        [-X + 0.2, -2.46],
        [X - 0.2, 2.46],
      ],
    ),
  );
  for (const s of [1, -1])
    k.at(s * X, 0, 0, s * 90, () =>
      frame(
        k,
        l,
        foot,
        h,
        [-Z + 0.1, -0.78, 0.78, Z - 0.1],
        [
          [-Z + 0.2, -0.88],
          [Z - 0.2, 0.88],
        ],
      ),
    );
  gables(k, X, Z, h, rise * 0.985, t, P('siding', '#b3a08a'), P('siding', '#b3a08a'), {
    w: 0.9,
    h: 0.95,
    y: 0.75,
    style: { frame: FR, nx: 2, ny: 2, sill: oak, recess: 0.05 },
  });
  deck(k, -X + t, X - t, -Z + t, Z - t, 0.02, 0.2, BOARDS, stone);
  deck(k, -X + t, X - t, -Z + t, Z - t, h, 0.16, BOARDS, P('planks', '#c9b7a0'), [-X + t, -X + t + 1.15, -Z + 0.5, 1.25]);
  joists(k, -X + 1.6, X, -Z + t, Z - t, h - 0.16);
  k.at(-X + t + 0.58, 0.02, 1.95, 0, () => stairs(k, { w: 1.05, rise: h - 0.02, run: 3.6, paint: BOARDS, rail: '#8f7860', right: true }));
  rail(k, [-X + t + 1.15, h, 1.25], [-X + t + 1.15, h, -Z + 0.5], { post: '#8f7860' });
  roof(k, {
    l: w,
    w: l,
    y: h,
    rise,
    over: 0.55,
    verge: 0.38,
    paint: P('tiles', '#e6d3c4'),
    trim: '#6d5a48',
    gutter: null,
    under: P('planks', '#b9a690'),
  });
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
  pendant(k, 0.9, h + rise - 0.2, 0, 1.05, 5);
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
    win: (s) =>
      s === 0 ? { xs: [1.7, 6.9], w: 1.05, h: 1.25, style: sty } : s === 2 ? { xs: [2.2, 6.2], w: 1.05, h: 1.25, style: sty } : null, // chimneys stand at both ends
    doors: [
      {
        side: 0,
        x: X,
        w: 1.3,
        h: 2.25,
        style: { kind: 'plank', leaf: '#46594d', frame: fr, step: P('granite', '#c8c2b6'), lintel: P('blocks', '#e6ddc8') },
      },
    ],
    stair: { x: -X + 1.05, z: 1.85, run: 3.4, w: 1.05, upto: 1, rail: '#8f7860' },
  });
  for (const a of [-1, 1]) for (const b of [-1, 1]) quoins(k, a * X, b * Z, 0, h, a, b, dressed);
  gables(k, X, Z, h, rise * 0.985, 0.42, st, LIME, { w: 0.8, h: 1.0, y: 0.5, style: { ...sty, lintel: null } });
  roof(k, {
    l: X * 2,
    w: Z * 2,
    y: h,
    rise,
    over: 0.35,
    verge: 0.18,
    paint: P('slate', '#cfd2d2'),
    trim: '#d8d2c4',
    pipes: [
      [1, 1],
      [-1, -1],
    ],
  });
  for (const x of [-1.9, 1.9])
    k.at(x, h + 0.15 + sl * 0.2, Z - 0.35, 0, () =>
      dormer(k, { w: 1.35, h: 1.15, slope: sl, roof: P('slate', '#cfd2d2'), wall: LIME, trim: fr }),
    );
  for (const s of [-1, 1])
    chimney(k, s * (X - 0.42), 0, h, h + rise + 0.85, { w: 0.62, d: 1.0, paint: P('rubble', '#d8d2c6'), pots: s > 0 ? 2 : 1 });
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
// ------------------------------------------------------------------ cottages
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
    win: (s, f) =>
      s === 0
        ? { xs: f ? [1.9, 5.4, 8.9] : [1.9, 8.9], w: 1.15, h: f ? 1.4 : 1.6, y: 0.8, style: sty }
        : s === 2
          ? { xs: [2.2, 8.6], w: 1.15, h: 1.4, style: sty }
          : { xs: [2.1, 5.7], w: 0.95, h: 1.4, style: { ...sty, nx: 2 } },
    doors: [
      { side: 0, x: X, w: 1.35, h: 2.55, style: { leaf: '#2f4a4a', light: 0.35, step: P('sandstone', '#e9e0cc') } },
      { side: 2, x: X, w: 1.25, h: 2.25, style: { kind: 'glazed', leaf: '#e6e2d8', lintel: P('tanbrick', '#e3a98d') } },
    ],
    stair: { x: 1.35, z: -0.4, run: 3.4 - 0.4, w: 1.05 },
  });
  if (k.lod < 2)
    cornice(
      k,
      X,
      Z,
      y1 - 0.3,
      [
        [0, 0],
        [0.06, 0.02],
        [0.06, 0.1],
        [0.12, 0.14],
        [0.12, 0.28],
        [0, 0.3],
      ],
      br,
    );
  gables(k, X, Z, y1, rise * 0.985, 0.36, br, null);
  roof(k, {
    l: X * 2,
    w: Z * 2,
    y: y1,
    rise,
    over: 0.42,
    verge: 0.16,
    paint: P('tiles', '#dcc9ba'),
    pipes: [
      [1, 1],
      [-1, 1],
      [1, -1],
    ],
  });
  for (const s of [-1, 1]) chimney(k, s * (X - 0.5), 0, y1, y1 + rise + 1.0, { w: 0.75, d: 1.5, paint: br, pots: 3 });
  // porch
  const z1 = Z + 1.35;
  for (const s of [-1, 1]) {
    k.box([0.14, 2.6, 0.14], [s * 1.15, 1.3, z1 - 0.1], P('paint', WHITE), { col: true });
    rail(k, [s * 1.15, 0, z1 - 0.15], [s * 1.15, 0, Z + 0.05], { h: 0.85, bar: WHITE });
  }
  k.at(0, 0, Z + 0.68, 0, () =>
    roof(k, {
      l: 1.35,
      w: 2.5,
      y: 2.6,
      rise: 0.75,
      over: 0.16,
      verge: 0.12,
      paint: P('slate', '#cfd2d2'),
      gutter: null,
      rafters: false,
      t: 0.08,
    }),
  );
  k.box([2.6, 0.12, 1.5], [0, -0.03, Z + 0.7], P('slab', '#c9c2b4'), { col: true });
  // kitchen left, sitting room right
  for (const f of [0, 1]) {
    const y = f * h[0];
    k.wall([-1.35, Z - 0.36], [-1.35, -Z + 0.36], y, y + h[f] - 0.2, 0.12, LIME, LIME, [
      { x: 2.1, y: y + 0.02, w: 1.15, h: 2.15, jamb: P('paint', WHITE), fill: door({ kind: 'none', frame: WHITE }) },
    ]);
  }
  // the hall has painted boards up to the waist; coats hang above them
  if (k.lod < 2) {
    const cap = P('paint', '#66756b');
    for (const [a, b] of [
      [2.14, Z - 0.37],
      [-Z + 0.37, 0.78],
    ]) {
      const l = b - a,
        m = (a + b) / 2;
      k.box([0.02, 1.08, l], [-1.28, 0.56, m], P('paint', '#70806f'), { cut: false });
      k.box([0.05, 0.045, l], [-1.268, 1.12, m], cap, { cut: false });
      k.box([0.035, 0.14, l], [-1.272, 0.09, m], cap, { cut: false });
      if (k.lod === 0) for (let z = a + 0.11; z < b; z += 0.115) k.box([0.008, 0.93, 0.014], [-1.267, 0.63, z], cap, { cut: false });
    }
    k.box([0.022, 0.1, 1.7], [-1.279, 1.78, -2.2], P('planks', '#6a5743'), { cut: false });
    for (let i = 0; i < 6; i++) k.rod([-1.275, 1.78, -2.9 + i * 0.28], [-1.19, 1.81, -2.9 + i * 0.28], 0.009, P('paint', '#3b3a36'), 5);
  }
  hearth(k, -X + 0.36, 0, 90, 0.02, P('brick', '#d8cbc0'), true, h[0]);
  hearth(k, X - 0.36, 0, -90, 0.02, P('marble', '#e6e0d4'), true, h[0]);
  table(k, -3.2, 1.7, 0, 1.9, 0.95, '#c0a37e', 0.02);
  for (const [x, z, r] of [
    [-3.7, 2.45, 180],
    [-2.7, 2.45, 180],
    [-3.7, 0.95, 0],
    [-2.7, 0.95, 0],
  ])
    chair(k, x, z, r, '#a0805e', 0.02);
  // both under a window
  shelf(k, -3.2, -Z + 0.55, 0, 0.02, 1.9, 0.76, '#cfc6b2', 'jars');
  shelf(k, 3.2, -Z + 0.55, 0, 0.02, 2.1, 0.76, '#7a5d43');
  rug(k, 3.3, 0.9, 2.4, 2.8, '#5a4a5e');
  table(k, 3.3, 2.4, 0, 1.2, 0.6, '#7a5d43', 0.02);
  bed(k, -3.4, -1.5, 0, h[0], true, '#8a9a8c');
  bed(k, 4.0, -1.6, 0, h[0], true, '#8a5a4a');
  shelf(k, 4.55, Z - 0.55, 180, h[0], 0.9, 1.9);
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
  k.wall([-X, Z], [X, Z], -1, h, t, out, inn, [
    gate(X),
    { x: 2.2, y: 1.6, w: 0.9, h: 0.9, jamb: fr, fill: win({ frame: '#8d8175', nx: 2, ny: 2 }) },
    { x: 12.2, y: 1.6, w: 0.9, h: 0.9, jamb: fr, fill: win({ frame: '#8d8175', nx: 2, ny: 2 }) },
  ]);
  k.wall([X, Z], [X, -Z], -1, h, t, out, inn, []);
  k.wall([X, -Z], [-X, -Z], -1, h, t, out, inn, [gate(X)]);
  k.wall([-X, -Z], [-X, Z], -1, h, t, out, inn, [
    { x: 6.8, y: 0.02, w: 1.4, h: 2.3, jamb: fr, fill: door({ kind: 'plank', leaf: '#8d8175', frame: '#8d8175' }) },
  ]);
  band(k, X, Z, -1.1, 0.7, 0.05, P('brick', '#d8cbc0'), [
    [0, X - 1.8, X + 1.8],
    [2, X - 1.8, X + 1.8],
    [3, 6.1, 7.5],
  ]);
  gables(k, X, Z, h, rise * 0.985, t, out, inn, { w: 1.5, h: 1.6, y: 0.5, style: { frame: '#8d8175', nx: 1, ny: 1 } });
  roof(k, {
    l: X * 2,
    w: Z * 2,
    y: h,
    rise,
    over: 0.4,
    verge: 0.3,
    paint: P('corrugated', '#cdbcae'),
    trim: '#8d8175',
    ridge: '#7a6a5e',
    gutter: null,
    under: P('planks', '#b09c86'),
  });
  k.poly(
    [
      [-X, 0.03, Z],
      [X, 0.03, Z],
      [X, 0.03, -Z],
      [-X, 0.03, -Z],
    ],
    P('soil', '#d9c7ad'),
  );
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
    if (k.lod === 0)
      for (const s of [-0.3, 0.3])
        k.at(x, y + 0.225, z, r, () => k.box([0.012, 0.456, 0.556], [s, 0, 0], P('flat', '#7d5f38'), { cut: false }));
  };
  if (k.lod < 2) {
    for (const [x, y, z, r] of [
      [-5.9, 0.03, -3.4, 4],
      [-5.9, 0.03, -2.7, -3],
      [-5.9, 0.48, -3.1, 2],
      [-4.7, 0.03, -3.5, 88],
      [5.6, h - 1.1, -3.6, 3],
      [5.6, h - 1.1, -2.9, -4],
      [5.7, h - 0.65, -3.3, 0],
      [4.4, h - 1.1, -3.5, 90],
    ])
      bale(x, y, z, r);
  }
  pendant(k, 0, h + 0.6, 0, 1.0, 8);
  k.spot(5.8, h - 1.1, 2.6, -120);
  k.spot(-6.2, 0.03, 0.5, 90);
};

// ------------------------------------------------------------------ pub
/** Striped canvas over a shop window: centre x, top height, wall z, width, reach. */
export function awning(k: Kit, x: number, y: number, z: number, w: number, r: number, a: string, b: string) {
  const n = k.lod === 2 ? 1 : Math.round(w / 0.32),
    dy = r * 0.45;
  for (let i = 0; i < n; i++) {
    const x0 = x - w / 2 + (w * i) / n,
      x1 = x0 + w / n,
      p = P('cloth', i % 2 ? b : a);
    k.poly(
      [
        [x0, y - dy, z + r],
        [x1, y - dy, z + r],
        [x1, y, z],
        [x0, y, z],
      ],
      p,
    );
    k.poly(
      [
        [x1, y - dy, z + r],
        [x0, y - dy, z + r],
        [x0, y, z],
        [x1, y, z],
      ],
      p,
      { nor: [0, -1, 0] },
    );
    k.poly(
      [
        [x0, y - dy - 0.2, z + r + 0.01],
        [x1, y - dy - 0.2, z + r + 0.01],
        [x1, y - dy, z + r],
        [x0, y - dy, z + r],
      ],
      p,
    );
    k.poly(
      [
        [x1, y - dy - 0.2, z + r],
        [x0, y - dy - 0.2, z + r],
        [x0, y - dy, z + r],
        [x1, y - dy, z + r],
      ],
      p,
      { nor: [0, 0, -1] },
    );
  }
  if (k.lod === 0)
    for (const s of [-1, 1]) k.rod([x + (s * w) / 2, y - dy, z + r], [x + (s * w) / 2, y - 0.7, z], 0.013, P('paint', IRON), 5);
}

// ------------------------------------------------------------------ church and churchyard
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
    win: (s, f) =>
      s === 0
        ? { xs: f ? [1.6, 4.7, 7.8] : [1.6, 7.8], w: 1.0, h: 1.4, y: 0.75, style: f ? { ...sty, ny: 4 } : sty }
        : s === 2
          ? { xs: [2, 7.4], w: 1.0, h: 1.4, y: 0.75, style: { ...sty, shutters: null } }
          : { xs: [2.2, 5.2], w: 0.95, h: 1.4, y: 0.75, style: { ...sty, shutters: null } },
    doors: [
      { side: 0, x: X, w: 1.3, h: 2.35, style: { leaf: '#5d2a26', frame: trim, step: P('granite', '#c2bcb0') } },
      { side: 2, x: X, w: 1.25, h: 2.2, style: { leaf: '#5d5a52', frame: trim } },
    ],
    stair: { x: 1.3, z: 1.2, run: 3.2, w: 1.0 },
  });
  for (const a of [-1, 1])
    for (const b of [-1, 1]) k.box([0.2, y1, 0.2], [a * (X - 0.06), y1 / 2, b * (Z - 0.06)], P('paint', trim), { skip: 'yY' });
  if (k.lod < 2)
    cornice(
      k,
      X,
      Z,
      y1 - 0.24,
      [
        [0, 0],
        [0.05, 0],
        [0.05, 0.12],
        [0.14, 0.2],
        [0, 0.24],
      ],
      P('paint', trim),
      [0, 2],
    );
  gables(k, X, Z, y1, rise * 0.985, 0.26, wall, null, { w: 0.85, h: 1.1, y: 0.7, style: { ...sty, shutters: null } });
  roof(k, { l: X * 2, w: Z * 2, y: y1, rise, over: 0.28, verge: 0.14, paint: P('slate', '#a7a39c'), trim, gutter: null });
  chimney(k, -0.4, 0, y1, y1 + rise + 1.1, { w: 1.4, d: 1.0, paint: P('brick', '#d3c4b8'), pots: 2 });
  // pilasters and a little gable over the door
  for (const s of [-1, 1]) k.box([0.2, 2.5, 0.1], [s * 0.85, 1.25, Z + 0.03], P('paint', trim), { cut: false });
  if (k.lod < 2) {
    k.box([2.15, 0.26, 0.2], [0, 2.63, Z + 0.07], P('paint', trim), { cut: false });
    k.at(0, 0, Z + 0.17, 0, () =>
      k.slab(
        [
          [-1.15, 2.76],
          [1.15, 2.76],
          [0, 3.35],
        ],
        0.22,
        P('paint', trim),
      ),
    );
  }
  hearth(k, -0.4, -0.5, 180, 0.02, P('brick', '#cfc0b4'), false);
  k.box([1.8, h[0], 0.9], [-0.4, h[0] / 2, 0], LIME, { fix: true, col: true, skip: 'yY' });
  table(k, -3.0, -1.6, 0, 1.8, 0.9, '#8d6f52', 0.02);
  for (const x of [-3.5, -2.5]) {
    chair(k, x, -0.9, 180, '#6f543c', 0.02);
    chair(k, x, -2.3, 0, '#6f543c', 0.02);
  }
  shelf(k, 3.85, -Z + 0.46, 0, 0.02, 1.0, 2.1);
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
    g(
      [-T, T],
      [T, T],
      [
        {
          x: T,
          y: 0.02,
          w: 1.7,
          h: 2.9,
          arch: 'round',
          jamb: trim,
          fill: door({ leaf: '#4a3a30', frame: '#f3f0e9', two: true, open: 100, step: P('granite', '#c2bcb0') }),
        },
        { x: T, y: 5.3, w: 1.1, h: 2.0, arch: 'round', fill: win({ ...W, ny: 5, glass: true }) },
        { x: T, y: 8.4, w: 1.4, h: 1.6, arch: 'round', fill: louvre },
      ],
    );
    g([T, T], [T, -T], [{ x: T, y: 8.4, w: 1.4, h: 1.6, arch: 'round', fill: louvre }]);
    g(
      [T, -T],
      [-T, -T],
      [
        { x: T, y: 0.02, w: 1.7, h: 2.6 },
        { x: T, y: 8.4, w: 1.4, h: 1.6, arch: 'round', fill: louvre },
      ],
    );
    g([-T, -T], [-T, T], [{ x: T, y: 8.4, w: 1.4, h: 1.6, arch: 'round', fill: louvre }]);
    deck(k, -T + 0.28, T - 0.28, -T + 0.28, T - 0.28, 0.02, 0.3, P('planks', '#bca68c'), foot);
    deck(k, -T + 0.28, T - 0.28, -T + 0.28, T - 0.28, 4.4, 0.2, P('planks', '#bca68c'), LIME);
    band(k, T, T, -1.1, 0.5, 0.06, foot, [[0, T - 0.85, T + 0.85]], [0, 1, 3]);
    for (const y of [4.7, 7.9]) band(k, T, T, y, y + 0.16, 0.06, trim);
    cornice(k, T, T, H - 0.1, CROWN, trim);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        k.box([0.22, H, 0.22], [a * (T - 0.06), H / 2, b * (T - 0.06)], trim, { skip: 'yY' });
        k.lathe(
          [
            [0.16, 0],
            [0.16, 0.5],
            [0.05, 1.2],
            [0, 1.25],
          ],
          [a * (T - 0.1), H + 0.3, b * (T - 0.1)],
          trim,
          4,
          { ry: 45 },
        );
      }
    k.lathe(
      [
        [T * 1.22, H + 0.3],
        [1.5, H + 1.5],
        [0.14, H + 9.2],
        [0, H + 9.3],
      ],
      [0, 0, 0],
      sl,
      8,
      { ry: 22.5, col: false },
    );
    if (k.solid) k.ccyl(1.3, 5, [0, H + 2.6, 0], 8);
    k.rod([0, H + 9.2, 0], [0, H + 10.6, 0], 0.035, P('plating', '#c9a45a'), 6);
    k.box([0.62, 0.07, 0.07], [0, H + 10.15, 0], P('plating', '#c9a45a'), { cut: false });
    k.lathe(
      [
        [0, -0.12],
        [0.12, 0],
        [0, 0.12],
      ],
      [0, H + 9.5, 0],
      P('plating', '#c9a45a'),
      8,
    );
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
  k.lathe(
    [
      [0.62, 0],
      [0.62, 1.0],
      [0.7, 1.05],
      [0.7, 1.12],
      [0, 1.12],
    ],
    [2.9, 0.32, -Z + 2.2],
    P('timber', '#7d5f45'),
    8,
    { col: true },
  );
  k.at(0, 3.6, -Z + 0.32, 0, () => {
    k.box([0.16, 1.9, 0.08], [0, 0, 0], P('timber', '#6a4e38'), { cut: false });
    k.box([1.1, 0.16, 0.08], [0, 0.4, 0], P('timber', '#6a4e38'), { cut: false });
  });
  for (const zz of [4, 0, -4]) pendant(k, 0, h - 0.22, zz, 1.1, 7);
  k.spot(-3.4, 0.34, -Z + 1.0, 30);
  k.spot(3.3, 0.02, 7.0, 210);
};
function louvre(k: Kit, h: Hole) {
  k.poly(
    [
      [-h.w / 2, 0, -0.2],
      [h.w / 2, 0, -0.2],
      [h.w / 2, h.h, -0.2],
      [-h.w / 2, h.h, -0.2],
    ],
    P('flat', '#2a2623'),
    { cut: false },
  );
  if (k.lod === 0)
    for (let i = 0; i < 9; i++) k.box([h.w, 0.03, 0.15], [0, 0.1 + i * 0.17, -0.09], P('paint', '#e9e5dc'), { cut: false, rx: 32 });
}
void [mould, shadeOf, text, door] as unknown;
