/** Vehicles, aircraft, guns and rolling stock. Front is +z. */
import { ammoCrate, packingCase } from './crates.ts';
import { type Kit, P, type Paint, type Plan, type V3 } from './kit.ts';
import { beam, IRON, shadeOf } from './parts.ts';
import { onto, text } from './shell.ts';

const TYRE = P('flat', '#1b1b1a'),
  steel = P('plating', '#a7a5a0'),
  dark = P('paint', IRON),
  black = P('flat', '#121312'),
  glass = P('glass', '#1a2222'),
  OD = '#5d614a',
  TAN = '#a3906e',
  GREY = '#4d5355';

type Out = [number, number][];
/**
 * A body from cross-sections along z, given from back to front. Each one is half an outline, from the keel round the right-hand
 * side to the middle of the roof; the left side mirrors it. `paint` may choose by section and by row, null leaves a gap.
 */
export function loft(
  k: Kit,
  secs: [number, Out][],
  paint: Paint | ((i: number, j: number) => Paint | null),
  o: { smooth?: boolean; caps?: boolean; col?: boolean; inside?: boolean } = {},
) {
  const pick = typeof paint === 'function' ? paint : () => paint,
    m = secs[0][1].length,
    P3 = (i: number, j: number, s: number): V3 => [secs[i][1][j][0] * s, secs[i][1][j][1], secs[i][0]];
  let nor: V3[][] | null = null;
  if (o.smooth) {
    nor = secs.map((_, i) =>
      secs[i][1].map((_, j) => {
        const n: V3 = [0, 0, 0];
        for (const [di, dj] of [
          [0, 0],
          [-1, 0],
          [0, -1],
          [-1, -1],
        ]) {
          const a = i + di,
            b = j + dj;
          if (a < 0 || b < 0 || a >= secs.length - 1 || b >= m - 1) continue;
          const p = P3(a, b, 1),
            q = P3(a, b + 1, 1),
            r = P3(a + 1, b, 1),
            s = P3(a + 1, b + 1, 1),
            u = [s[0] - p[0], s[1] - p[1], s[2] - p[2]],
            v = [r[0] - q[0], r[1] - q[1], r[2] - q[2]],
            c = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]];
          n[0] -= c[0];
          n[1] -= c[1];
          n[2] -= c[2];
        }
        if (j === 0 || j === m - 1) n[0] = 0;
        const l = Math.hypot(...n) || 1;
        return [n[0] / l, n[1] / l, n[2] / l] as V3;
      }),
    );
  }
  for (let i = 0; i < secs.length - 1; i++)
    for (let j = 0; j < m - 1; j++) {
      const p = pick(i, j);
      if (!p) continue;
      for (const s of [1, -1]) {
        const q = [
            [i + 1, j],
            [i, j],
            [i, j + 1],
            [i + 1, j + 1],
          ] as const,
          f = o.inside ? -s : s,
          order = f > 0 ? q : [...q].reverse(),
          pts = order.map(([a, b]) => P3(a, b, s));
        // skip slivers
        if (Math.hypot(pts[0][0] - pts[2][0], pts[0][1] - pts[2][1], pts[0][2] - pts[2][2]) < 1e-4) continue;
        if (nor)
          k.mesh(
            order.map(([a, b]) => {
              const n = nor![a][b],
                w = P3(a, b, s),
                g = o.inside ? -1 : 1;
              return { p: w, n: [n[0] * s * g, n[1] * g, n[2] * g] as V3, u: w[2], v: b * 0.35 };
            }),
            [0, 1, 2, 0, 2, 3],
            p,
          );
        else k.poly(pts, p, { cut: false });
      }
      if (o.col) for (const s of [1, -1]) k.cpoly([P3(i + 1, j, s), P3(i, j, s), P3(i, j + 1, s), P3(i + 1, j + 1, s)]);
    }
  if (o.caps !== false)
    for (const e of [0, secs.length - 1]) {
      const h = secs[e][1],
        z = secs[e][0],
        ring: V3[] = [...h.map(([x, y]): V3 => [x, y, z]), ...[...h].reverse().map(([x, y]): V3 => [-x, y, z])].filter(
          (q, i, a) => i === 0 || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1]) > 1e-4,
        ),
        p = pick(Math.min(e, secs.length - 2), 0) ?? pick(0, m - 2)!;
      if (ring.length > 2) k.poly(e ? ring : ring.reverse(), p, { cut: false, nor: [0, 0, e ? 1 : -1] });
    }
}
/** Rounded box as half an outline. */
export const round = (w: number, y0: number, y1: number, r: number, n = 3): Out => {
  const out: Out = [[0, y0]],
    q = Math.min(r, w * 0.98, (y1 - y0) / 2);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * (Math.PI / 2);
    out.push([w - q + Math.sin(a) * q, y0 + q - Math.cos(a) * q]);
  }
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * (Math.PI / 2);
    out.push([w - q + Math.cos(a) * q, y1 - q + Math.sin(a) * q]);
  }
  out.push([0, y1]);
  return out;
};
export function wheel(
  k: Kit,
  x: number,
  y: number,
  z: number,
  r: number,
  w: number,
  rim = OD,
  o: { flat?: boolean; col?: boolean; ribbed?: boolean } = {},
) {
  const s = Math.sign(x) || 1,
    n = [22, 14, 9][k.lod];
  k.at(x, y, z, 0, () => {
    // on aircraft: round shoulders and four grooves instead of blocks
    const groove = [-0.24, -0.08, 0.08, 0.24].flatMap((q): [number, number][] => [
      [r, w * (q - 0.022)],
      [r - 0.014, w * (q - 0.016)],
      [r - 0.014, w * (q + 0.016)],
      [r, w * (q + 0.022)],
    ]);
    k.lathe(
      o.ribbed
        ? [
            [r * 0.56, -w * 0.42],
            [r * 0.72, -w / 2],
            [r * 0.86, -w * 0.49],
            [r * 0.96, -w * 0.42],
            ...(k.lod
              ? ([
                  [r, -w * 0.28],
                  [r, w * 0.28],
                ] as [number, number][])
              : groove),
            [r * 0.96, w * 0.42],
            [r * 0.86, w * 0.49],
            [r * 0.72, w / 2],
            [r * 0.56, w * 0.42],
          ]
        : [
            [r * 0.56, -w / 2],
            [r * 0.9, -w / 2],
            [r * 0.985, -w * 0.4],
            [r, -w * 0.3],
            [r, w * 0.3],
            [r * 0.985, w * 0.4],
            [r * 0.9, w / 2],
            [r * 0.56, w / 2],
          ],
      [0, 0, 0],
      TYRE,
      o.ribbed && !k.lod ? 32 : n,
      { rz: 90 },
    );
    if (k.lod === 0 && !o.ribbed)
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * 360;
        for (const e of [-1, 1])
          k.at(
            0,
            0,
            0,
            0,
            () => k.box([w * 0.46, 0.035, r * 0.13], [e * w * 0.25, r + 0.006, e * r * 0.03], TYRE, { cut: false, skip: 'y' }),
            a + (e > 0 ? 9 : 0),
          );
      }
    if (k.lod < 2) {
      k.lathe(
        [
          [r * 0.57, w * 0.34],
          [r * 0.5, w * 0.4],
          [r * 0.46, w * 0.14],
          [r * 0.2, w * 0.2],
          [r * 0.17, w * 0.42],
          [0, w * 0.44],
        ],
        [0, 0, 0],
        P('paint', rim),
        n,
        { rz: s > 0 ? -90 : 90 },
      );
      if (k.lod === 0)
        for (let i = 0; i < 8; i++)
          k.box([0.03, 0.035, 0.035], [s * w * 0.19, Math.sin(i * 0.785) * r * 0.32, Math.cos(i * 0.785) * r * 0.32], dark, { cut: false });
    } else
      k.lathe(
        [
          [r * 0.57, w * 0.4],
          [0, w * 0.36],
        ],
        [0, 0, 0],
        P('paint', rim),
        n,
        { rz: s > 0 ? -90 : 90 },
      );
    void o;
  });
}
// ------------------------------------------------------------------ trucks and cars
/** What the parts of a modelled vehicle are made of. */
const dress = (c: string, o: Partial<Record<string, Paint>> = {}): Record<string, Paint> => ({
  body: P('paint', c),
  body2: P('paint', shadeOf(c, 0.84)),
  dark,
  black,
  steel,
  glass,
  rubber: P('flat', '#161615'),
  tyre: P('flat', '#201f1e'),
  gun: P('paint', '#232425'),
  brass: P('flat', '#8a6a30'),
  lamp: P('glass', '#cfd3cc', { g: 0.04 }),
  lamp_red: P('glass', '#8e1f16', { g: 0.05 }),
  lamp_amber: P('glass', '#b8641a', { g: 0.05 }),
  mirror: P('glass', '#79878d'),
  plate: P('flat', '#c6c2b4'),
  grid: P('plating', '#6f706c'),
  planks: P('planks', '#7d705d'),
  wood: P('timber', '#a08058'),
  rope: P('cloth', '#8d8064', { u: 0.4 }),
  canvas: P('cloth', shadeOf(c, 1.08), { u: 1.4 }),
  canvas2: P('cloth', shadeOf(c, 0.8), { u: 0.8 }),
  ...(o as Record<string, Paint>),
});
/** Our vehicles carry a chevron, the others two bars. */
const CHEVRON: Out[] = [
    [
      [-0.5, -0.42],
      [-0.27, -0.42],
      [0, 0.1],
      [0, 0.46],
    ],
    [
      [0, 0.46],
      [0, 0.1],
      [0.27, -0.42],
      [0.5, -0.42],
    ],
  ],
  BARS: Out[] = [-0.24, 0.24].map((x): Out => [
    [x - 0.09, -0.45],
    [x + 0.09, -0.45],
    [x + 0.09, 0.45],
    [x - 0.09, 0.45],
  ]);
