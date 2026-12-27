/** Pemberley, Camelot, the Château d'If and the ruin of Carfax Abbey. */
import { arch, type Hole, type Kit, P, type Paint, type Plan, type V3 } from './kit.ts';
import { beam, deck, door, hip, IRON, quoins, rail, stairs, wallLamp, WHITE, type WinStyle } from './parts.ts';
import { band, bed, chair, cornice, CROWN, hearth, LIME, pendant, rug, shelf, shell, STRING, table } from './shell.ts';

const DEG = Math.PI / 180;
// ------------------------------------------------------------------ classical parts
/** Round column with foot and head. */
export function column(k: Kit, x: number, z: number, y: number, h: number, r: number, p: Paint, seg = 18) {
  if (k.lod < 2) {
    k.box([r * 2.7, r * 0.6, r * 2.7], [x, y + r * 0.3, z], p, { cut: false });
    k.lathe([[r * 1.28, r * 0.6], [r * 1.32, r * 0.8], [r * 1.1, r], [r, r * 1.2], [r * 0.99, h * 0.35], [r * 0.86, h - r * 1.2], [r * 0.9, h - r * 1.15], [r * 0.95, h - r * 0.9], [r * 1.25, h - r * 0.6]], [x, y, z], p, seg, { cut: true });
    k.box([r * 2.7, r * 0.6, r * 2.7], [x, y + h - r * 0.3, z], p, { cut: false });
  } else k.lathe([[r, 0], [r * 0.88, h]], [x, y, z], p, 8);
  if (k.solid) k.ccyl(r, h, [x, y + h / 2, z], 8);
}
/** Stone balusters between two points. */
export function balustrade(k: Kit, a: V3, b: V3, p: Paint, h = 0.95) {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]),
    ry = (Math.atan2(-(b[2] - a[2]), b[0] - a[0]) * 180) / Math.PI;
  k.at(...a, ry, () => {
    k.cbox([L, h, 0.3], [L / 2, h / 2, 0]);
    k.box([L, 0.14, 0.3], [L / 2, 0.07, 0], p, { cut: false });
    k.box([L, 0.13, 0.34], [L / 2, h - 0.06, 0], p, { cut: false });
    for (const x of L > 3 ? [0.17, L - 0.17] : [0.17]) k.box([0.36, h + 0.08, 0.36], [x, h / 2 + 0.04, 0], p, { cut: false });
    if (k.lod === 2) return k.box([L, h - 0.3, 0.05], [L / 2, h / 2, 0], p);
    const n = Math.round(L / (k.lod ? 0.6 : 0.3));
    for (let i = 1; i < n; i++) k.lathe(k.lod ? [[0.06, 0.14], [0.06, h - 0.12]] : [[0.05, 0.14], [0.095, 0.34], [0.05, 0.62], [0.07, h - 0.12]], [(i * L) / n, 0, 0], p, 5);
  });
}
/** A stair that winds around a post. Starts at angle a0 (0 towards +z) and turns by `turn` degrees. */
export function spiral(k: Kit, r0: number, r1: number, y0: number, y1: number, a0: number, turn: number, p: Paint) {
  const n = Math.round((y1 - y0) / 0.2),
    dy = (y1 - y0) / n,
    da = (turn / n) * DEG;
  for (let i = 0; i < n; i++) {
    const a = a0 * DEG + i * da,
      b = a + da,
      y = y0 + (i + 1) * dy,
      q = (r: number, t: number, yy: number): V3 => [Math.sin(t) * r, yy, Math.cos(t) * r],
      up: V3[] = [q(r0, a, y), q(r1, a, y), q(r1, b, y), q(r0, b, y)];
    if (k.lod < 2) {
      k.poly(da > 0 ? up : [...up].reverse(), p, { cut: false });
      const f: V3[] = [q(r0, a, y - dy), q(r1, a, y - dy), q(r1, a, y), q(r0, a, y)];
      k.poly(da > 0 ? [...f].reverse() : f, p, { cut: false });
      const u: V3[] = [q(r0, a, y - dy - 0.12), q(r0, b, y - 0.12), q(r1, b, y - 0.12), q(r1, a, y - dy - 0.12)];
      k.poly(da > 0 ? u : [...u].reverse(), p, { cut: false });
    }
    if (i % 3 === 0 && k.solid) {
      const m = Math.min(3, n - i),
        c = a + da * m;
      k.cpoly([q(r0, a, y - dy), q(r1, a, y - dy), q(r1, c, y - dy + dy * m), q(r0, c, y - dy + dy * m)]);
    }
  }
}

