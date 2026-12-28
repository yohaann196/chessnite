/** Things that stand about: lamps, signs, fences, graves, barrows, and the photo-scanned props. */
import { ammoCrate, packingCase } from './crates.ts';
import { type Kit, P, type Paint, type Plan, type V3 } from './kit.ts';
import { IRON } from './parts.ts';
import { sign, text } from './shell.ts';
import { OAKEN } from './village.ts';

const oak = P('planks', OAKEN),
  worn = P('planks', '#a99780'),
  iron = P('paint', IRON);

// ------------------------------------------------------------------ straight from the scanner
const one =
  (id: string, o: { s?: number; ry?: number; rx?: number; y?: number } = {}): Plan =>
  (k) =>
    k.scan(id, 0, o.y ?? 0, 0, o.ry ?? 0, { s: o.s, rx: o.rx });
/** The scan is made of single staves. Behind them stands a closed body, and from afar that is all there is. */
const cask = (k: Kit, x: number, z: number, ry: number, s: number) => {
  const far = k.lod === 2,
    r = far ? 1 : 0.955;
  k.scan('wine_barrel_01', x, 0, z, ry, { s, far: 2 });
  k.lathe(
    [
      [0.3, 0.01],
      [0.315, 0.1],
      [0.352, 0.27],
      [0.362, 0.435],
      [0.352, 0.6],
      [0.315, 0.77],
      [0.3, 0.86],
    ].map(([a, h]): [number, number] => [a * r * s, h * s]),
    [x, 0, z],
    P('planks', far ? '#8c6a48' : '#4a3726'),
    far ? 24 : 16,
  );
  k.lathe(
    [
      [0, 0.835 * s],
      [0.288 * s, 0.835 * s],
    ].reverse() as [number, number][],
    [x, 0, z],
    P('planks', '#7d5f42'),
    far ? 24 : 16,
  );
  if (far)
    for (const [h, a] of [
      [0.05, 0.318],
      [0.24, 0.357],
      [0.6, 0.363],
      [0.79, 0.322],
    ])
      k.cyl(a * s, 0.05 * s, [x, h * s, z], P('rust', '#6c625a'), 24);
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
  firepit = one('stone_fire_pit', { y: 0.12 }),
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
  for (let i = 0; i < 4; i++) k.scan('old_tyre', (k.rnd() - 0.5) * 0.1, 0.09 + i * 0.165, (k.rnd() - 0.5) * 0.1, k.rnd() * 360, { rx: 90 });
};
/** Barrels, crates and sacks as they come off a cart. */
export const goods: Plan = (k) => {
  packingCase(k, -0.55, 0, 0.1, 88);
  packingCase(k, -0.5, 0.72, 0.05, 74, { w: 0.62, h: 0.44, d: 0.5 });
  cask(k, 0.55, -0.1, 30, 1.05);
  k.scan('cardboard_box_01', 0.24, 0, 0.72, 10, { s: 1.15, far: 2 });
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
    k.lod === 0 ? 12 : 7,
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
      [0.27, 0.16],
    ],
    [0, 0, 0],
    iron,
    20,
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
  k.rod([0, -0.6, 0], [0, 7.6, 0], 0.13, P('bark', '#8d7a68'), k.lod ? 6 : 10, true);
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
  const p = P('thatch', '#f2d79a', { u: 0.6 }),
    n = k.lod === 0 ? 24 : 12;
  k.lathe(
    [
      [0.72, -0.6],
      [0.78, -0.5],
      [0.78, 0.5],
      [0.72, 0.6],
    ],
    [0, 0.74, 0],
    p,
    n,
    { rz: 90, cut: true },
  );
  for (const s of [-1, 1])
    k.at(s * 0.6, 0.74, 0, s * 90, () =>
      k.lathe(
        [
          [0.72, 0],
          [0, 0.02],
        ],
        [0, 0, 0],
        p,
        n,
        { rx: 90 },
      ),
    );
  k.cbox([1.2, 1.4, 1.35], [0, 0.72, 0]);
};
export const bale: Plan = (k) => {
  k.box([1.05, 0.46, 0.5], [0, 0.23, 0], P('thatch', '#f2d79a', { u: 0.5 }));
  if (k.lod < 2) for (const x of [-0.27, 0.27]) k.box([0.015, 0.475, 0.515], [x, 0.23, 0], P('flat', '#b38a4a'), { cut: false });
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
    k.lod ? 12 : 22,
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
export const wheelbarrow: Plan = (k) => {
  wheel(k, 0.75, 0.27, 0, 0.26, worn);
  for (const s of [-1, 1]) {
    k.rod([0.75, 0.27, s * 0.1], [-0.95, 0.62, s * 0.3], 0.028, worn, 5, true);
    k.box([0.05, 0.42, 0.05], [-0.35, 0.21, s * 0.24], worn, { cut: false });
  }
  const f: V3[] = [
    [-0.35, 0.5, 0.24],
    [0.42, 0.42, 0.2],
    [0.6, 0.78, 0.34],
    [-0.52, 0.78, 0.38],
  ];
  for (const r of [1, -1]) {
    const g = f.map(([x, y, z]): V3 => [x, y, z * r]);
    k.poly(r > 0 ? g : [...g].reverse(), worn, { cut: false });
  }
  k.poly(
    [
      [-0.35, 0.5, 0.24],
      [-0.35, 0.5, -0.24],
      [0.42, 0.42, -0.2],
      [0.42, 0.42, 0.2],
    ].reverse() as V3[],
    worn,
    { cut: false },
  );
  for (const q of [
    [0.42, 0.42, 0.2, 0.6, 0.78, 0.34],
    [-0.35, 0.5, 0.24, -0.52, 0.78, 0.38],
  ]) {
    const g: V3[] = [
      [q[0], q[1], q[2]],
      [q[0], q[1], -q[2]],
      [q[3], q[4], -q[5]],
      [q[3], q[4], q[5]],
    ];
    k.poly(g, worn, { cut: false });
  }
  if (k.lod < 2)
    k.lathe(
      [
        [0.4, 0],
        [0.3, 0.1],
        [0, 0.16],
      ],
      [0.05, 0.66, 0],
      P('soil', '#a08a78'),
      8,
    );
};
/** A card figure for the shooting range. */
export const target: Plan = (k) => {
  k.body('target', {
    wood: P('timber', '#a78b66'),
    dark: P('paint', IRON),
    card: P('cloth', '#8a7a58', { u: 0.7 }),
    line: P('flat', '#d8d2bf'),
    patch: P('flat', '#b3a37c'),
    black: P('flat', '#121312'),
    canvas: P('cloth', '#9a8a68', { u: 0.8 }),
  });
};

// ------------------------------------------------------------------ churchyard
const grave =
  (name: string, words: string, form: 'round' | 'gothic' | 'cross' | 'square'): Plan =>
  (k) => {
    const p = P('granite', '#c9c4b8'),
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
          const o: [number, number][] = [
            [-0.36, -0.2],
            [0.36, -0.2],
          ];
          if (form === 'square') o.push([0.36, 0.95], [0.26, 1.05], [-0.26, 1.05], [-0.36, 0.95]);
          else if (form === 'round')
            for (let i = 0; i <= 10; i++) o.push([Math.cos((i / 10) * Math.PI) * 0.36, 0.78 + Math.sin((i / 10) * Math.PI) * 0.32]);
          else o.push([0.36, 0.75], [0.3, 0.95], [0.18, 1.12], [0, 1.24], [-0.18, 1.12], [-0.3, 0.95], [-0.36, 0.75]);
          k.at(0, 0, 0.065, 0, () => k.slab(o, 0.13, p));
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
export const grave1 = grave('YORICK', 'I KNEW HIM', 'round'),
  grave2 = grave('L. WESTENRA', 'BACK SOON', 'gothic'),
  grave3 = grave('E. BUNBURY', 'QUITE EXPLODED', 'square'),
  grave4 = grave('J. MARLEY', 'DEAD AS A DOORNAIL', 'round'),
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
