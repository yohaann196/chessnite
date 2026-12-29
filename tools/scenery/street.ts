/** Things that stand about: lamps, signs, fences, graves, barrows, and the photo-scanned props. */
import * as THREE from 'three';
import { ammoCrate, CARD, packingCase } from './crates.ts';
import { boardAt, type Kit, P, type Paint, type Plan, type V3 } from './kit.ts';
import { bag } from './military.ts';
import { IRON, shadeOf } from './parts.ts';
import { sign, text } from './shell.ts';
import { cushion, type Flat, oblong, soften } from './soft.ts';
import { OAKEN } from './village.ts';

const oak = P('planks', OAKEN),
  worn = P('planks', '#a99780'),
  iron = P('paint', IRON),
  steel = P('plating', '#a7a5a0');

// ------------------------------------------------------------------ straight from the scanner
const one =
  (id: string, o: { s?: number; ry?: number; rx?: number; y?: number } = {}): Plan =>
  (k) =>
    k.scan(id, 0, o.y ?? 0, 0, o.ry ?? 0, { s: o.s, rx: o.rx });
/** An oak cask: two dozen staves, six hoops, a head let into either end. */
const cask = (k: Kit, x: number, z: number, ry: number, s: number) => {
  const staves = 24,
    // from the foot to the top: how far out, how high
    out = (y: number) => 0.3 + 0.062 * Math.max(0, Math.sin((Math.PI * y) / 0.87)) ** 0.85,
    H = 0.87;
  k.at(x, 0, z, ry, () => {
    if (k.lod) {
      const n = k.lod === 1 ? 18 : 12;
      k.lathe(
        Array.from({ length: 7 }, (_, i): [number, number] => [out((i / 6) * H) * s, (i / 6) * H * s]),
        [0, 0, 0],
        P('planks', '#8d6b49'),
        n,
        { smooth: true },
      );
    } else
      for (let i = 0; i < staves; i++) {
        const tone = shadeOf('#8f6c4a', 0.8 + k.rnd() * 0.36),
          mid = boardAt('planks', k.rnd()),
          low = k.rnd() * 0.6,
          rows = 9,
          v: Parameters<Kit['mesh']>[0] = [],
          t: number[] = [];
        for (let j = 0; j <= rows; j++)
          for (const e of [-1, -0.8, 0, 0.8, 1]) {
            const y = (j / rows) * H,
              a = ((i + 0.5 + e * 0.5) / staves) * 2 * Math.PI,
              // a groove where two meet
              r = (out(y) - (Math.abs(e) === 1 ? 0.005 : 0)) * s,
              tilt = (out(y - 0.01) - out(y + 0.01)) / 0.02,
              turn = a + (Math.abs(e) === 1 ? -Math.sign(e) * 0.35 : 0);
            v.push({
              p: [Math.sin(a) * r, y * s, Math.cos(a) * r],
              n: [Math.sin(turn), tilt, Math.cos(turn)],
              u: mid + e * 0.045,
              v: low + y,
            });
          }
        for (let j = 0; j < rows; j++)
          for (let e = 0; e < 4; e++) {
            const q = j * 5 + e;
            t.push(q, q + 1, q + 6, q, q + 6, q + 5);
          }
        k.whole(() => k.mesh(v, t, P('planks', tone)));
      }
    // heads, a hand's breadth inside the rims
    for (const [y, r] of [
      [0.035, 0.297],
      [H - 0.035, 0.297],
    ])
      k.at(0, y * s, 0, 90, () => {
        const up = y > 0.4;
        k.lathe(
          up
            ? [
                [r * s, 0],
                [0, 0.001],
              ]
            : [
                [0, -0.001],
                [r * s, 0],
              ],
          [0, 0, 0],
          P('planks', '#7b5d40'),
          k.lod ? 14 : 24,
        );
      });
    k.lathe(
      [
        [0.3 * s, H * s],
        [0.278 * s, H * s],
        [0.284 * s, (H - 0.04) * s],
      ],
      [0, 0, 0],
      P('planks', '#8a6847'),
      k.lod ? 14 : 24,
    );
    // hoops lie on the bulge
    const hoop = P('rust', '#6f675f'),
      n = [30, 18, 12][k.lod];
    for (const y of [0.045, 0.15, 0.285, H - 0.285, H - 0.15, H - 0.045]) {
      const [a, b] = [y - 0.021, y + 0.021];
      k.lathe(
        [
          [out(a) * s, a * s],
          [(out(a) + 0.0045) * s, a * s],
          [(out(b) + 0.0045) * s, b * s],
          [out(b) * s, b * s],
        ],
        [0, 0, 0],
        hoop,
        n,
      );
      if (!k.lod)
        k.lathe(
          [
            [0.008, 0],
            [0.006, 0.004],
            [0, 0.005],
          ],
          [0, y * s, (out(y) + 0.004) * s],
          hoop,
          6,
          { rx: 90 },
        );
    }
  });
};
export const barrel: Plan = (k) => cask(k, 0, 0, 0, 1.08),
  drum = one('Barrel_01'),
  drum2 = one('barrel_03'),
  binbag = one('trashbag', { s: 1.25 }),
  picnic = one('wooden_picnic_table'),
  terrace_set = one('outdoor_table_chair_set_01'),
  barrier = one('concrete_road_barrier', { s: 1.15 }),
  car = one('covered_car'),
  bins = one('metal_trash_can'),
  generator = one('portable_generator', { s: 1.2 }),
  toolchest = one('metal_tool_chest'),
  handtruck = one('hand_truck'),
  toolcart = one('tool_cart'),
  ladder = one('wooden_ladder', { s: 1.2 }),
  jerrycan = one('metal_jerrycan'),
  firepit: Plan = (k) => {
    k.scan('stone_fire_pit', 0, 0.05, 0);
    k.lathe(
      [
        [0.6, 0.012],
        [0.3, 0.03],
        [0, 0.022],
      ],
      [0, 0, 0],
      P('soil', '#7d766e', { u: 0.5 }),
      k.lod ? 8 : 16,
    );
  },
  stump = one('tree_stump_01', { y: 0.05 }),
  cabinet = one('utility_box_02', { s: 1.15 }),
  gastank = one('small_lpg_tank'),
  watering = one('watering_can_metal_01');