// ------------------------------------------------------------------ Pemberley
export const manor: Plan = (k) => {
  const st = P('sandstone', '#fbf3e2'),
    ash = P('blocks', '#f8f1de'),
    dress = P('stucco', '#ece4d0'),
    sl = P('slate', '#b9bfc2'),
    X = 7.5,
    Z = 7,
    h = [4.6, 4.2],
    y1 = h[0] + h[1],
    WX = 10,
    WZ = 5.6,
    sty = (f: number): WinStyle => ({ frame: WHITE, nx: 2, ny: f ? 5 : 6, sash: true, sill: dress, lintel: null }),
    marble = P('floortile', '#f4eee2'),
    side = (s: number): Hole['x'] => (s === 1 ? 5.4 : 2 * Z - 5.4);
  // the hall
  shell(k, {
    w: X * 2,
    d: Z * 2,
    h,
    t: 0.5,
    out: [ash, st],
    jamb: dress,
    floor: marble,
    win: (s, f) => (s === 0 ? { xs: f ? [2.0, 4.75, 7.5, 10.25, 13.0] : [2.0, 13.0], w: 1.35, h: f ? 2.4 : 2.7, y: 0.9, style: sty(f) } : s === 2 ? { xs: [2.4, 5.8, 9.2, 12.6], w: 1.35, h: f ? 2.4 : 2.7, y: 0.9, style: sty(f) } : null),
    doors: [
      { side: 0, x: X, w: 2.3, h: 3.4, style: { leaf: '#3b2d22', frame: WHITE, two: true, light: 0.6 } },
      { side: 2, x: X, w: 1.9, h: 3.1, style: { leaf: '#e6e2d8', frame: WHITE, two: true, kind: 'glazed' } },
      { side: 1, x: side(1), w: 2.4, h: 3.1, style: { kind: 'none', frame: WHITE } },
      { side: 3, x: side(3), w: 2.4, h: 3.1, style: { kind: 'none', frame: WHITE } },
      { side: 1, floor: 1, x: side(1), w: 1.6, h: 2.6, style: { kind: 'none', frame: WHITE } },
      { side: 3, floor: 1, x: side(3), w: 1.6, h: 2.6, style: { kind: 'none', frame: WHITE } },
    ],
    stair: { x: 0, z: 2.2, run: 6.4, w: 2.6, upto: 1 },
    lights: false,
  });
  hip(k, { l: X * 2 + 0.2, w: Z * 2 + 0.2, y: y1 + 0.1, rise: 3.2, over: 0, paint: sl, gutter: null });
  // the wings
  for (const s of [-1, 1])
    k.at(s * (X + WX / 2 - 0.25), 0, -0.4, 0, () => {
      shell(k, {
        w: WX + 0.5,
        d: WZ * 2,
        h,
        t: 0.5,
        out: [ash, st],
        jamb: dress,
        floor: P('parquet', '#e2cdb0'),
        shut: [s > 0 ? 3 : 1],
        win: (q, f) => (q === 0 || q === 2 ? { xs: [1.9, 5.25, 8.6], w: 1.35, h: f ? 2.4 : 2.7, y: 0.9, style: sty(f) } : q === (s > 0 ? 1 : 3) ? { xs: [3, 8.2], w: 1.35, h: f ? 2.4 : 2.7, y: 0.9, style: sty(f) } : null),
        lights: false,
      });
      hip(k, { l: WX + 0.7, w: WZ * 2 + 0.2, y: y1 + 0.1, rise: 2.7, over: 0, paint: sl, gutter: null });
      const a = (WX + 0.5) / 2,
        sides = [0, s > 0 ? 1 : 3, 2];
      band(k, a, WZ, -1.1, 0.7, 0.08, ash, [], sides);
      cornice(k, a, WZ, h[0] - 0.1, STRING, dress, sides);
      cornice(k, a, WZ, y1 - 0.3, CROWN, dress, sides);
      for (const q of [1, -1]) balustrade(k, [-a, y1 + 0.12, q * (WZ + 0.05)], [a, y1 + 0.12, q * (WZ + 0.05)], dress);
      balustrade(k, [s * (a + 0.05), y1 + 0.12, WZ], [s * (a + 0.05), y1 + 0.12, -WZ], dress);
      for (const b of [1, -1]) quoins(k, s * a, b * WZ, 0.7, y1 - 0.3, s, b, dress);
      if (k.lod < 2)
        for (let i = 0; i < 3; i++)
          for (const f of [0, 1]) {
            const x = -a + [1.9, 5.25, 8.6][i],
              y = f ? h[0] + 0.9 + 2.4 : 0.9 + 2.7;
            k.box([1.75, 0.18, 0.16], [x, y + 0.16, WZ + 0.06], dress, { cut: false });
            if (!f) k.at(0, 0, WZ + 0.16, 0, () => k.slab([[x - 0.98, y + 0.26], [x + 0.98, y + 0.26], [x, y + 0.72]], 0.18, dress));
          }
      const mid = 0;
      if (s < 0) {
        // library
        for (const x of [-3.6, -1.8, 0, 1.8, 3.4]) shelf(k, x, -WZ + 0.75, 0, 0.02, 1.7, 3.2, '#5f452f');
        for (const z of [-3.4, 3.4]) shelf(k, -a + 0.75, z, 90, 0.02, 1.7, 3.2, '#5f452f');
        hearth(k, -a + 0.5, 0, 90, 0.02, P('marble', '#ede8dc'), true, h[0]);
        rug(k, mid, 0.4, 5.4, 4.4, '#6a2f2b');
        table(k, 0.4, 0.4, 0, 2.2, 1.1, '#5f452f', 0.02);
        for (const [x, z, r] of [[-0.2, 1.4, 180], [1, 1.4, 180], [0.4, -0.7, 0], [-2.6, 1.3, 120], [-2.6, -1.2, 60]]) chair(k, x, z, r, '#4d3524', 0.02);
        bed(k, -2.4, -3.6, 0, h[0], true, '#5a3040');
      } else {
        // dining room
        hearth(k, a - 0.5, 0, -90, 0.02, P('marble', '#ede8dc'), true, h[0]);
        rug(k, -0.4, 0, 6.2, 3.6, '#2f4a4c');
        table(k, -0.4, 0, 0, 5.0, 1.3, '#5f452f', 0.02);
        for (let i = 0; i < 5; i++) for (const q of [-1, 1]) chair(k, -2.3 + i * 0.95, q * 1.0, q > 0 ? 180 : 0, '#4d3524', 0.02);
        shelf(k, -2, -WZ + 0.75, 0, 0.02, 2.0, 2.2, '#5f452f', 'jars');
        bed(k, 2.4, -3.6, 0, h[0], true, '#30445a');
      }
      rug(k, 0.4, 1.2, 3.4, 2.6, '#5a4a3a', h[0]);
      pendant(k, 0, h[0] - 0.22, 0.2, 1.1, 8);
      pendant(k, 0, y1 - 0.2, 0.2, 0.9, 8);
      k.spot(s * 3.6, 0.02, 4.3, 180);
      k.spot(s * -3.2, h[0], 4.2, 180);
    });
  band(k, X, Z, -1.1, 0.7, 0.1, ash, [[0, X - 1.15, X + 1.15], [2, X - 0.95, X + 0.95]], [0, 2]);
  cornice(k, X, Z, y1 - 0.3, CROWN, dress);
  for (const s of [-1, 1]) balustrade(k, [s * X, y1 + 0.12, -Z], [s * X, y1 + 0.12, Z], dress);
  balustrade(k, [-X, y1 + 0.12, -Z], [X, y1 + 0.12, -Z], dress);
  // portico
  const C = Z + 3.3,
    H = y1 - 0.5;
  for (const x of [-4.6, -1.65, 1.65, 4.6]) column(k, x, C, 0.62, H - 0.62, 0.46, dress, 20);
  for (const x of [-4.6, 4.6]) k.box([0.9, H - 0.6, 0.3], [x, (H + 0.6) / 2, Z + 0.12], dress, { skip: 'yYz' });
  k.box([10.6, 0.9, 1.0], [0, H + 0.45, C], dress, { col: true });
  for (const s of [-1, 1]) k.box([0.9, 0.9, C - Z], [s * 4.85, H + 0.45, (C + Z) / 2], dress);
  k.poly([[-5.3, H + 0.02, Z], [5.3, H + 0.02, Z], [5.3, H + 0.02, C + 0.5], [-5.3, H + 0.02, C + 0.5]], LIME, { nor: [0, -1, 0] });
  k.at(0, 0, C + 0.5, 0, () => {
    k.slab([[-5.3, H + 0.9], [5.3, H + 0.9], [0, H + 3.0]], C - Z + 0.4, dress, { col: true });
    if (k.lod < 2)
      for (const s of [-1, 1]) {
        beam(k, [s * 5.6, H + 0.98, 0.02], [0, H + 3.16, 0.02], 0.5, 0.24, dress);
      }
    k.box([11.2, 0.2, 0.5], [0, H + 0.96, 0.02], dress);
  });
  // steps and terrace
  for (let i = 0; i < 4; i++) k.box([12.4 + i * 0.7, 0.155, C - Z + 1.0 + i * 0.36], [0, 0.62 - 0.0775 - i * 0.155, Z + (C - Z + 1.0 + i * 0.36) / 2 - 0.05], dress, { fix: true, skip: 'yz' });
  k.cbox([12.4, 0.6, C - Z + 1.0], [0, 0.3, Z + (C - Z + 1.0) / 2]);
  k.cpoly([[-7.2, 0, C + 2.3], [7.2, 0, C + 2.3], [6.2, 0.62, C + 0.95], [-6.2, 0.62, C + 0.95]]);
  k.poly([[-1.15, 0.63, Z - 0.5], [1.15, 0.63, Z - 0.5], [1.15, 0.63, Z + 0.1], [-1.15, 0.63, Z + 0.1]], dress);
  k.cpoly([[-1.15, 0.62, Z], [1.15, 0.62, Z], [1.15, 0.02, Z - 1.3], [-1.15, 0.02, Z - 1.3]]);
  if (k.lod < 2) for (let i = 0; i < 3; i++) k.box([2.6, 0.16, 0.4], [0, 0.5 - i * 0.16, Z - 0.65 - i * 0.32], dress, { cut: false });
  // hall
  for (const s of [-1, 1]) {
    for (const z of [3.6, -3.6]) column(k, s * 4.6, z, 0.02, h[0] - 0.24, 0.24, P('marble', '#e9e2d2'), 14);
    rail(k, [s * 1.36, h[0], 0.95], [s * 1.36, h[0], -4.2], { post: IRON, bar: '#5f452f' });
  }
  rug(k, 0, 4.4, 2.6, 4.6, '#6a2f2b');
  pendant(k, 0, y1 - 0.2, 3.6, 2.6, 9);
  pendant(k, 0, y1 - 0.2, -3.8, 1.2, 8);
  wallLamp(k, -1.75, 2.9, Z + 0.02);
  wallLamp(k, 1.75, 2.9, Z + 0.02);
  k.spot(0, 0.02, -5.9, 0);
};
/** Round garden temple. */
export const temple: Plan = (k) => {
  const p = P('stucco', '#ece4d0');
  for (let i = 0; i < 3; i++) k.lathe([[3.5 - i * 0.32, 0.18 * i - (i ? 0 : 0.8)], [3.5 - i * 0.32, 0.18 * (i + 1)], [0, 0.18 * (i + 1)]], [0, 0, 0], p, 32, { cut: true });
  if (k.solid) {
    k.ccyl(3.5, 0.18, [0, 0.09, 0], 16);
    k.ccyl(3.18, 0.36, [0, 0.18, 0], 16);
    k.ccyl(2.86, 0.54, [0, 0.27, 0], 16);
  }
  for (let i = 0; i < 8; i++) column(k, Math.sin((i + 0.5) * 45 * DEG) * 2.35, Math.cos((i + 0.5) * 45 * DEG) * 2.35, 0.54, 3.3, 0.2, p, 12);
  k.lathe([[2.1, 3.84], [2.65, 3.84], [2.65, 4.2], [2.85, 4.36], [2.85, 4.46], [2.4, 4.5], [2.2, 5.1], [1.6, 5.75], [0.8, 6.1], [0.16, 6.2], [0.16, 6.45], [0, 6.6]], [0, 0, 0], p, 28, { cut: true });
  k.lathe([[2.1, 3.84], [1.9, 4.7], [1.2, 5.5], [0, 5.8]].reverse() as [number, number][], [0, 0, 0], LIME, 24);
  if (k.solid) k.ccyl(2.6, 1.4, [0, 4.6, 0], 12);
};
/** Stone gate pier with a ball on top. */
export const pier: Plan = (k) => {
  const p = P('blocks', '#f0e8d6');
  k.box([1.0, 3.2, 1.0], [0, 1.4, 0], p, { fix: true, skip: 'y', col: true });
  k.box([1.12, 0.4, 1.12], [0, 0.2, 0], p, { fix: true, skip: 'y' });
  k.box([1.3, 0.16, 1.3], [0, 3.06, 0], P('stucco', '#ece4d0'));
  k.box([1.15, 0.12, 1.15], [0, 3.2, 0], P('stucco', '#ece4d0'));
  k.lathe([[0.2, 0], [0.14, 0.14], [0.36, 0.38], [0.42, 0.6], [0.36, 0.84], [0.18, 0.98], [0, 1.02]], [0, 3.26, 0], P('stucco', '#ece4d0'), 14);
};
/** Clipped box hedge, 4 m. */
export const hedge: Plan = (k) => {
  const p = P('litter', '#8fae62', { u: 0.5 });
  k.box([4.05, 1.9, 0.95], [0, 0.85, 0], p, { skip: 'y', col: true });
};