/**
 * Recognition signs. Both are always there, the one that does not apply in the colour of the vehicle, so that the two sides'
 * vehicles stay one shape in the file.
 */
function signs(k: Kit, c: string, size: number, at: [number, number, number, number][]) {
  if (k.lod > 1) return;
  const paint = P('flat', '#c3bfae'),
    none = P('paint', c);
  for (const [x, y, z, ry] of at)
    for (const [shape, on] of [
      [CHEVRON, c !== GREY],
      [BARS, c === GREY],
    ] as const)
      k.stamp(
        shape.map((o) => o.map(([a, b]): [number, number] => [a * size, b * size])),
        x,
        y,
        z,
        ry,
        on ? paint : none,
      );
}
function truckBody(k: Kit, c: string, load: 'cover' | 'crates') {
  k.dirty(1.5);
  k.body(load === 'cover' ? 'truck' : 'crates', dress(c));
  signs(k, c, 0.26, [
    [1.5, 1.76, 2.1, 90],
    [-1.5, 1.76, 2.1, -90],
    [0.24, 1.7, -4.3, 180],
  ]);
  k.cbox([2.4, 1.95, 1.95], [0, 2.03, 2.47]);
  k.cbox([2.5, 0.5, 0.5], [0, 0.9, 3.5]);
  k.cbox([2.46, 0.95, 7.0], [0, 0.93, -0.5]);
  k.cbox([1.4, 1.6, 0.4], [0.5, 2.0, 1.2]);
  if (load === 'cover') k.cbox([2.46, 1.78, 4.86], [0, 2.27, -1.58]);
  else {
    for (const s of [-1, 1]) k.cbox([0.08, 0.64, 4.88], [s * 1.22, 1.72, -1.58]);
    for (const z of [-4.0, 0.84]) k.cbox([2.46, 0.64, 0.08], [0, 1.72, z]);
    for (const [x, z, r] of [
      [-0.52, 0.0, 90],
      [0.52, -0.1, 88],
      [-0.52, -1.3, 92],
      [0.46, -1.5, 90],
      [0, -3.1, 2],
    ])
      ammoCrate(k, x, 1.4, z, r, { col: false });
    k.cbox([2.2, 0.5, 4.2], [0, 1.62, -1.58]);
  }
}
export const truck: Plan = (k) => truckBody(k, OD, 'cover'),
  truck_tan: Plan = (k) => truckBody(k, TAN, 'crates'),
  truck_grey: Plan = (k) => truckBody(k, GREY, 'cover');

/** Mine-resistant patrol vehicle. */
function mrapBody(k: Kit, c: string) {
  k.dirty(1.5);
  k.body('mrap', dress(c, { glass: P('glass', '#1c2623') }));
  signs(k, c, 0.28, [
    [1.5, 1.72, 0.78, 90],
    [-1.5, 1.72, 0.78, -90],
  ]);
  k.cbox([2.4, 1.55, 4.0], [0, 2.1, -0.98]);
  k.cbox([2.2, 0.9, 3.9], [0, 1.0, -1.0]);
  k.cbox([2.4, 1.1, 2.3], [0, 1.4, 2.15]);
  k.cbox([1.3, 0.75, 1.3], [0, 3.2, -0.62]);
}
export const mrap: Plan = (k) => mrapBody(k, TAN),
  mrap_grey: Plan = (k) => mrapBody(k, GREY);

/** Four-door field car with a gun on its roof. */
function jeepBody(k: Kit, c: string) {
  k.dirty(1.3);
  k.body('jeep', dress(c, { dark: P('paint', '#242422') }));
  signs(k, c, 0.24, [
    [1.4, 1.0, 0.28, 90],
    [-1.4, 1.0, 0.28, -90],
  ]);
  k.cbox([1.9, 0.75, 4.0], [0, 0.78, 0]);
  k.cbox([1.72, 0.9, 2.5], [0, 1.55, -0.72]);
  k.cbox([0.7, 0.55, 0.9], [0, 2.3, -0.2]);
}
export const jeep: Plan = (k) => jeepBody(k, OD),
  jeep_grey: Plan = (k) => jeepBody(k, GREY);

/** Eight wheels, a wedge of a bow, a small turret. */
function apcBody(k: Kit, c: string) {
  k.dirty(1.5);
  k.body('apc', dress(c));
  signs(k, c, 0.3, [
    [1.9, 1.68, 2.05, 90],
    [-1.9, 1.68, 2.05, -90],
  ]);
  k.cbox([2.8, 1.7, 5.4], [0, 1.35, -0.8]);
  k.cbox([2.5, 1.0, 1.9], [0, 1.15, 2.8]);
  k.cbox([1.6, 0.75, 2.2], [0, 2.55, -0.6]);
}
export const apc: Plan = (k) => apcBody(k, GREY),
  apc_tan: Plan = (k) => apcBody(k, TAN);
/** After a fire: rust, scale and ash. */
const burnt: Record<string, Paint> = {
  plate: P('rust', '#d6bfae'),
  turret: P('rust', '#e2cfc0'),
  thin: P('rust', '#cdb1a0'),
  soot: P('rust', '#7d6a60'),
  wheel: P('rust', '#ab9384'),
  track: P('rust', '#a08d80'),
  steel,
  dark,
  black,
  rubber: P('flat', '#161615'),
};
/** Burnt out where it was hit. */
export const tankwreck: Plan = (k) => {
  k.body('tankwreck', burnt);
  k.cbox([3.3, 1.3, 6.6], [0, 0.65, 0]);
  k.at(0.06, 1.36, 0.05, 22, () => {
    k.cbox([2.0, 0.7, 2.6], [0, 0.35, -0.2]);
    k.cbox([0.3, 0.4, 3.6], [0, 0.2, 2.9]);
  });
};
export const carwreck: Plan = (k) => {
  k.body('carwreck', burnt);
  k.cbox([1.62, 0.9, 4.2], [0, 0.45, 0]);
  k.cbox([1.24, 0.6, 1.5], [0, 1.08, -0.42]);
};