/** Two ammunition crates, and what did not fit. */
export const ammobox: Plan = (k) => {
    ammoCrate(k, 0, 0, 0, 0);
    ammoCrate(k, 0.05, 0, -0.52, 4);
    ammoCrate(k, -0.06, 0.38, -0.2, -7);
  },
  crate: Plan = (k) => ammoCrate(k, 0, 0, 0, 90),
  crate2: Plan = (k) => packingCase(k, 0, 0, 0);
export const tyres: Plan = (k) => {
  for (let i = 0; i < 4; i++)
    k.scan('old_tyre', (k.rnd() - 0.5) * 0.1, 0.085 + i * 0.164, (k.rnd() - 0.5) * 0.1, k.rnd() * 360, {
      rx: 90 + (i ? (k.rnd() - 0.5) * 3 : 0),
    });
};
/** Barrels, crates and sacks as they come off a cart. */
export const goods: Plan = (k) => {
  packingCase(k, -0.55, 0, 0.1, 88, { col: false });
  packingCase(k, -0.5, 0.72, 0.05, 74, { w: 0.62, h: 0.44, d: 0.5, col: false });
  cask(k, 0.55, -0.1, 30, 1.05);
  k.scan('cardboard_box_01', 0.24, 0, 0.72, 10, { s: 1.15, far: 2, c: CARD });
};
/** On a pedestal. */
const statue =
  (id: string, s: number, h: number, name = ''): Plan =>
  (k) => {
    const p = P('blocks', '#e8dfcc');
    k.box([1.9, 0.24, 1.9], [0, 0.08, 0], p, { fix: true, col: true });
    k.box([1.3, h, 1.3], [0, h / 2, 0], p, { fix: true, col: true });
    k.box([1.5, 0.14, 1.5], [0, h, 0], P('stucco', '#ece4d0'));
    k.box([1.42, 0.14, 1.42], [0, 0.27, 0], P('stucco', '#ece4d0'));
    k.scan(id, 0, h + 0.06, 0, 0, { s, col: true });
    if (name && k.lod < 2) k.at(0, h * 0.62, 0.655, 0, () => text(k, name, 0.17, P('flat', '#4d4538'), 'serif', 1.1));
  };
export const statue_angel = statue('gothic_statue', 0.9, 1.4);