// ------------------------------------------------------------------ Camelot and the Château d'If
interface Stone {
  wall: Paint;
  dress: Paint;
  roof: Paint | null;
}
const CAMELOT: Stone = { wall: P('castle', '#f1ebe0'), dress: P('blocks', '#f1ebdc'), roof: P('slate', '#aab2b8') },
  IF: Stone = { wall: P('sandstone', '#fff6e4', { u: 1.5 }), dress: P('sandstone', '#fff8e8', { u: 1.5 }), roof: null };
const WALK = 6.0,
  THICK = 2.6,
  LONG = 12;
/** Teeth along the top of a wall, on the line from a to b, standing at the outer edge (front). */
function teeth(k: Kit, a: V3, b: V3, s: Stone, d = 0.55) {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]),
    ry = (Math.atan2(-(b[2] - a[2]), b[0] - a[0]) * 180) / Math.PI,
    n = Math.max(1, Math.round(L / 2.0)),
    c = L / n;
  k.at(...a, ry, () => {
    k.box([L, 0.95, d], [L / 2, 0.475, -d / 2], s.wall, { fix: true, skip: 'yxX', col: true });
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * c;
      k.box([c * 0.58, 0.9, d], [x, 1.4, -d / 2], s.wall, { fix: true, skip: 'y', col: true });
      k.box([c * 0.58 + 0.12, 0.13, d + 0.12], [x, 1.9, -d / 2], s.dress, { cut: false });
      if (k.lod < 2 && i < n - 1) k.box([c * 0.42, 0.1, d + 0.1], [(i + 1) * c, 1.0, -d / 2], s.dress, { cut: false });
    }
  });
}
const cwall =
  (s: Stone): Plan =>
  (k) => {
    const X = LONG / 2,
      T = THICK / 2;
    // battered foot, wall, walk
    k.poly([[-X, -2, T + 0.75], [X, -2, T + 0.75], [X, 1.7, T], [-X, 1.7, T]], s.wall);
    k.wall([-X, T], [X, T], 1.7, WALK, THICK, s.wall, null, [], { col: false });
    k.wall([X, -T], [-X, -T], -2, WALK, THICK, s.wall, null, [], { col: false });
    k.cbox([LONG, WALK + 2, THICK], [0, (WALK - 2) / 2, 0]);
    k.poly([[-X, WALK, T], [X, WALK, T], [X, WALK, -T], [-X, WALK, -T]], P('slab', '#c9c2b2'));
    k.wall([-X, T + 0.12], [X, T + 0.12], WALK - 0.35, WALK, 0.13, s.dress, null, [], { top: true, col: false });
    if (k.lod === 0) for (let i = 0; i < 12; i++) k.box([0.28, 0.32, 0.34], [-X + 0.5 + i, WALK - 0.5, T + 0.12], s.dress, { cut: false });
    teeth(k, [-X, WALK, T + 0.12], [X, WALK, T + 0.12], s);
    k.box([LONG, 0.5, 0.3], [0, WALK + 0.25, -T + 0.15], s.wall, { fix: true, skip: 'yxX', col: true });
    k.box([LONG, 0.08, 0.38], [0, WALK + 0.53, -T + 0.15], s.dress);
    if (k.lod < 2) for (const x of [-3, 3]) k.box([0.16, 1.3, 0.06], [x, 3.6, T + 0.005], P('flat', '#17140f'), { cut: false });
  };