// ------------------------------------------------------------------ in the air
const HELI = '#4a4f42';
/** Window: a frame of flat strips with the glass set back a little. Corners counter-clockwise from outside. */
function pane(k: Kit, q: V3[], frame: Paint, o: { b?: number; lift?: number; glass?: Paint } = {}) {
  const b = o.b ?? 0.05,
    lift = o.lift ?? 0.02,
    c = [0, 1, 2].map((a) => q.reduce((s, p) => s + p[a], 0) / q.length),
    n = [0, 0, 0];
  for (let i = 0; i < q.length; i++) {
    const p = q[i],
      r = q[(i + 1) % q.length];
    n[0] += (p[1] - r[1]) * (p[2] + r[2]);
    n[1] += (p[2] - r[2]) * (p[0] + r[0]);
    n[2] += (p[0] - r[0]) * (p[1] + r[1]);
  }
  const l = Math.hypot(...n),
    up = (p: number[], d: number): V3 => [p[0] + (n[0] / l) * d, p[1] + (n[1] / l) * d, p[2] + (n[2] / l) * d],
    inner = q.map((p) => {
      const d = Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]),
        f = 1 - (b * 1.4) / d;
      return [c[0] + (p[0] - c[0]) * f, c[1] + (p[1] - c[1]) * f, c[2] + (p[2] - c[2]) * f];
    });
  k.poly(
    inner.map((p) => up(p, lift * 0.45)),
    o.glass ?? glass,
    { cut: false },
  );
  for (let i = 0; i < q.length; i++) {
    const j = (i + 1) % q.length;
    k.poly([up(q[i], lift), up(q[j], lift), up(inner[j], lift), up(inner[i], lift)], frame, { cut: false });
    if (k.lod === 0) k.poly([up(q[i], -0.01), up(q[j], -0.01), up(q[j], lift), up(q[i], lift)], frame, { cut: false });
  }
}
function heliBody(k: Kit, c: string, o: { wreck?: boolean } = {}) {
  const p = o.wreck ? P('paint', '#46463d') : P('paint', c),
    p2 = P('paint', shadeOf(c, 0.8)),
    seam = P('flat', shadeOf(c, 0.42)),
    frame = P('paint', shadeOf(c, 0.62)),
    stencil = P('flat', '#23251f'),
    burnt = P('rust', '#54483f'),
    n = k.lod === 0 ? 5 : k.lod === 1 ? 2 : 1,
    side = n + 1,
    raw: [number, number, number, number, number][] = [
      [-4.3, 0.42, 1.2, 2.3, 0.38],
      [-3.2, 0.96, 0.68, 2.46, 0.42],
      [-1.55, 1.18, 0.5, 2.55, 0.3],
      [1.5, 1.18, 0.5, 2.55, 0.3],
      [1.62, 1.18, 0.5, 2.55, 0.3],
      [2.45, 1.16, 0.5, 2.5, 0.36],
      [3.62, 1.02, 0.55, 1.78, 0.38],
      [4.3, 0.84, 0.66, 1.6, 0.38],
      [4.82, 0.56, 0.82, 1.4, 0.28],
      [5.06, 0.32, 0.93, 1.26, 0.16],
      [5.16, 0.1, 1.05, 1.14, 0.045],
    ],
    secs = raw.map(([z, w, a, b, r]): [number, Out] => [z, round(w, a, b, r, n)]),
    /** the outline of the hull at any z */
    hull = (z: number, grow = 0): Out => {
      const i = Math.max(0, Math.min(raw.length - 2, raw.findIndex((r) => r[0] > z) - 1)),
        t = (z - raw[i][0]) / (raw[i + 1][0] - raw[i][0]),
        [w, a, b, r] = [1, 2, 3, 4].map((q) => raw[i][q] + (raw[i + 1][q] - raw[i][q]) * t);
      return round(w + grow, a - grow, b + grow, r + grow, n);
    };
  loft(
    k,
    secs,
    (i, j) => {
      if (i === 2 && j === side) return null;
      if (i === 5 && j > side) return glass;
      if (i === 6 && j >= 1 && j <= n && !o.wreck) return glass;
      return o.wreck && i < 2 ? burnt : p;
    },
    { smooth: true },
  );
  // where sheets meet
  if (k.lod === 0 && !o.wreck) {
    for (const z of [-3.62, -2.75, 1.6, 2.44, 4.28])
      loft(
        k,
        [
          [z, hull(z, 0.003)],
          [z + 0.012, hull(z + 0.012, 0.003)],
        ],
        seam,
        { caps: false },
      );
    for (const s of [-1, 1]) {
      const strip = (z0: number, z1: number, y: number, h = 0.012) =>
        k.box([0.006, h, z1 - z0], [s * 1.181, y, (z0 + z1) / 2], seam, { cut: false });
      strip(1.62, 2.44, 0.86);
      strip(1.62, 2.44, 1.36);
      k.box([0.006, 0.02, 0.16], [s * 1.184, 1.2, 1.76], dark, { cut: false });
      // steps and handles for the crew
      for (const [y, z] of [
        [0.62, 1.98],
        [1.02, 1.7],
      ])
        k.box([0.012, 0.07, 0.2], [s * (1.166 + (y > 1 ? 0.016 : 0)), y, z], black, { cut: false });
      k.rod([s * 1.21, 1.5, 1.58], [s * 1.21, 2.05, 1.58], 0.012, dark, 5);
    }
  }
  const at = (i: number, j: number, s: number): V3 => [secs[i][1][j][0] * s, secs[i][1][j][1], secs[i][0]],
    roofAt = (x: number, t: number): V3 => {
      const a = secs[5][1],
        b = secs[6][1],
        y = (q: Out) => {
          for (let j = q.length - 1; j > side; j--)
            if (Math.abs(x) <= q[j - 1][0])
              return q[j][1] + ((q[j - 1][1] - q[j][1]) * (Math.abs(x) - q[j][0])) / Math.max(1e-4, q[j - 1][0] - q[j][0]);
          return q[side + 1][1];
        };
      return [x, y(a) + (y(b) - y(a)) * t + 0.012, 2.45 + 1.17 * t];
    };
  // the glasshouse: struts over the curved panes, then the flat side windows
  for (const s of [-1, 1]) {
    for (const [q, r] of [
      [5, 0.032],
      [6, 0.03],
    ])
      k.tube(
        secs[q][1].slice(side + 1).map((_, j) => at(q, side + 1 + j, s)),
        r,
        frame,
        6,
      );
    k.rod(at(5, side + 1, s), at(6, side + 1, s), 0.034, frame, 6);
    k.rod(roofAt(s * 0.3, 0), roofAt(s * 0.27, 1), 0.026, frame, 6);
    if (k.lod < 2) {
      const q = (z: number, y: number): V3 => [s * (1.16 - ((z - 2.45) / 1.17) * 0.14), y, z],
        front = [q(2.54, 1.37), q(3.4, 1.37), q(3.4, 1.53), q(2.54, 2.04)],
        door: V3[] = [
          [s * 1.18, 1.42, 1.72],
          [s * 1.166, 1.42, 2.38],
          [s * 1.166, 2.12, 2.38],
          [s * 1.18, 2.12, 1.72],
        ];
      pane(k, s > 0 ? front.reverse() : front, frame);
      pane(k, s > 0 ? door.reverse() : door, frame);
      if (!o.wreck) for (let j = 1; j <= n; j += k.lod ? 1 : n) k.rod(at(6, j, s), at(7, j, s), 0.02, frame, 5);
      k.tube(
        Array.from({ length: n + 1 }, (_, j) => at(6, j + 1, s)),
        0.02,
        frame,
        5,
      );
      // wipers
      if (k.lod === 0) k.rod(roofAt(s * 0.34, 1), [s * 0.62, roofAt(s * 0.62, 0.45)[1] + 0.02, roofAt(0, 0.45)[2]], 0.01, black, 4);
    }
  }
  // cabin
  const quilt = P('cloth', '#5a5c4c', { u: 1.6 }),
    web = P('cloth', '#6a5f47'),
    tube = P('paint', '#8c9087');
  k.box([2.24, 0.06, 3.05], [0, 0.84, -0.02], P('plating', '#8a8d85'), { cut: false });
  k.box([2.1, 0.06, 3.0], [0, 2.3, 0], quilt, { cut: false });
  k.box([2.1, 1.5, 0.05], [0, 1.58, -1.5], quilt, { cut: false });
  k.box([2.1, 1.5, 0.05], [0, 1.58, 1.48], quilt, { cut: false });
  for (const s of [-1, 1]) {
    for (const z of [-1.55, 1.5]) k.box([0.07, 1.42, 0.09], [s * 1.15, 1.56, z], p2, { cut: false });
    k.box([0.06, 0.1, 3.05], [s * 1.16, 2.23, 0], p2, { cut: false });
    k.box([0.06, 0.1, 3.05], [s * 1.16, 0.86, 0], p2, { cut: false });
    // the rail, and the door pushed back on it
    k.box([0.035, 0.05, 4.35], [s * 1.2, 2.24, -0.72], frame, { cut: false });
    k.box([0.045, 1.38, 1.38], [s * 1.215, 1.53, -2.3], p, { cut: false });
    if (k.lod < 2)
      for (const z of [-2.62, -1.98]) {
        const w: V3[] = [
          [s * 1.238, 1.46, z - 0.25],
          [s * 1.238, 1.46, z + 0.25],
          [s * 1.238, 2.02, z + 0.25],
          [s * 1.238, 2.02, z - 0.25],
        ];
        pane(k, s > 0 ? w.reverse() : w, frame, { b: 0.04, lift: 0.012 });
      }
    if (k.lod === 0) {
      k.box([0.012, 0.05, 0.16], [s * 1.243, 1.3, -1.72], dark, { cut: false });
      for (const y of [0.9, 1.36]) k.box([0.008, 0.01, 1.36], [s * 1.24, y, -2.3], seam, { cut: false });
      // benches along the doors: tubes and webbing
      for (const z of [-1.15, -0.38, 0.38, 1.15]) {
        k.rod([s * 0.2, 0.87, z], [s * 0.2, 2.2, z], 0.014, tube, 5);
        k.rod([s * 0.66, 0.87, z], [s * 0.66, 1.2, z], 0.014, tube, 5);
      }
      k.rod([s * 0.66, 1.2, -1.18], [s * 0.66, 1.2, 1.18], 0.016, tube, 6, true);
      for (let i = 0; i < 4; i++) {
        k.box([0.06, 0.02, 0.5], [s * 0.21, 1.98, -1.05 + i * 0.7], web, { cut: false });
        for (const e of [-0.12, 0.12])
          k.box([0.012, 0.7, 0.05], [s * 0.225, 1.62, -1.05 + i * 0.7 + e], P('cloth', '#2f302a'), { cut: false });
      }
      for (const z of [-0.9, 0, 0.9]) k.rod([s * 0.9, 2.27, z - 0.12], [s * 0.9, 2.27, z + 0.12], 0.012, dark, 5, true);
      for (const [x, z] of [
        [0.95, -1.1],
        [0.95, 0],
        [0.95, 1.1],
      ])
        k.lathe(
          [
            [0.05, 0],
            [0.05, 0.012],
            [0.03, 0.014],
            [0.03, 0.002],
            [0, 0.002],
          ],
          [s * x, 0.87, z],
          steel,
          8,
        );
    }
    k.box([0.46, 0.04, 2.36], [s * 0.43, 1.2, 0], web, { cut: false });
    k.box([0.03, 0.62, 2.36], [s * 0.2, 1.56, 0], web, { cut: false });
    // engine, its intake, and the box that hides the exhaust from below
    k.at(s * 0.74, 2.78, -0.5, 0, () => {
      loft(
        k,
        [
          [-1.15, round(0.3, -0.3, 0.27, 0.22, n)],
          [-0.7, round(0.35, -0.34, 0.33, 0.25, n)],
          [1.05, round(0.35, -0.34, 0.33, 0.25, n)],
          [1.5, round(0.27, -0.25, 0.22, 0.2, n)],
        ],
        p2,
        { smooth: true },
      );
      k.lathe(
        [
          [0.2, 0],
          [0.225, 0.035],
          [0.2, 0.07],
          [0.165, 0.03],
          [0.15, -0.16],
        ],
        [0, -0.01, 1.47],
        steel,
        16,
        { rx: 90 },
      );
      k.lathe(
        [
          [0.17, 0],
          [0.09, 0.05],
          [0, 0.12],
        ],
        [0, -0.01, 1.34],
        black,
        12,
        { rx: 90 },
      );
      loft(
        k,
        [
          [-2.5, round(0.24, -0.24, 0.24, 0.1, n)],
          [-2.1, round(0.3, -0.3, 0.3, 0.14, n)],
          [-1.12, round(0.27, -0.27, 0.25, 0.2, n)],
        ],
        o.wreck ? burnt : P('paint', '#33352f'),
        { smooth: true },
      );
      k.box([0.03, 0.34, 0.62], [s * 0.292, 0.0, -1.8], black, { cut: false, ry: s * 3 });
      if (k.lod === 0) {
        for (let i = 0; i < 4; i++)
          k.box([0.02, 0.025, 0.6], [s * 0.31, -0.12 + i * 0.08, -1.8], frame, { cut: false, rz: s * 30, ry: s * 3 });
        for (const z of [-0.72, 0.1, 1.04])
          loft(
            k,
            [
              [z, round(0.353, -0.343, 0.333, 0.253, n)],
              [z + 0.012, round(0.353, -0.343, 0.333, 0.253, n)],
            ],
            seam,
            { caps: false },
          );
        for (const z of [-0.45, 0.4]) k.box([0.02, 0.035, 0.09], [s * 0.35, -0.02, z], dark, { cut: false });
      }
    });
    // main gear: arm, shock strut, wheel
    k.rod([s * 0.98, 0.78, 2.55], [s * 1.3, 0.4, 2.02], 0.075, p2, 8);
    k.rod([s * 1.14, 1.42, 2.06], [s * 1.33, 0.44, 2.0], 0.062, p2, 8);
    k.rod([s * 1.25, 0.86, 2.03], [s * 1.34, 0.4, 2.0], 0.036, steel, 7);
    k.rod([s * 1.24, 0.36, 2.0], [s * 1.5, 0.36, 2.0], 0.05, steel, 7, true);
    if (!o.wreck || s < 0) wheel(k, s * 1.52, 0.36, 2.0, 0.36, 0.24, '#6f7267', { ribbed: true });
    // stabiliser: thick in front, thin behind
    const st = (x: number, u: number): V3[] => [
      [s * x, 1.95 + u * 0.02, -8.95 - (x - 0.1) * 0.12],
      [s * x, 1.95 + u * 0.065, -9.2 - (x - 0.1) * 0.1],
      [s * x, 1.95 + u * 0.012, -9.95 - (x - 0.1) * 0.02],
    ];
    for (const u of [1, -1])
      for (const e of [0, 1]) {
        const a = st(0.1, u),
          b = st(2.15, u),
          q: V3[] = [a[e], b[e], b[e + 1], a[e + 1]];
        k.poly(s * u > 0 ? q : q.reverse(), p, { cut: false });
      }
    k.poly(
      s > 0
        ? [st(2.15, 1)[0], st(2.15, 1)[2], st(2.15, -1)[2], st(2.15, -1)[1], st(2.15, -1)[0]].reverse()
        : [st(2.15, 1)[0], st(2.15, 1)[2], st(2.15, -1)[2], st(2.15, -1)[1], st(2.15, -1)[0]],
      p2,
      { cut: false },
    );
  }
  // gearbox housing on the roof, with its cooling grilles
  loft(
    k,
    [
      [-3.5, round(0.26, 2.2, 2.52, 0.1, n)],
      [-2.3, round(0.44, 2.3, 2.94, 0.18, n)],
      [-1.0, round(0.5, 2.4, 3.12, 0.2, n)],
      [0.6, round(0.5, 2.4, 3.12, 0.22, n)],
      [1.5, round(0.46, 2.4, 2.86, 0.18, n)],
      [2.2, round(0.34, 2.4, 2.58, 0.08, n)],
    ],
    p,
    { smooth: true },
  );
  if (k.lod === 0) {
    for (const z of [-1.7, 0.95])
      loft(
        k,
        [
          [z, round(0.503, 2.4, z < 0 ? 3.045 : 3.02, 0.2, n)],
          [z + 0.012, round(0.503, 2.4, z < 0 ? 3.045 : 3.02, 0.2, n)],
        ],
        seam,
        { caps: false },
      );
    for (const s of [-1, 1])
      for (let i = 0; i < 6; i++) k.box([0.03, 0.022, 0.5], [s * 0.42, 2.56 + i * 0.045, -2.35], black, { cut: false, ry: s * 7 });
    // probes, aerials, wire cutters
    for (const s of [-1, 1]) {
      k.rod([s * 0.46, 2.52, 2.2], [s * 0.46, 2.68, 2.34], 0.014, p2, 5);
      k.rod([s * 0.46, 2.68, 2.32], [s * 0.46, 2.68, 2.66], 0.012, steel, 6, true);
    }
    k.poly(
      [
        [0.008, 2.54, 1.95],
        [0.008, 2.54, 2.4],
        [0.008, 2.88, 2.52],
        [0.008, 2.86, 2.36],
      ],
      p2,
      { cut: false },
    );
    k.poly(
      [
        [-0.008, 2.86, 2.36],
        [-0.008, 2.88, 2.52],
        [-0.008, 2.54, 2.4],
        [-0.008, 2.54, 1.95],
      ],
      p2,
      { cut: false },
    );
    k.box([0.016, 0.3, 0.12], [0, 0.42, 3.3], p2, { cut: false, rx: 28 });
    for (const [z, h] of [
      [-5.2, 0.24],
      [-6.4, 0.2],
    ])
      k.box([0.016, h, 0.14], [0, 2.2 + h / 2, z], p2, { cut: false, rx: -18 });
    k.box([0.016, 0.22, 0.16], [0.2, 0.42, -0.6], p2, { cut: false, rx: 18 });
    k.lathe(
      [
        [0.17, 0],
        [0.17, 0.02],
        [0.12, 0.055],
        [0, 0.065],
      ],
      [0, 2.24, -4.7],
      P('paint', '#b7b6a8'),
      14,
    );
  }
  // sensor ball under the nose, landing and search lights
  if (k.lod < 2 && !o.wreck) {
    k.lathe(
      [
        [0.1, 0],
        [0.13, -0.05],
        [0.13, -0.1],
      ],
      [0, 0.76, 4.42],
      p2,
      12,
    );
    k.lathe(
      [
        [0, -0.19],
        [0.1, -0.165],
        [0.165, -0.095],
        [0.19, 0],
        [0.165, 0.095],
        [0.1, 0.15],
      ],
      [0, 0.55, 4.42],
      dark,
      16,
    );
    k.at(0, 0.55, 4.42, 0, () => {
      k.lathe(
        [
          [0.066, 0],
          [0.066, 0.03],
          [0.05, 0.03],
          [0.05, 0.022],
          [0, 0.022],
        ],
        [0.062, 0.02, 0.166],
        P('glass', '#30202a'),
        12,
        { rx: 90, ry: 12 },
      );
      k.lathe(
        [
          [0.045, 0],
          [0.045, 0.03],
          [0.034, 0.03],
          [0.034, 0.022],
          [0, 0.022],
        ],
        [-0.075, -0.03, 0.162],
        glass,
        10,
        { rx: 90, ry: -14 },
      );
    });
    k.lathe(
      [
        [0.11, 0],
        [0.11, 0.05],
        [0.09, 0.07],
        [0, 0.075],
      ],
      [-0.34, 0.6, 3.5],
      P('glass', '#dfe6e0', { g: 0.3 }),
      12,
      { rx: 140 },
    );
    k.lathe(
      [
        [0.11, 0],
        [0.11, 0.05],
        [0.09, 0.07],
        [0, 0.075],
      ],
      [0.34, 0.6, 3.5],
      P('glass', '#dfe6e0', { g: 0.3 }),
      12,
      { rx: 140 },
    );
  }
  // tail
  const boom: [number, Out][] = [
    [-9.55, round(0.15, 1.86, 2.2, 0.14, n)],
    [-6.6, round(0.28, 1.56, 2.26, 0.25, n)],
    [-4.28, round(0.43, 1.19, 2.31, 0.38, n)],
  ];
  loft(k, boom, o.wreck ? burnt : p, { smooth: true, caps: true });
  if (k.lod === 0)
    for (const z of [-5.05, -6.62, -8.2]) {
      const t = z > -6.6 ? (z + 6.6) / 2.32 : (z + 9.55) / 2.95,
        [a, b] = z > -6.6 ? [boom[1][1], boom[2][1]] : [boom[0][1], boom[1][1]],
        ring = a.map(([x, y], i): [number, number] => [
          (x + (b[i][0] - x) * t) * 1.012,
          y + (b[i][1] - y) * t + (i > n + 1 ? 0.004 : -0.004),
        ]);
      loft(
        k,
        [
          [z, ring],
          [z + 0.014, ring],
        ],
        seam,
        { caps: false },
      );
    }
  loft(
    k,
    [
      [
        -10.95,
        [
          [0, 3.62],
          [0.045, 3.64],
          [0.05, 3.95],
          [0, 3.98],
        ],
      ],
      [
        -10.62,
        [
          [0, 2.9],
          [0.1, 2.95],
          [0.06, 3.97],
          [0, 4.0],
        ],
      ],
      [
        -9.95,
        [
          [0, 1.85],
          [0.12, 1.92],
          [0.07, 3.3],
          [0, 3.34],
        ],
      ],
      [
        -9.3,
        [
          [0, 1.84],
          [0.1, 1.9],
          [0.06, 2.22],
          [0, 2.24],
        ],
      ],
    ],
    p,
  );
  k.rod([0, 1.9, -8.7], [0, 0.6, -9.1], 0.055, p2, 8);
  k.rod([0, 1.0, -8.98], [0, 0.34, -9.18], 0.032, steel, 7);
  if (!o.wreck) wheel(k, 0.02, 0.26, -9.2, 0.26, 0.15, '#6f7267', { ribbed: true });
  k.at(-0.14, 3.62, -10.5, 0, () => {
    k.lathe(
      [
        [0.13, 0],
        [0.13, 0.12],
        [0.08, 0.18],
        [0.075, 0.34],
        [0, 0.36],
      ],
      [0, 0, 0],
      p2,
      14,
      { rz: 90 },
    );
    for (let i = 0; i < 4; i++)
      if (!o.wreck || i % 2)
        k.at(
          0,
          0,
          0,
          0,
          () => {
            k.box([0.05, 0.36, 0.08], [-0.28, 0.24, 0], steel, { cut: false });
            k.box([0.022, 1.24, 0.24], [-0.28, 1.02, 0], dark, { cut: false, ry: 7 });
          },
          i * 90 + 22,
        );
  });
  // lights and stencils
  if (k.lod < 2) {
    k.lathe(
      [
        [0.05, 0],
        [0.05, 0.03],
        [0.03, 0.06],
        [0, 0.065],
      ],
      [0, 3.99, -10.62],
      P('flat', '#ff4a30', { g: 1 }),
      8,
    );
    k.box([0.05, 0.05, 0.09], [1.19, 0.78, 1.55], P('flat', '#ff3a28', { g: 0.9 }), { cut: false });
    k.box([0.05, 0.05, 0.09], [-1.19, 0.78, 1.55], P('flat', '#35e07a', { g: 0.9 }), { cut: false });
    for (const s of [-1, 1]) {
      const [x, y] = [0.305, 1.93];
      k.at(s * x, y, -6.2, s * 90, () => text(k, '4107', 0.24, stencil, 'sans', undefined, { round: 0.15 }));
      if (k.lod) continue;
      k.at(s * 0.235, 2.06, -7.9, s * 90, () => text(k, 'DANGER', 0.1, P('flat', '#a8432f'), 'sans', undefined, { round: 0.15 }));
      k.at(s * 1.17, 1.02, 2.95, s * 90, () => text(k, 'RESCUE', 0.055, P('flat', '#b9a45c'), 'sans', undefined, { round: 0.2 }));
      k.at(s * 1.242, 1.16, -2.3, s * 90, () => text(k, 'KEEP CLEAR OF DOOR', 0.04, P('flat', '#b9b8a6'), 'sans'));
      // strips that glow faintly for the aircraft behind
      for (const [bx, by, bz, l] of [
        [1.17, 1.12, 2.95, 0.25],
        [0.36, 2.02, -5.35, 0.35],
      ])
        k.at(s * bx, by, bz, s * 90, () =>
          onto(
            k,
            [
              [-l, -0.022, l, -0.022, l, 0.022],
              [-l, -0.022, l, 0.022, -l, 0.022],
            ],
            P('flat', '#9db07a', { g: 0.22 }),
            0.15,
          ),
        );
    }
  }
  k.cbox([2.3, 0.4, 4.6], [0, 0.66, 0.6]);
  k.cbox([2.3, 0.7, 5.4], [0, 2.65, 0.0]);
  k.cbox([2.2, 1.6, 2.6], [0, 1.5, 3.0]);
  k.cbox([2.2, 1.6, 0.4], [0, 1.6, -1.6]);
  k.cbox([1.6, 1.6, 2.2], [0, 1.75, -2.8]);
  k.cbox([0.6, 0.9, 6.4], [0, 1.85, -6.8]);
  k.cbox([0.2, 2.0, 1.6], [0, 3.0, -10.1]);
}
function rotorAt(k: Kit, x: number, y: number, z: number, droop: number, turn = 20, broken = false, mast = false) {
  const blade = P('paint', '#2a2c28'),
    tip = P('paint', '#8f7a3a');
  if (mast) {
    k.lathe(
      [
        [0.34, 3.06],
        [0.24, 3.16],
        [0.13, 3.22],
        [0.105, y - 0.12],
      ],
      [x, 0, z],
      steel,
      16,
    );
    if (k.lod === 0)
      k.lathe(
        [
          [0.12, 0],
          [0.33, 0.02],
          [0.35, 0.06],
          [0.33, 0.1],
          [0.12, 0.12],
        ],
        [x, 3.3, z],
        dark,
        18,
      );
  }
  k.at(x, y, z, turn, () => {
    k.lathe(
      [
        [0.2, -0.14],
        [0.3, -0.09],
        [0.33, 0],
        [0.3, 0.07],
        [0.17, 0.1],
      ],
      [0, 0, 0],
      steel,
      16,
    );
    k.lathe(
      [
        [0.3, 0.13],
        [0.31, 0.16],
        [0.24, 0.21],
        [0, 0.24],
      ],
      [0, 0, 0],
      dark,
      18,
    );
    for (let i = 0; i < 4; i++)
      k.at(0, 0, 0, i * 90, () => {
        // arm, cuff, damper, and the rod that sets the pitch
        k.box([0.17, 0.12, 0.42], [0, 0, 0.42], dark, { cut: false });
        k.box([0.13, 0.085, 0.55], [0, 0, 0.86], steel, { cut: false });
        if (k.lod === 0) {
          k.rod([0.13, 0.02, 0.26], [0.17, 0.02, 0.78], 0.032, dark, 7);
          if (mast) k.rod([-0.16, y - 3.36 > 0 ? 3.4 - y : -0.2, 0.3], [-0.16, -0.03, 0.62], 0.016, steel, 5);
          for (const q of [0.7, 1.02]) k.box([0.15, 0.1, 0.05], [0, 0, q], dark, { cut: false });
        }
        const seg = k.lod ? 3 : 6,
          L = broken ? [4.2, 2.6, 7.05, 1.4][i] : 7.05,
          f = (t: number): V3 => [
            t > 0.93 && !broken ? -(t - 0.93) * 2.6 : 0,
            -droop * t * t * (broken && i === 2 ? 2.4 : 1),
            1.05 + t * L,
          ],
          cuts = Array.from({ length: seg + 1 }, (_, q) => (q / seg) * 0.93).concat(1);
        for (let q = 0; q < cuts.length - 1; q++) {
          const a = f(cuts[q]),
            b = f(cuts[q + 1]),
            w = 0.265,
            e = q === cuts.length - 2 ? 0.2 : w,
            pt = q === cuts.length - 2 && !broken ? tip : blade,
            // a wing's profile: blunt in front, sharp behind
            prof = (o: V3, c: number): V3[] => [
              [o[0] + c, o[1], o[2]],
              [o[0] + c * 0.5, o[1] + 0.03, o[2]],
              [o[0] - c, o[1], o[2]],
              [o[0] + c * 0.5, o[1] - 0.018, o[2]],
            ],
            A = prof(a, w),
            B = prof(b, e);
          for (let s = 0; s < 4; s++) k.poly([A[s], B[s], B[(s + 1) % 4], A[(s + 1) % 4]].reverse(), pt, { cut: false });
        }
      });
  });
}
export const heli: Plan = (k) => heliBody(k, HELI),
  heli_parked: Plan = (k) => {
    k.dirty(0.7);
    heliBody(k, HELI);
    rotorAt(k, 0, 3.66, -0.1, 0.62, 16, false, true); // in the menus no blade ends behind a head
    // blades tied down, chocks, covers on the intakes
    for (const s of [-1, 1])
      for (const e of [-1, 1]) k.box([0.2, 0.13, 0.12], [s * 1.52, 0.06, 2.0 + e * 0.36], P('paint', '#a3782f'), { cut: false });
  },
  rotor: Plan = (k) => rotorAt(k, 0, 0, 0, 0, 0),
  heliwreck: Plan = (k) => {
    k.at(
      0,
      -0.35,
      0,
      0,
      () => {
        heliBody(k, HELI, { wreck: true });
        rotorAt(k, 0, 3.6, -0.1, 0.9, 62, true);
      },
      4,
      9,
    );
    // what was torn off
    k.at(3.6, 0.12, -5.2, 70, () => k.box([0.54, 0.05, 5.2], [0, 0.05, 0], P('paint', '#2d2f2b'), { cut: false, rx: 2 }));
    k.at(-3.1, 0.2, 1.4, 20, () => k.box([0.06, 1.36, 1.35], [0, 0.1, 0], P('paint', HELI), { cut: false, rz: 82 }));
    for (let i = 0; i < 14; i++)
      if (k.lod < 2)
        k.box(
          [0.2 + k.rnd() * 0.6, 0.02, 0.15 + k.rnd() * 0.4],
          [k.rnd() * 8 - 4, 0.06, k.rnd() * 9 - 6],
          P('paint', k.pick([HELI, '#3a3b35', '#2b2b29'])),
          { cut: false, ry: k.rnd() * 360, rz: k.rnd() * 20 - 10 },
        );
    k.spot(0.1, 0.92, 0, 90);
  };