// ------------------------------------------------------------------ street
/** Cast-iron gas lamp. */
export const lamp: Plan = (k) => {
  k.lathe(
    [
      [0.2, 0],
      [0.2, 0.12],
      [0.13, 0.2],
      [0.12, 0.62],
      [0.15, 0.68],
      [0.075, 0.8],
      [0.055, 1.1],
      [0.05, 2.6],
      [0.075, 2.66],
      [0.075, 2.74],
      [0.04, 2.8],
      [0.04, 3.05],
    ],
    [0, 0, 0],
    iron,
    12,
  );
  if (k.lod < 2) k.rod([-0.34, 2.72, 0], [0.34, 2.72, 0], 0.022, iron, 5, true);
  const g = P('glass', '#ffd9a0', { g: 0.95 }),
    a = 0.13,
    b = 0.21,
    y0 = 3.06,
    y1 = 3.5;
  for (let s = 0; s < 4; s++)
    k.at(0, 0, 0, s * 90, () => {
      k.poly(
        [
          [-a, y0, a],
          [a, y0, a],
          [b, y1, b],
          [-b, y1, b],
        ],
        g,
        { cut: false },
      );
      if (k.lod < 2) k.rod([a, y0, a], [b, y1, b], 0.014, iron, 4);
      k.poly(
        [
          [-b - 0.03, y1, b + 0.03],
          [b + 0.03, y1, b + 0.03],
          [0.07, y1 + 0.2, 0.07],
          [-0.07, y1 + 0.2, 0.07],
        ],
        iron,
        { cut: false },
      );
    });
  k.lathe(
    [
      [0.075, 0],
      [0.09, 0.07],
      [0.03, 0.13],
      [0.03, 0.2],
      [0, 0.24],
    ],
    [0, y1 + 0.19, 0],
    iron,
    7,
  );
  k.glim(0, 3.3, 0, 105, 17);
};
/** Red pillar box. */
export const postbox: Plan = (k) => {
  const r = P('paint', '#9a2a22');
  k.lathe(
    [
      [0.27, 0],
      [0.27, 0.145],
      [0.255, 0.165],
      [0.23, 0.17],
    ],
    [0, 0, 0],
    iron,
    22,
    { cut: true },
  );
  k.lathe(
    [
      [0.235, 0.16],
      [0.235, 1.3],
      [0.27, 1.34],
      [0.275, 1.42],
      [0.2, 1.5],
      [0, 1.54],
    ],
    [0, 0, 0],
    r,
    22,
    { cut: true },
  );
  if (k.lod < 2) {
    k.box([0.24, 0.045, 0.03], [0, 1.18, 0.232], P('flat', '#17130f'), { cut: false });
    k.box([0.18, 0.26, 0.02], [0, 0.86, 0.233], P('paint', '#e6dfcf'), { cut: false });
    k.at(0, 1.26, 0.262, 0, () => text(k, 'POST OFFICE', 0.045, P('paint', '#e6dfcf'), 'sans'));
  }
};
/** Round basin with a column and bowls. */
export const fountain: Plan = (k) => {
  const p = P('blocks', '#e2d9c6'),
    w = P('glass', '#7f98a0');
  k.lathe(
    [
      [3.1, -0.4],
      [3.1, 0.16],
      [2.75, 0.16],
      [2.75, 0.62],
      [2.9, 0.68],
      [2.9, 0.78],
      [2.45, 0.78],
      [2.45, 0.1],
    ],
    [0, 0, 0],
    p,
    40,
    { cut: true },
  );
  k.lathe(
    [
      [2.46, 0.56],
      [0, 0.56],
    ],
    [0, 0, 0],
    w,
    32,
  );
  k.lathe(
    [
      [0.55, 0.1],
      [0.55, 0.9],
      [0.3, 1.05],
      [0.24, 1.75],
      [0.4, 1.86],
      [1.25, 2.1],
      [1.3, 2.2],
      [1.16, 2.2],
      [0.3, 2.02],
    ],
    [0, 0, 0],
    p,
    26,
    { cut: true },
  );
  k.lathe(
    [
      [1.15, 2.14],
      [0, 2.14],
    ],
    [0, 0, 0],
    w,
    22,
  );
  k.lathe(
    [
      [0.2, 2.0],
      [0.15, 2.7],
      [0.55, 2.88],
      [0.58, 2.95],
      [0.5, 2.95],
      [0.12, 2.86],
      [0.1, 3.15],
      [0.17, 3.3],
      [0, 3.5],
    ],
    [0, 0, 0],
    p,
    18,
    { cut: true },
  );
  if (k.solid) {
    for (let i = 0; i < 16; i++) k.at(0, 0, 0, i * 22.5, () => k.cbox([1.16, 1.18, 0.5], [0, 0.19, 2.7]));
    k.ccyl(2.5, 0.5, [0, 0.0, 0], 14);
    k.ccyl(0.55, 3.4, [0, 1.7, 0], 10);
    k.ccyl(1.25, 0.3, [0, 2.05, 0], 12);
  }
};
/** Stone well with a little roof and a windlass. */
export const well: Plan = (k) => {
  const p = P('rubble', '#e6decf');
  k.lathe(
    [
      [1.0, -0.8],
      [1.0, 0.85],
      [0.72, 0.85],
      [0.72, -0.8],
    ],
    [0, 0, 0],
    p,
    22,
    { cut: true },
  );
  k.lathe(
    [
      [1.06, 0.82],
      [1.06, 0.95],
      [0.68, 0.95],
      [0.68, 0.82],
    ],
    [0, 0, 0],
    P('blocks', '#d9d0bd'),
    22,
  );
  k.lathe(
    [
      [0.73, 0.1],
      [0, 0.1],
    ],
    [0, 0, 0],
    P('flat', '#10100e'),
    14,
  );
  if (k.solid) k.ccyl(1.04, 1.7, [0, 0.1, 0], 12);
  for (const s of [-1, 1]) k.box([0.14, 2.5, 0.14], [s * 0.95, 1.25, 0], oak, { col: true });
  k.rod([-0.95, 1.55, 0], [1.2, 1.55, 0], 0.075, worn, 8, true);
  if (k.lod < 2) {
    k.rod([1.2, 1.55, 0], [1.2, 1.3, 0.1], 0.02, iron, 5);
    k.rod([0.1, 1.5, 0.07], [0.1, 1.05, 0.07], 0.012, P('cloth', '#b9a888'), 4);
    k.lathe(
      [
        [0.11, 0],
        [0.14, 0.26],
        [0.12, 0.26],
        [0.1, 0.02],
      ],
      [0.1, 0.8, 0.07],
      worn,
      10,
    );
  }
  for (const s of [-1, 1]) {
    k.at(0, 2.5, 0, 0, () => {
      const f: V3[] = [
        [-1.35, -0.12, s * 0.95],
        [1.35, -0.12, s * 0.95],
        [1.35, 0.62, 0],
        [-1.35, 0.62, 0],
      ];
      k.poly(s > 0 ? f : [...f].reverse(), P('slate', '#a59a8c'), { ux: [1, 0, 0], uy: [0, 0.6, -s * 0.8] });
      k.poly(
        (s > 0 ? [...f].reverse() : f).map(([x, y, z]): V3 => [x, y - 0.05, z]),
        worn,
        { ux: [1, 0, 0], uy: [0, 0.6, -s * 0.8] },
      );
    });
  }
};

