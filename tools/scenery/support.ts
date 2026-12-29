/** What is called in, dropped, or put up in the field. Front is +z. */
import { type Kit, P, type Paint, type Plan, type V3 } from './kit.ts';
import { loft, round } from './hardware.ts';
import { bag, bags, line } from './military.ts';
import { IRON, shadeOf } from './parts.ts';
import { text } from './shell.ts';

const dark = P('paint', IRON),
  steel = P('plating', '#a7a5a0'),
  black = P('flat', '#121312'),
  glass = P('glass', '#1a2222'),
  OD = '#5d614a';

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  unit = (a: V3): V3 => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
/** A wing or a fin between two sections, each from leading to trailing edge. */
function foil(k: Kit, a: [V3, V3], b: [V3, V3], ta: number, tb: number, paint: Paint, tip = true) {
  const n = unit(cross(sub(b[0], a[0]), sub(a[1], a[0]))),
    sec = ([l, t]: [V3, V3], h: number, s: number): V3[] =>
      [
        [0, 0],
        [0.12, 0.72],
        [0.34, 1],
        [1, 0.06],
      ].map(([u, v]) => [
        l[0] + (t[0] - l[0]) * u + n[0] * h * v * s,
        l[1] + (t[1] - l[1]) * u + n[1] * h * v * s,
        l[2] + (t[2] - l[2]) * u + n[2] * h * v * s,
      ]);
  for (const s of [1, -1]) {
    const A = sec(a, ta / 2, s),
      B = sec(b, tb / 2, s);
    for (let i = 0; i < 3; i++) {
      const q = [A[i], B[i], B[i + 1], A[i + 1]],
        w = unit(cross(sub(q[1], q[0]), sub(q[3], q[0]))),
        o: V3 = [n[0] * s, n[1] * s, n[2] * s];
      k.poly(dot(w, o) > 0 ? q : q.reverse(), paint, { cut: false });
    }
    if (tip && s > 0) {
      const C = sec(b, tb / 2, 1),
        D = sec(b, tb / 2, -1).reverse(),
        q = [...C, ...D.slice(1, 3)],
        out = unit(sub(b[0], a[0])),
        w = unit(cross(sub(q[1], q[0]), sub(q[2], q[0])));
      k.poly(dot(w, out) > 0 ? q : q.reverse(), paint, { cut: false, nor: out });
    }
  }
}