const csteps =
  (s: Stone): Plan =>
  (k) => {
    // climbs towards -z along a wall that stands to the right
    k.at(0, 0, 4.4, 0, () => stairs(k, { w: 1.7, rise: WALK, run: 8.8, paint: P('slab', '#c9c2b2'), side: s.wall, rail: null, closed: true }));
    if (k.lod < 2) beam(k, [-0.85, 0.3, 4.4], [-0.85, WALK + 0.35, -4.4], 0.24, 0.6, s.dress);
  };
/** Drum tower with a room level with the wall walk, open on two sides, and a fighting top. */
const ctower =
  (s: Stone, tall = 0): Plan =>
  (k) => {
    const R = 4.4,
      t = 0.95,
      top = WALK + 3.7 + tall,
      N = k.lod === 0 ? 40 : k.lod === 1 ? 24 : 14,
      gap = (a: number) => (Math.abs(a - 180) < 17 || Math.abs(a - 270) < 17 ? 1 : 0),
      ring = (r: number, y0: number, y1: number, out: boolean, p: Paint, skip?: (a: number) => number) => {
        for (let i = 0; i < N; i++) {
          const a = (i / N) * 360,
            b = ((i + 1) / N) * 360;
          if (skip?.((a + b) / 2)) continue;
          const q = (g: number, y: number): V3 => [Math.sin(g * DEG) * r, y, Math.cos(g * DEG) * r],
            f = [q(a, y0), q(b, y0), q(b, y1), q(a, y1)],
            u = (g: number) => g * DEG * r;
          const n = (g: number): V3 => (out ? [Math.sin(g * DEG), 0, Math.cos(g * DEG)] : [-Math.sin(g * DEG), 0, -Math.cos(g * DEG)]),
            v = [a, b, b, a].map((g, j) => ({ p: f[j], n: n(g), u: u(g), v: f[j][1] }));
          k.mesh(v, out ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2], p, true);
        }
      },
      door0 = WALK + 2.4;
    k.lathe([[R + 0.9, -2], [R, 2.2]], [0, 0, 0], s.wall, 40, { cut: true });
    ring(R, 2.2, WALK, true, s.wall);
    ring(R, WALK, door0, true, s.wall, gap);
    ring(R, door0, top, true, s.wall);
    ring(R - t, WALK, door0, false, s.wall, gap);
    ring(R - t, door0, top - 0.25, false, s.wall);
    if (k.solid) {
      k.ccyl(R, WALK + 2, [0, (WALK - 2) / 2, 0], 20);
      for (let i = 0; i < 24; i++) {
        const a = (i + 0.5) * 15,
          y0 = gap(a) ? door0 : WALK;
        k.at(Math.sin(a * DEG) * (R - t / 2), (y0 + top) / 2, Math.cos(a * DEG) * (R - t / 2), a, () => k.cbox([1.2, top - y0, t], [0, 0, 0]));
      }
    }
    // sides of the openings
    for (const g of [180, 270])
      for (const e of [-1, 1]) {
        const a = (g + e * Math.round((17 / 360) * N) * (360 / N)) * DEG,
          q = (r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r],
          f = [q(R, WALK), q(R - t, WALK), q(R - t, door0), q(R, door0)];
        k.poly(e > 0 ? f : f.reverse(), s.dress);
      }
    k.lathe([[0, WALK], [R, WALK]].reverse() as [number, number][], [0, 0, 0], P('slab', '#c9c2b2'), 30, { rx: 180 });
    k.lathe([[R, WALK + 0.01], [0, WALK + 0.01]], [0, 0, 0], P('slab', '#c9c2b2'), 30);
    // way up
    spiral(k, 0.35, R - t - 0.05, WALK + 0.01, top, 20, 290, P('slab', '#c9c2b2'));
    k.lathe([[0.35, WALK], [0.35, top + 0.9]], [0, 0, 0], s.dress, 12, { col: true });
    // top floor, open above the stair
    const F = k.lod === 0 ? 40 : 20;
    for (let i = 0; i < F; i++) {
      const a = (i / F) * 360,
        b = ((i + 1) / F) * 360,
        m = (a + b) / 2;
      if (m > 175 && m < 312) continue;
      const q = (g: number, r: number, y: number): V3 => [Math.sin(g * DEG) * r, y, Math.cos(g * DEG) * r];
      k.poly([q(a, 0.35, top), q(a, R, top), q(b, R, top), q(b, 0.35, top)], P('slab', '#c9c2b2'), { nor: [0, 1, 0], ux: [1, 0, 0], uy: [0, 0, -1] });
      k.poly([q(b, 0.35, top - 0.25), q(b, R, top - 0.25), q(a, R, top - 0.25), q(a, 0.35, top - 0.25)], P('planks', '#a48f7a'), { nor: [0, -1, 0], ux: [1, 0, 0], uy: [0, 0, 1] });
      k.cpoly([q(a, 0.35, top), q(a, R, top), q(b, R, top), q(b, 0.35, top)]);
    }
    // fighting top
    k.lathe([[R, top - 0.9], [R + 0.45, top - 0.35], [R + 0.45, top]], [0, 0, 0], s.dress, 40);
    const M = 12;
    for (let i = 0; i < M; i++)
      k.at(0, top, 0, (i * 360) / M, () => {
        const z = R + 0.42,
          w = (2 * Math.PI * z) / M;
        k.box([w * 1.03, 0.95, 0.5], [0, 0.475, z - 0.25], s.wall, { fix: true, skip: 'yxX', col: true });
        k.box([w * 0.56, 0.9, 0.5], [0, 1.4, z - 0.25], s.wall, { fix: true, skip: 'y', col: true });
        k.box([w * 0.56 + 0.12, 0.13, 0.62], [0, 1.9, z - 0.25], s.dress, { cut: false });
      });
    for (const a of [30, 110]) k.at(Math.sin(a * DEG) * R, 3.4, Math.cos(a * DEG) * R, a, () => k.box([0.16, 1.4, 0.08], [0, 0, 0.0], P('flat', '#17140f'), { cut: false }));
    k.lamp(1.8, WALK + 2.4, 1.6, 4);
    k.spot(Math.sin(70 * DEG) * 3.4, top, Math.cos(70 * DEG) * 3.4, 250);
  };