// ------------------------------------------------------------------ fences and walls, 4 m along x
export const fence: Plan = (k) => {
  for (const x of [-2, 0]) k.box([0.14, 1.35, 0.12], [x, 0.55, 0], worn, { rz: k.rnd() * 3 - 1.5 });
  for (const y of [0.42, 0.78, 1.12]) k.box([4.1, 0.13, 0.05], [0, y, 0.07], worn, { cut: false, rz: k.rnd() * 1.4 - 0.7 });
  k.cbox([4, 1.25, 0.16], [0, 0.6, 0]);
};
export const ironfence: Plan = (k) => {
  k.box([4, 0.42, 0.34], [0, 0.1, 0], P('blocks', '#d5cbb8'), { fix: true });
  k.cbox([4, 1.75, 0.2], [0, 0.87, 0]);
  if (k.lod === 2) {
    for (const y of [0.5, 1.45])
      k.poly(
        [
          [-2, y - 0.03, 0],
          [2, y - 0.03, 0],
          [2, y + 0.03, 0],
          [-2, y + 0.03, 0],
        ],
        iron,
        { cut: false },
      );
    for (let i = 0; i < 14; i++) {
      const x = -1.86 + i * 0.286;
      k.poly(
        [
          [x - 0.02, 0.3, 0],
          [x + 0.02, 0.3, 0],
          [x + 0.02, 1.66, 0],
          [x, 1.8, 0],
          [x - 0.02, 1.66, 0],
        ],
        iron,
        { cut: false },
      );
    }
    return;
  }
  for (const y of [0.5, 1.45]) k.box([4, 0.035, 0.035], [0, y, 0], iron, { cut: false });
  for (let i = 0; i < 27; i++) {
    const x = -1.93 + i * 0.1485;
    k.box([0.02, 1.35, 0.02], [x, 0.98, 0], iron, { cut: false, skip: 'yY' });
    k.lathe(
      [
        [0.012, 0],
        [0.03, 0.05],
        [0, 0.14],
      ],
      [x, 1.64, 0],
      iron,
      4,
    );
  }
};
export const drystone: Plan = (k) => {
  const p = P('rubble', '#ded6c8', { u: 0.8 });
  for (const s of [0, 180])
    k.at(0, 0, 0, s, () =>
      k.poly(
        [
          [-2.03, -0.4, 0.34],
          [2.03, -0.4, 0.34],
          [2.03, 1.0, 0.22],
          [-2.03, 1.0, 0.22],
        ],
        p,
        { ux: [1, 0, 0], uy: [0, 1, 0] },
      ),
    );
  for (const s of [-1, 1])
    k.poly(
      (s > 0
        ? [
            [2.03, -0.4, 0.34],
            [2.03, -0.4, -0.34],
            [2.03, 1.0, -0.22],
            [2.03, 1.0, 0.22],
          ]
        : [
            [-2.03, -0.4, -0.34],
            [-2.03, -0.4, 0.34],
            [-2.03, 1.0, 0.22],
            [-2.03, 1.0, -0.22],
          ]) as V3[],
      p,
    );
  k.cbox([4.06, 1.6, 0.56], [0, 0.4, 0]);
  if (k.lod === 2) return k.box([4.06, 0.22, 0.4], [0, 1.08, 0], p);
  for (let i = 0; i < 17; i++)
    k.box([0.2 + k.rnd() * 0.07, 0.26 + k.rnd() * 0.1, 0.42], [-1.92 + i * 0.24, 1.1, 0], p, {
      rz: 8 + k.rnd() * 14,
      ry: k.rnd() * 10 - 5,
      cut: false,
    });
};
export const telegraph: Plan = (k) => {
  k.rod([0, -0.6, 0], [0, 7.6, 0], 0.13, P('bark', '#8d7a68'), 10, true);
  for (const y of [6.5, 7.2]) {
    k.box([1.9, 0.12, 0.1], [0, y, 0.12], worn, { cut: false });
    if (k.lod < 2)
      for (const x of [-0.82, -0.42, 0.42, 0.82])
        k.lathe(
          [
            [0.03, 0],
            [0.055, 0.05],
            [0.055, 0.09],
            [0.03, 0.11],
            [0.05, 0.14],
            [0, 0.18],
          ],
          [x, y + 0.07, 0.12],
          P('marble', '#dfe8e4'),
          6,
        );
  }
};
// ------------------------------------------------------------------ farm
export const haybale: Plan = (k) => {
  k.lathe(
    [
      [0, -0.62],
      [0.72, -0.6],
      [0.78, -0.5],
      [0.78, 0.5],
      [0.72, 0.6],
      [0, 0.62],
    ],
    [0, 0.74, 0],
    P('thatch', '#f2d79a', { u: 0.6 }),
    24,
    { rz: 90, cut: true },
  );
  k.cbox([1.2, 1.4, 1.35], [0, 0.72, 0]);
};
/** A small bale, pressed and tied with twine. */
export const bale: Plan = (k) => {
  const n = k.lod ? 1 : 3;
  k.at(
    0,
    0.23,
    0,
    0,
    () =>
      cushion(
        k,
        oblong(1.05, 0.5, 0.035, n),
        [
          [0.99, 0.19],
          [0.955, 0.224],
          [0, 0.232],
        ],
        [
          [0.99, 0.19],
          [0.955, 0.224],
          [0, 0.23],
        ],
        P('thatch', '#f2d79a', { u: 0.5 }),
        (x, y) => 0.006 * Math.sin(x * 23) + 0.004 * Math.sin(y * 31 + x * 9),
      ),
    -90,
  );
  if (k.lod < 2)
    for (const x of [-0.27, 0.27])
      k.tube(
        oblong(0.5, 0.468, 0.035, 2).map(([z, y]): V3 => [x + 0.01 * Math.sin(z * 9), y + 0.231, z]),
        0.004,
        P('cloth', '#c07a35'),
        5,
        { closed: true },
      );
};
const wheel = (k: Kit, x: number, y: number, z: number, r: number, p: Paint) => {
  k.lathe(
    [
      [r, -0.04],
      [r + 0.02, -0.04],
      [r + 0.02, 0.04],
      [r, 0.04],
      [r - 0.08, 0.04],
      [r - 0.08, -0.04],
      [r, -0.04],
    ],
    [x, y, z],
    p,
    22,
    { rx: 90 },
  );
  k.cyl(0.09, 0.2, [x, y, z], p, 8, { rx: 90 });
  if (k.lod < 2)
    for (let i = 0; i < 10; i++) k.at(x, y, z, 0, () => k.box([0.045, r - 0.05, 0.035], [0, r / 2, 0], p, { cut: false }), 0, i * 36);
};
/** Two-wheeled hay cart. */
export const cart: Plan = (k) => {
  k.at(
    0,
    0.66,
    0,
    0,
    () => {
      k.box([2.5, 0.08, 1.3], [0, 0.1, 0], worn, { cut: false });
      for (const s of [-1, 1]) {
        k.box([2.5, 0.34, 0.05], [0, 0.32, s * 0.66], worn, { rx: s * 14, cut: false });
        k.box([2.4, 0.1, 0.08], [1.9, 0.0, s * 0.42], worn, { cut: false });
        wheel(k, -0.1, 0.0, s * 0.86, 0.64, worn);
      }
      k.box([0.05, 0.34, 1.3], [-1.26, 0.3, 0], worn, { cut: false });
      k.rod([-0.1, 0, -0.9], [-0.1, 0, 0.9], 0.05, iron, 6);
      if (k.lod < 2)
        for (const x of [-0.7, 0.35]) k.box([1.02, 0.44, 1.1], [x, 0.36, 0], P('thatch', '#f2d79a', { u: 0.5 }), { cut: false });
      k.cbox([2.6, 1.2, 1.5], [0, 0.1, 0]);
    },
    0,
    -8,
  );
};
/** A builder's barrow: steel tub on bent tubes, a rubber tyre, earth in it. The wheel is towards +x. */
export const wheelbarrow: Plan = (k) => {
  const n = [4, 2, 1][k.lod],
    tub = P('paint', '#5c6b53'),
    inn = P('rust', '#8f7c6c'),
    tube = P('paint', '#3d423c'),
    rubber = P('stucco', '#2b2b2a'),
    // outline of the tub at its floor and at its rim
    ring = (t: number): Flat => {
      const [x0, x1, w0, w1] = [-0.27 - 0.17 * t, 0.17 + 0.37 * t, 0.2 + 0.11 * t, 0.17 + 0.11 * t];
      return soften(
        [
          [x0, w0],
          [x1, w1],
          [x1, -w1],
          [x0, -w0],
        ],
        0.05 + 0.05 * t,
        n,
      );
    },
    high = (t: number, x: number) => 0.375 + 0.27 * t + 0.03 * t * x,
    skin = (t0: number, t1: number, inside: boolean) => {
      const a = ring(t0),
        b = ring(t1),
        m = a.length;
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m,
          q: V3[] = [
            [a[i][0], high(t0, a[i][0]), a[i][1]],
            [b[i][0], high(t1, b[i][0]), b[i][1]],
            [b[j][0], high(t1, b[j][0]), b[j][1]],
            [a[j][0], high(t0, a[j][0]), a[j][1]],
          ];
        k.poly(inside ? q : q.reverse(), inside ? inn : tub, { cut: false });
      }
    };
  skin(0, 1, false);
  skin(0, 1, true);
  k.poly(
    ring(0)
      .map(([x, z]): V3 => [x, high(0, x), z])
      .reverse(),
    tub,
    { cut: false },
  );
  k.tube(
    ring(1).map(([x, z]): V3 => [x, high(1, x), z]),
    0.011,
    tub,
    8,
    { closed: true },
  );
  // earth, heaped inside the tub
  {
    const v: Parameters<Kit['mesh']>[0] = [],
      t: number[] = [],
      out = ring(0.77),
      m = out.length,
      rows = [4, 3, 2][k.lod],
      top = (x: number, z: number) =>
        high(0.78, x) +
        0.13 * Math.max(0, 1 - ((x - 0.03) / 0.44) ** 2 - (z / 0.28) ** 2) +
        0.012 * Math.sin(x * 31 + z * 17) * Math.cos(z * 37);
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= m; i++) {
        const f = 1 - j / rows,
          x = 0.03 + (out[i % m][0] - 0.03) * f,
          z = out[i % m][1] * f,
          e = 0.02,
          y = top(x, z);
        v.push({ p: [x, y, z], n: [top(x - e, z) - top(x + e, z), 2 * e, top(x, z - e) - top(x, z + e)], u: x, v: z });
        if (i === m || j === rows) continue;
        const c = j * (m + 1) + i;
        t.push(c, c + 1, c + m + 2);
        if (j < rows - 1) t.push(c, c + m + 2, c + m + 1);
      }
    k.mesh(v, t, P('soil', '#a08a78', { u: 0.6 }));
  }
  // frame: from the axle under the tub to the grips
  for (const s of [-1, 1]) {
    k.tube(
      [
        [0.79, 0.19, s * 0.062],
        [0.6, 0.255, s * 0.1],
        [0.18, 0.345, s * 0.17],
        [-0.3, 0.355, s * 0.215],
        [-0.62, 0.46, s * 0.262],
        [-0.98, 0.6, s * 0.29],
      ],
      0.016,
      tube,
      8,
      { soft: 3 },
    );
    k.rod([-0.86, 0.553, s * 0.281], [-1.0, 0.608, s * 0.292], 0.021, rubber, 9, true);
    // leg, bent from one piece
    k.tube(
      [
        [-0.17, 0.35, s * 0.2],
        [-0.3, 0.05, s * 0.232],
        [-0.33, 0.014, s * 0.235],
        [-0.45, 0.014, s * 0.24],
        [-0.48, 0.05, s * 0.243],
        [-0.6, 0.452, s * 0.26],
      ],
      0.013,
      tube,
      7,
    );
    // stay from the axle to the front of the tub
    if (k.lod < 2) k.rod([0.76, 0.2, s * 0.064], [0.402, 0.555, s * 0.16], 0.009, tube, 6);
  }
  if (k.lod < 2) k.rod([-0.545, 0.27, -0.25], [-0.545, 0.27, 0.25], 0.011, tube, 6);
  k.rod([0.79, 0.19, -0.075], [0.79, 0.19, 0.075], 0.011, steel, 8, true);
  k.lathe(
    [
      [0.125, -0.03],
      [0.15, -0.042],
      [0.18, -0.036],
      [0.192, -0.018],
      [0.195, 0],
      [0.192, 0.018],
      [0.18, 0.036],
      [0.15, 0.042],
      [0.125, 0.03],
    ],
    [0.79, 0.19, 0],
    rubber,
    [24, 16, 10][k.lod],
    { rx: 90, smooth: true },
  );
  k.lathe(
    [
      [0, -0.022],
      [0.05, -0.022],
      [0.09, -0.008],
      [0.128, -0.03],
      [0.128, 0.03],
      [0.09, 0.008],
      [0.05, 0.022],
      [0, 0.022],
    ],
    [0.79, 0.19, 0],
    P('paint', '#8d3b2c'),
    [20, 12, 8][k.lod],
    { rx: 90 },
  );
};
/** A paper target for the shooting range: a printed figure with rings, stapled to card on two battens, sacks on its feet. */
export const target: Plan = (k) => {
  const wood = P('planks', '#a78b66'),
    card = P('flat', '#8d7857'),
    paper = P('flat', '#cdc8b8'),
    ink = P('flat', '#1d1e1f'),
    mark = P('flat', '#b5b1a3'),
    W = 0.6,
    H = 1.14,
    foot = 0.6;
  for (const s of [-1, 1]) {
    k.box([0.045, foot + H - 0.06, 0.03], [s * 0.23, (foot + H) / 2 + 0.02, -0.027], wood, { cut: false });
    k.box([0.05, 0.05, 0.62], [s * 0.23, 0.026, 0], iron, { cut: false });
    if (k.lod < 2) for (const e of [-1, 1]) bag(k, s * 0.23 + e * 0.01, 0.13, e * 0.21, 0, 0.82);
  }
  k.box([0.5, 0.045, 0.02], [0, foot + 0.09, -0.022], wood, { cut: false });
  k.box([W + 0.02, H + 0.02, 0.008], [0, foot + H / 2, -0.005], card, { cut: false });
  // the print is one flat sheet, each colour cut out of the one round it
  const n = [6, 3, 1][k.lod],
    half: Flat = [
      [0.2, 0.05],
      [0.212, 0.34],
      ...soften(
        [
          [0.212, 0.34],
          [0.205, 0.7],
          [0.05, 0.765],
          [0.055, 0.84],
        ],
        [0, 0.11, 0.05, 0],
        n,
      ).slice(1),
      ...Array.from({ length: n * 2 + 1 }, (_, i): [number, number] => {
        const a = (-52 + (142 * i) / (n * 2)) * (Math.PI / 180);
        return [Math.cos(a) * 0.088, 0.935 + Math.sin(a) * 0.118];
      }),
    ],
    figure: Flat = [
      ...half,
      ...half
        .slice(0, -1)
        .map(([x, y]): [number, number] => [-x, y])
        .reverse(),
    ],
    oval = (a: number, b: number): Flat =>
      Array.from({ length: [40, 16, 8][k.lod] }, (_, i, m = [40, 16, 8][k.lod]) => [
        Math.cos((i / m) * 2 * Math.PI) * a,
        0.46 + Math.sin((i / m) * 2 * Math.PI) * b,
      ]),
    line = k.lod ? 0.009 : 0.005,
    rings: [number, number][] = [
      [0.165, 0.28],
      [0.115, 0.195],
      [0.068, 0.115],
      [0.028, 0.048],
    ].slice(0, [4, 2, 0][k.lod]) as [number, number][],
    sheet = (out: Flat, inn: Flat | null, paint: Paint) => {
      const v2 = (q: Flat) => q.map(([x, y]) => new THREE.Vector2(x, y)),
        all = [...out, ...(inn ?? [])];
      k.poly(
        all.map(([x, y]): V3 => [x, foot + y, 0.0005]),
        paint,
        { tris: THREE.ShapeUtils.triangulateShape(v2(out), inn ? [v2(inn)] : []).flat(), nor: [0, 0, 1], cut: false },
      );
    };
  sheet(
    [
      [-W / 2, 0],
      [W / 2, 0],
      [W / 2, H],
      [-W / 2, H],
    ],
    figure,
    paper,
  );
  let round = figure;
  for (const [a, b] of rings) {
    sheet(round, oval(a, b), ink);
    sheet(oval(a, b), oval(a - line, b - line), mark);
    round = oval(a - line, b - line);
  }
  sheet(round, null, ink);
  if (k.lod) return;
  ['7', '8', '9'].forEach((s, i) =>
    k.at((rings[i][0] + rings[i + 1][0]) / 2, foot + 0.45, 0.001, 0, () => text(k, s, 0.024, mark, 'sans')),
  );
  // what has been shot today
  for (let i = 0; i < 11; i++) {
    const a = k.rnd() * 6.28,
      r = 0.02 + k.rnd() ** 1.6 * 0.2;
    k.at(Math.cos(a) * r * 0.8 + 0.02, foot + 0.49 + Math.sin(a) * r, 0.001, 0, () => {
      const disc = (q: number): Flat => Array.from({ length: 8 }, (_, j) => [Math.cos(j * 0.785) * q, Math.sin(j * 0.785) * q]),
        [hole, torn] = [disc(0.0042), disc(0.0085)].map((d) => d.map(([x, y]): V3 => [x, y, 0]));
      k.poly([...torn, ...hole], mark, {
        tris: Array.from({ length: 8 }, (_, j, q = (j + 1) % 8) => [j, q, q + 8, j, q + 8, j + 8]).flat(),
        nor: [0, 0, 1],
        cut: false,
      });
      k.poly(hole, P('flat', '#060606'), { nor: [0, 0, 1], cut: false });
    });
  }
  k.cbox([W, foot + H, 0.05], [0, (foot + H) / 2, -0.01]);
};