/** Four-engined transport with its ramp down. */
export const airlifter: Plan = (k) => {
  const c = '#7c8583',
    p = P('paint', c, { u: 1.4 }),
    p2 = P('paint', shadeOf(c, 0.8)),
    n = k.lod === 0 ? 4 : 2,
    S = (z: number, w: number, y0: number, y1: number, r: number): [number, Out] => [z, round(w, y0, y1, r, n)],
    top = 2 * n + 2;
  loft(
    k,
    [
      S(-15.6, 0.5, 4.4, 5.4, 0.45),
      S(-12, 1.15, 3.5, 5.55, 0.9),
      S(-8.4, 1.95, 2.55, 5.55, 1.3),
      S(-7.2, 2.1, 1.15, 5.55, 1.45),
      S(7.6, 2.12, 1.05, 5.55, 1.5),
      S(9.6, 1.95, 1.05, 5.3, 1.4),
      S(10.9, 1.65, 1.2, 4.3, 1.2),
      S(12.2, 1.2, 1.5, 3.6, 0.95),
      S(13.1, 0.55, 1.95, 3.05, 0.5),
    ],
    (i, j) => (i === 5 && j >= n + 2 ? glass : i === 2 && j < n ? null : p),
    { smooth: true },
  );
  void top;
  // hold
  const inn = P('paint', '#7d8279');
  const deck = P('paint', '#7b807b', { u: 1.3 }),
    grip = P('paint', '#3c3f3c');
  k.box([3.1, 0.12, 16.2], [0, 1.3, -0.1], deck, { fix: true });
  // rails for pallets, with rings to tie them down
  if (k.lod < 2)
    for (const x of [-1.05, -0.35, 0.35, 1.05]) k.box([0.09, 0.03, 15.6], [x, 1.37, -0.3], P('paint', '#a3a7a1'), { cut: false });
  for (const s of [-1, 1]) {
    k.box([0.06, 2.7, 15.4], [s * 1.62, 2.7, -0.1], inn, { fix: true });
    if (k.lod < 2)
      for (let i = 0; i < 13; i++) k.box([0.1, 2.7, 0.08], [s * 1.57, 2.7, -7 + i * 1.15], P('paint', '#63685f'), { cut: false });
    k.box([0.45, 0.05, 11], [s * 1.3, 1.82, 0.4], P('cloth', '#8a4a34'), { cut: false });
    k.cbox([0.5, 4.6, 15.6], [s * 1.9, 3.3, 0]);
  }
  k.box([3.2, 0.06, 15.4], [0, 4.05, -0.1], inn, { fix: true });
  k.box([3.2, 2.8, 0.08], [0, 2.7, 7.5], inn, { fix: true });
  k.cbox([3.2, 0.2, 16.2], [0, 1.26, -0.1]);
  k.cbox([4, 1.5, 16], [0, 4.8, 0]);
  k.cbox([3.6, 3.4, 5.4], [0, 2.7, 10.2]);
  // ramp
  k.at(
    0,
    0.72,
    -10.05,
    0,
    () => {
      k.box([2.9, 0.12, 4.0], [0, 0, 0], deck, { fix: true });
      if (k.lod > 1) return;
      for (const x of [-1.05, -0.35, 0.35, 1.05]) k.box([0.09, 0.03, 3.8], [x, 0.07, 0], P('paint', '#a3a7a1'), { cut: false });
      // strips that boots hold on to, and the edge one is not to step over
      for (let i = 0; i < 9; i++) k.box([2.7, 0.012, 0.13], [0, 0.064, -1.75 + i * 0.42], grip, { cut: false });
      k.box([2.9, 0.014, 0.12], [0, 0.066, -1.93], P('paint', '#b8983c'), { cut: false });
    },
    -17,
  );
  k.cpoly([
    [-1.45, 1.36, -8.1],
    [1.45, 1.36, -8.1],
    [1.45, 0.02, -12],
    [-1.45, 0.02, -12],
  ]);
  for (const s of [-1, 1]) if (k.lod < 2) k.rod([s * 1.35, 3.3, -8.4], [s * 1.35, 0.8, -10.4], 0.04, steel, 6);
  k.cbox([2.6, 2.6, 6], [0, 4.6, -11.5]);
  for (let i = 0; i < 4; i++) {
    if (k.lod === 0) k.box([0.1, 0.05, 1.1], [0, 4.0, -5 + i * 3.6], P('flat', '#f3c9b0', { g: 0.75 }), { cut: false });
    k.lamp(0, 3.4, -4 + i * 3.4, 3.6);
  }
  // wing: root on top of the hull
  const wing = (s: number) => {
    const at = (t: number): { x: number; y: number; z: number; w: number; h: number } => ({
      x: s * (0.6 + t * 19.4),
      y: 5.62 + t * 0.55,
      z: 2.4 - t * 0.5,
      w: 4.9 - t * 2.6,
      h: 0.66 - t * 0.42,
    });
    for (let i = 0; i < 4; i++) {
      const a = at(i / 4),
        b = at((i + 1) / 4),
        pr = (q: typeof a): V3[] => [
          [q.x, q.y, q.z + q.w * 0.42],
          [q.x, q.y + q.h * 0.6, q.z + q.w * 0.22],
          [q.x, q.y + q.h * 0.5, q.z - q.w * 0.15],
          [q.x, q.y + 0.05, q.z - q.w * 0.58],
          [q.x, q.y - q.h * 0.25, q.z - q.w * 0.1],
          [q.x, q.y - q.h * 0.32, q.z + q.w * 0.22],
        ],
        A = pr(a),
        B = pr(b);
      for (let e = 0; e < 6; e++) {
        const q = [A[e], A[(e + 1) % 6], B[(e + 1) % 6], B[e]];
        k.poly(s > 0 ? q.reverse() : q, e === 2 ? p2 : p, { cut: false });
      }
      if (i === 3) k.poly(s > 0 ? [...B] : [...B].reverse(), p, { cut: false });
    }
  };
  wing(1);
  wing(-1);
  k.cbox([38, 0.6, 4], [0, 5.8, 2.2]);
  for (const s of [-1, 1])
    for (const x of [5.2, 10.4])
      k.at(s * x, 5.5 + x * 0.027, 4.6, 0, () => {
        loft(
          k,
          [
            [-2.2, round(0.2, -0.3, 0.2, 0.2, n)],
            [-0.6, round(0.48, -0.75, 0.32, 0.36, n)],
            [1.0, round(0.5, -0.78, 0.34, 0.38, n)],
            [1.7, round(0.34, -0.42, 0.28, 0.32, n)],
          ],
          p2,
          { smooth: true },
        );
        k.lathe(
          [
            [0.32, 0],
            [0.26, 0.3],
            [0.1, 0.55],
            [0, 0.6],
          ],
          [0, -0.05, 1.68],
          dark,
          12,
          { rx: 90 },
        );
        for (let i = 0; i < 4; i++)
          k.at(0, -0.05, 1.85, 0, () =>
            k.at(
              0,
              0,
              0,
              0,
              () => k.box([0.28, 1.95, 0.05], [0, 1.1, 0], P('paint', '#2d2f2b'), { cut: false, ry: 24 }),
              0,
              i * 90 + x * 7 + s * 20,
            ),
          );
      });
  // tail
  loft(
    k,
    [
      [
        -16.6,
        [
          [0, 9.6],
          [0.06, 9.6],
          [0.07, 11.3],
          [0, 11.35],
        ],
      ],
      [
        -14.6,
        [
          [0, 5.0],
          [0.24, 5.2],
          [0.12, 11.2],
          [0, 11.35],
        ],
      ],
      [
        -10.6,
        [
          [0, 5.2],
          [0.12, 5.3],
          [0.08, 5.9],
          [0, 5.95],
        ],
      ],
    ],
    p,
  );
  for (const s of [-1, 1]) {
    const q: V3[] = [
      [s * 0.3, 5.3, -13.0],
      [s * 7.6, 5.45, -14.1],
      [s * 7.6, 5.45, -15.7],
      [s * 0.3, 5.3, -16.1],
    ];
    for (const u of [1, -1]) {
      const e = q.map(([x, y, z]): V3 => [x, y + u * 0.09, z]);
      k.poly(u * s > 0 ? e.reverse() : e, p, { cut: false, nor: [0, u, 0] });
      if (u * s > 0) e.reverse();
    }
    // sponsons and wheels
    k.at(s * 2.15, 1.35, -0.6, 0, () =>
      loft(
        k,
        [
          [-3.6, round(0.25, -0.35, 0.6, 0.2, n)],
          [-2.2, round(0.62, -0.72, 0.8, 0.4, n)],
          [2.2, round(0.62, -0.72, 0.8, 0.4, n)],
          [3.7, round(0.25, -0.3, 0.6, 0.2, n)],
        ],
        p,
        { smooth: true },
      ),
    );
    k.cbox([1.3, 1.5, 6], [s * 2.15, 1.3, -0.6]);
    for (const z of [0.4, -1.5]) wheel(k, s * 2.1, 0.6, z, 0.6, 0.46, '#9a9e97', { ribbed: true });
    wheel(k, s * 0.26, 0.45, 10.2, 0.45, 0.24, '#9a9e97', { ribbed: true });
  }
  k.rod([0, 0.5, 10.2], [0, 1.4, 10.2], 0.1, steel, 8);
  if (k.lod === 0)
    for (const s of [-1, 1]) k.at(s * 2.14, 3.6, 4.6, s * 90, () => text(k, 'MERIDIAN AIR FREIGHT', 0.5, P('flat', '#2c3130'), 'sans'));
  for (const s of [-1, 1])
    for (let i = 0; i < 6; i++)
      if (k.lod < 2)
        k.lathe(
          [
            [0.17, 0],
            [0, 0.01],
          ],
          [s * 2.13, 3.65, -5 + i * 2.1],
          glass,
          12,
          { rx: 90, ry: s * 90 },
        );
  ammoCrate(k, 0.5, 1.37, 5.5, 88);
  ammoCrate(k, -0.6, 1.37, 5.4, 92);
  ammoCrate(k, 0.5, 1.37, 3.9, 90);
  k.spot(-0.7, 1.38, 3.2, 180);
  k.spot(0.7, 1.38, -1.5, 180);
};
/** Unmanned reconnaissance aircraft, propeller at the back. */
export const uav: Plan = (k) => {
  k.body('uav', dress('#a9afae'));
  k.cbox([0.9, 1.1, 8], [0, 1.4, 0]);
  k.cbox([15.8, 0.2, 1.2], [0, 1.7, 0.1]);
};