// ------------------------------------------------------------------ in the air
/** Ground-attack aircraft, flying: straight wings, engines high at the back, one very large gun. */
export const jet: Plan = (k) => {
  const c = '#7b8384',
    p = P('paint', c),
    p2 = P('paint', shadeOf(c, 0.82)),
    n = k.lod ? 1 : 3,
    S = (z: number, w: number, y0: number, y1: number, r: number): [number, [number, number][]] => [z, round(w, y0, y1, r, n)];
  loft(
    k,
    [
      S(-7.4, 0.14, 0.02, 0.4, 0.14),
      S(-5.2, 0.44, -0.36, 0.56, 0.36),
      S(-2, 0.6, -0.66, 0.68, 0.44),
      S(2.2, 0.62, -0.72, 0.74, 0.44),
      S(4.4, 0.58, -0.72, 0.7, 0.4),
      S(6.4, 0.42, -0.62, 0.4, 0.34),
      S(7.7, 0.22, -0.46, 0.06, 0.2),
      S(8.2, 0.06, -0.32, -0.12, 0.06),
    ],
    p,
    { smooth: true },
  );
  loft(
    k,
    [S(2.0, 0.24, 0.58, 0.84, 0.1), S(3.1, 0.4, 0.56, 1.22, 0.34), S(4.5, 0.36, 0.46, 1.06, 0.3), S(5.7, 0.12, 0.3, 0.52, 0.1)],
    glass,
    { smooth: true },
  );
  // the gun
  k.rod([0.05, -0.5, 6.6], [0.05, -0.5, 8.75], 0.13, dark, 10, true);
  if (!k.lod)
    for (let i = 0; i < 7; i++)
      k.rod(
        [0.05 + Math.sin(i * 0.9) * 0.085, -0.5 + Math.cos(i * 0.9) * 0.085, 8.7],
        [0.05 + Math.sin(i * 0.9) * 0.085, -0.5 + Math.cos(i * 0.9) * 0.085, 8.95],
        0.03,
        dark,
        6,
        true,
      );
  for (const s of [-1, 1]) {
    // wing: flat to the pods, then up a little
    foil(
      k,
      [
        [s * 0.4, -0.42, 1.9],
        [s * 0.4, -0.42, -1.3],
      ],
      [
        [s * 2.9, -0.42, 1.75],
        [s * 2.9, -0.42, -1.25],
      ],
      0.46,
      0.42,
      p,
      false,
    );
    foil(
      k,
      [
        [s * 2.9, -0.42, 1.75],
        [s * 2.9, -0.42, -1.25],
      ],
      [
        [s * 8.5, 0.18, 1.2],
        [s * 8.5, 0.18, -0.75],
      ],
      0.42,
      0.2,
      p,
    );
    k.at(s * 2.75, -0.62, 0.7, 0, () =>
      loft(
        k,
        [
          [-1.6, round(0.08, -0.12, 0.1, 0.08, n)],
          [-0.7, round(0.24, -0.26, 0.2, 0.2, n)],
          [1.3, round(0.24, -0.26, 0.2, 0.2, n)],
          [2.0, round(0.08, -0.12, 0.06, 0.08, n)],
        ],
        p2,
        { smooth: true },
      ),
    );
    // engines
    k.at(s * 1.25, 1.16, -2.7, 0, () => {
      loft(
        k,
        [
          [-1.9, round(0.36, -0.36, 0.36, 0.36, n)],
          [-1.0, round(0.62, -0.62, 0.62, 0.62, n)],
          [0.6, round(0.7, -0.7, 0.7, 0.7, n)],
          [1.35, round(0.62, -0.62, 0.62, 0.62, n)],
        ],
        p2,
        { smooth: true },
      );
      k.lathe(
        [
          [0.55, 0],
          [0.5, 0.015],
          [0, 0.02],
        ],
        [0, 0, 1.35],
        black,
        16,
        { rx: 90 },
      );
      k.lathe(
        [
          [0.16, 0],
          [0.1, 0.12],
          [0, 0.17],
        ],
        [0, 0, 1.34],
        steel,
        10,
        { rx: 90 },
      );
      k.lathe(
        [
          [0.3, 0],
          [0, 0.01],
        ],
        [0, 0, -1.9],
        black,
        12,
        { rx: -90 },
      );
    });
    foil(
      k,
      [
        [s * 0.35, 0.3, -1.9],
        [s * 0.35, 0.3, -3.5],
      ],
      [
        [s * 0.95, 0.75, -2.0],
        [s * 0.95, 0.75, -3.6],
      ],
      0.2,
      0.2,
      p2,
      false,
    );
    // tail
    foil(
      k,
      [
        [s * 0.1, 0.28, -5.9],
        [s * 0.1, 0.28, -7.6],
      ],
      [
        [s * 2.9, 0.28, -6.0],
        [s * 2.9, 0.28, -7.5],
      ],
      0.22,
      0.16,
      p,
      false,
    );
    foil(
      k,
      [
        [s * 2.9, -0.35, -6.1],
        [s * 2.9, -0.35, -7.5],
      ],
      [
        [s * 2.9, 2.0, -6.7],
        [s * 2.9, 2.0, -7.7],
      ],
      0.17,
      0.1,
      p,
    );
    foil(
      k,
      [
        [s * 2.9, -0.3, -6.1],
        [s * 2.9, -0.3, -7.5],
      ],
      [
        [s * 2.9, -0.62, -6.3],
        [s * 2.9, -0.62, -7.4],
      ],
      0.17,
      0.12,
      p,
    );
    // under the wings
    if (k.lod < 2)
      for (const [x, r, l] of [
        [3.7, 0.16, 2.1],
        [4.8, 0.19, 1.5],
        [6.1, 0.11, 2.4],
      ]) {
        const y = -0.42 + (x - 2.9) * 0.107 - 0.52;
        k.box([0.07, 0.34, 0.95], [s * x, y + 0.28, 0.4], p2, { cut: false });
        k.lathe(
          [
            [0, -l / 2],
            [r, -l / 2 + 0.2],
            [r, l / 2 - 0.45],
            [r * 0.55, l / 2 - 0.12],
            [0, l / 2],
          ],
          [s * x, y, 0.5],
          P('paint', x === 4.8 ? '#5d6147' : '#8b8f89'),
          9,
          { rx: 90 },
        );
        for (const a of [45, 135])
          k.at(s * x, y, 0.5 - l / 2 + 0.2, 0, () => k.box([r * 4, 0.025, 0.3], [0, 0, 0], p2, { cut: false }), 0, a);
      }
    k.box([0.05, 0.05, 0.12], [s * 8.55, 0.18, 0.4], P('flat', s > 0 ? '#ff4a30' : '#48e08a', { g: 1 }), { cut: false });
  }
};
/** Small drone with four arms and a charge under its belly; origin in the middle. */
export const hunter: Plan = (k) => {
  const shell = P('paint', '#3b3f3e'),
    c = P('paint', '#2a2c2b');
  k.box([0.17, 0.075, 0.3], [0, 0, 0], shell, { cut: false });
  k.box([0.13, 0.03, 0.22], [0, 0.05, -0.01], c, { cut: false });
  k.lathe(
    [
      [0.001, 0],
      [0.035, 0.012],
      [0.04, 0.03],
      [0, 0.05],
    ],
    [0, -0.03, 0.15],
    glass,
    10,
    { rx: 90 },
  );
  k.lathe(
    [
      [0, -0.152],
      [0.035, -0.15],
      [0.05, -0.11],
      [0.05, 0.08],
      [0.03, 0.17],
      [0, 0.2],
    ],
    [0, -0.09, 0.02],
    P('paint', '#6d6f4c'),
    11,
    { rx: 90 },
  );
  for (let i = 0; i < 4; i++)
    k.at(0, 0.01, 0, 45 + i * 90, () => {
      k.rod([0, 0, 0.1], [0, 0.03, 0.42], 0.012, c, 6);
      k.lathe(
        [
          [0.03, 0],
          [0.032, 0.05],
          [0.012, 0.058],
          [0, 0.06],
        ],
        [0, 0.02, 0.42],
        shell,
        9,
      );
      if (k.lod < 2) k.rod([0, 0.02, 0.4], [0, -0.13, 0.44], 0.006, c, 5);
      for (let b = 0; b < 2; b++)
        k.box([0.35, 0.003, 0.028], [0, 0.083, 0.42], P('paint', '#1c1d1d'), { cut: false, ry: 20 + i * 37 + b * 90 });
    });
  k.box([0.012, 0.012, 0.012], [0, 0.045, -0.15], P('flat', '#ff3b28', { g: 1 }), { cut: false });
};
/** Six-armed cargo drone, with two straps to hang on; the hands go at the origin. */
export const lifter: Plan = (k) => {
  const y = 1.05,
    shell = P('paint', '#52564b'),
    c = P('paint', '#2a2c2b');
  k.lathe(
    [
      [0, -0.1],
      [0.24, -0.1],
      [0.3, -0.05],
      [0.3, 0.06],
      [0.2, 0.13],
      [0, 0.15],
    ],
    [0, y, 0],
    shell,
    12,
  );
  k.box([0.3, 0.12, 0.42], [0, y - 0.17, 0], c, { cut: false });
  for (let i = 0; i < 6; i++)
    k.at(0, y, 0, 30 + i * 60, () => {
      k.rod([0, 0, 0.25], [0, 0.07, 1.12], 0.026, c, 7);
      k.lathe(
        [
          [0.055, 0],
          [0.06, 0.09],
          [0.02, 0.105],
          [0, 0.11],
        ],
        [0, 0.03, 1.1],
        shell,
        10,
      );
      for (let b = 0; b < 2; b++)
        k.box([0.86, 0.006, 0.055], [0, 0.145 + b * 0.012, 1.1], P('paint', '#1c1d1d'), { cut: false, ry: i * 29 + b * 90 });
    });
  for (const s of [-1, 1]) {
    k.rod([s * 0.16, y - 0.2, 0], [s * 0.2, 0.05, 0], 0.011, P('cloth', '#3f4335'), 5);
    k.rod([s * 0.2, 0.05, 0], [s * 0.2, -0.03, 0], 0.02, c, 6, true);
    k.box([0.02, 0.02, 0.02], [s * 0.2, y - 0.08, 0.25], P('flat', s > 0 ? '#ff4a30' : '#48e08a', { g: 1 }), { cut: false });
  }
};

