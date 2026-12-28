/** The town: rows of brick houses with shops. */
import { type Hole, type Kit, P, type Paint, type Plan, type V3 } from './kit.ts';
import { chimney, deck, door, IRON, mould, rail, shadeOf, stairs, wallLamp, WHITE, win, type WinStyle } from './parts.ts';
import {
  band,
  bed,
  chair,
  cornice,
  counter,
  CROWN,
  hearth,
  LIME,
  pendant,
  rug,
  shelf,
  shell,
  sign,
  stool,
  STRING,
  table,
  text,
} from './shell.ts';
import { awning } from './village.ts';

/** Steep slate slopes front and back, lead on top. */
export function mansard(k: Kit, X: number, Z: number, y: number, h: number, inset: number, paint: Paint, xs: number[] = [], sides = false) {
  const lead = P('plating', '#8f979b'),
    s = h / inset;
  for (const r of [0, 180])
    k.at(0, 0, 0, r, () => {
      k.poly(
        [
          [-X, y, Z],
          [X, y, Z],
          [X, y + h, Z - inset],
          [-X, y + h, Z - inset],
        ],
        paint,
        { ux: [1, 0, 0], uy: [0, h, -inset].map((v) => v / Math.hypot(h, inset)) as V3 },
      );
      for (const x of xs)
        k.at(x, y + 0.35, Z - 0.35 / s, 0, () => {
          // flat lead-covered dormer
          const w = 1.25,
            H = 1.55;
          k.wall(
            [-w / 2, 0],
            [w / 2, 0],
            -0.1,
            H,
            0.12,
            P('paint', WHITE),
            null,
            [{ x: w / 2, y: 0.08, w: w - 0.28, h: H - 0.22, fill: win({ glass: true, nx: 2, ny: 2, sash: true, recess: 0.04 }) }],
            { col: false },
          );
          for (const e of [-1, 1]) {
            const q: V3[] = [
              [(e * w) / 2, -0.1, 0],
              [(e * w) / 2, H, 0],
              [(e * w) / 2, H, -H / s],
            ];
            k.poly(e > 0 ? q.reverse() : q, paint);
          }
          k.box([w + 0.24, 0.1, H / s + 0.2], [0, H + 0.04, -H / s / 2 + 0.05], lead);
        });
    });
  k.poly(
    [
      [-X, y + h, Z - inset],
      [X, y + h, Z - inset],
      [X, y + h, -Z + inset],
      [-X, y + h, -Z + inset],
    ],
    lead,
  );
  if (k.solid) {
    for (const r of [1, -1])
      k.cpoly([
        [-X, y, r * Z],
        [X, y, r * Z],
        [X, y + h, r * (Z - inset)],
        [-X, y + h, r * (Z - inset)],
      ]);
    k.cpoly([
      [-X, y + h, Z - inset],
      [X, y + h, Z - inset],
      [X, y + h, -Z + inset],
      [-X, y + h, -Z + inset],
    ]);
  }
  const end: V3[] = [
    [X, y, Z],
    [X, y, -Z],
    [X, y + h, -Z + inset],
    [X, y + h, Z - inset],
  ];
  if (sides) {
    k.poly(end, paint);
    k.poly(end.map(([a, b, c]): V3 => [-a, b, c]).reverse(), paint);
  }
}
/** Spiked iron railing from a to b. */
export function railing(k: Kit, a: [number, number], b: [number, number], y = 0, h = 1.05, col = true) {
  const p = P('paint', '#23262a'),
    L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    ry = (Math.atan2(-(b[1] - a[1]), b[0] - a[0]) * 180) / Math.PI;
  k.at(a[0], y, a[1], ry, () => {
    if (col) k.cbox([L, h, 0.07], [L / 2, h / 2, 0]);
    for (const yy of [0.12, h - 0.1]) k.box([L, 0.035, 0.045], [L / 2, yy, 0], p, { cut: false });
    if (k.lod === 2) {
      const n = Math.max(2, Math.round(L / 0.34));
      for (let i = 0; i <= n; i++)
        k.poly(
          [
            [(L * i) / n - 0.017, 0.12, 0],
            [(L * i) / n + 0.017, 0.12, 0],
            [(L * i) / n + 0.017, h - 0.1, 0],
            [(L * i) / n - 0.017, h - 0.1, 0],
          ],
          p,
          { cut: false },
        );
      return;
    }
    const n = Math.max(1, Math.round(L / (k.lod ? 0.36 : 0.13)));
    for (let i = 0; i <= n; i++) {
      const x = (L * i) / n,
        post = i % 8 === 0;
      k.box([post ? 0.045 : 0.02, h, post ? 0.045 : 0.02], [x, h / 2, 0], p, { cut: false, skip: 'y' });
      if (k.lod === 0)
        k.lathe(
          [
            [post ? 0.035 : 0.022, 0],
            [0, post ? 0.13 : 0.1],
          ],
          [x, h, 0],
          p,
          4,
        );
    }
  });
}
interface Terrace {
  X?: number;
  brick: Paint;
  /** ground floor face */
  low?: Paint;
  shop?: { name: string; back: string; fore: string; awn?: [string, string] };
  doorC?: string;
  number?: string;
  bays?: number;
  open?: boolean;
  /** rooms: what kind */
  room?: 'home' | 'books' | 'pub' | 'barber' | 'tailor';
  bow?: boolean;
  mirrored?: boolean;
  h?: number[];
  sides?: boolean;
}
const terrace =
  (o: Terrace): Plan =>
  (k) => {
    const X = o.X ?? 3.2,
      Z = 5.0,
      h = o.h ?? [3.5, 3.35, 2.95, 2.5],
      y = [0, ...h.map((_, i) => h.slice(0, i + 1).reduce((a, b) => a + b, 0))],
      top = y.at(-1)!,
      low = o.low ?? P('stucco', '#ece7db'),
      dress = P('stucco', '#e9e3d5'),
      bays = o.bays ?? 2,
      xs = Array.from({ length: bays }, (_, i) => X * 2 * ((i + 0.5) / bays)),
      dx = 1.35,
      sty: WinStyle = { nx: 2, ny: 4, sash: true, sill: P('slab', '#d6d1c5'), lintel: { ...o.brick, c: shadeOf('#f0b79c', 1) } },
      open = o.open !== false,
      go = () => {
        shell(k, {
          w: X * 2,
          d: Z * 2,
          h,
          t: 0.34,
          out: [low, o.brick],
          open,
          upto: 2,
          win: (s, f) => {
            if (s === 0)
              return f === 0
                ? o.shop
                  ? {
                      xs: [X * 2 - (X * 2 - 2.3) / 2 - 0.2],
                      w: X * 2 - 2.75,
                      h: 2.1,
                      y: 0.62,
                      style: {
                        frame: o.shop.back,
                        nx: Math.round((X * 2 - 2.6) / 0.85),
                        ny: 1,
                        sill: P('paint', o.shop.back),
                        glass: !open,
                      },
                    }
                  : { xs: [X * 2 - (X * 2 - 2.2) / 2], w: 1.25, h: 1.95, y: 0.95, style: { ...sty, lintel: null } }
                : {
                    xs,
                    w: 1.12,
                    h: [0, 2.15, 1.75, 1.3][f] ?? 1.4,
                    y: [0, 0.55, 0.6, 0.55][f] ?? 0.6,
                    style: f === 1 ? { ...sty, ny: 6, sill: dress } : sty,
                  };
            return s === 2
              ? { n: 2, w: 1.05, h: 1.6, y: 0.8, style: { ...sty, ny: 4 } }
              : o.sides && f
                ? { n: 2, w: 1.05, h: 1.6, y: 0.8, style: sty }
                : null;
          },
          doors: [
            {
              side: 0,
              x: dx,
              w: 1.3,
              h: 2.85,
              arch: o.shop ? undefined : 'round',
              style: {
                leaf: o.doorC ?? '#20242a',
                frame: o.shop?.back ?? WHITE,
                light: o.shop ? 0.45 : 0,
                kind: o.shop ? 'glazed' : 'panel',
                step: P('slab', '#d2cdc1'),
              },
            },
            { side: 2, x: X, w: 1.25, h: 2.3, style: { kind: 'plank', leaf: '#4a4a46', frame: WHITE } },
          ],
          stair: { x: -X + 0.95, z: 1.4, run: 4.2, w: 1.05 },
          lights: false,
        });
        // fanlight over the house door
        if (!o.shop && k.lod < 2) {
          const pts: V3[] = [];
          for (let i = 0; i <= 8; i++)
            pts.push([-X + dx + Math.cos((i / 8) * Math.PI) * 0.62, 2.22 + Math.sin((i / 8) * Math.PI) * 0.62, Z - 0.12]);
          k.poly(pts, P('glass', '#2b3034'), { nor: [0, 0, 1] });
          if (k.lod === 0) {
            for (let i = 1; i < 6; i++)
              k.rod(
                [-X + dx, 2.24, Z - 0.1],
                [-X + dx + Math.cos((i / 6) * Math.PI) * 0.62, 2.24 + Math.sin((i / 6) * Math.PI) * 0.62, Z - 0.1],
                0.013,
                P('paint', WHITE),
                4,
              );
            for (let i = 0; i < 10; i++)
              k.rod(
                [-X + dx + Math.cos((i / 10) * Math.PI) * 0.72, 2.24 + Math.sin((i / 10) * Math.PI) * 0.72, Z + 0.02],
                [-X + dx + Math.cos(((i + 1) / 10) * Math.PI) * 0.72, 2.24 + Math.sin(((i + 1) / 10) * Math.PI) * 0.72, Z + 0.02],
                0.05,
                dress,
                5,
              );
          }
          for (const e of [-1, 1]) k.box([0.16, 2.3, 0.09], [-X + dx + e * 0.76, 1.13, Z + 0.03], dress, { cut: false });
        }
        band(
          k,
          X,
          Z,
          -1,
          0.35,
          0.06,
          P('slab', '#8d8a83'),
          [
            [0, dx - 0.65, dx + 0.65],
            [2, X - 0.65, X + 0.65],
          ],
          o.sides ? [0, 1, 2, 3] : [0, 2],
        );
        if (!o.shop && k.lod === 0)
          for (let i = 1; i < 6; i++)
            band(
              k,
              X,
              Z,
              0.35 + i * 0.52,
              0.375 + i * 0.52,
              0.004,
              P('flat', '#a9a498'),
              [
                [0, dx - 0.8, dx + 0.8],
                [0, X * 2 - (X * 2 - 2.2) / 2 - 0.63, X * 2 - (X * 2 - 2.2) / 2 + 0.63],
              ],
              [0],
            );
        const S = o.sides ? [0, 1, 2, 3] : [0, 2];
        cornice(k, X, Z, y[1] - 0.1, STRING, dress, S);
        if (h.length > 3) cornice(k, X, Z, y[3] + 0.1, STRING, dress, S);
        cornice(k, X, Z, top - 0.25, CROWN, dress, S);
        // parapet and roof
        band(k, X - 0.36, Z - 0.36, top - 0.1, top + 0.75, 0.36, o.brick, [], S);
        cornice(
          k,
          X,
          Z,
          top + 0.72,
          [
            [0, 0],
            [0.05, 0],
            [0.05, 0.08],
            [0, 0.1],
          ],
          dress,
          S,
        );
        mansard(
          k,
          X - 0.2,
          Z - 0.5,
          top - 0.05,
          2.1,
          1.25,
          P('slate', '#b9bfc2'),
          xs.map((q) => (q - X) * 0.92),
        );
        for (const s of [-1, 1]) {
          k.box([0.34, 2.75, Z * 2 - 1.2], [s * (X - 0.17), top + 1.3, 0], o.brick, { fix: true, skip: 'y', col: true });
          k.box([0.42, 0.08, Z * 2 - 1.1], [s * (X - 0.17), top + 2.7, 0], P('slab', '#c9c4b8'));
        }
        chimney(k, X - 0.36, -0.6, top + 2.6, top + 4.6, { w: 0.62, d: 2.6, paint: o.brick, pots: 0 });
        if (k.lod < 2)
          for (let i = 0; i < 4; i++)
            k.lathe(
              [
                [0.13, 0],
                [0.1, 0.45],
                [0.13, 0.5],
                [0.08, 0.5],
                [0.08, 0.2],
              ],
              [X - 0.36, top + 4.68, -1.5 + i * 0.6],
              P('flat', shadeOf('#a8603f', 0.8 + k.rnd() * 0.35)),
              9,
            );
        // iron balcony along the first floor
        if (!o.bow && !o.shop) {
          k.box([X * 2 - 0.7, 0.12, 0.62], [0, y[1] + 0.38, Z + 0.31], P('slab', '#d2cdc1'));
          railing(k, [-X + 0.4, Z + 0.56], [X - 0.4, Z + 0.56], y[1] + 0.44, 0.85, false);
        }
        if (!o.shop) {
          // little area behind railings
          const x0 = -X + dx + 0.95;
          railing(k, [x0, Z + 1.15], [X - 0.05, Z + 1.15]);
          railing(k, [x0, Z + 0.05], [x0, Z + 1.15]);
          k.box([1.7, 0.14, 1.25], [-X + dx, 0.0, Z + 0.62], P('slab', '#d2cdc1'), { col: true, skip: 'y' });
        } else {
          const s = o.shop,
            c = P('paint', s.back);
          for (const x of [-X + 0.12, -X + 2.2, X - 0.12]) k.box([0.22, 3.0, 0.14], [x, 1.5, Z + 0.05], c, { cut: false });
          k.box([X * 2, 0.1, 0.34], [0, 3.52, Z + 0.15], c, { cut: false });
          k.at(0, 3.24, Z + 0.09, 0, () => sign(k, [s.name], X * 2 - 0.16, 0.5, s.back, s.fore, { size: 0.27 }));
          if (s.awn) awning(k, X - (X * 2 - 2.3) / 2 - 0.1, 2.93, Z + 0.12, X * 2 - 2.5, 1.35, ...s.awn);
        }
        if (o.number) k.at(-X + dx + 0.02, 2.42, Z - 0.1, 0, () => text(k, o.number!, 0.2, P('plating', '#e0b970')));
        k.rod([X - 0.12, top - 0.4, Z + 0.07], [X - 0.12, 0.1, Z + 0.07], 0.045, P('paint', '#2d2f33'), 7);
        wallLamp(k, -X + dx + 1.0, 2.35, Z + 0.03);
        if (!open) return;
        inside(k, o.room ?? 'home', X, Z, h, y);
      };
    if (o.mirrored) k.flip(go);
    else go();
  };