// ------------------------------------------------------------------ guns
function gunBody(k: Kit, c: string) {
  k.dirty(1.2);
  k.body('howitzer', dress(c));
  k.at(
    0,
    1.45,
    -0.16,
    0,
    () => {
      k.cbox([0.44, 0.6, 3.6], [0, 0.05, 0.4]);
      k.cbox([0.32, 0.32, 3.6], [0, 0.06, 3.8]);
    },
    -24,
  );
  k.cbox([2.5, 1.1, 1.2], [0, 0.55, 0]);
  k.cbox([1.9, 1.0, 0.16], [0, 1.4, 0.4]);
  for (const s of [-1, 1]) k.at(s * 0.4, 0.62, -0.42, 180 - s * 15.5, () => k.cbox([0.24, 0.6, 4.4], [0, -0.3, 2.2]));
}
export const howitzer: Plan = (k) => gunBody(k, OD),
  howitzer_grey: Plan = (k) => gunBody(k, GREY);
const CAN = P('paint', '#565a41');
export const mortar: Plan = (k) => {
  k.body('mortar', dress(OD, { can: CAN, yellow: P('flat', '#b08f34'), canvas: P('cloth', '#6b6a52') }));
  k.cbox([0.7, 1.1, 1.1], [0, 0.55, 0.1]);
};
/** Air defence: four tubes on a trailer. */
export const sam: Plan = (k) => {
  k.dirty(1.4);
  k.body('sam', dress(GREY, { cover: P('paint', '#8f8872') }));
  k.cbox([2.3, 1.05, 5.3], [0, 0.52, 0]);
  k.cbox([1.7, 1.0, 0.9], [0, 1.5, 2.02]);
  k.at(0, 1.58, -1.22, 0, () => k.cbox([1.8, 1.75, 4.2], [0, 0.88, 1.2]), -38);
  for (const s of [-1, 1]) for (const z of [-2.32, 2.32]) k.cbox([0.3, 1.3, 0.3], [s * 1.92, 0.65, z]);
};
export const mg: Plan = (k) => {
  k.body('mg', dress(OD, { can: CAN }));
  k.cbox([0.5, 0.95, 0.5], [0, 0.47, 0]);
};