// ------------------------------------------------------------------ dropped
/** Air-dropped container; its lid is everything above 92 cm. */
export const supply: Plan = (k) => {
  const p = P('paint', OD),
    p2 = P('paint', shadeOf(OD, 0.74)),
    web = P('cloth', '#8f8a69');
  // skid board and what takes the landing
  k.box([1.62, 0.05, 1.22], [0, 0.2, 0], P('planks', '#a08e6e'), { cut: false });
  for (const x of [-0.55, 0, 0.55]) k.box([0.32, 0.17, 1.0], [x, 0.09, 0], P('cloth', '#b9a987', { u: 0.5 }), { cut: false });
  k.box([1.5, 0.66, 1.06], [0, 0.56, 0], p, { cut: false });
  k.box([1.54, 0.16, 1.1], [0, 1.0, 0], p2, { cut: false });
  for (const s of [-1, 1]) {
    for (const x of [-0.62, 0.62]) k.box([0.05, 0.62, 0.03], [x, 0.56, s * 0.54], p2, { cut: false });
    for (const z of [-0.3, 0.3]) k.box([0.03, 0.62, 0.05], [s * 0.76, 0.56, z], p2, { cut: false });
    if (k.lod < 2) {
      for (const x of [-0.5, 0.5]) {
        k.box([0.065, 0.92, 0.012], [x, 0.64, s * 0.565], web, { cut: false });
        k.box([0.1, 0.06, 0.03], [x, 0.93, s * 0.57], steel, { cut: false });
      }
      k.rod([s * 0.79, 0.78, -0.12], [s * 0.79, 0.78, 0.12], 0.014, dark, 6, true);
      k.at(0, 0.56, s * 0.536, s > 0 ? 0 : 180, () => text(k, 'RESUPPLY', 0.14, P('flat', '#d8d3bd'), 'sans'));
      k.at(0, 0.4, s * 0.536, s > 0 ? 0 : 180, () => text(k, '5.56  7.62  40MM  MED', 0.055, P('flat', '#d8d3bd'), 'sans'));
    }
  }
  if (k.lod < 2) {
    for (const x of [-0.5, 0.5]) k.box([0.065, 0.012, 1.14], [x, 1.087, 0], web, { cut: false });
    k.lathe(
      [
        [0.05, -0.02],
        [0.065, 0],
        [0.05, 0.02],
        [0.035, 0],
        [0.05, -0.02],
      ],
      [0, 1.11, 0],
      steel,
      12,
      { rx: 90 },
    );
  }
  if (k.solid) k.cbox([1.6, 1.08, 1.2], [0, 0.54, 0]);
};
/** Cargo parachute; the lines meet at the origin. */
export const cargochute: Plan = (k) => {
  const g = [24, 16, 10][k.lod],
    R = 3.1,
    Y = 5.6,
    H = 2.1,
    m = k.lod === 2 ? 3 : 5,
    d = (t: number, i: number, f = 0): V3 => {
      const a = ((i + f) / g) * 2 * Math.PI,
        s = Math.sin((t * Math.PI) / 2.05),
        // the cloth bulges between the seams
        r = R * s * (1 + (f ? 0.045 * s : 0));
      return [Math.sin(a) * r, Y + H * Math.cos((t * Math.PI) / 2.05) + (f ? 0.05 : 0), Math.cos(a) * r];
    };
  for (let i = 0; i < g; i++) {
    const c = P('cloth', i % 6 < 3 ? '#7b7c5c' : '#73755a', { u: 1.8 });
    for (let j = 0; j < m; j++) {
      const t0 = 0.08 + (j / m) * 0.92,
        t1 = 0.08 + ((j + 1) / m) * 0.92;
      for (const [f0, f1] of [
        [0, 0.5],
        [0.5, 1],
      ]) {
        const A = (t: number, f: number) => (f === 1 ? d(t, i + 1) : d(t, i, f)),
          q = [A(t0, f0), A(t1, f0), A(t1, f1), A(t0, f1)];
        k.poly(q, c, { cut: false });
        k.poly(q.map(([x, y, z]): V3 => [x * 0.99, y - 0.025, z * 0.99]).reverse(), c, { cut: false });
      }
    }
    if (k.lod < 2) k.rod(d(1, i), [0, 0, 0], 0.008, P('cloth', '#a9a58c'), 3);
  }
};