/** Gatehouse: two half towers and a passage under an arch. */
const cgate =
  (s: Stone): Plan =>
  (k) => {
    const X = 6,
      D = 3.0,
      H = 9.2,
      w = 4.2,
      wa = P('castle', '#fff'),
      hole: Hole = { x: X, y: 0, w, h: 4.6, arch: 'low', jamb: s.dress };
    void wa;
    k.wall([-X, D], [X, D], -2, H, 1.0, s.wall, s.wall, [{ ...hole, y: 0 }, { x: X, y: WALK + 0.9, w: 1.0, h: 1.5, arch: 'gothic', jamb: s.dress }]);
    k.wall([X, -D], [-X, -D], -2, H, 1.0, s.wall, s.wall, [{ ...hole, y: 0 }, { x: X, y: WALK + 0.02, w: 1.4, h: 2.3, arch: 'low', jamb: s.dress }]);
    const T = THICK / 2;
    for (const e of [-1, 1]) {
      // ends, with a doorway to the wall walk
      const a: [number, number] = e > 0 ? [X, D] : [-X, -D],
        b: [number, number] = e > 0 ? [X, -D] : [-X, D];
      k.wall(a, b, -2, H, 1.0, s.wall, s.wall, [{ x: D, y: WALK + 0.02, w: 1.5, h: 2.35, arch: 'low', jamb: s.dress }]);
      // passage walls
      const p0: [number, number] = e > 0 ? [w / 2, -D + 1] : [-w / 2, D - 1],
        p1: [number, number] = e > 0 ? [w / 2, D - 1] : [-w / 2, -D + 1];
      k.wall(p0, p1, -1, WALK - 0.3, 0.5, s.wall, null, []);
      k.at(e * 3.9, 0, D - 0.4, 0, () => {
        k.lathe([[2.55, -2], [2.1, 1.6], [2.1, H + 0.4]], [0, 0, 0], s.wall, 28, { arc: [-100, 100], cut: true });
        k.ccyl(2.1, H + 2, [0, H / 2 - 1, 0], 12);
        k.lathe([[2.1, H - 0.4], [2.5, H + 0.1], [2.5, H + 0.4]], [0, 0, 0], s.dress, 28, { arc: [-110, 110] });
        for (let i = 0; i < 5; i++)
          k.at(0, H + 0.4, 0, -84 + i * 42, () => {
            k.box([1.84, 0.95, 0.45], [0, 0.475, 2.25], s.wall, { fix: true, skip: 'yxX', col: true });
            k.box([1.04, 0.9, 0.45], [0, 1.4, 2.25], s.wall, { fix: true, skip: 'y', col: true });
            k.box([1.16, 0.13, 0.57], [0, 1.9, 2.25], s.dress, { cut: false });
          });
        for (const [g, y] of [[0, 3.2], [45, 6.4], [-45, 6.4]]) k.at(Math.sin(g * DEG) * 2.1, y, Math.cos(g * DEG) * 2.1, g, () => k.box([0.16, 1.4, 0.06], [0, 0, 0], P('flat', '#17140f'), { cut: false }));
        deck(k, -2, 2, -2, 2, H + 0.4, 0.3, P('slab', '#c9c2b2'), s.wall);
      });
    }
    deck(k, -X + 0.9, X - 0.9, -D + 0.9, D - 0.9, WALK, 0.35, P('slab', '#c9c2b2'), s.wall);
    deck(k, -X, X, -D, D, H, 0.3, P('slab', '#c9c2b2'), P('planks', '#a48f7a'), [-1.4, -0.3, -1.9, 1.5]);
    k.at(-0.85, WALK, 1.9, 0, () => stairs(k, { w: 1.0, rise: H - WALK, run: 3.4, paint: P('planks', '#b59d82'), rail: null }));
    teeth(k, [-1.7, H, D + 0.1], [1.7, H, D + 0.1], s);
    teeth(k, [X, H, -D - 0.1], [-X, H, -D - 0.1], s);
    // portcullis, drawn up
    if (k.lod < 2) {
      for (let i = 0; i < 9; i++) k.box([0.09, 1.5, 0.09], [-w / 2 + 0.25 + i * 0.46, 4.2, D - 1.3], P('planks', '#7d6a58'), { cut: false });
      for (const y of [3.75, 4.35]) k.box([w, 0.09, 0.07], [0, y, D - 1.3], P('planks', '#7d6a58'), { cut: false });
    }
    void T;
    for (const e of [-1, 1]) {
      wallLamp(k, e * 1.95, 3.0, D + 1.72);
      k.lamp(e * 1.4, 3.4, 0, 4.5);
    }
    k.lamp(0, WALK + 2.4, 0, 5);
    k.spot(3.6, WALK, -1.2, -60);
  };
export const cwall_c = cwall(CAMELOT),
  csteps_c = csteps(CAMELOT),
  ctower_c = ctower(CAMELOT, 1.2),
  cgate_c = cgate(CAMELOT),
  cwall_i = cwall(IF),
  csteps_i = csteps(IF),
  ctower_i = ctower(IF),
  cgate_i = cgate(IF);

