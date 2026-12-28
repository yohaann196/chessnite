/** Things one picks up: armour, bandages, papers, building material. They lie on the ground, middle at the origin. */
import { type Kit, P, type Plan } from './kit.ts';
import { loft, round } from './hardware.ts';
import { shadeOf } from './parts.ts';
import { text } from './shell.ts';

const OD = '#5d614a',
  TAN = '#a3906e',
  web = P('cloth', '#4a4c3b', { u: 0.4 }),
  black = P('flat', '#141514'),
  white = P('flat', '#e4e1d4'),
  steel = P('plating', '#9c9b97');

/** Corners cut off the way ceramic plates are, so that one can still shoulder a rifle. */
const cut = (w: number, h: number, c: number): [number, number][] => [
  [-w / 2, 0],
  [w / 2, 0],
  [w / 2, h - c * 1.35],
  [w / 2 - c, h],
  [-w / 2 + c, h],
  [-w / 2, h - c * 1.35],
];
const onePlate = (k: Kit, c: string, label: boolean) => {
  k.slab(cut(0.27, 0.33, 0.062), 0.03, P('cloth', c, { u: 0.35 }), { edge: P('cloth', shadeOf(c, 0.72), { u: 0.35 }) });
  if (k.lod) return;
  k.box([0.272, 0.012, 0.034], [0, 0.03, 0.015], P('cloth', shadeOf(c, 0.66)), { cut: false });
  if (label)
    k.at(0, 0.12, 0.0312, 0, () => {
      k.box([0.15, 0.075, 0.001], [0, 0.025, 0], white, { cut: false });
      k.at(0, 0.034, 0.001, 0, () => text(k, 'STRIKE FACE', 0.0165, black, 'sans'));
      k.at(0, 0.008, 0.001, 0, () => text(k, 'LEVEL IV  3.1 KG', 0.0115, black, 'sans'));
    });
};
/** Two armour plates, one leaning on the other. */
export const plates: Plan = (k) => {
  k.at(-0.02, 0.0, 0.17, -8, () => onePlate(k, TAN, false), -90);
  k.at(0.035, 0.031, 0.15, 17, () => onePlate(k, '#8b7d62', true), -90);
};
/** A plate carrier that stands by itself. */
export const vest: Plan = (k) => {
  const c = P('cloth', OD, { u: 0.4 }),
    d = P('cloth', shadeOf(OD, 0.78), { u: 0.4 }),
    n = k.lod ? 1 : 2;
  k.at(0, 0, 0, 0, () => {
    // front and back, with room for a chest between them
    for (const s of [1, -1])
      k.at(0, 0, s * 0.105, s > 0 ? 0 : 180, () => {
        k.slab(cut(0.31, 0.38, 0.07), 0.045, c, { edge: d });
        if (k.lod > 1) return;
        for (let i = 0; i < 4; i++) k.box([0.28, 0.016, 0.006], [0, 0.2 + i * 0.042, 0.047], d, { cut: false });
      });
    for (const x of [-0.1, 0.1]) k.box([0.055, 0.02, 0.27], [x, 0.385, 0], d, { cut: false });
    for (const x of [-0.155, 0.155]) k.box([0.02, 0.13, 0.2], [x, 0.1, 0], d, { cut: false });
    // magazines
    for (let i = -1; i < 2; i++) {
      k.at(i * 0.093, 0.045, 0.172, 0, () =>
        loft(
          k,
          [
            [-0.022, round(0.04, 0, 0.145, 0.01, n)],
            [0.022, round(0.038, 0, 0.14, 0.012, n)],
          ],
          c,
          {},
        ),
      );
      if (k.lod < 2) k.box([0.07, 0.04, 0.05], [i * 0.093, 0.182, 0.172], d, { cut: false });
    }
    if (k.lod < 2) k.at(0, 0.292, 0.1525, 0, () => k.box([0.1, 0.04, 0.003], [0, 0, 0], P('cloth', '#83836a', { u: 0.3 }), { cut: false }));
  });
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
  k.box([0.31, 0.007, 0.158], [0, 0.128, 0], P('cloth', '#33342a'), { cut: false });
  k.at(0, 0.09, 0.0765, 0, () => {
    k.box([0.115, 0.115, 0.004], [0, 0, 0], P('cloth', '#2f6a45', { u: 0.3 }), { cut: false });
    k.box([0.078, 0.024, 0.006], [0, 0, 0], white, { cut: false });
    k.box([0.024, 0.078, 0.006], [0, 0, 0], white, { cut: false });
  });
  const h: [number, number][] = [
    [-0.062, 0.192],
    [-0.055, 0.214],
    [-0.036, 0.228],
    [0, 0.232],
    [0.036, 0.228],
    [0.055, 0.214],
    [0.062, 0.192],
  ];
  for (let i = 0; i < h.length - 1; i++) k.rod([...h[i], 0], [...h[i + 1], 0], 0.009, web, 6);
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
  for (const x of [-0.062, 0.062]) {
    k.box([0.026, 0.006, 0.03], [x, 0.157, 0], steel, { cut: false });
    k.rod([x, 0.157, 0], [x * 0.86, 0.186, 0], 0.0045, steel, 6);
  }
  k.rod([-0.054, 0.186, 0], [0.054, 0.186, 0], 0.0075, black, 8, true);
  // hasp, staple, padlock
  k.box([0.034, 0.062, 0.004], [0, 0.112, 0.132], steel, { cut: false });
  k.box([0.034, 0.03, 0.017], [0, 0.066, 0.137], P('paint', '#a98d4e'), { cut: false });
  for (const x of [-0.01, 0.01]) k.rod([x, 0.08, 0.138], [x, 0.096, 0.138], 0.0028, steel, 5);
  k.rod([-0.01, 0.096, 0.138], [0.01, 0.096, 0.138], 0.0028, steel, 5);
  if (k.lod) return;
  for (const x of [-0.12, 0.12]) k.box([0.03, 0.05, 0.003], [x, 0.11, -0.131], steel, { cut: false });
  k.at(-0.1, 0.03, 0.1258, 0, () => {
    k.box([0.1, 0.05, 0.001], [0, 0.02, 0], white, { cut: false });
    k.at(0, 0.026, 0.001, 0, () => text(k, 'PAY', 0.02, black, 'sans'));
    k.at(0, 0.004, 0.001, 0, () => text(k, 'NORTHERN POSTS', 0.0105, black, 'sans'));
  });
};
/** A folder somebody should not have left here. */
export const folder: Plan = (k) => {
  const c = P('cloth', '#b89a63', { u: 0.3 });
  k.box([0.31, 0.003, 0.24], [0, 0.003, 0], c, { cut: false });
  for (let i = 0; i < 3; i++)
    k.box([0.285, 0.0022, 0.212], [0.004 * i, 0.0062 + i * 0.0024, 0.006 - i * 0.004], P('flat', ['#dcd8cb', '#e6e3d8', '#d5d2c6'][i]), {
      cut: false,
      ry: [3, -5, 2][i],
    });
  k.at(-0.152, 0.007, 0, 0, () => k.box([0.31, 0.003, 0.24], [0.153, 0, 0], c, { cut: false }), 0, 5);
  if (k.lod) return;
  k.at(
    -0.152,
    0.0092,
    0,
    0,
    () => {
      k.at(0.153, 0, 0, 0, () => k.at(0, 0, 0, 0, () => text(k, 'RESTRICTED', 0.024, P('flat', '#8d2f26'), 'sans'), -90));
      k.at(0.153, 0, 0.055, 0, () => k.at(0, 0, 0, 0, () => text(k, 'MERIDIAN GROUP  OPS', 0.0125, P('flat', '#3b3427'), 'sans'), -90));
    },
    0,
    5,
  );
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
    k.box([0.145, 0.034, 1.05], [x, y, 0], P('planks', c[i], { u: 1.6, t: true }), { cut: false, ry });
};
export const cement: Plan = (k) => {
  const n = k.lod ? 1 : 3,
    c = P('cloth', '#c4bfae', { u: 0.5 });
  k.at(0, 0, 0, 14, () => {
    loft(
      k,
      [
        [-0.31, round(0.17, 0.045, 0.06, 0.006, n)],
        [-0.25, round(0.2, 0, 0.115, 0.045, n)],
        [0, round(0.215, 0, 0.14, 0.06, n)],
        [0.25, round(0.2, 0, 0.115, 0.045, n)],
        [0.31, round(0.17, 0.045, 0.06, 0.006, n)],
      ],
      c,
      { smooth: true },
    );
    if (k.lod) return;
    k.at(0, 0.142, 0.05, 90, () => k.at(0, 0, 0, 0, () => text(k, 'CEMENT', 0.062, P('flat', '#3f4a52'), 'sans'), -90));
    k.at(0.09, 0.1405, 0.03, 90, () => k.at(0, 0, 0, 0, () => text(k, '25 KG', 0.034, P('flat', '#3f4a52'), 'sans'), -90));
  });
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
        k.lod ? 10 : 16,
        { rz: 90 },
      );
      if (k.lod > 1) return;
      k.rod([-0.13, 0.18, 0.08], [-0.13, 0.235, 0.08], 0.008, steel, 6);
      k.rod([0.13, 0.18, 0.08], [0.13, 0.235, 0.08], 0.008, steel, 6);
      k.rod([-0.13, 0.235, 0.08], [0.13, 0.235, 0.08], 0.01, steel, 6);
      if (k.lod) return;
      k.box([0.3, 0.018, 0.002], [0, 0.155, 0.101], P('flat', '#e2ddd0'), { cut: false });
      k.at(0, 0.108, 0.1012, 0, () => text(k, 'FLIGHT RECORDER', 0.026, white, 'sans'));
      k.at(0, 0.066, 0.1012, 0, () => text(k, 'DO NOT OPEN', 0.03, white, 'sans'));
    },
    0,
    0,
  );
};