// ------------------------------------------------------------------ put up in front of somebody
/** Steel plates on folding legs: cover for one, low enough to shoot over. */
export const barricade: Plan = (k) => {
  const p = P('paint', '#4c5148'),
    e = P('paint', '#3a3e37'),
    worn = P('rust', '#8b7a6a'),
    H = 1.24;
  const plate = (w: number) => {
    k.box([w, H - 0.06, 0.035], [0, H / 2 + 0.02, 0], p, { fix: true, cut: false });
    k.box([w, 0.05, 0.07], [0, H, 0.005], e, { cut: false });
    k.box([w, 0.05, 0.058], [0, 0.05, 0.0115], worn, { cut: false });
    for (const s of [-1, 1]) k.box([0.05, H, 0.07], [s * (w / 2 - 0.025), H / 2, 0.005], e, { cut: false });
    k.box([w - 0.1, 0.05, 0.008], [0, 0.72, -0.0215], e, { cut: false });
    if (!k.lod)
      for (const s of [-1, 1])
        for (const y of [0.24, 0.52, 0.94])
          k.lathe(
            [
              [0.02, 0],
              [0.017, 0.012],
              [0, 0.016],
            ],
            [s * (w / 2 - 0.09), y, 0.018],
            e,
            6,
            { rx: 90 },
          );
  };
  k.at(0, 0, 0, 0, () => {
    plate(1.45);
    if (k.lod < 2) k.at(-0.02, 0.95, 0.02, 0, () => text(k, 'M.7', 0.12, P('flat', '#b9b59f'), 'sans'));
    for (const s of [-1, 1]) {
      k.rod([s * 0.55, 0.98, -0.03], [s * 0.6, 0.02, -0.68], 0.022, e, 7);
      k.box([0.12, 0.02, 0.16], [s * 0.6, 0.02, -0.68], e, { cut: false });
      k.rod([s * 0.57, 0.12, -0.03], [s * 0.6, 0.06, -0.64], 0.014, e, 6);
      k.rod([s * 0.755, 0.12, -0.01], [s * 0.755, H - 0.06, -0.01], 0.024, steel, 8, true);
    }
  });
  for (const s of [-1, 1]) k.at(s * 1.05, 0, -0.155, s * 28, () => plate(0.62));
  if (k.solid) {
    k.cbox([1.5, H + 0.03, 0.1], [0, H / 2, 0]);
    for (const s of [-1, 1]) k.at(s * 1.05, 0, -0.155, s * 28, () => k.cbox([0.64, H + 0.03, 0.1], [0, H / 2, 0]));
  }
};
/** Tripod and ammunition of the gun that fires by itself. */
export const post_base: Plan = (k) => {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + Math.PI;
      k.rod([0, 0.56, 0], [Math.sin(a) * 0.52, 0.03, Math.cos(a) * 0.52], 0.02, dark, 7);
      k.lathe(
        [
          [0.05, 0],
          [0.05, 0.02],
          [0, 0.03],
        ],
        [Math.sin(a) * 0.52, 0, Math.cos(a) * 0.52],
        dark,
        8,
      );
    }
    k.lathe(
      [
        [0.05, 0.42],
        [0.07, 0.46],
        [0.07, 0.62],
        [0.1, 0.64],
        [0.1, 0.68],
        [0, 0.68],
      ],
      [0, 0, 0],
      P('paint', '#4c5148'),
      12,
    );
    k.box([0.34, 0.24, 0.2], [0.42, 0.12, -0.34], P('paint', '#5a5e45'), { cut: false, ry: 24 });
    k.box([0.24, 0.16, 0.3], [-0.4, 0.08, -0.3], P('paint', '#33372f'), { cut: false, ry: -12 });
    if (k.lod < 2) k.rod([-0.36, 0.16, -0.24], [-0.04, 0.6, -0.04], 0.008, black, 5);
    if (k.solid) k.cbox([0.5, 0.95, 0.5], [0, 0.47, 0]);
  },
  /** Its gun and camera, turning about the origin; the muzzle is at z 1.02. */
  post_gun: Plan = (k) => {
    const p = P('paint', '#4c5148');
    k.lathe(
      [
        [0.09, 0],
        [0.09, 0.05],
        [0.05, 0.07],
        [0, 0.07],
      ],
      [0, 0, 0],
      dark,
      12,
    );
    for (const s of [-1, 1]) k.box([0.025, 0.24, 0.16], [s * 0.085, 0.16, 0], p, { cut: false });
    k.box([0.11, 0.13, 0.56], [0, 0.23, -0.02], dark, { cut: false });
    k.rod([0, 0.24, 0.24], [0, 0.24, 1.0], 0.017, dark, 8);
    k.rod([0, 0.24, 0.26], [0, 0.24, 0.66], 0.034, dark, 9);
    k.lathe(
      [
        [0.017, 0],
        [0.027, 0.02],
        [0.027, 0.1],
        [0.012, 0.11],
      ],
      [0, 0.24, 0.92],
      dark,
      9,
      { rx: 90 },
    );
    k.box([0.18, 0.17, 0.24], [-0.19, 0.18, -0.02], P('paint', '#5a5e45'), { cut: false });
    // camera
    k.box([0.13, 0.12, 0.2], [0.17, 0.31, 0.06], p, { cut: false });
    k.lathe(
      [
        [0.042, 0],
        [0.042, 0.03],
        [0.034, 0.034],
        [0, 0.028],
      ],
      [0.17, 0.32, 0.16],
      glass,
      12,
      { rx: 90 },
    );
    k.box([0.016, 0.016, 0.008], [0.21, 0.27, 0.162], P('flat', '#ff3b28', { g: 1 }), { cut: false });
    if (k.lod < 2) for (const s of [-1, 1]) k.box([0.24, 0.34, 0.016], [s * 0.17, 0.2, 0.27], p, { cut: false, ry: s * 14 });
  };