/** Square keep of three floors. */
export const keep: Plan = (k) => {
  const X = 6.5,
    Z = 6.5,
    h = [4.4, 3.8, 3.8],
    y = 12.0,
    s = CAMELOT,
    sty: WinStyle = { frame: '#5d5a52', nx: 2, ny: 5 };
  shell(k, {
    w: X * 2,
    d: Z * 2,
    h,
    t: 1.0,
    out: s.wall,
    inn: P('blocks', '#d9d0bd'),
    jamb: s.dress,
    floor: P('planks', '#b59d82'),
    ceil: P('planks', '#a48f7a'),
    win: (q, f) => (f ? { n: 2, w: 1.0, h: 2.2, y: 0.9, arch: 'gothic', style: sty } : null),
    doors: [{ side: 0, x: X, w: 2.2, h: 3.1, arch: 'low', style: { kind: 'plank', leaf: '#6d5846', frame: '#8d8274', two: true, step: P('slab', '#c9c2b2') } }],
    stair: { x: -X + 1.75, z: 3.6, run: 5.4, w: 1.3, upto: 3, rail: '#7d6650' },
    lights: false,
  });
  band(k, X, Z, -2, 1.6, 0.25, s.wall, [[0, X - 1.1, X + 1.1]]);
  cornice(k, X, Z, 4.3, STRING, s.dress);
  cornice(k, X, Z, y - 0.35, [[0, 0], [0.42, 0.36], [0.42, 0.45], [0, 0.45]], s.dress);
  for (const [a, b] of [[[-X - 0.4, Z + 0.4], [X + 0.4, Z + 0.4]], [[X + 0.4, Z + 0.4], [X + 0.4, -Z - 0.4]], [[X + 0.4, -Z - 0.4], [-X - 0.4, -Z - 0.4]], [[-X - 0.4, -Z - 0.4], [-X - 0.4, Z + 0.4]]]) teeth(k, [a[0], y, a[1]], [b[0], y, b[1]], s);
  for (const a of [-1, 1]) for (const b of [-1, 1]) quoins(k, a * X, b * Z, 1.6, y - 0.4, a, b, s.dress);
  // hall, armoury, bedchamber
  table(k, 1.6, 0.6, 90, 5.2, 1.2, '#6d4d36', 0.02);
  for (let i = 0; i < 5; i++) for (const q of [-1, 1]) chair(k, 1.6 + q * 0.95, -1.4 + i, q > 0 ? -90 : 90, '#5d4030', 0.02);
  hearth(k, X - 1, 0.4, -90, 0.02, s.dress, true, h[0]);
  rug(k, 1.6, 0.6, 3.2, 6.4, '#5a2a26');
  for (const z of [-3.8, -1.6, 0.6]) shelf(k, X - 1.2, z, -90, h[0], 1.6, 2.2, '#6d4d36', 'none');
  bed(k, 2.6, -3.9, 0, h[0] + h[1], true, '#6a2f2b');
  hearth(k, X - 1, 0.4, -90, h[0] + h[1], s.dress, true, h[2]);
  rug(k, 2.2, 0.4, 3.0, 3.4, '#39465a', h[0] + h[1]);
  for (let i = 0, yy = 0; i < 3; yy += h[i++]) pendant(k, 1.6, yy + h[i] - 0.22, 0.6, 0.9, 9);
  k.spot(4.3, 0.02, -4.6, -30);
  k.spot(1.0, h[0], -4.9, 0);
  k.spot(4.4, h[0] + h[1], 4.2, 210);
  k.spot(3.6, y, 3.4, 220);
};
/** A great round table in a paved court, with a high seat. */
export const roundtable: Plan = (k) => {
  const st = P('blocks', '#eee6d4'),
    flag = P('slab', '#cfc8b8'),
    R = 11;
  k.lathe([[R, -0.6], [R, 0.16], [0, 0.16]], [0, 0, 0], flag, 48, { cut: true });
  if (k.solid) k.ccyl(R, 0.76, [0, -0.22, 0], 24);
  k.lathe([[R - 1.6, 0.165], [R - 1.9, 0.165]], [0, 0, 0], P('blocks', '#b9ad98'), 48);
  k.lathe([[3.9, 0.165], [3.6, 0.165]], [0, 0, 0], P('blocks', '#b9ad98'), 40);
  // the table
  k.lathe([[2.75, 0.16], [2.75, 0.3], [2.35, 0.36], [2.3, 0.72], [2.6, 0.8]], [0, 0, 0], st, 36);
  k.lathe([[2.9, 0.8], [2.96, 0.84], [2.96, 0.92], [2.9, 0.96], [0, 0.96]], [0, 0, 0], P('planks', '#b59d82'), 40);
  k.lathe([[0.75, 0.965], [0, 0.965]], [0, 0, 0], P('plating', '#c9a45a'), 24);
  if (k.solid) k.ccyl(2.9, 0.82, [0, 0.55, 0], 20);
  for (let i = 0; i < 12 && k.lod < 2; i++) {
    k.at(0, 0.165, 0, i * 30, () => {
      k.box([0.03, 0.006, 2.0], [0, 0.803, 1.85], P('flat', '#5a4030'), { cut: false });
      if (i % 12 === 6) return;
      // a chair of oak with a high back
      k.at(0, 0, 3.75, 180, () => {
        const o = P('planks', '#a8917a');
        k.box([0.62, 0.08, 0.56], [0, 0.47, 0], o, { cut: false });
        k.box([0.62, 1.35, 0.07], [0, 0.85, -0.27], o, { cut: false });
        for (const e of [-1, 1]) {
          k.box([0.07, 0.72, 0.54], [e * 0.29, 0.36, 0], o, { cut: false });
          k.box([0.07, 1.55, 0.08], [e * 0.3, 0.77, -0.27], o, { cut: false });
        }
        k.cbox([0.64, 1.0, 0.6], [0, 0.5, 0]);
      });
    });
  }
  // the high seat
  k.at(0, 0, -R + 1.0, 0, () => {
    for (let i = 0; i < 4; i++) k.box([5.6 - i * 0.7, 0.2, 3.4 - i * 0.42], [0, 0.26 + i * 0.2, -i * 0.12], st, { fix: true, col: true, skip: 'y' });
    k.at(0, 0.96, -0.45, 0, () => {
      const o = P('blocks', '#d8ceb8');
      k.box([1.3, 0.5, 0.9], [0, 0.25, 0], o, { col: true });
      k.box([1.1, 0.12, 0.8], [0, 0.56, 0.02], P('cloth', '#7a2a26'), { cut: false });
      k.at(0, 0, -0.36, 0, () => k.slab([[-0.65, 0.4], [0.65, 0.4], [0.65, 2.0], [0, 2.75], [-0.65, 2.0]], 0.2, o, { col: true }));
      for (const e of [-1, 1]) k.box([0.2, 0.55, 0.9], [e * 0.62, 0.72, 0], o, { cut: false });
    });
  });
  // broken arcade behind
  for (let i = 0; i < 9; i++) {
    const a = 180 - 72 + i * 18,
      full = ![2, 6, 7].includes(i);
    k.at(Math.sin(a * DEG) * (R + 0.2), 0, Math.cos(a * DEG) * (R + 0.2), a, () => {
      const h = full ? 4.6 : 1.4 + k.rnd() * 1.6;
      column(k, 0, 0, 0, h, 0.34, st, 14);
      if (full && i < 8 && ![1, 5, 6].includes(i)) {
        const L = 2 * (R + 0.2) * Math.sin(9 * DEG);
        k.at(0, 4.55, 0, 9, () => k.at(L / 2, 0, -0.27, 0, () => k.box([L + 0.7, 0.75, 0.75], [0, 0.375, 0], st, { fix: true, col: true })));
      }
    });
  }
};

