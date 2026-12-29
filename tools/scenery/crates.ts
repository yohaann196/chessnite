/** Wooden boxes: for ammunition, painted and stencilled, and rough ones for everything else. */
import { type Kit, P, type V3 } from './kit.ts';
import { shadeOf } from './parts.ts';
import { text } from './shell.ts';

const MARKS = [
  ['7.62 MM', '440 RDS LINKED'],
  ['5.56 MM', '840 RDS CLIPPED'],
  ['CTG 60 MM', 'HE  8 EA'],
  ['SMOKE', '16 EA  GREEN'],
  ['CTG 12 GA', '360 RDS'],
];
/** Takes the strong yellow out of the scanned cardboard box. */
export const CARD = '#cfc4d6';
/** Ammunition crate, long side along x. 1.24 by 0.46, 0.36 high. */
export function ammoCrate(k: Kit, x: number, y: number, z: number, ry = 0, o: { s?: number; col?: boolean; tone?: string } = {}) {
  const L = 0.62,
    W = 0.23,
    H = 0.33,
    tone = o.tone ?? k.pick(['#6a6b49', '#73704f', '#5f6345', '#7b7354']),
    side = P('planks', shadeOf(tone, 0.94 + k.rnd() * 0.12), { u: 0.9 }),
    trim = P('planks', shadeOf(tone, 0.86), { u: 0.9 }),
    steel = P('plating', '#6f706a'),
    m = k.pick(MARKS),
    s = o.s ?? 1;
  k.at(x, y, z, ry, () => {
    if (o.col !== false) k.cbox([L * 2 * s, 0.38 * s, W * 2 * s], [0, 0.19 * s, 0]);
    if (k.lod === 2) return k.box([L * 2 * s, 0.37 * s, W * 2 * s], [0, 0.185 * s, 0], side);
    const b = (a: [number, number, number], c: [number, number, number], p: typeof side, q = {}) =>
      k.box([a[0] * s, a[1] * s, a[2] * s], [c[0] * s, c[1] * s, c[2] * s], p, { cut: false, ...q });
    // two boards a side, a dark joint between them
    b([L * 2 - 0.03, H - 0.02, W * 2 - 0.03], [0, H / 2 + 0.01, 0], P('planks', shadeOf(tone, 0.4)));
    for (const f of [-1, 1]) {
      b([L * 2, 0.155, 0.02], [0, 0.092, f * (W - 0.01)], side);
      b([L * 2, 0.155, 0.02], [0, 0.254, f * (W - 0.01)], side);
      b([0.02, H - 0.01, W * 2 - 0.04], [f * (L - 0.01), H / 2 + 0.01, 0], side);
      b([0.03, 0.06, W * 2], [f * (L + 0.014), 0.235, 0], trim);
      b([0.03, 0.06, W * 2], [f * (L + 0.014), 0.06, 0], trim);
      // battens under and on the lid
      b([0.07, 0.024, W * 2 + 0.01], [f * 0.42, H + 0.036, 0], trim);
      if (k.lod === 0) {
        // rope handle
        const r = P('cloth', '#b7a884');
        k.tube(
          [
            [0.03, 0.235, -0.09],
            [0.043, 0.2, -0.082],
            [0.052, 0.163, -0.05],
            [0.054, 0.152, 0],
            [0.052, 0.163, 0.05],
            [0.043, 0.2, 0.082],
            [0.03, 0.235, 0.09],
          ].map(([x, y, z]): V3 => [f * (L + x) * s, y * s, z * s]),
          0.009 * s,
          r,
          6,
          { soft: 2 },
        );
        for (const t of [-1, 1])
          k.rod([f * (L + 0.026) * s, 0.235 * s, t * 0.09 * s], [f * (L + 0.046) * s, 0.235 * s, t * 0.09 * s], 0.014 * s, r, 6, true);
        // hasps
        b([0.035, 0.09, 0.006], [f * 0.33, H - 0.015, W + 0.002], steel);
        b([0.05, 0.018, 0.014], [f * 0.33, H - 0.035, W + 0.006], steel);
        b([0.05, 0.05, 0.006], [f * 0.42, H - 0.01, -W - 0.002], steel);
      }
    }
    // lid of two boards
    b([L * 2 + 0.012, 0.024, W - 0.003], [0, H + 0.012, -W / 2], side);
    b([L * 2 + 0.012, 0.024, W - 0.003], [0, H + 0.012, W / 2], side);
    if (k.lod === 0)
      for (const f of [0, 180])
        k.at(0, 0, 0, f, () => {
          k.at(0, 0.254 * s, (W + 0.002) * s, 0, () => text(k, m[0], 0.075 * s, P('flat', '#d8cfa6'), 'sans'));
          k.at(0, 0.1 * s, (W + 0.002) * s, 0, () => text(k, m[1], 0.05 * s, P('flat', '#d8cfa6'), 'sans'));
        });
  });
}
/** Rough case with a frame and a diagonal on every side. */
export function packingCase(
  k: Kit,
  x: number,
  y: number,
  z: number,
  ry = 0,
  o: { w?: number; h?: number; d?: number; col?: boolean; tone?: string } = {},
) {
  const { w = 0.9, h = 0.72, d = 0.72 } = o,
    tone = o.tone ?? k.pick(['#b09a74', '#a38d68', '#bba680']),
    board = P('planks', tone, { u: 0.8 }),
    frame = P('planks', shadeOf(tone, 0.82), { u: 0.8 }),
    t = 0.022;
  k.at(x, y, z, ry, () => {
    if (o.col !== false) k.cbox([w, h, d], [0, h / 2, 0]);
    if (k.lod === 2) return k.box([w, h, d], [0, h / 2, 0], board);
    k.box([w - t * 2, h - t, d - t * 2], [0, h / 2, 0], P('planks', shadeOf(tone, 0.42)), { cut: false });
    for (const [a, l, q] of [
      [0, w, d],
      [90, d, w],
      [180, w, d],
      [270, d, w],
    ] as const)
      k.at(0, 0, 0, a, () => {
        const n = 5,
          e = (h - 0.02) / n;
        for (let i = 0; i < n; i++) k.box([l - t, e - 0.008, t], [0, 0.01 + e * (i + 0.5), q / 2 - t / 2], board, { cut: false });
        for (const s of [-1, 1]) {
          k.box([0.075, h, t], [s * (l / 2 - 0.037), h / 2, q / 2 + t / 2], frame, { cut: false });
          k.box([l - 0.15, 0.075, t], [0, h / 2 + s * (h / 2 - 0.037), q / 2 + t / 2], frame, { cut: false });
        }
        const g = Math.hypot(l - 0.15, h - 0.15);
        if (k.lod === 0)
          k.box([g, 0.07, t * 0.8], [0, h / 2, q / 2 + t * 0.4], frame, {
            cut: false,
            rz: (Math.atan2(h - 0.15, l - 0.15) * 180) / Math.PI,
          });
      });
    const n = 5;
    for (let i = 0; i < n; i++) k.box([w, t, d / n - 0.008], [0, h - t / 2 + 0.004, -d / 2 + (d / n) * (i + 0.5)], board, { cut: false });
  });
}