// ------------------------------------------------------------------ what people build: 4 m wide, 3.2 m high
const post = P('timber', '#a38a68'),
  frame = P('paint', '#4a4f46'),
  plate = P('paint', '#5b6157'),
  tread = P('plating', '#b1b3ae'),
  conc = (k: Kit) => P('concrete', shadeOf('#c9c4b8', 0.93 + k.rnd() * 0.1));
const slope = (k: Kit, f: (l: number) => void) => k.at(0, 1.6, 0, 0, () => f(Math.hypot(4, 3.2)), (Math.atan2(3.2, 4) * 180) / Math.PI);
const bolts = (k: Kit, pts: V3[], p: Paint, rx = 90) => {
  if (!k.lod)
    for (const q of pts)
      k.lathe(
        [
          [0.026, 0],
          [0.022, 0.014],
          [0, 0.019],
        ],
        q,
        p,
        6,
        { rx },
      );
};
/** Chest-high cover. */
export const blow_w: Plan = (k) => {
    bags(k, line([-1.75, 0.15], [1.75, 0.15]), 3);
    bags(k, line([-1.75, -0.14], [1.75, -0.14]), 7);
  },
  blow_s: Plan = (k) => {
    for (const s of [-1, 1])
      k.at(s * 1.99, 0, 0, s * 90, () =>
        k.slab(
          [
            [-0.31, 0],
            [0.31, 0],
            [0.31, 0.08],
            [0.17, 0.33],
            [0.1, 1.08],
            [0.08, 1.1],
            [-0.08, 1.1],
            [-0.1, 1.08],
            [-0.17, 0.33],
            [-0.31, 0.08],
          ],
          1.98,
          conc(k),
        ),
      );
    if (k.lod < 2) for (const x of [-1, 1]) for (const z of [-1, 1]) k.box([0.34, 0.07, 0.02], [x, 0.04, z * 0.305], black, { cut: false });
  },
  blow_m: Plan = (k) => {
    for (const x of [-1.32, 0, 1.32])
      k.at(x, 0, 0, 0, () => {
        k.box([1.3, 1.12, 0.04], [0, 0.58, 0], plate, { cut: false });
        k.box([1.3, 0.05, 0.08], [0, 1.13, 0], frame, { cut: false });
        for (const s of [-1, 1]) {
          k.box([0.06, 1.12, 0.09], [s * 0.62, 0.56, -0.02], frame, { cut: false });
          k.rod([s * 0.5, 0.92, -0.04], [s * 0.5, 0.02, -0.56], 0.025, frame, 6);
        }
        bolts(
          k,
          [
            [-0.5, 0.2, 0.02],
            [0.5, 0.2, 0.02],
            [-0.5, 0.95, 0.02],
            [0.5, 0.95, 0.02],
          ],
          frame,
        );
      });
  };