// ------------------------------------------------------------------ churchyard
const grave =
  (name: string, words: string, form: 'round' | 'gothic' | 'cross' | 'square'): Plan =>
  (k) => {
    const p = P('stucco', '#a9a69b', { u: 0.45 }),
      moss = P('rubble', '#c4c3b0');
    k.at(
      0,
      0,
      0,
      0,
      () => {
        if (form === 'cross') {
          k.box([0.62, 0.3, 0.4], [0, 0.12, 0], moss, { cut: false });
          k.box([0.5, 0.2, 0.32], [0, 0.35, 0], moss, { cut: false });
          k.at(0, 0.4, 0.07, 0, () =>
            k.slab(
              [
                [-0.09, 0],
                [0.09, 0],
                [0.09, 0.7],
                [0.34, 0.7],
                [0.34, 0.88],
                [0.09, 0.88],
                [0.09, 1.2],
                [-0.09, 1.2],
                [-0.09, 0.88],
                [-0.34, 0.88],
                [-0.34, 0.7],
                [-0.09, 0.7],
              ],
              0.14,
              p,
            ),
          );
        } else {
          const m = [16, 8, 6][k.lod],
            o: [number, number][] = [
              [-0.36, -0.2],
              [0.36, -0.2],
            ];
          if (form === 'square') o.push([0.36, 0.95], [0.26, 1.05], [-0.26, 1.05], [-0.36, 0.95]);
          else if (form === 'round')
            for (let i = 0; i <= m; i++) o.push([Math.cos((i / m) * Math.PI) * 0.36, 0.78 + Math.sin((i / m) * Math.PI) * 0.32]);
          else
            for (let i = 0; i <= m; i++) {
              // two arcs that meet in a point
              const t = (i <= m / 2 ? i : m - i) / (m / 2),
                a = t * Math.acos(0.42);
              o.push([(i <= m / 2 ? 1 : -1) * (Math.cos(a) * 0.62 - 0.26), 0.72 + Math.sin(a) * 0.62]);
            }
          cushion(
            k,
            o,
            [
              [0.985, 0.056],
              [0.965, 0.065],
              [0, 0.065],
            ],
            [
              [0.985, 0.056],
              [0.965, 0.065],
              [0, 0.065],
            ],
            p,
          );
          if (k.lod < 2) {
            k.at(0, 0.72, 0.068, 0, () => text(k, name, 0.085, P('flat', '#55514a'), 'serif', 0.6));
            k.at(0, 0.57, 0.068, 0, () => text(k, words, 0.052, P('flat', '#5d5951'), 'serif', 0.6));
          }
        }
      },
      -4 + hashOf(name) * 8,
      -4 + hashOf(words) * 8,
    );
  };
