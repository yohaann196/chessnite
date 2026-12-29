/** Things one picks up: armour, bandages, papers, building material. They lie on the ground, middle at the origin. */
import { type Kit, P, type Paint, type Plan, type V3 } from './kit.ts';
import { loft, round } from './hardware.ts';
import { shadeOf } from './parts.ts';
import { text } from './shell.ts';
import { cushion, type Flat, oblong, plump, soften, strap } from './soft.ts';

const OD = '#5d614a',
  TAN = '#a3906e',
  web = P('cloth', '#4a4c3b', { u: 0.4 }),
  black = P('flat', '#141514'),
  white = P('flat', '#e4e1d4'),
  steel = P('plating', '#9c9b97');

/** Corners cut off the way ceramic plates are, so that one can still shoulder a rifle. */
const cut = (w: number, h: number, c: number): Flat => [
  [-w / 2, 0],
  [w / 2, 0],
  [w / 2, h - c * 1.35],
  [w / 2 - c, h],
  [-w / 2 + c, h],
  [-w / 2, h - c * 1.35],
];
/** Plates are curved like the chest they cover. */
const chest = (x: number) => -1.5 * x * x;
const onePlate = (k: Kit, c: string, label: boolean) => {
  cushion(
    k,
    soften(cut(0.25, 0.31, 0.06), 0.018, k.lod ? 1 : 3),
    plump(0.013, k, 0.86),
    plump(0.013, k, 0.86),
    P('slab', c, { u: 0.3 }),
    chest,
  );
  if (k.lod || !label) return;
  k.at(0, 0.17, 0.0146, 0, () => text(k, 'STRIKE FACE', 0.019, white, 'sans'));
  k.at(0, 0.135, 0.0146, 0, () => text(k, 'LEVEL IV  3.1 KG', 0.012, white, 'sans'));
};
/** Two armour plates, one leaning on the other. */
export const plates: Plan = (k) => {
  k.at(-0.02, 0.047, 0.17, -8, () => onePlate(k, TAN, false), -90);
  k.at(0.035, 0.076, 0.15, 17, () => onePlate(k, '#8b7d62', true), -90);
};
/** A plate carrier that stands by itself: webbing, magazines in front, a broad belt round the sides. */
export const vest: Plan = (k) => {
  const c = P('cloth', OD, { u: 0.4 }),
    d = P('cloth', shadeOf(OD, 0.8), { u: 0.4 }),
    dark = P('cloth', shadeOf(OD, 0.62), { u: 0.4 }),
    n = k.lod ? 1 : 3,
    // the front of a panel at a place
    on = (x: number) => 0.024 + chest(x),
    panel = () => {
      const o = soften(cut(0.31, 0.39, 0.075), [0.03, 0.03, 0.03, 0.02, 0.02, 0.03], n);
      cushion(k, o, plump(0.024, k, 0.8), plump(0.018, k, 0.8), c, chest);
      // rows of webbing, sewn down every four centimetres
      if (k.lod > 1) return;
      for (let i = 0; i < 6; i++) {
        const y = 0.05 + i * 0.045,
          w = 0.138,
          xs = k.lod ? [-1, 0, 1] : [-1, -0.67, -0.33, 0, 0.33, 0.67, 1];
        strap(
          k,
          xs.map((s): V3 => [s * w, y, on(s * w) - (Math.abs(s) === 1 ? 0.004 : 0)]),
          [0, 1, 0],
          0.025,
          0.003,
          d,
        );
        if (!k.lod)
          for (let q = -3; q <= 3; q++) k.box([0.0022, 0.025, 0.0014], [q * 0.038, y, on(q * 0.038) + 0.0021], dark, { cut: false });
      }
    };
  k.at(0, 0.01, 0.1, 0, () => {
    panel();
    // three magazines, each under its flap
    for (let i = -1; i < 2; i++)
      k.at(i * 0.094, 0.035, on(i * 0.094) + 0.019, i * 9, () => {
        cushion(k, oblong(0.08, 0.15, 0.012, n, 0, 0.075), plump(0.018, k, 0.8), plump(0.018, k, 0.8), c);
        cushion(k, oblong(0.084, 0.052, 0.012, n, 0, 0.136), plump(0.022, k, 0.86), plump(0.02, k, 0.86), d);
        if (!k.lod)
          strap(
            k,
            [
              [0, 0.118, 0.023],
              [0, 0.1, 0.022],
              [0, 0.088, 0.0245],
            ],
            [1, 0, 0],
            0.02,
            0.003,
            dark,
            2,
          );
      });
    // papers and a pen on the chest
    k.at(0, 0.3, on(0) + 0.006, 0, () => {
      cushion(k, oblong(0.17, 0.088, 0.014, n), plump(0.014, k, 0.84), plump(0.01, k, 0.84), c);
      if (!k.lod) {
        k.box([0.07, 0.028, 0.002], [0, 0.012, 0.0145], P('cloth', '#7d7d66', { u: 0.3 }), { cut: false });
        k.box([0.15, 0.004, 0.003], [0, 0.034, 0.0128], black, { cut: false });
      }
    });
  });
  k.at(0, 0.01, -0.1, 180, () => {
    panel();
    k.at(0, 0.2, on(0) + 0.01, 0, () =>
      cushion(
        k,
        soften(
          cut(0.2, 0.29, 0.03).map(([x, y]) => [x, y - 0.145]),
          0.02,
          n,
        ),
        plump(0.018, k, 0.8),
        plump(0.012, k, 0.8),
        d,
      ),
    );
    if (k.lod < 2)
      strap(
        k,
        [
          [-0.045, 0.375, 0.02],
          [-0.03, 0.4, 0.028],
          [0.03, 0.4, 0.028],
          [0.045, 0.375, 0.02],
        ],
        [0, 0, 1],
        0.025,
        0.004,
        dark,
        3,
      );
  });
  for (const s of [-1, 1]) {
    // over the shoulder, padded
    strap(
      k,
      [
        [s * 0.088, 0.372, 0.102],
        [s * 0.09, 0.405, 0.082],
        [s * 0.094, 0.43, 0.035],
        [s * 0.094, 0.43, -0.035],
        [s * 0.09, 0.405, -0.082],
        [s * 0.088, 0.372, -0.102],
      ],
      [1, 0, 0],
      0.058,
      0.016,
      c,
      3,
    );
    // round the side
    strap(
      k,
      [
        [s * 0.142, 0.115, 0.082],
        [s * 0.17, 0.115, 0.052],
        [s * 0.178, 0.115, 0],
        [s * 0.17, 0.115, -0.052],
        [s * 0.142, 0.115, -0.082],
      ],
      [0, 1, 0],
      0.14,
      0.01,
      c,
      3,
    );
    if (k.lod > 1) continue;
    for (const y of [0.075, 0.115, 0.155])
      strap(
        k,
        [
          [s * 0.15, y, 0.081],
          [s * 0.1775, y, 0.052],
          [s * 0.1855, y, 0],
          [s * 0.1775, y, -0.052],
          [s * 0.15, y, -0.081],
        ],
        [0, 1, 0],
        0.024,
        0.003,
        d,
        3,
      );
  }
};
/** First-aid pouch: white cross on green. */
export const aidkit: Plan = (k) => {
  const c = P('cloth', '#6b6a52', { u: 0.4 }),
    n = k.lod ? 1 : 3;
  loft(
    k,
    [
      [-0.075, round(0.13, 0.012, 0.175, 0.03, n)],
      [-0.055, round(0.152, 0, 0.195, 0.035, n)],
      [0.055, round(0.152, 0, 0.195, 0.035, n)],
      [0.075, round(0.13, 0.012, 0.175, 0.03, n)],
    ],
    c,
    { smooth: true },
  );
  if (k.lod > 1) return;
  // the zip
  k.tube(
    [
      [-0.13, 0.128, 0.0755],
      [0.13, 0.128, 0.0755],
      [0.1525, 0.128, 0.0555],
      [0.1525, 0.128, -0.0555],
      [0.13, 0.128, -0.0755],
      [-0.13, 0.128, -0.0755],
      [-0.1525, 0.128, -0.0555],
      [-0.1525, 0.128, 0.0555],
    ],
    0.0042,
    P('cloth', '#33342a'),
    6,
    { closed: true },
  );
  k.at(0, 0.09, 0.0765, 0, () => {
    k.box([0.115, 0.115, 0.004], [0, 0, 0], P('cloth', '#2f6a45', { u: 0.3 }), { cut: false });
    k.box([0.078, 0.024, 0.006], [0, 0, 0], white, { cut: false });
    k.box([0.024, 0.078, 0.006], [0, 0, 0], white, { cut: false });
  });
  k.tube(
    [
      [-0.062, 0.188, 0],
      [-0.056, 0.213, 0],
      [-0.032, 0.229, 0],
      [0.032, 0.229, 0],
      [0.056, 0.213, 0],
      [0.062, 0.188, 0],
    ],
    0.009,
    web,
    8,
    { soft: 3 },
  );
};
/** Banknotes with a paper band. */
export const cash: Plan = (k) => {
  const note = P('cloth', '#8f9a83'),
    edge = P('cloth', '#c9cdb9'),
    one = (x: number, y: number, z: number, ry: number) =>
      k.at(x, y, z, ry, () => {
        k.box([0.19, 0.03, 0.084], [0, 0.016, 0], edge, { cut: false });
        k.box([0.188, 0.002, 0.082], [0, 0.032, 0], note, { cut: false });
        k.box([0.036, 0.0325, 0.0862], [0, 0.0165, 0], P('flat', '#b99a55'), { cut: false });
        if (!k.lod) for (const s of [-1, 1]) k.box([0.05, 0.0012, 0.05], [s * 0.056, 0.0332, 0], P('flat', '#75836b'), { cut: false });
      });
  one(-0.05, 0, 0.055, 12);
  one(0.06, 0, -0.05, -20);
  one(0.01, 0.033, 0.005, 38);
};
/** What a pay clerk carries around: sheet steel, a hasp with a padlock, a handle on the lid. */
export const cashbox: Plan = (k) => {
  const c = P('paint', '#4d5a4c'),
    d = P('paint', '#3c473b'),
    n = k.lod ? 1 : 2;
  loft(
    k,
    [
      [-0.125, round(0.18, 0, 0.115, 0.012, n)],
      [0.125, round(0.18, 0, 0.115, 0.012, n)],
    ],
    c,
    {},
  );
  // the lid laps over the box
  loft(
    k,
    [
      [-0.13, round(0.185, 0.108, 0.155, 0.016, n)],
      [0.13, round(0.185, 0.108, 0.155, 0.016, n)],
    ],
    c,
    {},
  );
  if (k.lod > 1) return;
  k.box([0.372, 0.007, 0.262], [0, 0.109, 0], d, { cut: false });
  // handle
  for (const x of [-0.062, 0.062]) k.box([0.026, 0.006, 0.03], [x, 0.157, 0], steel, { cut: false });
  k.tube(
    [
      [-0.062, 0.157, 0],
      [-0.06, 0.178, 0],
      [-0.052, 0.187, 0],
      [0.052, 0.187, 0],
      [0.06, 0.178, 0],
      [0.062, 0.157, 0],
    ],
    0.0045,
    steel,
    7,
  );
  k.rod([-0.045, 0.187, 0], [0.045, 0.187, 0], 0.0085, black, 9, true);
  // hasp, staple, padlock
  k.box([0.034, 0.062, 0.004], [0, 0.112, 0.132], steel, { cut: false });
  k.box([0.034, 0.03, 0.017], [0, 0.066, 0.137], P('paint', '#a98d4e'), { cut: false });
  k.tube(
    [
      [-0.01, 0.08, 0.138],
      [-0.01, 0.092, 0.138],
      [0, 0.101, 0.138],
      [0.01, 0.092, 0.138],
      [0.01, 0.08, 0.138],
    ],
    0.0028,
    steel,
    6,
    { soft: 2 },
  );
  if (k.lod) return;
  for (const x of [-0.12, 0.12]) k.box([0.03, 0.05, 0.003], [x, 0.11, -0.131], steel, { cut: false });
  k.at(-0.1, 0.03, 0.1258, 0, () => {
    k.box([0.1, 0.05, 0.001], [0, 0.02, 0], white, { cut: false });
    k.at(0, 0.026, 0.001, 0, () => text(k, 'PAY', 0.02, black, 'sans'));
    k.at(0, 0.004, 0.001, 0, () => text(k, 'NORTHERN POSTS', 0.0105, black, 'sans'));
  });
};
/** A folder somebody should not have left here, open: orders on the right, a photograph on the left. */
export const folder: Plan = (k) => {
  const card = P('flat', '#a88a58'),
    ink = P('flat', '#6f6b60'),
    sheet = (x: number, y: number, z: number, ry: number, c: string, lines: number) =>
      k.at(x, y, z, ry, () => {
        k.box([0.2, 0.0012, 0.284], [0, 0, 0], P('flat', c), { cut: false, skip: 'y' });
        if (k.lod || !lines) return;
        // typed lines, a heading, and what somebody has blacked out
        const line = (x: number, z: number, w: number, d: number, p: Paint) =>
          k.poly(
            [
              [x, 0.001, z + d],
              [x + w, 0.001, z + d],
              [x + w, 0.001, z],
              [x, 0.001, z],
            ],
            p,
            { cut: false },
          );
        line(-0.082, -0.125, 0.085, 0.0065, ink);
        for (let i = 0; i < lines; i++) {
          const w = i % 6 === 5 ? 0.07 : 0.142 + ((i * 7) % 5) * 0.005;
          if (i === 7) line(-0.03, -0.102 + i * 0.0112, 0.09, 0.0056, black);
          else line(-0.082, -0.1 + i * 0.0112, w, 0.0018, ink);
        }
      });
  for (const s of [-1, 1])
    k.at(
      s * 0.0015,
      0.004,
      0,
      0,
      () => k.box([0.232, 0.0022, 0.314], [s * 0.1175, 0, 0], card, { cut: false }),
      0,
      s * (s > 0 ? 0.6 : 1.4),
    );
  if (k.lod > 1) return;
  sheet(0.124, 0.0078, 0.002, 2.5, '#cfcabb', 0);
  sheet(0.119, 0.0095, -0.003, -1.5, '#e4e0d3', 19);
  // held by a clip: a road from the air, one building ringed in red
  k.at(-0.118, 0.0105, -0.03, 4, () => {
    k.box([0.17, 0.0014, 0.125], [0, 0, 0], P('flat', '#dcd9d0'), { cut: false, skip: 'y' });
    k.box([0.158, 0.001, 0.113], [0, 0.0009, 0], P('flat', '#6f7069'), { cut: false, skip: 'y' });
    if (k.lod) return;
    k.box([0.158, 0.0007, 0.007], [0, 0.0016, 0.021], P('flat', '#a5a59b'), { cut: false, skip: 'y', ry: 0 });
    k.box([0.006, 0.0007, 0.06], [0.031, 0.0016, -0.012], P('flat', '#a5a59b'), { cut: false, skip: 'y' });
    for (const [x, z, w, d, c] of [
      [-0.05, -0.02, 0.03, 0.018, '#c4c3b8'],
      [-0.012, -0.028, 0.018, 0.024, '#b6b5aa'],
      [0.055, -0.024, 0.022, 0.014, '#c9c8bd'],
      [-0.034, 0.042, 0.04, 0.012, '#4b4d47'],
      [0.05, 0.043, 0.026, 0.016, '#b0afa5'],
    ] as const)
      k.box([w, 0.0008, d], [x, 0.0017, z], P('flat', c), { cut: false, skip: 'y' });
    const ring: V3[] = Array.from({ length: 14 }, (_, i): V3 => [
      -0.05 + Math.cos(i * 0.449) * 0.024,
      0.0024,
      -0.02 + Math.sin(i * 0.449) * 0.019,
    ]);
    k.tube(ring, 0.0009, P('flat', '#a52a20'), 3, { closed: true, same: true });
  });
  if (k.lod) return;
  k.tube(
    [
      [-0.08, 0.0125, -0.105],
      [-0.08, 0.0128, -0.07],
      [-0.074, 0.0128, -0.066],
      [-0.068, 0.0128, -0.07],
      [-0.068, 0.0128, -0.098],
    ],
    0.0011,
    steel,
    5,
  );
  k.at(0.119, 0.0112, 0.122, -1.5, () => k.at(0, 0, 0, 0, () => text(k, 'RESTRICTED', 0.019, P('flat', '#9a2f26'), 'sans'), -90));
};
/** Building material. */
export const timber: Plan = (k) => {
  const c = ['#c9a877', '#b9986a', '#d3b384', '#c2a06f'];
  for (const [i, [x, y, ry]] of (
    [
      [-0.09, 0.02, 2],
      [0.08, 0.02, -3],
      [-0.01, 0.055, 9],
      [0.03, 0.09, -14],
    ] as const
  ).entries())
    k.box([0.145, 0.034, 1.05], [x, y, 0], P('planks', c[i]), { cut: false, ry });
};
/** A paper sack that has been thrown down: full in the middle, flat at the seams. */
export const cement: Plan = (k) => {
  const n = k.lod ? 1 : 4,
    c = P('stucco', '#bfae8f', { u: 0.3 }),
    ink = P('flat', '#3f4a52');
  k.at(
    0,
    0.052,
    0,
    0,
    () => {
      cushion(
        k,
        oblong(0.41, 0.62, 0.05, n),
        k.lod
          ? [
              [0.86, 0.055],
              [0, 0.078],
            ]
          : [
              [0.985, 0.014],
              [0.94, 0.036],
              [0.84, 0.058],
              [0.62, 0.073],
              [0.3, 0.079],
              [0, 0.08],
            ],
        [
          [0.94, 0.036],
          [0.8, 0.05],
          [0, 0.052],
        ],
        c,
        (x, y) => 0.006 * Math.sin(x * 21 + y * 9) * Math.cos(y * 13),
      );
      // the seams at both ends, folded and stitched
      if (k.lod) return;
      for (const s of [-1, 1]) {
        k.box([0.33, 0.03, 0.008], [0, s * 0.317, 0.002], P('stucco', '#a8987b', { u: 0.3 }), { cut: false });
        k.box([0.32, 0.0022, 0.0095], [0, s * 0.317, 0.002], ink, { cut: false });
      }
      k.at(0, 0.03, 0.0875, 0, () => text(k, 'CEMENT', 0.062, ink, 'sans'));
      k.at(0, -0.045, 0.087, 0, () => text(k, '25 KG', 0.036, ink, 'sans'));
    },
    -90,
    14,
  );
};
export const iron: Plan = (k) => {
  const p = P('rust', '#b08f78', { u: 0.6 });
  const beam = (x: number, y: number, z: number, ry: number, paint = p) =>
    k.at(x, y, z, ry, () => {
      k.box([0.11, 0.012, 0.92], [0, 0.006, 0], paint, { cut: false });
      k.box([0.012, 0.096, 0.92], [0, 0.056, 0], paint, { cut: false });
      k.box([0.11, 0.012, 0.92], [0, 0.108, 0], paint, { cut: false });
    });
  beam(-0.09, 0, 0, 3);
  beam(0.07, 0, 0.03, -4, steel);
  k.at(0.02, 0.114, 0, 24, () => {
    k.box([0.07, 0.008, 0.8], [0, 0.004, 0], steel, { cut: false });
    k.box([0.008, 0.07, 0.8], [-0.031, 0.035, 0], steel, { cut: false });
  });
};
/** What is left of a helicopter's memory. */
export const recorder: Plan = (k) => {
  const c = P('paint', '#c8562a'),
    d = P('paint', '#a84420');
  k.at(
    0,
    0,
    0,
    0,
    () => {
      k.box([0.36, 0.17, 0.2], [0, 0.095, 0], c, { cut: false });
      k.box([0.38, 0.014, 0.22], [0, 0.012, 0], d, { cut: false });
      k.lathe(
        [
          [0, -0.145],
          [0.075, -0.14],
          [0.085, -0.12],
          [0.085, 0.12],
          [0.075, 0.14],
          [0, 0.145],
        ],
        [0.02, 0.25, 0],
        c,
        16,
        { rz: 90 },
      );
      if (k.lod > 1) return;
      k.tube(
        [
          [-0.13, 0.175, 0.086],
          [-0.13, 0.225, 0.092],
          [-0.118, 0.238, 0.094],
          [0.118, 0.238, 0.094],
          [0.13, 0.225, 0.092],
          [0.13, 0.175, 0.086],
        ],
        0.008,
        steel,
        8,
      );
      if (k.lod) return;
      k.box([0.3, 0.018, 0.002], [0, 0.155, 0.101], P('flat', '#e2ddd0'), { cut: false });
      k.at(0, 0.108, 0.1012, 0, () => text(k, 'FLIGHT RECORDER', 0.026, white, 'sans'));
      k.at(0, 0.066, 0.1012, 0, () => text(k, 'DO NOT OPEN', 0.03, white, 'sans'));
    },
    0,
    0,
  );
};