export const bwall_w: Plan = (k) => {
    // posts in the ground, planks across, bags against the foot
    for (const x of [-1.92, -0.64, 0.64, 1.92]) k.box([0.13, 3.24, 0.13], [x, 1.6, -0.07], post, { fix: true });
    for (let i = 0; i < 13; i++)
      k.box([3.98, 0.235, 0.045], [0, 0.13 + i * 0.246, 0.025 + (i % 3) * 0.004], P('planks', shadeOf('#ab9674', 0.86 + k.rnd() * 0.2)), {
        cut: true,
      });
    for (const s of [-1, 1]) k.at(s * 1.28, 1.6, -0.15, 0, () => k.box([0.11, 3.1, 0.045], [0, 0, 0], post, { cut: false }), 0, s * 22);
    if (k.lod < 2) for (let i = 0; i < 2; i++) for (let j = 0; j < 7 - i; j++) bag(k, -1.72 + i * 0.28 + j * 0.57, 0.08 + i * 0.16, 0.2);
  },
  bwall_s: Plan = (k) => {
    for (const s of [-1, 1])
      k.at(s, 0, 0, 0, () => {
        const c = conc(k);
        k.box([1.97, 3.2, 0.24], [0, 1.6, 0], c, { fix: true });
        for (const x of [-0.86, 0.86]) k.box([0.12, 3.2, 0.3], [x, 1.6, 0], c, { fix: true });
        k.box([1.97, 0.14, 0.3], [0, 0.07, 0], c, { cut: false });
        if (k.lod < 2)
          for (const x of [-0.5, 0.5]) for (const z of [-1, 1]) k.box([0.18, 0.12, 0.02], [x, 2.72, z * 0.116], black, { cut: false });
        if (!k.lod) for (const x of [-0.45, 0.45]) k.rod([x, 3.18, 0], [x, 3.28, 0], 0.016, P('rust', '#a98a78'), 5);
      });
  },
  bwall_m: Plan = (k) => {
    for (const x of [-1.93, 0, 1.93]) {
      k.box([0.14, 3.24, 0.03], [x, 1.62, 0.05], frame, { cut: false });
      k.box([0.03, 3.24, 0.14], [x, 1.62, -0.02], frame, { cut: false });
      k.box([0.14, 3.24, 0.03], [x, 1.62, -0.09], frame, { cut: false });
    }
    for (const s of [-1, 1])
      for (let i = 0; i < 2; i++) {
        k.box([1.84, 1.56, 0.03], [s * 0.965, 0.8 + i * 1.6, 0.015], P('paint', shadeOf('#5b6157', i ? 1.05 : 0.95)), {
          fix: true,
          cut: true,
        });
        bolts(
          k,
          [-0.75, 0, 0.75].flatMap((x): V3[] => [
            [s * 0.965 + x, 0.1 + i * 1.6, 0.03],
            [s * 0.965 + x, 1.5 + i * 1.6, 0.03],
          ]),
          frame,
        );
      }
    for (const y of [0.05, 1.6, 3.17]) k.box([3.86, 0.1, 0.012], [0, y, -0.006], frame, { cut: false });
    if (k.lod < 2) for (const s of [-1, 1]) k.rod([s * 1.85, 0.12, -0.034], [s * 0.08, 3.1, -0.034], 0.022, frame, 6);
  };