// ------------------------------------------------------------------ rails
const RAIL: Record<string, Paint> = {
    ...dress('#6b6f6a'),
    frame: P('paint', '#33322f'),
    rust: P('rust', '#8b7568'),
    steelwork: P('paint', '#59402f'),
    siding: P('planks', '#8a5f4e', { u: 0.8 }),
    roof: P('paint', '#6f716c'),
    tank: P('paint', '#8d918d', { u: 1.4 }),
    red: P('paint', '#7e2f26'),
    yellow: P('paint', '#b39440'),
    planks: P('planks', '#8a7a66'),
  },
  L = 10.6;
export const boxcar: Plan = (k) => {
    const c = P('planks', '#8a5f4e', { u: 0.8 }),
      inside = P('planks', '#a18c74'),
      X = 1.38;
    k.dirty(1.5, '#6b5b4c');
    k.body('boxcar', RAIL);
    k.cbox([2.6, 0.9, L], [0, 1.0, 0]);
    k.box([2.74, 0.1, L - 0.04], [0, 1.47, 0], P('planks', '#7d6a56'), { fix: true, col: true });
    for (const s of [-1, 1]) {
      for (const [a, b] of [
        [-L / 2, -1.3],
        [1.3, L / 2],
      ])
        k.wall(s > 0 ? [X, b] : [-X, a], s > 0 ? [X, a] : [-X, b], 1.5, 3.95, 0.08, c, inside);
      k.cbox([0.08, 2.3, 2.62], [s * (X + 0.13), 2.72, s * 1.42]);
    }
    k.wall([-X, L / 2], [X, L / 2], 1.5, 3.95, 0.08, c, inside);
    k.wall([X, -L / 2], [-X, -L / 2], 1.5, 3.95, 0.08, c, inside);
    const eaves: Out = [
      [1.46, 3.92],
      [1.2, 4.18],
      [0.6, 4.32],
      [0, 4.36],
    ];
    for (const s of [1, -1])
      for (let i = 0; i < 3; i++) {
        const [a, b] = [eaves[i], eaves[i + 1]],
          q: V3[] = [
            [a[0] * s, a[1], -L / 2],
            [a[0] * s, a[1], L / 2],
            [b[0] * s, b[1], L / 2],
            [b[0] * s, b[1], -L / 2],
          ];
        k.poly(s > 0 ? q : [...q].reverse(), P('planks', '#8d7b67'), { cut: false });
        k.cpoly(s > 0 ? [...q].reverse() : q);
      }
    for (const e of [-1, 1]) {
      const up = [
        ...eaves,
        ...eaves
          .slice(0, 3)
          .reverse()
          .map(([x, y]): [number, number] => [-x, y]),
      ].map(([x, y]): V3 => [x, y, e * (L / 2)]);
      k.poly(e > 0 ? up : [...up].reverse(), c, { cut: false });
    }
    ammoCrate(k, 0.6, 1.53, 3.6, 4);
    packingCase(k, -0.6, 1.53, 3.8, 20, { w: 0.7, h: 0.5, d: 0.5, col: false });
    k.spot(0.1, 1.54, -3.6, 0);
    k.lamp(0, 3.3, 0, 4);
  },
  tanker: Plan = (k) => {
    k.dirty(1.5, '#6b5b4c');
    k.body('tanker', RAIL);
    k.cbox([2.6, 0.9, L], [0, 1.0, 0]);
    k.cbox([2.3, 2.5, L - 1.2], [0, 2.75, 0]);
    if (k.lod === 0)
      for (const s of [-1, 1]) {
        const ink = P('flat', '#2c2d2b');
        k.at(s * 1.205, 3.0, s * 3.0, s * 90, () => text(k, 'DIESEL', 0.3, ink, 'sans'), -5);
        // the orange plate every fuel wagon carries
        k.at(s * 1.21, 2.62, -s * 2.3, s * 90, () => {
          k.box([0.42, 0.32, 0.012], [0, 0, 0], ink, { cut: false });
          k.box([0.39, 0.29, 0.014], [0, 0, 0.002], P('flat', '#c06a24'), { cut: false });
          k.box([0.4, 0.012, 0.016], [0, 0, 0.002], ink, { cut: false });
          k.at(0, 0.035, 0.0105, 0, () => text(k, '30', 0.085, ink, 'sans'));
          k.at(0, -0.115, 0.0105, 0, () => text(k, '1202', 0.085, ink, 'sans'));
        });
      }
  },
  flatcar: Plan = (k) => {
    k.dirty(1.5, '#6b5b4c');
    k.body('flatcar', RAIL);
    k.cbox([2.6, 0.9, L], [0, 1.0, 0]);
    k.cbox([2.74, 0.12, L], [0, 1.45, 0]);
  };
