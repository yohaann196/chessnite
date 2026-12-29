/** Railway, quarry, camps, forest and lake: things of iron and timber. */
import { type Hole, P, type Plan, type V3 } from './kit.ts';
import { beam, chimney, deck, door, IRON, rail, roof, shadeOf, stairs, wallLamp, win, type WinStyle } from './parts.ts';
import { bed, chair, hearth, pendant, rug, shelf, shell, sign, table } from './shell.ts';
import { stone } from './soft.ts';
import { gables, OAKEN } from './village.ts';

const oak = P('planks', OAKEN),
  tar = P('planks', '#6d5e50'),
  steel = P('plating', '#a7a5a0'),
  black = P('paint', IRON);

/** Site office: a grey steel cabin on blocks, with a light over the door. */
export const cabin: Plan = (k) => {
  const X = 3.05,
    Z = 1.35,
    y = 0.32,
    H = 2.75,
    c = P('profile', '#aab2b4'),
    fr = '#3d4448',
    sty: WinStyle = { frame: fr, nx: 2, ny: 1, recess: 0.05, sill: null };
  k.at(0, y, 0, 0, () => {
    const inn = P('siding', '#cfc8ba', { u: 0.5 });
    k.wall([-X, Z], [X, Z], 0, H, 0.1, c, inn, [
      { x: 1.35, y: 0.05, w: 1.25, h: 2.25, fill: door({ leaf: '#59646a', frame: fr, kind: 'glazed', open: 112 }) },
      { x: 4.2, y: 1.0, w: 1.6, h: 1.0, fill: win(sty) },
    ]);
    k.wall([X, Z], [X, -Z], 0, H, 0.1, c, inn, [{ x: Z, y: 1.0, w: 1.1, h: 1.0, fill: win(sty) }]);
    k.wall([X, -Z], [-X, -Z], 0, H, 0.1, c, inn, [{ x: 3, y: 1.0, w: 1.6, h: 1.0, fill: win(sty) }]);
    k.wall([-X, -Z], [-X, Z], 0, H, 0.1, c, inn, []);
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) k.box([0.14, H + 0.1, 0.14], [a * (X - 0.02), H / 2, b * (Z - 0.02)], P('paint', fr), { cut: false });
      k.box([X * 2 + 0.1, 0.16, 0.14], [0, H + 0.02, a * (Z - 0.02)], P('paint', fr), { cut: false });
      k.box([X * 2 + 0.1, 0.16, 0.14], [0, 0.02, a * (Z - 0.02)], P('paint', fr), { cut: false });
      k.box([0.14, 0.16, Z * 2], [a * (X - 0.02), H + 0.02, 0], P('paint', fr), { cut: false });
    }
    deck(k, -X, X, -Z, Z, H + 0.06, 0.12, P('profile', '#9aa3a6', { t: true }), P('paint', '#d9d5ca'));
    deck(k, -X + 0.1, X - 0.1, -Z + 0.1, Z - 0.1, 0.05, 0.12, P('floortile', '#b9b2a4'), steel);
    table(k, 1.5, -0.75, 0, 1.8, 0.7, '#9a9386', 0.05);
    k.scan('classic_laptop', 1.5, 0.83, -0.75, 0, { s: 0.75, far: 2 });
    k.scan('metal_tool_chest', -2.5, 0.05, 0.8, 90, { far: 2 });
    chair(k, 1.4, -0.1, 180, '#4a4f52', 0.05);
    shelf(k, X - 0.3, 0.2, -90, 0.05, 1.0, 1.9, '#6b7072', 'books');
    k.lamp(0.6, 2.2, 0, 4);
    if (k.lod === 0) k.box([1.2, 0.05, 0.16], [0.4, H - 0.1, 0], P('flat', '#f4f1e6', { g: 0.8 }), { cut: false });
    k.at(1.1, 2.42, Z + 0.03, 0, () => sign(k, ['SITE OFFICE'], 1.7, 0.32, '#3c4542', '#dcdad2', { f: 'sans', size: 0.18 }));
  });
  for (const x of [-X + 0.3, 0, X - 0.3])
    for (const z of [-1, 1]) k.box([0.4, 0.9, 0.3], [x, y - 0.45, z * (Z - 0.2)], P('concrete', '#c9c4b8'), { cut: false });
  k.box([1.5, 0.18, 0.8], [-1.7, 0.09, Z + 0.5], P('plating', '#8d8c88'), { col: true });
  k.cpoly([
    [-2.5, 0, Z + 1.2],
    [-0.9, 0, Z + 1.2],
    [-0.9, 0.38, Z - 0.05],
    [-2.5, 0.38, Z - 0.05],
  ]);
  wallLamp(k, -0.75, y + 2.1, Z + 0.02);
  k.spot(-2.3, y + 0.05, -0.85, 20);
};
/** Lookout of rough timber. */
export const watchtower: Plan = (k) => {
  const B = 1.75,
    H = 4.0;
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      beam(k, [a * (B + 0.4), -0.6, b * (B + 0.4)], [a * B, H, b * B], 0.2, 0.2, oak, true);
      k.box([0.16, 2.6, 0.16], [a * (B - 0.02), H + 1.3, b * (B - 0.02)], oak, { col: true });
    }
  if (k.lod < 2)
    for (let s = 0; s < 4; s++)
      k.at(0, 0, 0, s * 90, () => {
        beam(k, [-B - 0.32, 0.7, B + 0.36], [B + 0.1, 3.3, B + 0.1], 0.09, 0.15, oak);
        if (s !== 0) beam(k, [B + 0.32, 0.7, B + 0.3], [-B - 0.1, 3.3, B + 0.05], 0.09, 0.15, oak);
      });
  deck(k, -B - 0.25, B + 0.25, -B - 0.25, B + 0.25, H + 0.1, 0.14, P('planks', '#b9a68f'), oak, [-0.55, 0.55, 0.5, B + 0.3]);
  for (let s = 0; s < 4; s++)
    k.at(0, H + 0.1, 0, s * 90, () => {
      if (s === 0) {
        for (const e of [-1, 1]) k.box([1.2, 1.05, 0.05], [e * 1.3, 0.55, B + 0.1], P('siding', '#94836e'), { col: true });
      } else k.box([B * 2 + 0.2, 1.05, 0.05], [0, 0.55, B + 0.1], P('siding', '#94836e'), { col: true });
    });
  k.at(0, 0, B + 2.75, 0, () =>
    stairs(k, { w: 1.0, rise: H + 0.1, run: 3.9, paint: P('planks', '#b9a68f'), rail: '#94836e', left: true, right: true }),
  );
  k.at(0, 0, 0, 0, () =>
    roof(k, {
      l: B * 2,
      w: B * 2,
      y: H + 2.65,
      rise: 0.95,
      over: 0.45,
      verge: 0.4,
      paint: P('corrugated', '#c4b8ac'),
      trim: '#8d7a66',
      gutter: null,
      ridge: '#7a6a5e',
    }),
  );
  k.lamp(0, H + 2.2, 0, 3.5);
  k.spot(0.9, H + 0.1, -1.1, -25);
};
/** Walled in corrugated iron: tools, sacks, a long bench. */
export const shed: Plan = (k) => {
  const X = 4.6,
    Z = 3.2,
    h = 3.0,
    c = P('corrugated', '#d3c6ba'),
    inn = P('profile', '#8d8982');
  k.wall([-X, Z], [X, Z], -1, h, 0.09, c, inn, [
    { x: 3.4, y: 0.02, w: 3.2, h: 2.75 },
    { x: 7.4, y: 1.2, w: 1.1, h: 0.9, fill: win({ frame: '#6b665e', nx: 2, ny: 2, recess: 0.03 }) },
  ]);
  k.wall([X, Z], [X, -Z], -1, h, 0.09, c, inn, [
    { x: Z, y: 1.2, w: 1.1, h: 0.9, fill: win({ frame: '#6b665e', nx: 2, ny: 2, recess: 0.03 }) },
  ]);
  k.wall([X, -Z], [-X, -Z], -1, h, 0.09, c, inn, [
    { x: 7.6, y: 0.02, w: 1.3, h: 2.25, fill: door({ kind: 'plank', leaf: '#7d7468', frame: '#6b665e' }) },
  ]);
  k.wall([-X, -Z], [-X, Z], -1, h, 0.09, c, inn, []);
  k.box([3.1, 2.7, 0.07], [-X + 3.4 + 2.6, 1.38, Z + 0.09], P('corrugated', '#cfa58e'), { fix: true, col: true });
  gables(k, X, Z, h, 1.4, 0.09, c, inn, null);
  roof(k, {
    l: X * 2,
    w: Z * 2,
    y: h,
    rise: 1.42,
    over: 0.3,
    verge: 0.2,
    paint: P('corrugated', '#bfae9f'),
    trim: '#7a6e62',
    gutter: null,
    ridge: '#7a6a5e',
    under: P('profile', '#8d8982'),
    t: 0.05,
  });
  k.poly(
    [
      [-X, 0.03, Z],
      [X, 0.03, Z],
      [X, 0.03, -Z],
      [-X, 0.03, -Z],
    ],
    P('concrete', '#c9c2b4'),
  );
  for (const x of [-3, 0, 3]) k.box([0.14, 0.18, Z * 2], [x, h - 0.06, 0], oak);
  k.box([3.4, 0.09, 0.8], [2.4, 0.92, -Z + 0.6], P('timber', '#a58a6c'), { col: true });
  for (const x of [0.9, 3.9]) k.box([0.1, 0.9, 0.7], [x, 0.45, -Z + 0.6], P('timber', '#a58a6c'));
  shelf(k, X - 0.3, 1.4, -90, 0.03, 2.0, 2.1, '#8d8274', 'jars');
  pendant(k, 0, h, 0, 0.5, 6);
  k.spot(-3.6, 0.03, -2.2, 40);
};
/** Water tank beside the line. */
export const watertower: Plan = (k) => {
  for (const a of [-1, 1]) for (const b of [-1, 1]) beam(k, [a * 1.9, -0.6, b * 1.9], [a * 1.45, 5.2, b * 1.45], 0.28, 0.28, tar, true);
  if (k.lod < 2)
    for (let s = 0; s < 4; s++)
      k.at(0, 0, 0, s * 90, () => {
        k.box([3.3, 0.18, 0.12], [0, 2.6, 1.66], tar);
        beam(k, [-1.85, 0.3, 1.9], [1.6, 2.5, 1.68], 0.1, 0.16, tar);
        beam(k, [1.6, 2.7, 1.66], [-1.45, 5.0, 1.46], 0.1, 0.16, tar);
      });
  k.box([4.6, 0.22, 4.6], [0, 5.3, 0], tar, { col: true });
  k.lathe(
    [
      [2.15, 5.4],
      [2.0, 8.6],
    ],
    [0, 0, 0],
    P('planks', '#a08c78'),
    26,
    { cut: true, col: true },
  );
  for (const y of [5.8, 6.7, 7.6, 8.35])
    k.lathe(
      [
        [2.17 - (y - 5.4) * 0.045, y],
        [2.17 - (y - 5.4) * 0.045, y + 0.07],
      ],
      [0, 0, 0],
      P('rust', '#d0b9a8'),
      26,
    );
  k.lathe(
    [
      [2.3, 8.6],
      [2.3, 8.7],
      [0.1, 9.9],
      [0, 9.9],
    ],
    [0, 0, 0],
    P('corrugated', '#c4b2a4'),
    16,
  );
  k.tube(
    [
      [0, 5.62, 2.05],
      [0, 5.55, 2.45],
      [0, 5.3, 2.72],
      [0, 4.9, 2.8],
      [0, 3.6, 2.9],
    ],
    [0.13, 0.13, 0.125, 0.115, 0.11],
    black,
    10,
    { soft: 2, caps: true },
  );
};
/** Ten metres of line on sleepers, along x. */
export const track: Plan = (k) => {
  k.poly(
    [
      [-5, 0.13, 1.35],
      [5, 0.13, 1.35],
      [5, 0.13, -1.35],
      [-5, 0.13, -1.35],
    ],
    P('pebble', '#b5a898'),
  );
  for (const s of [-1, 1])
    k.poly(
      s > 0
        ? [
            [-5, -0.35, 2.1],
            [5, -0.35, 2.1],
            [5, 0.13, 1.35],
            [-5, 0.13, 1.35],
          ]
        : [
            [5, -0.35, -2.1],
            [-5, -0.35, -2.1],
            [-5, 0.13, -1.35],
            [5, 0.13, -1.35],
          ],
      P('pebble', '#b5a898'),
    );
  for (const e of [1, -1]) {
    const q: V3[] = [
      [e * 5, -0.35, 2.1],
      [e * 5, -0.35, -2.1],
      [e * 5, 0.13, -1.35],
      [e * 5, 0.13, 1.35],
    ];
    k.poly(e > 0 ? q : q.reverse(), P('pebble', '#b5a898'));
  }
  k.cbox([10, 0.5, 2.7], [0, -0.1, 0]);
  if (k.lod < 2)
    for (let i = 0; i < 14; i++)
      k.box([0.26, 0.16, 2.5], [-4.64 + i * 0.714, 0.15, 0], tar, { cut: false, ry: k.rnd() * 2 - 1, skip: 'y' });
  // brown all over, and bright where the wheels run
  const brown = P('paint', '#a17b63');
  for (const z of [-0.72, 0.72]) {
    k.poly(
      [
        [-5, 0.4, z + 0.0375],
        [5, 0.4, z + 0.0375],
        [5, 0.4, z - 0.0375],
        [-5, 0.4, z - 0.0375],
      ],
      P('paint', '#c4c0b9'),
      { cut: false },
    );
    k.box([10, 0.05, 0.075], [0, 0.375, z], brown, { fix: true, cut: false, skip: 'yY' });
    k.box([10, 0.12, 0.03], [0, 0.29, z], brown, { cut: false, skip: 'yY' });
    k.box([10, 0.03, 0.13], [0, 0.235, z], brown, { cut: false, skip: 'y' });
  }
};
/** Rock-faced portal, 12 m of lined tunnel behind it. */
export const tunnel: Plan = (k) => {
  const st = P('blocks', '#d9cdb8'),
    br = P('brick', '#c4b2a6'),
    h: Hole = { x: 5.5, y: 0, w: 5.0, h: 5.6, arch: 'round', jamb: br };
  k.wall([-5.5, 0], [5.5, 0], -1, 7.4, 1.2, st, br, [h]);
  k.wall([5.5, -11.4], [-5.5, -11.4], -1, 7.4, 1.2, st, br, [h]);
  for (const s of [-1, 1]) {
    k.box([0.9, 8.4, 0.5], [s * 4.4, 3.2, 0.2], st, { fix: true, skip: 'yz' });
    k.wall(s > 0 ? [2.5, -11.4] : [-2.5, 0], s > 0 ? [2.5, 0] : [-2.5, -11.4], -1, 3.1, 0.6, br, null);
  }
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI,
      b = ((i + 1) / n) * Math.PI,
      q = (t: number, z: number): V3 => [-Math.cos(t) * 2.5, 3.1 + Math.sin(t) * 2.5, z];
    k.poly([q(a, -11.4), q(b, -11.4), q(b, 0), q(a, 0)].reverse(), br, { ux: [0, 0, 1], uy: [Math.sin(a), Math.cos(a), 0] });
    k.cpoly([q(a, -11.4), q(b, -11.4), q(b, 0), q(a, 0)]);
  }
  k.box([11.4, 0.4, 1.7], [0, 7.6, -0.45], st, { fix: true, col: true });
  k.box([11.4, 0.4, 1.7], [0, 7.6, -10.95], st, { fix: true, col: true });
  if (k.lod < 2)
    for (let i = 0; i < 15; i++) {
      const a = ((i + 0.5) / 15) * Math.PI;
      k.at(
        -Math.cos(a) * 2.78,
        3.1 + Math.sin(a) * 2.78,
        0.06,
        0,
        () => k.box([0.52, 0.56, 0.2], [0, 0, 0], st, { cut: false }),
        0,
        90 - (a * 180) / Math.PI,
      );
    }
  for (const z of [-2.5, -6, -9.5]) {
    if (k.lod === 0) k.box([0.12, 0.2, 0.12], [-2.38, 3.0, z], P('flat', '#ffd9a0', { g: 0.95 }), { cut: false });
    k.lamp(-2.1, 3.0, z, 4.5);
  }
};
/** Timber jib crane. */
export const crane: Plan = (k) => {
  k.box([3.2, 0.3, 3.2], [0, 0.05, 0], tar, { col: true });
  k.box([0.42, 7.4, 0.42], [0, 3.7, 0], tar, { col: true });
  for (let s = 0; s < 4; s++) k.at(0, 0, 0, s * 90 + 45, () => beam(k, [0, 0.2, 1.8], [0, 3.6, 0.2], 0.18, 0.2, tar));
  beam(k, [0, 1.6, 0.2], [0, 7.2, 6.2], 0.26, 0.28, tar);
  k.rod([0, 7.35, 0], [0, 7.25, 6.2], 0.03, black, 5);
  k.rod([0, 7.2, 6.25], [0, 3.2, 6.25], 0.022, black, 5);
  k.lathe(
    [
      [0.02, 0.5],
      [0.12, 0.3],
      [0.16, 0.12],
      [0.1, 0],
    ],
    [0, 2.7, 6.25],
    black,
    8,
  );
  k.cyl(0.32, 0.7, [0.0, 1.2, -0.5], tar, 12, { rz: 90 });
  for (const s of [-1, 1]) k.cyl(0.5, 0.06, [s * 0.42, 1.2, -0.5], P('plating', '#77736d'), 14, { rz: 90 });
};
/** Canvas ridge tent. */
export const tent: Plan = (k) => {
  const c = P('cloth', '#a79f86', { u: 2.2 }),
    ci = P('cloth', '#8d866f', { u: 2.2 }),
    X = 1.55,
    Z = 1.9,
    H = 2.15;
  for (const s of [-1, 1]) {
    const f: V3[] = [
      [s * X, 0.02, Z],
      [s * X, 0.02, -Z],
      [0, H, -Z],
      [0, H, Z],
    ];
    k.poly(s > 0 ? f : [...f].reverse(), c, { ux: [0, 0, 1], uy: [-s * 0.58, 0.81, 0] });
    k.poly(
      (s > 0 ? [...f].reverse() : f).map(([x, y, z]): V3 => [x * 0.985, y - 0.02, z]),
      ci,
      { ux: [0, 0, 1], uy: [-s * 0.58, 0.81, 0] },
    );
    if (k.lod === 0)
      for (const z of [-1.5, 0, 1.5]) k.rod([s * X * 0.72, H * 0.29, z], [s * (X + 0.9), 0, z * 1.15], 0.012, P('flat', '#c9bea4'), 4);
    k.cpoly(f);
    // flap tied back
    const o: V3[] = [
      [0, H, Z],
      [s * X, 0.02, Z],
      [s * (X - 0.55), 0.02, Z + 0.22],
      [s * 0.18, H - 0.45, Z + 0.05],
    ];
    // the four corners are not in one plane: folded along the same line inside and outside
    for (const t of [
      [o[0], o[1], o[2]],
      [o[0], o[2], o[3]],
    ]) {
      k.poly(s < 0 ? t : [...t].reverse(), ci);
      k.poly(s < 0 ? [...t].reverse() : t, c);
    }
  }
  k.poly(
    [
      [X, 0.02, -Z],
      [-X, 0.02, -Z],
      [0, H, -Z],
    ],
    c,
  );
  k.poly(
    [
      [-X, 0.02, -Z + 0.02],
      [X, 0.02, -Z + 0.02],
      [0, H, -Z + 0.02],
    ],
    ci,
  );
  k.cpoly([
    [X, 0.02, -Z],
    [-X, 0.02, -Z],
    [0, H, -Z],
  ]);
  k.box([0.06, H, 0.06], [0, H / 2, Z - 0.04], oak, { cut: false });
  k.box([0.06, H, 0.06], [0, H / 2, -Z + 0.06], oak, { cut: false });
  k.box([X * 2 - 0.4, 0.03, Z * 2 - 0.3], [0, 0.02, 0], P('cloth', '#6d6a58', { u: 2 }), { cut: false, skip: 'y' });
  if (k.lod === 0) {
    k.box([0.75, 0.12, 1.8], [-0.75, 0.1, -0.4], P('cloth', '#5d6a58'), { cut: false });
    k.box([0.5, 0.14, 0.32], [-0.75, 0.2, -1.1], P('cloth', '#d8d2c0'), { cut: false });
  }
  k.spot(0.7, 0.04, -1.1, -15);
};
/** Ring of stones, charred logs and a kettle. The flame is made while playing. */
export const campfire: Plan = (k) => {
  const n = [11, 9, 7][k.lod];
  for (let i = 0; i < n; i++) {
    const a = ((i + k.rnd() * 0.3) / n) * 6.283,
      r = (0.13 + k.rnd() * 0.05) * (11 / n) ** 0.6;
    stone(
      k,
      [Math.sin(a) * 0.62, r * 0.34, Math.cos(a) * 0.62],
      [r * 1.15, r * 0.72, r],
      P('rock', shadeOf('#a39c92', 0.82 + k.rnd() * 0.3), { u: 0.35 }),
    );
  }
  k.lathe(
    [
      [0.6, 0.02],
      [0, 0.03],
    ],
    [0, 0, 0],
    P('soil', '#5a4f46'),
    12,
  );
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.3;
    k.rod(
      [Math.sin(a) * 0.46, 0.05, Math.cos(a) * 0.46],
      [Math.sin(a + 3) * 0.08, 0.34, Math.cos(a + 3) * 0.08],
      0.055,
      P('bark', '#4d4038'),
      6,
      true,
    );
  }
};
/** Peeled logs, chinked, with a wide porch. */
export const lodge: Plan = (k) => {
  const X = 5.6,
    Z = 4.2,
    h = 3.1,
    rise = 3.6,
    logs = P('siding', '#c29a6c', { u: 1.3 }),
    inn = P('siding', '#d9b88e', { u: 1.3 }),
    trim = '#5d3f2b',
    sty: WinStyle = { frame: trim, nx: 2, ny: 3, shutters: '#7a3328', sill: P('planks', '#8d7460') };
  shell(k, {
    w: X * 2,
    d: Z * 2,
    h: [h],
    t: 0.3,
    out: logs,
    inn,
    foot: { h: 0.7, p: P('rubble', '#ddd6ca'), by: 0.12 },
    win: (s) =>
      s === 0
        ? { xs: [1.9, 9.3], w: 1.3, h: 1.35, style: sty }
        : s === 2
          ? { xs: [2.4, 8.8], w: 1.3, h: 1.35, style: sty }
          : { n: 2, w: 1.2, h: 1.35, style: sty },
    doors: [
      { side: 0, x: X, w: 1.5, h: 2.35, style: { kind: 'plank', leaf: '#7d5a40', frame: trim } },
      { side: 2, x: X, w: 1.25, h: 2.25, style: { kind: 'plank', leaf: '#7d5a40', frame: trim } },
    ],
    stair: { x: -X + 1.1, z: 2.5, run: 3.8, w: 1.1, upto: 1, rail: '#9a7a58' },
    floor: P('planks', '#c9ac88'),
    ceil: P('planks', '#b59a7a'),
  });
  if (k.lod < 2)
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        for (let i = 0; i < 9; i++)
          k.rod(
            [a * (X - 0.3), 0.85 + i * 0.27, b * (Z - 0.12)],
            [a * (X + 0.42), 0.85 + i * 0.27, b * (Z - 0.12)],
            0.12,
            P('bark', '#a8845f'),
            7,
            true,
          );
  gables(k, X, Z, h, rise * 0.985, 0.3, P('planks', '#b08a62'), P('planks', '#c9ac88'), {
    w: 1.7,
    h: 1.3,
    y: 0.6,
    style: { ...sty, nx: 3, ny: 2, shutters: null },
  });
  roof(k, {
    l: X * 2,
    w: Z * 2,
    y: h,
    rise,
    over: 1.0,
    verge: 0.9,
    paint: P('slate', '#a89a8c'),
    trim,
    gutter: null,
    under: P('planks', '#b59a7a'),
  });
  chimney(k, X - 0.1, 0.4, -1, h + rise + 0.8, { w: 1.3, d: 1.5, paint: P('rubble', '#ddd6ca'), pots: 1 });
  // porch
  k.at(0, 0, Z, 0, () => {
    k.box([X * 2, 0.24, 2.4], [0, 0.1, 1.2], P('planks', '#b59a7a'), { col: true });
    for (const x of [-X + 0.2, -1.9, 1.9, X - 0.2]) k.rod([x, 0.2, 2.2], [x, h - 0.65, 2.2], 0.13, P('bark', '#a8845f'), 8);
    k.poly(
      [
        [-X - 0.5, h - 0.7, 2.7],
        [X + 0.5, h - 0.7, 2.7],
        [X + 0.5, h + 0.12, 0.25],
        [-X - 0.5, h + 0.12, 0.25],
      ],
      P('slate', '#a89a8c'),
    );
    k.poly(
      [
        [X + 0.5, h - 0.78, 2.7],
        [-X - 0.5, h - 0.78, 2.7],
        [-X - 0.5, h + 0.04, 0.25],
        [X + 0.5, h + 0.04, 0.25],
      ],
      P('planks', '#b59a7a'),
    );
    k.box([X * 2 + 1.0, 0.12, 0.1], [0, h - 0.74, 2.7], P('planks', trim));
    k.cpoly([
      [-X - 0.5, h - 0.7, 2.7],
      [X + 0.5, h - 0.7, 2.7],
      [X + 0.5, h + 0.12, 0.25],
      [-X - 0.5, h + 0.12, 0.25],
    ]);
    rail(k, [-X + 0.2, 0.22, 2.2], [-1.9, 0.22, 2.2], { post: '#9a7a58', bar: '#9a7a58', gap: 0.24, h: 0.9 });
    rail(k, [1.9, 0.22, 2.2], [X - 0.2, 0.22, 2.2], { post: '#9a7a58', bar: '#9a7a58', gap: 0.24, h: 0.9 });
    k.cpoly([
      [-1.8, 0, 3.0],
      [1.8, 0, 3.0],
      [1.8, 0.22, 2.35],
      [-1.8, 0.22, 2.35],
    ]);
  });
  hearth(k, X - 0.3, 0.4, -90, 0.02, P('rubble', '#ddd6ca'), true, h);
  rug(k, 2.4, 0.5, 2.6, 3.0, '#7a3a2a');
  table(k, 0.6, -2.0, 0, 2.0, 0.95, '#b08a62', 0.02);
  for (const x of [0.1, 1.1]) for (const q of [-1, 1]) chair(k, x, -2.0 + q * 0.75, q > 0 ? 180 : 0, '#9a7650', 0.02);
  shelf(k, -2.4, -Z + 0.5, 0, 0.02, 1.6, 2.2, '#9a7650', 'jars');
  for (const x of [1.0, 3.6]) bed(k, x, -1.9, 0, h, false, '#7a3a2a');
  pendant(k, 0.4, h + rise - 0.2, 0, 1.3, 5.5);
  wallLamp(k, -1.1, 2.2, Z + 0.02);
  k.spot(3.9, 0.02, -3.0, -30);
  k.spot(3.9, h, 1.6, 200);
};
/** Open timber mill with a saw bench and a log on the carriage. */
export const sawmill: Plan = (k) => {
  const X = 7,
    Z = 3.8,
    h = 4.0;
  for (const x of [-X + 0.2, -2.4, 2.4, X - 0.2])
    for (const s of [-1, 1]) {
      k.box([0.28, h + 0.8, 0.28], [x, h / 2 - 0.4, s * (Z - 0.1)], oak, { col: true });
      if (k.lod < 2)
        for (const e of [-1, 1])
          if (Math.abs(x + e) < X) beam(k, [x, h - 1.0, s * (Z - 0.1)], [x + e * 0.95, h - 0.1, s * (Z - 0.1)], 0.14, 0.16, oak);
    }
  for (const s of [-1, 1]) k.box([X * 2 + 0.4, 0.28, 0.26], [0, h, s * (Z - 0.1)], oak);
  for (const x of [-X + 0.2, -2.4, 2.4, X - 0.2]) k.box([0.22, 0.28, Z * 2], [x, h, 0], oak);
  gables(k, X, Z, h + 0.1, 2.4, 0.1, P('siding', '#a8937c'), P('siding', '#a8937c'), null);
  roof(k, {
    l: X * 2,
    w: Z * 2,
    y: h + 0.1,
    rise: 2.45,
    over: 0.6,
    verge: 0.4,
    paint: P('corrugated', '#cdbcae'),
    trim: '#8d7a66',
    gutter: null,
    ridge: '#7a6a5e',
    under: P('planks', '#b09c86'),
  });
  k.wall([X, -Z], [-X, -Z], -1, 2.6, 0.1, P('siding', '#a8937c'), P('siding', '#a8937c'), [], { top: true });
  k.poly(
    [
      [-X, 0.04, Z],
      [X, 0.04, Z],
      [X, 0.04, -Z],
      [-X, 0.04, -Z],
    ],
    P('litter', '#e0b87a', { u: 0.5 }),
  );
  k.box([8.4, 0.22, 1.3], [0, 0.86, 0], P('timber', '#b99870'), { col: true });
  for (const x of [-3.8, -1.3, 1.3, 3.8]) for (const s of [-1, 1]) k.box([0.18, 0.85, 0.18], [x, 0.42, s * 0.5], oak, { cut: false });
  k.lathe(
    [
      [0, -0.012],
      [0.92, -0.012],
      [0.92, 0.012],
      [0, 0.012],
    ],
    [0.4, 0.98, 0.28],
    P('plating', '#c9c6c2'),
    36,
    { rx: 90 },
  );
  k.rod([-3.9, 1.32, -0.15], [0.1, 1.32, -0.15], 0.34, P('bark', '#8d6d50'), 12, true);
  k.box([4.4, 0.07, 0.36], [-2.4, 1.02, 0.95], P('timber', '#d9b98c'), { cut: false });
  const pile = (x: number, y: number, z: number) => {
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++)
        k.box([3.4, 0.06, 0.24], [x, y + 0.05 + i * 0.09, z + (j - 1) * 0.29], P('timber', shadeOf('#d9b98c', 0.9 + k.rnd() * 0.2)), {
          cut: false,
        });
    k.cbox([3.4, 0.6, 0.9], [x, y + 0.3, z]);
  };
  pile(4.6, 0, -2.6);
  pile(-4.4, 0, -2.7);
  k.lamp(0, 3.2, 0, 6);
  k.spot(0, 0.04, -3.0, 0);
};
/** Stacked trunks. */
export const logs: Plan = (k) => {
  const L = 4.6,
    cut = P('timber', '#e3c396', { u: 0.6 });
  for (const [n, y] of [
    [5, 0.27],
    [4, 0.74],
    [3, 1.2],
  ])
    for (let i = 0; i < n; i++) {
      const r = 0.25 + k.rnd() * 0.04,
        z = (i - (n - 1) / 2) * 0.55,
        d = (k.rnd() - 0.5) * 0.35;
      k.lathe(
        [
          [0, -L / 2 - 0.01],
          [r, -L / 2],
          [r, L / 2],
          [0, L / 2 + 0.01],
        ],
        [d, y, z],
        [cut, P('bark', '#93775c'), cut],
        10,
        { rz: 90 },
      );
    }
  k.cbox([L, 0.55, 2.8], [0, 0.27, 0]);
  k.cbox([L, 0.95, 1.9], [0, 0.95, 0]);
};
/** Clinker-built rowing boat. */
export const boat: Plan = (k) => {
  const n = k.lod === 0 ? 14 : 8,
    L = 4.2,
    half = (t: number) =>
      0.78 * Math.sin(Math.min(1, t * 1.5 + 0.22) * Math.PI * 0.5) * (t < 0.82 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.82) / 0.18) ** 2))),
    keel = (t: number) => -0.16 + 0.34 * Math.max(0, (t - 0.72) / 0.28) ** 2 + 0.05 * Math.max(0, (0.12 - t) / 0.12),
    sheer = (t: number) => 0.44 + 0.2 * (t - 0.4) ** 2 * 3,
    prof = (t: number, u: number, out: number): V3 => {
      const w = half(t) + out,
        y = keel(t) + (sheer(t) - keel(t)) * u ** 1.7;
      return [w * Math.sin(u * Math.PI * 0.5) ** 0.8, y, -L / 2 + t * L];
    },
    rows = 5,
    hull = P('planks', '#7d94a0', { t: true }),
    inn = P('planks', '#c9ac88', { t: true });
  for (const s of [1, -1])
    for (let i = 0; i < n; i++)
      for (let j = 0; j < rows; j++) {
        const q = (a: number, b: number, o: number): V3 => {
          const [x, y, z] = prof(a / n, b / rows, o);
          return [x * s, y, z];
        };
        const f = [q(i, j, 0), q(i + 1, j, 0), q(i + 1, j + 1, 0.0), q(i, j + 1, 0.0)];
        if (Math.abs(f[1][0] - f[2][0]) + Math.abs(f[0][0] - f[3][0]) < 1e-4) continue;
        k.poly(s > 0 ? [...f].reverse() : f, j === rows - 1 ? P('paint', '#e4dfd2') : hull, { cut: false });
        const g = [q(i, j, -0.03), q(i + 1, j, -0.03), q(i + 1, j + 1, -0.03), q(i, j + 1, -0.03)];
        k.poly(s > 0 ? g : [...g].reverse(), inn, { cut: false });
      }
  // transom, thwarts, rail
  const o: V3[] = [];
  for (let j = 0; j <= rows; j++) o.push(prof(0, j / rows, 0));
  for (let j = rows - 1; j > 0; j--) {
    const [x, y, z] = prof(0, j / rows, 0);
    o.push([-x, y, z]);
  }
  k.poly(o, hull, { nor: [0, 0, -1], tris: o.slice(2).flatMap((_, i) => [0, i + 1, i + 2]) });
  k.poly(
    o.map(([x, y, z]): V3 => [x, y, z + 0.03]),
    inn,
    { nor: [0, 0, 1], tris: o.slice(2).flatMap((_, i) => [0, i + 2, i + 1]) },
  );
  // boards to stand on, a hand above the water outside, and the ribs they lie on
  const wide = (t: number, y: number) => {
      const u = Math.max(0, (y - keel(t)) / (sheer(t) - keel(t))) ** (1 / 1.7);
      return Math.max(0, (half(t) - 0.03) * Math.sin(Math.min(1, u) * Math.PI * 0.5) ** 0.8);
    },
    deck = 0.07,
    m = k.lod ? 8 : 18,
    plank = P('planks', '#b79a78', { t: true });
  for (let i = 0; i < m; i++) {
    const [a, b] = [0.003 + (i / m) * 0.9, 0.003 + ((i + 1) / m) * 0.9],
      [p, q] = [wide(a, deck), wide(b, deck)],
      [za, zb] = [-L / 2 + a * L, -L / 2 + b * L];
    if (p + q < 0.02) continue;
    k.poly(
      [
        [p, deck, za],
        [-p, deck, za],
        [-q, deck, zb],
        [q, deck, zb],
      ],
      plank,
      { nor: [0, 1, 0], cut: false },
    );
  }
  if (k.lod < 2)
    for (const t of [0.22, 0.32, 0.5, 0.6, 0.78]) {
      const pts: V3[] = [];
      for (let j = 0; j <= 6; j++) {
        const y = deck + (sheer(t) - 0.05 - deck) * (j / 6);
        pts.push([wide(t, y) - 0.012, y, -L / 2 + t * L]);
      }
      for (const s of [1, -1])
        k.tube(
          pts.map(([x, y, z]): V3 => [x * s, y, z]),
          0.017,
          P('planks', '#a48f7a'),
          5,
        );
      k.box([wide(t, deck) * 1.96, 0.022, 0.05], [0, deck + 0.011, -L / 2 + t * L], P('planks', '#a48f7a'), { cut: false });
    }
  for (const t of [0.1, 0.4, 0.68]) k.box([half(t) * 1.84, 0.04, 0.27], [0, 0.26, -L / 2 + t * L], P('planks', '#c9ac88'), { cut: false });
  for (const s of [1, -1])
    for (let i = 0; i < n; i++) {
      const a = prof(i / n, 1, -0.006),
        b = prof((i + 1) / n, 1, -0.006);
      k.rod([a[0] * s, a[1], a[2]], [b[0] * s, b[1], b[2]], 0.036, P('planks', '#a48f7a'), 6);
    }
  if (k.lod === 0)
    for (const s of [-1, 1]) {
      k.rod([s * 0.3, 0.42, -1.2], [s * 0.5, 0.46, 1.1], 0.022, P('timber', '#c9a878'), 5);
      k.box([0.13, 0.02, 0.6], [s * 0.53, 0.46, 1.35], P('timber', '#c9a878'), { cut: false, ry: s * 5 });
    }
  k.cbox([1.5, 0.6, 3.8], [0, 0.15, -0.1]);
};
/** Stone bridge of three arches, 34 m along z, roadway 5 m wide. Origin: middle of the road at water level + deck height. */
export const bridge: Plan = (k) => {
  const L = 34,
    W = 5.4,
    top = 5.4,
    p = P('blocks', '#e6ddca'),
    rub = P('rubble', '#ddd5c6'),
    hump = (z: number) => top - 1.5 * (Math.abs(z) / (L / 2)) ** 2;
  const S = 9.2,
    pier0 = 1.7,
    ar = [-(S + pier0), 0, S + pier0];
  for (const s of [1, -1])
    k.at(s * (W / 2), 0, 0, s * 90, () => {
      // side wall as an outline with three openings cut from below
      const o: [number, number][] = [
        [-L / 2, -4],
        ...ar.flatMap((c): [number, number][] => {
          const q: [number, number][] = [];
          for (let i = 0; i <= 14; i++) {
            const a = (i / 14) * Math.PI;
            q.push([c - (Math.cos(a) * S) / 2, -0.4 + Math.sin(a) * (c ? 3.3 : 4.2)]);
          }
          return [[c - S / 2, -4], ...q, [c + S / 2, -4]];
        }),
        [L / 2, -4],
      ];
      for (let i = 16; i >= -16; i--) o.push([(i / 16) * (L / 2), hump((i / 16) * (L / 2)) + 1.0]);
      k.slab(o, 0.5, rub, {});
      // coping and voussoirs
      for (let i = -8; i < 8; i++) {
        const a = (i / 8) * (L / 2),
          b = ((i + 1) / 8) * (L / 2);
        beam(k, [a, hump(a) + 1.05, -0.25], [b, hump(b) + 1.05, -0.25], 0.62, 0.18, p);
        k.cpoly([
          [a, hump(a) - 0.6, 0],
          [b, hump(b) - 0.6, 0],
          [b, hump(b) + 1.1, 0],
          [a, hump(a) + 1.1, 0],
        ]);
        k.cpoly([
          [a, hump(a) - 0.6, -0.5],
          [b, hump(b) - 0.6, -0.5],
          [b, hump(b) + 1.1, -0.5],
          [a, hump(a) + 1.1, -0.5],
        ]);
        k.cpoly([
          [a, hump(a) + 1.1, 0],
          [b, hump(b) + 1.1, 0],
          [b, hump(b) + 1.1, -0.5],
          [a, hump(a) + 1.1, -0.5],
        ]);
      }
      if (k.lod < 2)
        for (const c of ar)
          for (let i = 0; i < 17; i++) {
            const a = ((i + 0.5) / 17) * Math.PI,
              H = c ? 3.3 : 4.2,
              x = c - Math.cos(a) * (S / 2 + 0.24),
              y = -0.4 + Math.sin(a) * (H + 0.24),
              t = (Math.atan2(Math.sin(a) / H, -Math.cos(a) / (S / 2)) * 180) / Math.PI - 90;
            k.at(x, y, 0.03, 0, () => k.box([0.66, 0.5, 0.12], [0, 0, 0], p, { cut: false, skip: 'z' }), 0, t);
          }
      // cutwaters
      for (const c of [-(S + pier0) / 2, (S + pier0) / 2]) {
        k.at(c, 0, 0, 0, () => {
          k.lathe(
            [
              [1.15, -4],
              [1.15, 1.6],
              [0, 2.8],
            ],
            [0, 0, 0.1],
            p,
            4,
            { arc: [-90, 90] },
          );
          k.ccyl(1.0, 5.6, [0, -1.2, 0.2], 6);
        });
      }
    });
  // underside of the arches
  for (const c of ar)
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI,
        b = ((i + 1) / 14) * Math.PI,
        H = c ? 3.3 : 4.2,
        q = (t: number, x: number): V3 => [x, -0.4 + Math.sin(t) * H, c - (Math.cos(t) * S) / 2];
      k.poly([q(a, -W / 2), q(b, -W / 2), q(b, W / 2), q(a, W / 2)], p, { ux: [1, 0, 0], uy: [0, Math.cos(a), Math.sin(a)] });
    }
  for (const c of [-L / 2 + 0.0, L / 2]) void c;
  for (const c of [(S + pier0) / 2, -(S + pier0) / 2])
    for (const s of [1, -1])
      k.poly(
        (s > 0
          ? [
              [W / 2, -4, c + pier0 / 2],
              [W / 2, -0.4, c + pier0 / 2],
              [-W / 2, -0.4, c + pier0 / 2],
              [-W / 2, -4, c + pier0 / 2],
            ]
          : [
              [-W / 2, -4, c - pier0 / 2],
              [-W / 2, -0.4, c - pier0 / 2],
              [W / 2, -0.4, c - pier0 / 2],
              [W / 2, -4, c - pier0 / 2],
            ]) as V3[],
        p,
      );
  // roadway
  for (let i = -8; i < 8; i++) {
    const a = (i / 8) * (L / 2),
      b = ((i + 1) / 8) * (L / 2),
      f: V3[] = [
        [-W / 2 + 0.4, hump(b), b],
        [W / 2 - 0.4, hump(b), b],
        [W / 2 - 0.4, hump(a), a],
        [-W / 2 + 0.4, hump(a), a],
      ];
    k.poly(f, P('cobble', '#d0c8bc'), { ux: [1, 0, 0], uy: [0, 0, -1] });
    k.cpoly(f);
  }
};
/** Duckboards through the mire, 12 m along z. */
export const boardwalk: Plan = (k) => {
  k.cbox([1.6, 0.12, 12], [0, 0.06, 0]);
  const n = k.lod === 0 ? 38 : k.lod === 1 ? 16 : 1;
  if (n === 1) k.box([1.6, 0.08, 12], [0, 0.08, 0], P('planks', '#93836f'));
  else
    for (let i = 0; i < n; i++)
      k.box(
        [1.6 + k.rnd() * 0.16, 0.055, (12 / n) * 0.84],
        [(k.rnd() - 0.5) * 0.1, 0.095 + (k.rnd() - 0.5) * 0.02, -6 + ((i + 0.5) * 12) / n],
        P('planks', shadeOf('#a08e78', 0.75 + k.rnd() * 0.4)),
        { cut: false, ry: (k.rnd() - 0.5) * 3 },
      );
  for (const s of [-1, 1]) {
    k.box([0.12, 0.14, 12], [s * 0.62, 0.0, 0], tar);
    for (const z of [-5, -1.7, 1.7, 5]) k.rod([s * 0.78, -2.6, z], [s * 0.78, 0.35 + (z > 4 ? 0.6 : 0), z], 0.085, tar, 6, true);
  }
};