function inside(k: Kit, room: NonNullable<Terrace['room']>, X: number, Z: number, h: number[], y: number[]) {
  const back = -Z + 0.52,
    r = X - 0.34;
  if (room === 'home') {
    hearth(k, r, 1.2, -90, 0.02, P('marble', '#e6e0d4'), true, h[0]);
    rug(k, 1.3, 1.4, 2.6, 3.0, '#6d2f2c');
    chair(k, 1.5, 0.2, 40, '#5d4030', 0.02);
    chair(k, 1.4, 2.6, 130, '#5d4030', 0.02);
    shelf(k, 1.4, back, 0, 0.02, 2.4, 2.6, '#5f452f');
    table(k, 0.7, -2.6, 0, 1.4, 0.8, '#6d4d36', 0.02);
  } else if (room === 'books') {
    for (const z of [2.6, 0.9, -0.8, -2.5]) shelf(k, r - 0.18, z, -90, 0.02, 1.6, 2.7, '#5f452f');
    for (const z of [1.2, -1.4]) shelf(k, 0.6, z, 90, 0.02, 1.9, 1.5, '#6d4d36');
    counter(k, 0.4, 3.2, 0, 1.4, 0.02, '#5f452f');
    shelf(k, 1.2, back, 0, 0.02, 2.4, 2.7, '#5f452f');
  } else if (room === 'pub') {
    counter(k, 1.0, -1.9, 0, 3.2, 0.02, '#4f3322');
    for (const x of [0, 0.8, 1.6, 2.3]) stool(k, x, -1.1, 0.02);
    shelf(k, 0.4, back, 0, 0.02, 1.6, 2.4, '#4f3322', 'jars');
    shelf(k, 2.0, back, 0, 0.02, 1.6, 2.4, '#4f3322', 'jars');
    for (const z of [1.2, 3.2]) {
      table(k, 1.5, z, 0, 1.0, 0.7, '#6d4d36', 0.02);
      chair(k, 0.75, z, 90, '#5d4030', 0.02);
      chair(k, 2.3, z, -90, '#5d4030', 0.02);
    }
  } else if (room === 'barber') {
    for (const z of [2.4, 0.6, -1.2]) {
      k.box([0.03, 1.1, 0.9], [r - 0.02, 1.75, z], P('glass', '#8fa0a4'), { cut: false });
      k.box([0.34, 0.06, 1.1], [r - 0.17, 0.95, z], P('marble', '#e6e0d4'), { cut: false });
      stool(k, r - 1.1, z, 0.02, 0.55, '#7c2f2a');
    }
    counter(k, 0.4, -3.0, 0, 1.8, 0.02, '#7a4a3a');
  } else {
    for (const z of [2.2, 0]) table(k, 1.4, z, 90, 2.0, 1.0, '#7a5d43', 0.02);
    for (let i = 0; i < 9 && k.lod === 0; i++)
      k.cyl(
        0.075,
        1.0,
        [1.1 + (i % 3) * 0.22, 0.9 + Math.floor(i / 6) * 0.1, i < 5 ? 2.2 : 0],
        P('cloth', k.pick(['#3a4658', '#5d3530', '#6b6a58', '#8a7a62', '#2f3a34'])),
        8,
        { rx: 90, ry: 6 * i },
      );
    shelf(k, r - 0.18, -2.4, -90, 0.02, 2.2, 2.4, '#7a5d43', 'none');
  }
  // upstairs
  hearth(k, r, 0.4, -90, y[1], P('marble', '#d8d0c4'), true, h[1]);
  bed(k, 1.6, -3.4, 0, y[1], true, k.pick(['#5d3a30', '#3f4f5f', '#5a5f44']));
  rug(k, 1.0, 1.6, 2.4, 2.4, '#5a4634', y[1]);
  shelf(k, 1.9, Z - 0.52, 180, y[1], 1.0, 2.0, '#5f452f');
  chair(k, 0.6, 2.4, 160, '#5d4030', y[1]);
  table(k, 0.4, 3.6, 0, 1.1, 0.6, '#6d4d36', y[1]);
  pendant(k, 0.9, h[0] - 0.2, 1.8, 0.75, 6);
  pendant(k, 0.9, h[0] - 0.2, -2.2, 0.75, 6);
  pendant(k, 0.9, y[2] - 0.2, 0.6, 0.7, 6);
  k.spot(2.2, 0.02, -3.9, -30);
  k.spot(2.2, y[1], 3.4, 210);
}
const STOCK = P('tanbrick', '#efe0c6'),
  REDB = P('brick', '#f2dfd2'),
  STUC = P('stucco', '#f0ebdf');