export const bfloor_w: Plan = (k) => {
    for (let i = 0; i < 14; i++)
      k.box([0.276, 0.05, 4], [-1.857 + i * 0.2857, -0.025, 0], P('planks', shadeOf('#a8936f', 0.88 + k.rnd() * 0.18)), { fix: false });
    for (const x of [-1.9, -0.65, 0.65, 1.9]) k.box([0.1, 0.18, 3.98], [x, -0.14, 0], post, { cut: false });
    for (const z of [-1.95, 1.95]) k.box([3.98, 0.18, 0.09], [0, -0.14, z], post, { cut: false });
  },
  bfloor_s: Plan = (k) => {
    for (const s of [-1, 1]) k.box([1.98, 0.2, 3.98], [s, -0.1, 0], conc(k), { fix: true });
    if (k.lod < 2)
      for (const x of [-1.6, -0.4, 0.4, 1.6]) for (const z of [-1.6, 1.6]) k.box([0.13, 0.012, 0.13], [x, 0, z], black, { cut: false });
  },
  bfloor_m: Plan = (k) => {
    for (const x of [-1, 1]) k.box([1.985, 0.04, 3.98], [x, -0.02, 0], tread, { fix: true });
    for (const x of [-1.93, -0.65, 0.65, 1.93]) k.box([0.09, 0.2, 3.98], [x, -0.14, 0], frame, { cut: false });
    for (const z of [-1.94, 0, 1.94]) k.box([3.98, 0.2, 0.09], [0, -0.14, z], frame, { cut: false });
  };