/** Colour light signal. */
export const signal: Plan = (k) => {
  k.box([0.6, 0.4, 0.6], [0, 0.05, 0], P('concrete', '#b9b4a8'), { cut: false });
  k.rod([0, 0, 0], [0, 4.4, 0], 0.07, P('paint', '#c9c6bc'), 8);
  k.box([0.5, 1.5, 0.12], [0, 4.6, 0.08], black, { cut: false });
  [
    ['#ff3a24', 1],
    ['#5a4a20', 0],
    ['#1e3a24', 0],
  ].forEach(([c, g], i) => {
    k.lathe(
      [
        [0.12, 0],
        [0.12, 0.02],
        [0, 0.03],
      ],
      [0, 5.05 - i * 0.42, 0.14],
      P('flat', c as string, { g: g as number }),
      12,
      { rx: 90 },
    );
    k.lathe(
      [
        [0.14, 0],
        [0.14, 0.18],
      ],
      [0, 5.05 - i * 0.42, 0.14],
      black,
      12,
      { rx: 90, arc: [-20 + 90, 200 + 90] },
    );
  });
  k.cbox([0.2, 4.6, 0.2], [0, 2.3, 0]);
};
/** Freight platform, 8 m of it. */
export const platform: Plan = (k) => {
  k.box([8, 1.5, 4.2], [0, 0.42, 0], P('blocks', '#b9b3a4'), { fix: true, col: true });
  k.box([8.02, 0.16, 4.4], [0, 1.2, 0], P('slab', '#c4c0b5'), { fix: true, col: true });
  k.box([8.02, 0.012, 0.14], [0, 1.285, 1.9], P('flat', '#c9a43a'), { cut: false });
};
/** Diesel shunter. */
export const shunter: Plan = (k) => {
  k.dirty(1.5, '#6b5b4c');
  k.body('shunter', { ...RAIL, body: P('paint', '#6f3a30'), body2: P('paint', '#4a4945'), yellow: P('paint', '#c0a04a') });
  k.cbox([2.7, 1.1, 9.2], [0, 1.0, 0]);
  k.cbox([1.9, 1.7, 8.6], [0, 2.35, 0]);
  k.cbox([2.6, 2.7, 2.2], [0, 2.8, -1.66]);
  for (const s of [-1, 1]) k.at(s * 1.283, 2.02, -1.12, s * 90, () => text(k, '08 413', 0.22, P('flat', '#d9d6cc'), 'sans'));
};
/** Buffer stop at the end of a line. */
export const buffer: Plan = (k) => {
  for (const s of [-1, 1]) {
    k.box([0.18, 1.3, 0.18], [0, 0.7, s * 0.75], P('paint', '#a62a22'), { cut: false });
    beam(k, [0, 1.15, s * 0.75], [1.4, 0.2, s * 0.75], 0.12, 0.14, P('paint', '#a62a22'));
  }
  k.box([0.22, 0.34, 2.4], [-0.1, 1.15, 0], P('planks', '#8a7763'), { cut: false });
  for (const s of [-1, 1])
    k.lathe(
      [
        [0.18, 0],
        [0.18, 0.06],
        [0, 0.08],
      ],
      [-0.2, 1.15, s * 0.88],
      dark,
      12,
      { rz: 90 },
    );
  k.cbox([1.6, 1.4, 2.2], [0.5, 0.7, 0]);
};