export const baker1 = terrace({ brick: STOCK, number: '221B', doorC: '#1c2126' });
export const baker2 = terrace({ brick: REDB, doorC: '#7a2a22', mirrored: true, open: false });
export const baker3 = terrace({ brick: STUC, low: STUC, doorC: '#27405a', X: 3.7, bays: 3, open: false });
export const bookshop = terrace({
  brick: STOCK,
  shop: { name: 'LORNE & SON BOOKS', back: '#22382f', fore: '#e6d3a0', awn: ['#ebe5d6', '#3d5a4c'] },
  room: 'books',
});
export const pub = terrace({
  brick: REDB,
  X: 4.0,
  bays: 3,
  shop: { name: 'THE DROVERS ARMS', back: '#3a1f1c', fore: '#e6c98a' },
  room: 'pub',
  sides: true,
});
export const barber = terrace({
  brick: P('tanbrick', '#f4d9c8'),
  shop: { name: 'HIGH STREET BARBER', back: '#6d2620', fore: '#f0e3c8', awn: ['#efe9dc', '#9a3b30'] },
  room: 'barber',
  mirrored: true,
  h: [3.5, 3.35, 2.95],
});
export const tailor = terrace({
  brick: STUC,
  shop: { name: 'A. WEIR OUTFITTERS', back: '#23303a', fore: '#e9dcc0' },
  room: 'tailor',
  h: [3.5, 3.35, 2.95],
});