/** Runs up towards -z. */
export const bramp_w: Plan = (k) => {
    slope(k, (l) => {
      for (let i = 0; i < 18; i++)
        k.box(
          [3.86, 0.05, l / 18 - 0.012],
          [0, -0.02, l / 2 - ((i + 0.5) * l) / 18],
          P('planks', shadeOf('#a8936f', 0.86 + k.rnd() * 0.2)),
          { cut: false },
        );
      for (const x of [-1.85, 0, 1.85]) k.box([0.1, 0.2, l], [x, -0.14, 0], post, { cut: false });
      if (k.lod < 2)
        for (let i = 0; i < 9; i++)
          k.box([3.5, 0.032, 0.055], [0, 0.02, l / 2 - ((i + 0.7) * l) / 9], P('timber', '#8d7755'), { cut: false });
    });
    legs(k, post, 0.05);
  },
  bramp_s: Plan = (k) => {
    // stairs, cast in one piece
    const c = conc(k),
      n = 14;
    for (let i = 0; i < n; i++)
      k.box([3.94, 0.235, 0.33], [0, (i + 0.5) * (3.2 / n) - 0.01, 2 - (i + 0.5) * (4 / n) - 0.02], c, { cut: false, fix: true });
    slope(k, (l) => k.box([3.94, 0.2, l], [0, -0.2, 0], c, { fix: true }));
  },
  bramp_m: Plan = (k) => {
    slope(k, (l) => {
      k.box([3.86, 0.04, l], [0, -0.02, 0], tread, { fix: true });
      for (const x of [-1.93, 1.93]) k.box([0.09, 0.26, l], [x, -0.06, 0], frame, { cut: false });
      for (const z of [-1.7, 0, 1.7]) k.box([3.8, 0.12, 0.09], [0, -0.1, z], frame, { cut: false });
      if (k.lod < 2)
        for (let i = 0; i < 11; i++) k.box([3.7, 0.018, 0.03], [0, 0.006, l / 2 - ((i + 0.5) * l) / 11], frame, { cut: false });
    });
    legs(k, frame, 0.035);
  };
/** What holds up a ramp at its high end. */
function legs(k: Kit, p: Paint, r: number) {
  for (const s of [-1, 1]) {
    k.rod([s * 1.84, 0, -1.9], [s * 1.84, 3.0, -1.9], r, p, 7);
    k.rod([s * 1.84, 0, -0.1], [s * 1.84, 1.5, -0.1], r, p, 7);
    k.rod([s * 1.84, 0.1, -0.1], [s * 1.84, 2.7, -1.88], r * 0.7, p, 6);
  }
  if (k.lod < 2) k.rod([-1.84, 0.2, -1.9], [1.84, 2.8, -1.9], r * 0.7, p, 6);
}
/** Tubes that carry a platform which stands on nothing else. */
export const blegs: Plan = (k) => {
  const p = P('paint', '#6d7068');
  for (const x of [-1.92, 1.92]) {
    for (const z of [-1.92, 1.92]) {
      k.rod([x, 0, z], [x, 3.1, z], 0.032, p, 7);
      k.box([0.18, 0.02, 0.18], [x, 0.01, z], frame, { cut: false });
    }
    k.rod([x, 0.15, -1.92], [x, 2.95, 1.92], 0.022, p, 6);
    k.rod([x, 0.12, -1.92], [x, 0.12, 1.92], 0.022, p, 6);
  }
  for (const z of [-1.92, 1.92]) {
    k.rod([-1.92, 2.95, z], [1.92, 0.15, z], 0.022, p, 6);
    k.rod([-1.92, 0.12, z], [1.92, 0.12, z], 0.022, p, 6);
  }
};