// ------------------------------------------------------------------ Carfax Abbey
/** A wall that time has bitten into. `top`: heights along it. Front to the right-hand side. */
export function ruined(k: Kit, a: [number, number], b: [number, number], top: number[], t: number, p: Paint, holes: Hole[] = [], jag = 0.35) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    ry = (Math.atan2(-(b[1] - a[1]), b[0] - a[0]) * 180) / Math.PI,
    hs = (x: number) => {
      const f = (x / L) * (top.length - 1),
        i = Math.min(top.length - 2, Math.floor(f));
      return top[i] + (top[i + 1] - top[i]) * (f - i);
    };
  k.at(a[0], 0, a[1], ry, () => {
    const out: [number, number][] = [[0, -1], [L, -1]],
      n = Math.round(L / (k.lod === 2 ? 1.6 : 0.62));
    for (let i = n; i >= 0; i--) {
      const x = (i / n) * L,
        y = Math.max(0.4, hs(x) + (k.rnd() - 0.5) * jag * 2);
      out.push([x, y]);
      if (i && k.lod < 2) out.push([((i - 0.12 - k.rnd() * 0.2) / n) * L, Math.max(0.4, hs(x) + (k.rnd() - 0.5) * jag * 2)]);
    }
    const loops = holes.map((h) => {
      const q: [number, number][] = [[h.x - h.w / 2, h.y], [h.x + h.w / 2, h.y]];
      return [...q, ...arch(h, k.lod ? 6 : 12).map(([x, y]): [number, number] => [h.x + x, h.y + y]).reverse()];
    });
    k.slab(out, t, p, { holes: loops });
    // simple blocks to bump into
    if (k.solid) {
      const xs = [...new Set([0, L, ...holes.flatMap((h) => [h.x - h.w / 2, h.x + h.w / 2]), ...Array.from({ length: Math.floor(L / 2) }, (_, i) => i * 2)])].sort((m, o) => m - o);
      for (let i = 0; i < xs.length - 1; i++) {
        const m = (xs[i] + xs[i + 1]) / 2,
          w = xs[i + 1] - xs[i],
          h = holes.find((o) => Math.abs(m - o.x) < o.w / 2),
          y = hs(m);
        if (w < 0.02) continue;
        if (h) {
          if (h.y > 0.05) k.cbox([w, h.y + 1, t], [m, (h.y - 1) / 2, -t / 2]);
          if (y > h.y + h.h + 0.2) k.cbox([w, y - h.y - h.h, t], [m, (y + h.y + h.h) / 2, -t / 2]);
        } else k.cbox([w, y + 1, t], [m, (y - 1) / 2, -t / 2]);
      }
    }
    if (k.lod < 2)
      for (const h of holes) {
        // dressed stone around the opening
        const q = arch(h, 10);
        for (let i = 0; i < q.length - 1; i++) k.rod([h.x + q[i][0], h.y + q[i][1], 0.02], [h.x + q[i + 1][0], h.y + q[i + 1][1], 0.02], 0.09, P('blocks', '#d9d2c0'), 5);
        for (const e of [-1, 1]) k.rod([h.x + (e * h.w) / 2, h.y, 0.02], [h.x + (e * h.w) / 2, h.y + q[0][1], 0.02], 0.09, P('blocks', '#d9d2c0'), 5);
      }
  });
}
/** Stone tracery in a tall pointed window: two lights and a ring above. */
function tracery(k: Kit, x: number, y: number, w: number, h: number, z = -0.4) {
  if (k.lod === 2) return;
  const p = P('blocks', '#d9d2c0'),
    s = y + h - Math.sqrt(w * w - (w / 2) ** 2);
  k.rod([x, y, z], [x, s + 0.15, z], 0.08, p, 6);
  for (const e of [-1, 1]) {
    const q = arch({ w: w / 2, h: w * 0.62, arch: 'gothic' }, 8);
    for (let i = 0; i < q.length - 1; i++) k.rod([x + (e * w) / 4 + q[i][0], s - w * 0.2 + q[i][1], z], [x + (e * w) / 4 + q[i + 1][0], s - w * 0.2 + q[i + 1][1], z], 0.06, p, 5);
  }
  const r = w * 0.17,
    n = 10;
  for (let i = 0; i < n; i++)
    k.rod([x + Math.sin((i / n) * 6.283) * r, s + w * 0.55 + Math.cos((i / n) * 6.283) * r, z], [x + Math.sin(((i + 1) / n) * 6.283) * r, s + w * 0.55 + Math.cos(((i + 1) / n) * 6.283) * r, z], 0.055, p, 5);
}
export const abbey: Plan = (k) => {
  const X = 7.4,
    Z = 17,
    p = P('castle', '#e6ddcc'),
    d = P('blocks', '#e2d9c6'),
    bays = [3.4, 9.2, 15, 20.8, 26.6, 32.2].map((v) => v * (34 / 34)),
    W = (x: number): Hole => ({ x, y: 2.6, w: 2.1, h: 5.0, arch: 'gothic' });
  // west front, nearly whole, with the great door and a wheel window
  const F: Hole = { x: X + 1.2, y: 0, w: 2.8, h: 4.4, arch: 'gothic' };
  ruined(k, [-X - 1.2, Z], [X + 1.2, Z], [9.5, 12, 14.6, 15.4, 12.6, 11, 7.2], 1.1, p, [F, { x: X + 1.2, y: 6.2, w: 3.6, h: 3.6, arch: 'round' }], 0.4);
  if (k.lod < 2) {
    // spokes
    const c = 6.2 + 1.8;
    for (let i = 0; i < 12; i++) k.rod([Math.sin(i * 30 * DEG) * 0.45, c + Math.cos(i * 30 * DEG) * 0.45, Z - 0.5], [Math.sin(i * 30 * DEG) * 1.78, c + Math.cos(i * 30 * DEG) * 1.78, Z - 0.5], 0.07, d, 5);
    k.lathe([[0.42, -0.08], [0.55, -0.08], [0.55, 0.08], [0.42, 0.08], [0.42, -0.08]], [0, c, Z - 0.5], d, 16, { rx: 90 });
    k.lathe([[0.55 + 0.6, -0.05], [0.66 + 0.6, -0.05], [0.66 + 0.6, 0.05], [0.55 + 0.6, 0.05], [0.55 + 0.6, -0.05]], [0, c, Z - 0.5], d, 20, { rx: 90 });
    for (let j = 0; j < 3; j++) {
      const q = arch({ w: 3.1 + j * 0.42, h: 4.5 + j * 0.3, arch: 'gothic' }, 12),
        z = Z + 0.08 + j * 0.13;
      for (let i = 0; i < q.length - 1; i++) k.rod([q[i][0], q[i][1], z], [q[i + 1][0], q[i + 1][1], z], 0.1, d, 6);
      for (const e of [-1, 1]) k.rod([(e * (3.1 + j * 0.42)) / 2, 0, z], [(e * (3.1 + j * 0.42)) / 2, q[0][1], z], 0.1, d, 6);
    }
  }
  for (const s of [-1, 1]) k.lathe([[1.05, -1], [0.95, 0.5], [0.9, s < 0 ? 13.2 : 8.6], [0, s < 0 ? 16.6 : 8.6]], [s * (X + 1.1), 0, Z - 0.3], d, 8, { ry: 22.5, col: true });
  // north and south walls
  ruined(k, [X, Z - 1], [X, -Z], [9.0, 9.4, 8.8, 9.6, 7.0, 4.0, 2.6, 3.4, 8.2, 9.6], 0.95, p, bays.slice(0, 3).concat(bays.slice(4)).filter((x) => x < 16 || x > 28).map(W));
  ruined(k, [-X, -Z], [-X, Z - 1], [10, 9.6, 9.8, 9.2, 5.6, 2.2, 1.4, 5.8, 9.0, 9.6], 0.95, p, bays.filter((x) => x < 13 || x > 25).map(W));
  for (const x of [3.4, 9.2]) k.at(X, 0, Z - 1, 90, () => tracery(k, x, 2.6, 2.1, 5.0));
  for (const x of [3.4]) k.at(-X, 0, -Z, 270, () => tracery(k, x, 2.6, 2.1, 5.0));
  // buttresses
  for (const s of [-1, 1])
    for (let i = 0; i < 6; i++) {
      const z = Z - 1.6 - i * 5.8,
        h = s > 0 ? [6.4, 6.2, 6, 2.2, 2.0, 6.2][i] : [6.2, 5.2, 1.4, 2.6, 6.2, 6.4][i];
      k.box([1.3, h + 1, 0.95], [s * (X + 0.6), (h - 1) / 2, z], p, { fix: true, skip: 'y', col: true });
      if (k.lod < 2) k.box([1.5, 0.12, 1.1], [s * (X + 0.55), h + 0.1, z], d, { rz: s * -18, cut: false });
    }
  // chancel: end wall with a tall three-part window
  ruined(k, [X, -Z], [-X, -Z], [9.6, 11, 13.6, 15.2, 13.8, 11.2, 10], 0.95, p, [{ x: X, y: 2.8, w: 4.2, h: 8.0, arch: 'gothic' }, { x: X - 4.6, y: 2.8, w: 1.5, h: 4.4, arch: 'gothic' }, { x: X + 4.6, y: 2.8, w: 1.5, h: 4.4, arch: 'gothic' }]);
  k.at(X, 0, -Z, 180, () => tracery(k, X, 2.8, 4.2, 8.0));
  k.at(0, 0, -Z, 0, () => {
    for (let i = 0; i < 3; i++) k.box([X * 2 - 1.9, 0.2, 6 - i * 0.45], [0, 0.0 + i * 0.2, 3 + 0.0 - i * 0.22], d, { fix: true, skip: 'y', col: true });
    k.box([2.8, 1.05, 1.1], [0, 1.02, 1.9], d, { col: true, fix: true });
    k.box([3.1, 0.16, 1.35], [0, 1.6, 1.9], P('slab', '#c4bdad'));
  });
  // arcade: some pillars still stand
  const zs = [12, 7.4, 2.8, -1.8, -6.4];
  for (const s of [-1, 1])
    zs.forEach((z, i) => {
      const whole = s > 0 ? i < 2 || i === 4 : i !== 2 && i !== 3,
        h = whole ? 5.2 : [0, 0, 1.2, 2.6, 0][i] || 1.8;
      column(k, s * 3.9, z, -0.1, h, 0.44, d, 14);
      if (whole && ((s > 0 && i === 0) || (s < 0 && i === 0))) {
        k.at(s * 3.9 + 0.35, 0, z + 0.3, 90, () => {
          k.at(0, 5.1, 0, 0, () => {
            const o: [number, number][] = [[-0.6, 0], [0.32, 0]],
              q = arch({ w: 3.7, h: 3.2, arch: 'gothic' }, 12).map(([x, y]): [number, number] => [x + 2.3, y]);
            k.slab([...o, ...q, [4.35, 0], [5.2, 0], [5.2, 3.9], [3.6, 4.2 - k.rnd()], [1.8, 3.9], [-0.6, 4.4]], 0.7, p, { col: false });
          });
        });
        k.cbox([0.7, 0.9, 5.4], [s * 3.9, 8.9, z - 2.3]);
      }
    });
  // fallen stones
  if (k.lod < 2)
    for (let i = 0; i < 26; i++) {
      const s = i % 2 ? 1 : -1,
        w = 0.35 + k.rnd() * 0.7;
      k.box([w * 1.4, w * 0.8, w], [s * (X - 1.3 - k.rnd() * 2.4), w * 0.3, -10 + k.rnd() * 13], i % 3 ? p : d, { ry: k.rnd() * 180, rx: k.rnd() * 26 - 13, rz: k.rnd() * 26 - 13, col: w > 0.7, cut: false });
    }
  for (const z of [15, -14.6]) k.lamp(0, 2.4, z, 4);
  k.spot(-2.2, 0.42, -Z + 1.5, 15);
  k.spot(X - 1.6, 0.0, 10.4, -90);
};
/** A family vault. */
export const vault: Plan = (k) => {
  const p = P('blocks', '#ddd5c3'),
    X = 2.0,
    Z = 2.6;
  k.wall([-X, Z], [X, Z], -1, 3.0, 0.4, p, p, [{ x: X, y: 0.02, w: 1.3, h: 2.25, jamb: p, fill: door({ kind: 'plank', leaf: '#4d5a50', frame: '#8d8a7c', open: 112 }) }]);
  k.wall([X, Z], [X, -Z], -1, 3.0, 0.4, p, p);
  k.wall([X, -Z], [-X, -Z], -1, 3.0, 0.4, p, p);
  k.wall([-X, -Z], [-X, Z], -1, 3.0, 0.4, p, p);
  cornice(k, X, Z, 2.7, CROWN, p);
  k.at(0, 0, Z + 0.35, 0, () => k.slab([[-X - 0.4, 3.1], [X + 0.4, 3.1], [0, 4.2]], Z * 2 + 0.7, p, { col: true }));
  for (const s of [-1, 1]) k.box([0.36, 2.7, 0.16], [s * (X - 0.24), 1.35, Z + 0.06], p);
  deck(k, -X + 0.4, X - 0.4, -Z + 0.4, Z - 0.4, 0.02, 0.3, P('slab', '#9a958a'), p);
  k.box([0.95, 0.8, 2.1], [0, 0.4, -0.7], P('slab', '#b9b4a8'), { col: true });
  k.box([1.1, 0.14, 2.25], [0, 0.87, -0.7], P('slab', '#cfcabd'));
  k.spot(0, 0.94, -0.9, 0);
};