const hashOf = (s: string) => ([...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7) / 997) as number;
export const grave1 = grave('JAMES KERR', '1881 - 1946', 'round'),
  grave2 = grave('AGNES MACRAE', '1874 - 1951', 'gothic'),
  grave3 = grave('T. LOCKHART', '1899 - 1917', 'square'),
  grave4 = grave('ISOBEL SINCLAIR', '1912 - 1988', 'round'),
  grave5 = grave('', '', 'cross');

// ------------------------------------------------------------------ guard posts
export const floodlight: Plan = (k) => {
  k.glim(0, 2.62, 0.2, 260, 24, '#fff0d2', [0, -0.3, 0.95]);
  for (let i = 0; i < 3; i++)
    k.rod([0, 0.9, 0], [Math.sin(i * 2.094) * 0.75, 0, Math.cos(i * 2.094) * 0.75], 0.024, P('paint', '#c9a03a'), 6, true);
  k.rod([0, 0.7, 0], [0, 2.5, 0], 0.028, P('paint', '#c9a03a'), 7);
  k.box([1.1, 0.05, 0.05], [0, 2.5, 0], P('paint', '#c9a03a'), { cut: false });
  for (const s of [-1, 1])
    k.at(
      s * 0.36,
      2.62,
      0.05,
      s * 6,
      () => {
        k.box([0.46, 0.34, 0.13], [0, 0, 0], iron, { cut: false });
        k.box([0.4, 0.28, 0.02], [0, 0, 0.066], P('flat', '#fff4dc', { g: 0.99 }), { cut: false });
      },
      16,
    );
};
export const notice: Plan = (k) => {
  for (const s of [-1, 1]) k.box([0.07, 1.9, 0.07], [s * 0.5, 0.85, -0.05], P('plating', '#a7a5a0'), { cut: false });
  k.at(0, 1.42, 0, 0, () => sign(k, ['MILITARY AREA', 'NO ENTRY'], 1.25, 0.72, '#dedbd0', '#8d2a22', { f: 'sans', size: 0.15 }));
};
export const reel: Plan = (k) => {
  for (const s of [-1, 1])
    k.lathe(
      [
        [0, -0.03],
        [0.62, -0.03],
        [0.62, 0.03],
        [0, 0.03],
      ],
      [0, 0.62, s * 0.36],
      worn,
      22,
      { rx: 90 },
    );
  k.lathe(
    [
      [0.36, -0.34],
      [0.36, 0.34],
    ],
    [0, 0.62, 0],
    P('rust', '#8d8a86', { u: 0.4 }),
    18,
    { rx: 90 },
  );
  k.cbox([1.2, 1.24, 0.78], [0, 0.62, 0]);
};