/** Brick and stone, four faces, a stair inside and an open belfry under the bells. */
export const clocktower: Plan = (k) => {
  const T = 3.3,
    t = 0.5,
    R = T - t,
    w = 1.1,
    rise = 2.5,
    N = 6,
    B = N * rise,
    H = 25,
    br = P('tanbrick', '#ecd6bf'),
    st = P('blocks', '#eee6d4'),
    slit: WinStyle = { frame: '#d8d2c4', nx: 1, ny: 3, sill: st };
  for (let s = 0; s < 4; s++)
    k.at(0, 0, 0, s * 90, () => {
      const holes: Hole[] = [
        ...(s === 0
          ? [
              {
                x: T,
                y: 0.02,
                w: 1.5,
                h: 2.7,
                arch: 'round',
                jamb: st,
                fill: door({ kind: 'plank', leaf: '#5d4a3a', frame: '#d8d2c4', open: 104, step: st }),
              } as Hole,
            ]
          : []),
        { x: T, y: 6.2, w: 0.8, h: 1.9, arch: 'round', jamb: st, fill: win(slit) },
        { x: T, y: 11.2, w: 0.8, h: 1.9, arch: 'round', jamb: st, fill: win(slit) },
        { x: T - 1.15, y: B + 0.9, w: 1.3, h: 2.6, arch: 'round', jamb: st },
        { x: T + 1.15, y: B + 0.9, w: 1.3, h: 2.6, arch: 'round', jamb: st },
      ];
      k.wall([-T, T], [T, T], -1, B + 4.4, t, br, P('tanbrick', '#d9c6b2'), holes);
      k.wall([-T, T], [T, T], B + 4.4, H, t, st, null, []);
      // clock
      k.at(0, B + 6.9, T, 0, () => {
        k.lathe(
          [
            [1.95, 0],
            [1.95, 0.16],
            [1.7, 0.2],
            [1.62, 0.1],
          ],
          [0, 0, 0],
          st,
          28,
          { rx: 90 },
        );
        k.lathe(
          [
            [1.66, 0.07],
            [0, 0.07],
          ],
          [0, 0, 0],
          P('flat', '#f3efe2', { g: 0.45 }),
          28,
          { rx: 90 },
        );
        if (k.lod === 2) return;
        const ink = P('flat', '#1f2022');
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          k.box([i % 3 ? 0.07 : 0.12, 0.27, 0.02], [Math.sin(a) * 1.38, Math.cos(a) * 1.38, 0.08], ink, {
            cut: false,
            rz: -i * 30,
            skip: 'z',
          });
        }
        k.at(0, 0, 0.1, 0, () => k.box([0.1, 1.0, 0.02], [0, 0.42, 0], ink, { cut: false }), 0, -308);
        k.at(0, 0, 0.12, 0, () => k.box([0.07, 1.4, 0.02], [0, 0.6, 0], ink, { cut: false }), 0, -72);
      });
      for (const x of [-T + 0.28, T - 0.28]) k.box([0.62, H + 1, 0.16], [x, H / 2 - 0.5, T + 0.04], st, { fix: true, skip: 'yz' });
    });
  band(k, T, T, -1.1, 0.8, 0.12, st, [[0, T - 0.75, T + 0.75]]);
  for (const y of [4.9, 9.9, B - 0.1]) cornice(k, T, T, y, STRING, st);
  cornice(k, T, T, B + 4.3, CROWN, st);
  cornice(k, T, T, H - 0.1, CROWN, st);
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      k.lathe(
        [
          [0.34, 0],
          [0.34, 1.1],
          [0.44, 1.2],
          [0.3, 1.35],
          [0.06, 2.6],
          [0, 2.65],
        ],
        [a * (T - 0.1), H + 0.3, b * (T - 0.1)],
        st,
        8,
      );
  k.lathe(
    [
      [(T + 0.1) * 1.414, H + 0.3],
      [2.6, H + 2.6],
      [0.12, H + 7.6],
      [0, H + 7.7],
    ],
    [0, 0, 0],
    P('slate', '#b4babd'),
    4,
    { ry: 45, col: true },
  );
  k.rod([0, H + 7.6, 0], [0, H + 9.2, 0], 0.04, P('plating', '#c9a45a'), 6);
  // stair round the walls
  deck(k, -R, R, -R, R, 0.02, 0.3, P('slab', '#cfc9bd'), st);
  for (let i = 0; i < N; i++)
    k.at(0, i * rise + (i ? 0 : 0.02), 0, i * 90, () => {
      k.at(R - w / 2, 0, R - w, 0, () =>
        stairs(k, {
          w,
          rise: rise - (i ? 0 : 0.02),
          run: 2 * (R - w),
          paint: P('timber', '#b99d7e'),
          side: P('planks', '#a48f7a'),
          rail: '#7d6650',
          left: true,
        }),
      );
      if (i < N - 1) deck(k, R - w, R, -R, -R + w, rise, 0.14, P('timber', '#b99d7e'), P('planks', '#a48f7a'));
    });
  k.at(0, 0, 0, (N - 1) * 90, () => {
    deck(k, -R, R, -R, R, B, 0.2, P('timber', '#b99d7e'), P('planks', '#a48f7a'), [R - w, R, -R + w, R - w]);
    rail(k, [R - w, B, -R + w], [R - w, B, R - w], { post: '#7d6650' });
    rail(k, [R - w, B, R - w], [R, B, R - w], { post: '#7d6650' });
  });
  deck(k, -R, R, -R, R, B + 4.3, 0.2, st, P('planks', '#a48f7a'));
  // bells
  for (const [x, z, s] of [
    [-0.9, -0.9, 1],
    [-0.9, 0.8, 0.8],
  ] as [number, number, number][])
    k.lathe(
      [
        [0.62 * s, 0],
        [0.54 * s, 0.12],
        [0.36 * s, 0.5],
        [0.3 * s, 0.85],
        [0.12 * s, 0.98],
        [0, 1.0],
      ],
      [x, B + 2.9 - 0.2, z],
      P('plating', '#c9a45a'),
      14,
    );
  k.box([0.22, 0.24, R * 2], [-0.9, B + 3.9, 0], P('planks', '#a48f7a'));
  k.lamp(0, 2.6, 0, 5);
  k.lamp(0, B + 3.4, 0, 5);
  k.spot(-1.9, B, 0.2, 90);
  k.spot(-1.6, 0.02, -1.9, 45);
};
void [LIME, mould, IRON] as unknown;
