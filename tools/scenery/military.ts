/** Forward base, airfield, radar, dam: what an army and its engineers put into a valley. */
import { BERM } from './berm.ts';
import { ammoCrate, CARD, packingCase } from './crates.ts';
import { crater as hit, heap } from './debris.ts';
import { type Hole, type Kit, P, type Paint, type Plan, type V3 } from './kit.ts';
import { broken, type Gap } from './masonry.ts';
import { drape, NETS } from './netting.ts';
import { beam, deck, door, IRON, rail, roof, shadeOf, stairs, wallLamp, win, type WinStyle } from './parts.ts';
import { chair, shelf, shell, sign, table, text } from './shell.ts';
import { cushion, oblong, plump } from './soft.ts';

const conc = P('concrete', '#cfcabf'),
  conc2 = P('concrete', '#b9b4a8'),
  slab = P('slab', '#c9c5ba'),
  steel = P('plating', '#a7a5a0'),
  dark = P('paint', IRON),
  drab = P('paint', '#5f624a'),
  galv = P('paint', '#a9aca6'),
  soil = P('gravel', '#dcdcc8'),
  canvas = P('cloth', '#8b8768', { u: 2.4 }),
  canvasIn = P('cloth', '#85806a', { u: 2.4 }),
  bagC = ['#b0a383', '#a89a78', '#b9ad8f', '#a39776'],
  hole = P('flat', '#101110'),
  amber = '#ffcf87';

// ------------------------------------------------------------------ sandbags, gabions, walls
/** One filled sack lying along x: flat where it is sewn shut, full in the middle, no two quite alike. */
export function bag(k: Kit, x: number, y: number, z: number, ry = 0, s = 1) {
  const c = P('cloth', k.pick(bagC), { u: 0.5 }),
    fat = 0.93 + k.rnd() * 0.13,
    q = k.rnd() * 6.28;
  k.at(
    x,
    y,
    z,
    ry + k.rnd() * 6 - 3,
    () => {
      if (k.lod === 2) return k.box([0.5 * s, 0.17, 0.3], [0, 0, 0], c, { cut: false });
      const U = k.lod ? [-1, -0.9, 0, 0.9, 1] : [-1, -0.96, -0.82, -0.35, 0.35, 0.82, 0.96, 1],
        [n, m] = [U.length - 1, k.lod ? 7 : 10],
        pow = (v: number) => Math.sign(v) * Math.abs(v) ** 0.72,
        at = (u: number, a: number): V3 => {
          const e = Math.abs(u),
            // nothing at the seam, where both sides meet
            full = Math.max(0, 1 - e ** 10),
            lump = Math.sin(u * 4.3 + q) * Math.cos(a * 2 + q * 1.7) * 0.007 * full;
          return [
            u * 0.261 * s,
            pow(Math.sin(a)) * 0.094 * fat * Math.sqrt(full) + lump - 0.008 * (1 - e * e),
            pow(Math.cos(a)) * (0.158 - 0.03 * e ** 5) + lump,
          ];
        },
        v: { p: V3; n: V3; u: number; v: number }[] = [],
        t: number[] = [];
      for (let j = 0; j <= m; j++)
        for (let i = 0; i <= n; i++) {
          const u = U[i],
            // no corner of the round exactly on the axes, where the outline bends sharply
            a = ((j + 0.5) / m) * 2 * Math.PI,
            [o, p1, p2] = [at(u * 0.985, a), at(u * 0.985 + 0.012, a), at(u * 0.985, a + 0.03)],
            [d, e] = [p1.map((w, h) => w - o[h]), p2.map((w, h) => w - o[h])];
          v.push({
            p: at(u, a),
            n: [e[1] * d[2] - e[2] * d[1], e[2] * d[0] - e[0] * d[2], e[0] * d[1] - e[1] * d[0]],
            u: u * 0.261 * s,
            v: (j / m) * 0.8,
          });
          if (i < n && j < m) {
            const w = j * (n + 1) + i;
            t.push(w, w + n + 2, w + 1, w, w + n + 1, w + n + 2);
          }
        }
      k.mesh(v, t, c);
    },
    0,
    k.rnd() * 4 - 2,
  );
}
/** Courses of bags along an arc or a line. pts: x, z, direction */
export function bags(k: Kit, pts: [number, number, number][], rows: number, y0 = 0.08) {
  for (let r = 0; r < rows; r++)
    for (let i = r % 2; i < pts.length; i += 2) {
      const y = y0 + r * 0.165;
      bag(k, pts[i][0], y, pts[i][1], pts[i][2]);
      // where two of them are pressed together one cannot look through
      if (k.lod < 2 && i + 2 < pts.length) {
        const [x, z, ry] = pts[i + 1];
        k.at(x, y, z, ry, () => k.box([0.1, 0.13, 0.2], [0, 0, 0], P('cloth', bagC[1], { u: 0.5 }), { cut: false }));
      }
    }
}
export const line = (a: [number, number], b: [number, number]): [number, number, number][] => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
    n = Math.max(2, Math.round(l / 0.265)),
    ry = (Math.atan2(-(b[1] - a[1]), b[0] - a[0]) * 180) / Math.PI;
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, ry]);
};
const arcOf = (r: number, a0: number, a1: number): [number, number, number][] => {
  const n = Math.round((Math.abs(a1 - a0) * Math.PI * r) / 180 / 0.265);
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [Math.sin(a) * r, Math.cos(a) * r, (a * 180) / Math.PI];
  });
};
/**
 * A bulging cell of felt and wire mesh, full of earth. The felt stands a hand above the earth. `next` tells on which sides,
 * left and right, another cell goes on: those two share one wall. `under` another one, its earth need not be shaped.
 */
function cell(k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, next: [boolean, boolean], under = false) {
  const felt = P('gabion', shadeOf('#b3a688', 0.9 + k.rnd() * 0.18)),
    n = [4, 2, 1][k.lod],
    b = 0.07 + k.rnd() * 0.05,
    t = 0.014,
    earth = k.lod === 2 ? h : h - 0.07;
  k.at(x, y, z, 0, () => {
    k.whole(() => {
      for (let s = 0; s < 4; s++) {
        const L = s % 2 ? d : w,
          D = s % 2 ? w : d,
          shared = (s === 1 && next[1]) || (s === 3 && next[0]);
        // the wall between two cells belongs to the left one
        if (shared && (s === 3 || k.lod === 2)) continue;
        k.at(0, 0, 0, s * 90, () => {
          const front = D / 2 + (shared ? t / 2 : 0),
            back = front - t,
            q = (pts: V3[], nor: V3) => k.poly(pts, felt, { nor, ux: [1, 0, 0], uy: [0, 1, 0], cut: false, o: [s, 0] });
          if (shared)
            q(
              [
                [-L / 2, earth - 0.01, front],
                [L / 2, earth - 0.01, front],
                [L / 2, h, front],
                [-L / 2, h, front],
              ],
              [0, 0, 1],
            );
          else {
            const v: { p: V3; n: V3; u: number; v: number }[] = [],
              tri: number[] = [];
            for (let j = 0; j <= n; j++)
              for (let i = 0; i <= n; i++) {
                const u = i / n,
                  e = j / n,
                  f = 16 * u * (1 - u) * e * (1 - e),
                  gx = -b * 16 * (1 - 2 * u) * e * (1 - e),
                  gy = -b * 16 * (1 - 2 * e) * u * (1 - u);
                v.push({ p: [(u - 0.5) * L, e * h, front + f * b], n: [gx / L, gy / h, 1], u: u * L + s, v: e * h });
                if (i < n && j < n) {
                  const a = j * (n + 1) + i;
                  tri.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1);
                }
              }
            k.mesh(v, tri, felt);
          }
          if (k.lod === 2) return;
          q(
            [
              [L / 2, earth - 0.01, back],
              [-L / 2, earth - 0.01, back],
              [-L / 2, h, back],
              [L / 2, h, back],
            ],
            [0, 0, -1],
          );
          k.poly(
            [
              [-L / 2, h, front],
              [L / 2, h, front],
              [L / 2, h, back],
              [-L / 2, h, back],
            ],
            felt,
            { nor: [0, 1, 0], cut: false },
          );
        });
      }
      // earth, shovelled in and settled
      const m = under ? 1 : [7, 3, 1][k.lod],
        a = [k.rnd(), k.rnd(), k.rnd()].map((r) => r * 6.28),
        top = 0.07 + k.rnd() * 0.06,
        Y = (u: number, v: number) =>
          earth +
          (m === 1
            ? 0
            : (1 - u * u) * (1 - v * v) * top +
              0.012 * Math.sin(u * 5.1 + a[0]) * Math.cos(v * 4.3 + a[1]) +
              0.008 * Math.sin(u * 9.7 - v * 7.9 + a[2])),
        v: { p: V3; n: V3; u: number; v: number }[] = [],
        tri: number[] = [];
      for (let j = 0; j <= m; j++)
        for (let i = 0; i <= m; i++) {
          const [u, e] = [(i / m) * 2 - 1, (j / m) * 2 - 1],
            E = 0.02,
            sx = (Y(u + E, e) - Y(u - E, e)) / (E * w),
            sz = (Y(u, e + E) - Y(u, e - E)) / (E * d);
          v.push({ p: [(u * w) / 2, Y(u, e), (e * d) / 2], n: [-sx, 1, -sz], u: x + (u * w) / 2, v: (e * d) / 2 });
          if (i < m && j < m) {
            const c = j * (m + 1) + i;
            tri.push(c, c + m + 2, c + 1, c, c + m + 1, c + m + 2);
          }
        }
      k.mesh(v, tri, soil);
    });
    // coils that join one cell to the next
    if (k.lod === 0)
      for (const s of next[0] ? [1] : [-1, 1])
        for (const e of [-1, 1]) k.rod([(s * w) / 2, 0, (e * d) / 2], [(s * w) / 2, h + 0.03, (e * d) / 2], 0.013, P('rust', '#c9c3b8'), 5);
  });
}
export const hesco: Plan = (k) => {
    for (let i = 0; i < 4; i++) cell(k, -1.5 + i, 0, 0, 1.0, 1.4, 1.06, [i > 0, i < 3]);
    k.cbox([4, 1.7, 1.1], [0, 0.55, 0]);
  },
  /** two rows below, one above */
  hesco2: Plan = (k) => {
    for (let i = 0; i < 4; i++) cell(k, -1.5 + i, 0, 0, 1.0, 1.4, 1.5, [i > 0, i < 3], true);
    for (let i = 0; i < 4; i++) cell(k, -1.5 + i, 1.33, 0, 1.0, 1.38, 1.06, [i > 0, i < 3]);
    k.cbox([4, 1.7, 1.56], [0, 0.55, 0]);
    k.cbox([4, 1.35, 1.1], [0, 2.04, 0]);
  },
  /** Precast blast wall, two segments. */
  twall: Plan = (k) => {
    for (const s of [-1, 1])
      k.at(s, 0, 0, 0, () => {
        const c = P('concrete', shadeOf('#c6c1b5', 0.92 + k.rnd() * 0.14)),
          o: [number, number][] = [
            [-0.72, -0.3],
            [0.72, -0.3],
            [0.72, 0.22],
            [0.2, 0.62],
            [0.11, 3.45],
            [0.06, 3.5],
            [-0.06, 3.5],
            [-0.11, 3.45],
            [-0.2, 0.62],
            [-0.72, 0.22],
          ];
        k.at(0.985, 0, 0, 90, () => k.slab(o, 1.97, c));
        k.at(0, 0, 0, 0, () => {
          if (k.lod) return;
          for (const x of [-0.5, 0.5]) for (const z of [-1, 1]) k.box([0.2, 0.13, 0.02], [x, 2.75, z * 0.128], hole, { cut: false });
          for (const x of [-0.45, 0.45]) k.rod([x, 3.48, 0], [x, 3.62, 0], 0.02, P('rust', '#a98a78'), 5);
        });
      });
    k.cbox([4, 3.7, 0.36], [0, 1.65, 0]);
    k.cbox([4, 0.8, 1.44], [0, -0.1, 0]);
  };
/** Half ring of bags with room for two. */
export const nest: Plan = (k) => {
  bags(k, arcOf(1.75, -118, 118), 6);
  bags(k, arcOf(2.05, -110, 110), 3);
  for (let i = -5; i <= 5; i++) {
    const a = (i * 21 * Math.PI) / 180;
    k.cbox([0.72, 1.06, 0.72], [Math.sin(a) * 1.88, 0.5, Math.cos(a) * 1.88]);
  }
};
export const sandwall: Plan = (k) => {
  bags(k, line([-1.9, 0.16], [1.9, 0.16]), 3);
  bags(k, line([-1.95, -0.14], [1.95, -0.14]), 6);
  k.cbox([4.1, 1.06, 0.62], [0, 0.5, 0]);
};
/** Four metres of razor wire in coils, held by two stakes. */
export const wire: Plan = (k) => {
  const g = P('paint', '#a3a6a1'),
    n = [15, 11, 6][k.lod],
    m = [16, 10, 6][k.lod],
    way = Array.from({ length: n * m + 1 }, (_, i): V3 => {
      const t = (i / m) * 2 * Math.PI,
        // no coil is quite like the next
        r = 0.43 + 0.03 * Math.sin(t * 0.31) + 0.012 * Math.sin(t * 1.37);
      return [
        -2 + (i / (n * m)) * 4 + Math.sin(t * 0.5) * 0.05 + Math.cos(t) * 0.07,
        0.44 + Math.sin(t) * r - 0.02 * Math.sin(t * 0.23),
        Math.cos(t) * r * 1.04,
      ];
    });
  k.tube(way, k.lod ? 0.007 : 0.004, g, 3, { same: true });
  if (!k.lod)
    // blades: flat, with a point on either side
    k.slim(0.005, () => {
      const at = (t: number): V3 => {
        const i = Math.min(way.length - 2, Math.floor(t)),
          f = t - i;
        return [0, 1, 2].map((h) => way[i][h] + (way[i + 1][h] - way[i][h]) * f) as V3;
      };
      for (let i = 0.4; i < n * m; i += 0.93) {
        const c = at(i),
          e = at(i + 0.02),
          d = [e[0] - c[0], e[1] - c[1], e[2] - c[2]],
          l = Math.hypot(...d),
          t = d.map((q) => q / l),
          a = i * 2.4,
          // at right angles to the wire, turned a little further each time
          h = Math.hypot(t[0], t[2]) || 1,
          u = [t[2] / h, 0, -t[0] / h],
          w = [t[1] * u[2], t[2] * u[0] - t[0] * u[2], -t[1] * u[0]],
          v = u.map((q, j) => q * Math.cos(a) + w[j] * Math.sin(a)),
          pt = (x: number, y: number): V3 => [c[0] + t[0] * x + v[0] * y, c[1] + t[1] * x + v[1] * y, c[2] + t[2] * x + v[2] * y];
        k.poly([pt(-0.026, 0.013), pt(-0.012, 0), pt(-0.026, -0.013), pt(0.026, -0.013), pt(0.012, 0), pt(0.026, 0.013)], g, {
          cut: false,
        });
      }
    });
  for (const x of [-1.9, 1.9]) k.rod([x, -0.7, 0], [x, 1.15, 0], 0.022, P('rust', '#8d6d5c'), 6, true);
};
/** Diamond mesh of galvanised wire in an upright rectangle. */
const links = (k: Kit, x0: number, y0: number, x1: number, y1: number, d: number, r: number) => {
  const H = y1 - y0;
  let i = 0;
  for (let x = x0 - H + d / 2; x < x1; x += d, i++)
    for (const s of [0, 1]) {
      // one of the slanting wires, cut off at the sides
      const a = Math.max(x, x0),
        b = Math.min(x + H, x1);
      if (b - a < 0.03) continue;
      const up = (q: number) => (s ? y1 - (q - x) : y0 + (q - x));
      k.woven(i, () => k.rod([a, up(a), s * r], [b, up(b), s * r], r, galv, 3));
    }
};
export const chainlink: Plan = (k) => {
    const g = galv,
      H = 2.4;
    for (const x of [-2, 2]) {
      k.tube(
        [
          [x, -0.9, 0],
          [x, H, 0],
          [x, H + 0.32, 0.3],
        ],
        [0.035, 0.035, 0.026],
        g,
        8,
        { caps: true },
      );
      k.rod([x, 0.02, 0.035], [x, H - 0.05, 0.035], 0.006, g, 4);
    }
    k.rod([-2, H - 0.05, 0], [2, H - 0.05, 0], k.lod ? 0.03 : 0.022, g, 6);
    if (k.lod === 0) links(k, -2, 0.04, 2, H - 0.05, 0.11, 0.0028);
    if (k.lod < 2)
      for (let i = 0; i < 3; i++) k.rod([-2, H + 0.1 + i * 0.1, 0.09 + i * 0.1], [2, H + 0.1 + i * 0.1, 0.09 + i * 0.1], 0.004, g, 3);
    k.cbox([4, H + 0.3, 0.06], [0, H / 2, 0], true);
  },
  chaingate: Plan = (k) => {
    const g = galv;
    for (const s of [-1, 1]) {
      k.rod([s * 3, -0.5, 0], [s * 3, 2.9, 0], 0.07, g, 10, true);
      k.at(s * 2.95, 0, 0, s * -78, () => {
        const x0 = Math.min(0, -s * 2.8),
          x1 = Math.max(0, -s * 2.8);
        // the frame goes round in one piece, with a bar across the middle
        k.tube(
          [
            [x0, 0.24, 0],
            [x0, 2.24, 0],
            [x0 + 0.06, 2.3, 0],
            [x1 - 0.06, 2.3, 0],
            [x1, 2.24, 0],
            [x1, 0.24, 0],
            [x1 - 0.06, 0.18, 0],
            [x0 + 0.06, 0.18, 0],
          ],
          0.026,
          g,
          8,
          { closed: true },
        );
        k.rod([x0, 1.2, 0], [x1, 1.2, 0], 0.022, g, 6);
        if (k.lod === 0) links(k, x0 + 0.02, 0.2, x1 - 0.02, 2.28, 0.11, 0.0028);
        k.at(-s * 1.4, 1.5, 0.04, 0, () =>
          sign(k, ['RESTRICTED AREA', 'KEEP OUT'], 0.9, 0.5, '#d9d6cc', '#8d231c', { f: 'sans', size: 0.085 }),
        );
        k.cbox([2.8, 2.3, 0.06], [-s * 1.4, 1.2, 0], true);
      });
      k.cbox([0.16, 3, 0.16], [s * 3, 1.4, 0]);
    }
  };

// ------------------------------------------------------------------ gate
export const booth: Plan = (k) => {
    const X = 1.1,
      H = 2.5,
      c = P('profile', '#b3b49c'),
      st: WinStyle = { frame: '#3d4148', nx: 1, ny: 1, recess: 0.03, sill: null },
      W = (x: number): Hole => ({ x, y: 1.0, w: 1.4, h: 1.0, fill: win(st) });
    k.wall([-X, X], [X, X], 0, H, 0.08, c, P('siding', '#c9c4b2', { u: 0.5 }), [W(1.1)]);
    k.wall([X, X], [X, -X], 0, H, 0.08, c, P('siding', '#c9c4b2', { u: 0.5 }), [W(1.1)]);
    k.wall([X, -X], [-X, -X], 0, H, 0.08, c, P('siding', '#c9c4b2', { u: 0.5 }), [
      { x: 1.1, y: 0.03, w: 1.0, h: 2.1, fill: door({ leaf: '#5a5f56', frame: '#3d4148', open: 105 }) },
    ]);
    k.wall([-X, -X], [-X, X], 0, H, 0.08, c, P('siding', '#c9c4b2', { u: 0.5 }), [W(1.1)]);
    k.box([X * 2 + 0.7, 0.12, X * 2 + 0.7], [0, H + 0.06, 0], P('profile', '#8f9184'), { col: true });
    k.box([X * 2 + 0.1, 0.16, X * 2 + 0.1], [0, -0.05, 0], conc, { col: true });
    k.box([1.5, 0.05, 0.42], [0, 0.95, X - 0.3], P('timber', '#a58f70'), { col: true });
    k.lamp(0, 2.2, 0, 3);
    if (k.lod === 0) k.box([0.6, 0.04, 0.12], [0, H - 0.06, 0], P('flat', '#f4f1e6', { g: 0.8 }), { cut: false });
    bags(k, line([-1.5, X + 0.42], [1.5, X + 0.42]), 5);
    bags(k, line([-X - 0.42, 1.4], [-X - 0.42, -0.6]), 5);
    k.cbox([3.2, 0.9, 0.4], [0, 0.42, X + 0.42]);
    k.cbox([0.4, 0.9, 2.2], [-X - 0.42, 0.42, 0.4]);
    k.spot(0.4, 0.05, 0.1, 180);
  },
  boom: Plan = (k) => {
    k.box([0.4, 1.05, 0.4], [-3.4, 0.5, 0], P('paint', '#c9a43a'), { col: true });
    k.box([0.7, 0.5, 0.3], [-4.0, 1.15, 0], conc2, { cut: false });
    k.at(
      -3.4,
      1.15,
      0,
      0,
      () => {
        for (let i = 0; i < 10; i++)
          k.box([0.68, 0.11, 0.06], [i * 0.68, 0, 0.24], P('flat', i % 2 ? '#b8312a' : '#e6e3da'), { cut: false });
        k.box([0.22, 0.5, 0.02], [3.4, -0.2, 0.29], P('flat', '#b8312a'), { cut: false });
        k.at(3.4, -0.02, 0.28, 0, () => sign(k, ['STOP'], 0.62, 0.62, '#a92a22', '#f0ece2', { f: 'sans', size: 0.2, both: true }));
      },
      0,
      2,
    );
    k.box([0.14, 1.1, 0.14], [3.35, 0.55, 0.24], P('paint', '#c9a43a'), { cut: false });
    k.cbox([6.8, 0.3, 0.2], [0, 1.2, 0.24]);
  };

// ------------------------------------------------------------------ tents
const X6 = 3.1;
function frameTent(k: Kit, L: number, inside: () => void, o: { cross?: boolean } = {}) {
  const Z = L / 2,
    H = 1.95,
    R = 3.05,
    // the roof's edge at some distance from the middle, and how far it stands out over the ends
    slope = (x: number) => R - ((R - H + 0.06) * x) / (X6 + 0.16) - 0.012,
    OUT = 0.13,
    side = (s: number, z0: number, z1: number, p: Paint, f: number) => {
      const w: V3[] = [
          [s * X6, 0, z1],
          [s * X6, 0, z0],
          [s * (X6 - 0.05), H, z0],
          [s * (X6 - 0.05), H, z1],
        ],
        r: V3[] = [
          [s * (X6 + 0.16), H - 0.06, z1 + OUT],
          [s * (X6 + 0.16), H - 0.06, z0 - OUT],
          [0, R, z0 - OUT],
          [0, R, z1 + OUT],
        ],
        d = f * s > 0;
      k.canvas = 0.24;
      for (const q of [w, r])
        k.poly(
          (d ? q : [...q].reverse()).map(([x, y, z]): V3 => [f > 0 ? x : x * 0.985, f > 0 ? y : y - 0.03, z]),
          p,
          { ux: [0, 0, 1], uy: q === w ? [0, 1, 0] : [-s * 0.9, 0.4, 0] },
        );
    };
  for (const s of [-1, 1]) {
    side(s, -Z, Z, canvas, 1);
    side(s, -Z, Z, canvasIn, -1);
    k.cbox([0.1, H, L], [s * X6, H / 2, 0]);
    k.cpoly([
      [s * (X6 + 0.16), H - 0.06, Z],
      [s * (X6 + 0.16), H - 0.06, -Z],
      [0, R, -Z],
      [0, R, Z],
    ]);
    // windows with their blinds rolled up
    if (k.lod < 2)
      for (let z = -Z + 1.5; z < Z - 0.8; z += 2.4) {
        k.box([0.02, 0.62, 0.85], [s * (X6 + 0.005), 1.22, z], P('flat', '#2a2c25'), { cut: false });
        k.rod([s * (X6 + 0.05), 1.58, z - 0.5], [s * (X6 + 0.05), 1.58, z + 0.5], 0.05, canvas, 7, true);
      }
    // guy ropes and pegs
    if (k.lod === 0)
      for (let z = -Z; z <= Z + 0.01; z += L / Math.round(L / 2.2)) {
        k.rod([s * (X6 + 0.12), H - 0.05, z], [s * (X6 + 1.35), 0.03, z], 0.007, P('flat', '#6a6650'), 3);
        k.rod([s * (X6 + 1.3), 0.12, z], [s * (X6 + 1.4), -0.05, z], 0.014, steel, 4);
      }
  }
  // the ends: open in the middle, flaps tied back
  for (const e of [-1, 1])
    k.at(0, 0, e * Z, e > 0 ? 0 : 180, () => {
      for (const s of [-1, 1]) {
        const p: V3[] = [
            [s * X6, 0, 0],
            [s * X6, slope(X6), 0],
            [s * 0.75, slope(0.75), 0],
            [s * 0.75, 0, 0],
          ],
          top: V3[] = [
            [0, slope(0), 0],
            [0, 2.05, 0],
            [s * 0.75, 2.05, 0],
            [s * 0.75, slope(0.75), 0],
          ];
        for (const q of [p, top]) {
          k.poly(s < 0 ? [...q].reverse() : q, canvas, { nor: [0, 0, 1] });
          k.poly(
            (s < 0 ? q : [...q].reverse()).map(([x, y]): V3 => [x, y, -0.03]),
            canvasIn,
            { nor: [0, 0, -1] },
          );
        }
        k.cbox([X6 - 0.75, 2.4, 0.08], [s * (X6 + 0.75) * 0.5, 1.2, 0]);
        if (k.lod < 2)
          k.lathe(
            [
              [0.07, 0],
              [0.12, 0.6],
              [0.07, 1.15],
              [0.16, 2.05],
            ],
            [s * 0.86, 0, 0.06],
            canvas,
            7,
          );
      }
      k.cbox([1.5, 0.8, 0.08], [0, 2.5, 0]);
    });
  // frame
  if (k.lod < 2)
    for (let z = -Z + 0.06; z <= Z; z += (L - 0.12) / Math.round(L / 2.4))
      for (const s of [-1, 1]) {
        k.rod([s * (X6 - 0.09), 0, z], [s * (X6 - 0.12), H - 0.05, z], 0.022, steel, 6);
        k.rod([s * (X6 - 0.12), H - 0.05, z], [0, R - 0.1, z], 0.022, steel, 6);
      }
  k.box([X6 * 2 - 0.1, 0.05, L - 0.1], [0, 0.015, 0], P('planks', '#a39680'), { skip: 'y' });
  // the first-aid sign, a cloth laid on each side of the roof
  if (o.cross)
    for (const s of [-1, 1])
      k.at(s * 1.75, slope(1.75) + 0.012, 0, s * 90, () => {
        const pitch = (Math.atan2(R - H + 0.06, X6 + 0.16) * 180) / Math.PI;
        k.at(
          0,
          0,
          0,
          0,
          () => {
            for (const [w, h, c, d] of [
              [1.6, 1.6, '#2f6b4a', 0.008],
              [1.08, 0.34, '#dcdacf', 0.013],
              [0.34, 1.08, '#dcdacf', 0.013],
            ] as const)
              k.box([w, h, 0.006], [0, 0, d], P('cloth', c), { cut: false, skip: 'z' });
          },
          pitch - 90,
        );
      });
  for (let z = -Z + 2; z < Z; z += 4) {
    if (k.lod === 0) k.box([0.12, 0.06, 0.9], [0, R - 0.26, z], P('flat', '#f6f0dc', { g: 0.85 }), { cut: false });
    k.lamp(0, R - 0.6, z, 4.5);
  }
  inside();
}
/** A camp bed: canvas between two poles on crossed legs, a pillow, a blanket laid over it with its end turned back. */
export function cotAt(k: Kit, x: number, z: number, ry = 0, y = 0.04, blanket = '#565a45') {
  if (k.lod === 2) return;
  const wool = P('cloth', blanket, { u: 0.8 }),
    linen = P('cloth', '#b9b4a2', { u: 0.6 }),
    bed = P('cloth', '#76745a'),
    // lying down: what was the front looks up, what was up points away from the feet
    flat = (yy: number, zz: number, f: () => void, turn = 0) => k.at(0, yy, zz, turn, f, -90);
  k.at(x, y, z, ry, () => {
    // canvas, sewn round both poles, sagging a little
    const n = k.lod ? 2 : 6,
      half = 0.365,
      sag = (u: number) => 0.425 - 0.035 * (1 - u * u),
      v: { p: V3; n: V3; u: number; v: number }[] = [],
      tri: number[] = [];
    for (const side of [1, -1])
      for (let i = 0; i <= n; i++)
        for (const e of [-1, 1]) {
          const u = (i / n) * 2 - 1,
            s = (0.07 * u) / half;
          v.push({ p: [u * half, sag(u) + side * 0.004, e * 0.96], n: [-s * side, side, 0], u: u * half, v: e * 0.96 });
        }
    for (const side of [0, 1])
      for (let i = 0; i < n; i++) {
        const c = side * (n + 1) * 2 + i * 2;
        if (side) tri.push(c, c + 2, c + 3, c, c + 3, c + 1);
        else tri.push(c, c + 3, c + 2, c, c + 1, c + 3);
      }
    k.whole(() => k.mesh(v, tri, bed));
    for (const s of [-1, 1]) {
      k.rod([s * half, 0.425, -0.99], [s * half, 0.425, 0.99], 0.02, bed, 8);
      if (k.lod) continue;
      for (const e of [-1, 1]) k.rod([s * half, 0.425, e * 0.985], [s * half, 0.425, e * 1.0], 0.017, steel, 8);
      for (const z2 of [-0.8, 0, 0.8]) {
        k.rod([s * 0.35, 0.41, z2 + s * 0.012], [-s * 0.31, 0.01, z2 + s * 0.012], 0.0125, steel, 6);
        k.box([0.05, 0.014, 0.05], [-s * 0.312, 0.007, z2 + s * 0.012], dark, { cut: false });
      }
    }
    flat(0.418, 0.36, () =>
      cushion(
        k,
        oblong(0.755, 1.2, 0.03, k.lod ? 1 : 3),
        k.lod
          ? [
              [0.96, 0.02],
              [0, 0.012],
            ]
          : [
              [0.99, 0.012],
              [0.955, 0.021],
              [0.8, 0.022],
              [0, 0.012],
            ],
        [[0, 0.004]],
        wool,
      ),
    );
    if (!k.lod)
      flat(0.437, -0.13, () =>
        cushion(
          k,
          oblong(0.75, 0.2, 0.02, 2),
          [
            [0.985, 0.01],
            [0.93, 0.017],
            [0, 0.006],
          ],
          [[0, 0.004]],
          linen,
        ),
      );
    flat(
      0.43,
      -0.72,
      () =>
        cushion(
          k,
          oblong(0.48, 0.32, 0.075, k.lod ? 1 : 4),
          plump(0.075, k, 0.5),
          [
            [0.9, 0.015],
            [0, 0.02],
          ],
          linen,
        ),
      4,
    );
    k.cbox([0.74, 0.5, 1.96], [0, 0.25, 0]);
  });
}
function crateOf(k: Kit, x: number, y: number, z: number, ry = 0, s = 1) {
  ammoCrate(k, x, y, z, ry, { s: s * 1.1 });
}
export const cot: Plan = (k) => cotAt(k, 0, 0, 0, 0);
export const gp_tent: Plan = (k) =>
  frameTent(k, 10, () => {
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) cotAt(k, s * 2.0, -3.7 + i * 2.35, s * 90, 0.04, i % 2 ? '#565a45' : '#6b604a');
    crateOf(k, -2.7, 0.04, -2.6, 84, 0.8);
    crateOf(k, 2.7, 0.04, 2.1, 95, 0.8);
    k.spot(2.5, 0.05, -2.5, -90);
  });
export const ops_tent: Plan = (k) =>
  frameTent(k, 10, () => {
    mapAt(k, 0, 0.6, 0.04, 0);
    screens(k, -2.55, -1.4, 0.04, 90, 2);
    screens(k, -2.55, 2.6, 0.04, 90, 2);
    radioAt(k, 2.5, -1.2, 0.04, -90, 0.68);
    board(k, 2.9, 1.9, 0.04, -90);
    for (const [x, z, r] of [
      [-1.7, -1.4, 100],
      [-1.7, 2.4, 80],
      [1.7, -1.1, -95],
    ])
      chair(k, x, z, r, '#4f5348', 0.04);
    crateOf(k, 2.4, 0.04, 3.9, 80);
    k.spot(-2.3, 0.05, -3.9, 45);
  });
export const aid_tent: Plan = (k) =>
  frameTent(
    k,
    10,
    () => {
      for (let i = 0; i < 3; i++) {
        cotAt(k, -2.0, -3.4 + i * 2.7, -90, 0.04, '#b9b8ad');
        if (k.lod === 0) {
          k.rod([-2.75, 0.04, -4.1 + i * 2.7], [-2.75, 1.85, -4.1 + i * 2.7], 0.012, steel, 5);
          k.box([0.12, 0.2, 0.05], [-2.72, 1.7, -4.1 + i * 2.7], P('glass', '#c9d3cf'), { cut: false });
        }
      }
      if (k.lod < 2) {
        table(k, 1.9, 0, 90, 2.0, 0.75, '#b9b7ad', 0.04);
        k.box([1.9, 0.05, 0.62], [1.9, 0.84, 0], P('cloth', '#5f7f74'), { cut: false, ry: 90 });
      }
      shelf(k, 2.7, 3.2, -90, 0.04, 1.8, 1.7, '#8f918b', 'jars');
      shelf(k, 2.7, -3.2, -90, 0.04, 1.8, 1.7, '#8f918b', 'jars');
      k.spot(1.6, 0.05, -4.1, -30);
    },
    { cross: true },
  );

// ------------------------------------------------------------------ staff work
export function mapAt(k: Kit, x: number, z: number, y = 0, ry = 0) {
  if (k.lod === 2) return;
  k.at(x, y, z, ry, () => {
    table(k, 0, 0, 0, 2.6, 1.5, '#7f7868');
    if (k.lod) k.box([2.6, 0.06, 1.5], [0, 0.76, 0], P('timber', '#7f7868'), { cut: false });
    k.box([2.3, 0.008, 1.25], [0, 0.792, 0], P('stucco', '#ddd5bd'), { cut: false, skip: 'y' });
    if (k.lod) return;
    const ink = (c: string) => P('flat', c);
    // hills, river and roads of the glen, as a staff draughtsman would put them
    for (const [cx, cz, r] of [
      [-0.75, -0.35, 0.2],
      [-0.75, -0.35, 0.13],
      [-0.75, -0.35, 0.06],
      [0.7, 0.36, 0.2],
      [0.7, 0.36, 0.12],
      [0.25, -0.4, 0.14],
    ])
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * 2 * Math.PI,
          b = ((i + 1) / 18) * 2 * Math.PI,
          w = (t: number) => r * (1 + 0.16 * Math.sin(t * 3 + cx * 9));
        strip(
          k,
          [cx + Math.cos(a) * w(a), cz + Math.sin(a) * w(a)],
          [cx + Math.cos(b) * w(b), cz + Math.sin(b) * w(b)],
          0.004,
          0.799,
          ink('#a08a66'),
        );
      }
    const way = (p: [number, number][], w: number, c: string) => p.slice(1).forEach((q, i) => strip(k, p[i], q, w, 0.8, ink(c)));
    way(
      [
        [-1.1, -0.1],
        [-0.7, 0.02],
        [-0.35, 0.05],
        [0.05, 0.16],
        [0.4, 0.1],
        [1.1, 0.2],
      ],
      0.02,
      '#6f93a3',
    );
    way(
      [
        [-1.0, 0.5],
        [-0.4, 0.4],
        [0, 0.3],
        [0.1, -0.1],
        [0.5, -0.3],
        [1.1, -0.35],
      ],
      0.008,
      '#8d3a2c',
    );
    for (const [mx, mz, c] of [
      [-0.2, 0.3, '#2f5f8a'],
      [0.12, 0.42, '#2f5f8a'],
      [-0.5, -0.2, '#a62a22'],
      [0.35, -0.2, '#a62a22'],
      [0.62, 0.1, '#a62a22'],
    ] as const)
      k.box([0.07, 0.03, 0.05], [mx, 0.812, mz], P('paint', c), { cut: false });
    k.rod([-0.9, 0.81, 0.45], [-0.65, 0.81, 0.5], 0.006, P('paint', '#c9a43a'), 5);
    k.scan('classic_laptop', 0.95, 0.795, -0.42, -25, { s: 0.75 });
    k.cyl(0.04, 0.1, [0.75, 0.84, 0.48], P('paint', '#e6e2d8'), 9);
  });
}
function strip(k: Kit, a: [number, number], b: [number, number], w: number, y: number, p: Paint) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
    nx = (-(b[1] - a[1]) / l) * w * 0.5,
    nz = ((b[0] - a[0]) / l) * w * 0.5;
  k.poly(
    [
      [a[0] + nx, y, a[1] + nz],
      [b[0] + nx, y, b[1] + nz],
      [b[0] - nx, y, b[1] - nz],
      [a[0] - nx, y, a[1] - nz],
    ],
    p,
    { cut: false, nor: [0, 1, 0] },
  );
}
type Shown = 'map' | 'log' | 'radar';
/** What a screen of 56 by 33 centimetres shows: a map with units on it, a log, a radar picture. */
function shown(k: Kit, kind: Shown) {
  const lit = (c: string, g = 0.55) => P('flat', c, { g }),
    flat = (pts: [number, number][], z: number, c: string, g?: number) =>
      k.poly(
        pts.map(([x, y]): V3 => [x, y, 0.026 + z * 0.0008]),
        lit(c, g),
        { cut: false, nor: [0, 0, 1] },
      ),
    bar = (x: number, y: number, w: number, h: number, z: number, c: string, g?: number) =>
      flat(
        [
          [x, y],
          [x + w, y],
          [x + w, y + h],
          [x, y + h],
        ],
        z,
        c,
        g,
      ),
    way = (p: [number, number][], w: number, z: number, c: string, g?: number) =>
      p.slice(1).forEach(([x1, y1], i) => {
        const [x0, y0] = p[i],
          l = Math.hypot(x1 - x0, y1 - y0),
          [nx, ny] = [((y0 - y1) / l) * w * 0.5, ((x1 - x0) / l) * w * 0.5];
        flat(
          [
            [x0 - nx, y0 - ny],
            [x1 - nx, y1 - ny],
            [x1 + nx, y1 + ny],
            [x0 + nx, y0 + ny],
          ],
          z,
          c,
          g,
        );
      }),
    // text too small to read from where one stands
    lines = (x: number, y: number, w: number, n: number, d: number, c: string) => {
      for (let i = 0; i < n; i++) bar(x, y - i * d, w * (0.45 + 0.55 * k.rnd()), d * 0.34, 1, c, 0.45);
    };
  // left, right, foot and head of the picture
  const [L, T] = [-0.28, 0.5];
  k.box([0.56, 0.33, 0.004], [0, 0.335, 0.0235], lit({ map: '#27322d', log: '#1b2120', radar: '#101b15' }[kind], 0.4), {
    cut: false,
    skip: 'z',
  });
  if (k.lod) return;
  bar(L, T - 0.018, 0.56, 0.018, 1, '#39443f', 0.45);
  lines(L + 0.008, T - 0.0115, 0.12, 1, 0.014, '#aab5ad');
  if (kind === 'log') {
    for (let i = 0; i < 13; i++) {
      const y = T - 0.04 - i * 0.021,
        now = i === 9;
      if (now) bar(L + 0.006, y - 0.006, 0.4, 0.019, 1, '#5b4a22', 0.5);
      bar(L + 0.012, y, 0.034, 0.0065, 2, now ? '#e9c070' : '#7f8c86');
      bar(L + 0.062, y, 0.09 + k.rnd() * 0.22, 0.0065, 2, now ? '#e9c070' : '#b6c1ba');
    }
    bar(0.15, 0.18, 0.0012, 0.29, 1, '#3f4a45');
    lines(0.162, T - 0.042, 0.1, 5, 0.018, '#8d9992');
    lines(0.162, T - 0.16, 0.1, 7, 0.018, '#8d9992');
    return;
  }
  bar(0.162, 0.17, 0.118, 0.312, 1, kind === 'map' ? '#1c2421' : '#16241c', 0.4);
  lines(0.172, T - 0.04, 0.095, 6, 0.018, kind === 'map' ? '#93a099' : '#7fa88a');
  lines(0.172, T - 0.18, 0.095, 6, 0.018, kind === 'map' ? '#93a099' : '#7fa88a');
  if (kind === 'map') {
    // two hills, each a few heights
    for (const [cx, cy, r] of [
      [-0.19, 0.41, 0.055],
      [0.07, 0.25, 0.066],
      [-0.03, 0.44, 0.034],
    ])
      for (const [f, c] of [
        [1, '#324038'],
        [0.68, '#3d4c42'],
        [0.36, '#4a594c'],
      ] as const)
        flat(
          Array.from({ length: 14 }, (_, i): [number, number] => {
            const a = (i / 14) * 2 * Math.PI,
              q = r * f * (1 + 0.2 * Math.sin(a * 2 + cx * 20) + 0.1 * Math.sin(a * 3 + cy * 30));
            return [cx + Math.cos(a) * q * 1.3, cy + Math.sin(a) * q * 0.8];
          }),
          2 - f,
          c,
          0.42,
        );
    for (let i = 1; i < 7; i++) bar(L + i * 0.0632, 0.17, 0.0009, 0.312, 2.5, '#485650', 0.35);
    for (let i = 1; i < 5; i++) bar(L, 0.17 + i * 0.0632, 0.442, 0.0009, 2.5, '#485650', 0.35);
    way(
      [
        [-0.28, 0.33],
        [-0.2, 0.315],
        [-0.12, 0.33],
        [-0.05, 0.3],
        [0.02, 0.32],
        [0.09, 0.355],
        [0.162, 0.35],
      ],
      0.006,
      3,
      '#4d7f98',
    );
    way(
      [
        [-0.24, 0.17],
        [-0.2, 0.24],
        [-0.11, 0.27],
        [-0.05, 0.36],
        [0.04, 0.39],
        [0.12, 0.482],
      ],
      0.0028,
      4,
      '#b9ad86',
    );
    for (const [x, y] of [
      [-0.21, 0.2],
      [-0.175, 0.228],
      [-0.13, 0.215],
    ])
      bar(x, y, 0.019, 0.012, 5, '#7db4dc', 0.75);
    for (const [x, y] of [
      [-0.04, 0.4],
      [0.05, 0.35],
      [0.1, 0.42],
      [0.085, 0.28],
    ])
      flat(
        [
          [x - 0.0085, y],
          [x, y - 0.0085],
          [x + 0.0085, y],
          [x, y + 0.0085],
        ],
        5,
        '#e0705c',
        0.75,
      );
    return;
  }
  const c: [number, number] = [-0.06, 0.326],
    R = 0.148;
  flat(
    [
      c,
      ...Array.from({ length: 6 }, (_, i): [number, number] => [c[0] + Math.cos(0.5 + i * 0.11) * R, c[1] + Math.sin(0.5 + i * 0.11) * R]),
    ],
    1,
    '#1f4a31',
    0.55,
  );
  for (const r of [R, R * 0.66, R * 0.33])
    way(
      Array.from({ length: 33 }, (_, i): [number, number] => [c[0] + Math.cos(i * 0.19635) * r, c[1] + Math.sin(i * 0.19635) * r]),
      0.0016,
      2,
      '#4c8a62',
    );
  bar(c[0] - R, c[1] - 0.0006, R * 2, 0.0012, 2, '#4c8a62');
  bar(c[0] - 0.0006, c[1] - R, 0.0012, R * 2, 2, '#4c8a62');
  for (const [a, r] of [
    [0.8, 0.6],
    [2.3, 0.42],
    [3.9, 0.8],
    [4.3, 0.74],
    [5.6, 0.3],
  ])
    bar(c[0] + Math.cos(a) * r * R, c[1] + Math.sin(a) * r * R, 0.007, 0.004, 3, '#c9f2cf', 0.85);
}
/** Desks in a row with lit screens. */
export function screens(k: Kit, x: number, z: number, y = 0, ry = 0, n = 2, on: Shown[] = ['map', 'log']) {
  if (k.lod === 2) return;
  k.at(x, y, z, ry, () => {
    const L = n * 0.95;
    k.box([L, 0.04, 0.75], [0, 0.75, 0], P('paint', '#8d8f8a'), { cut: false });
    for (const s of [-1, 1]) k.box([0.04, 0.74, 0.7], [s * (L / 2 - 0.04), 0.37, 0], P('paint', '#6b6d69'), { cut: false });
    k.box([L - 0.1, 0.34, 0.025], [0, 0.54, -0.3], P('paint', '#6b6d69'), { cut: false });
    k.cbox([L, 0.8, 0.75], [0, 0.4, 0]);
    for (let i = 0; i < n; i++)
      k.at(-L / 2 + (i + 0.5) * 0.95, 0.77, -0.16, (i % 2 ? -1 : 1) * 5, () => {
        k.box([0.6, 0.38, 0.036], [0, 0.33, 0], P('paint', '#1d1f20'), { cut: false });
        shown(k, on[i % on.length]);
        if (k.lod) return;
        k.box([0.34, 0.22, 0.03], [0, 0.33, -0.03], P('paint', '#1d1f20'), { cut: false });
        k.box([0.06, 0.2, 0.03], [0, 0.1, -0.05], P('paint', '#1d1f20'), { cut: false });
        k.box([0.24, 0.012, 0.18], [0, 0.006, -0.02], P('paint', '#1d1f20'), { cut: false });
        // keyboard with its rows of keys, and a mouse
        k.at(0, 0, 0.32, 0, () => {
          k.box([0.42, 0.018, 0.14], [0, 0.01, 0], P('paint', '#26282a'), { cut: false });
          for (let q = 0; q < 5; q++)
            k.box([0.4 - (q === 4 ? 0.16 : 0), 0.006, 0.02], [0, 0.021, -0.052 + q * 0.026], P('paint', '#3a3d40'), { cut: false });
          k.box([0.055, 0.03, 0.095], [0.29, 0.015, 0.01], P('paint', '#26282a'), { cut: false });
        });
      });
  });
}
export function radioAt(k: Kit, x: number, z: number, y = 0, ry = 0, aerial = 1) {
  if (k.lod === 2) return;
  k.at(x, y, z, ry, () => {
    table(k, 0, 0, 0, 1.5, 0.7, '#6d6a5c');
    k.box([0.62, 0.4, 0.4], [-0.3, 0.99, -0.05], drab, { cut: false });
    k.box([0.5, 0.26, 0.36], [0.38, 0.92, -0.05], drab, { cut: false });
    if (k.lod) return;
    k.box([0.56, 0.34, 0.01], [-0.3, 0.99, 0.152], P('paint', '#26282a'), { cut: false });
    k.box([0.2, 0.09, 0.005], [-0.42, 1.07, 0.16], P('flat', amber, { g: 0.7 }), { cut: false });
    for (let i = 0; i < 4; i++) k.cyl(0.026, 0.03, [-0.5 + i * 0.13, 0.9, 0.17], P('paint', '#c9c6bc'), 9, { rx: 90 });
    for (let i = 0; i < 5; i++) k.box([0.36, 0.012, 0.004], [0.38, 0.84 + i * 0.035, 0.135], hole, { cut: false });
    k.lathe(
      [
        [0.05, -0.02],
        [0.05, 0.02],
        [0.03, 0.03],
      ],
      [0.1, 0.83, 0.2],
      P('paint', '#1d1f20'),
      10,
    );
    k.rod([-0.55, 1.19, -0.2], [-0.55 - 0.07 * aerial, 1.19 + aerial, -0.22], 0.006, dark, 4);
  });
}
function board(k: Kit, x: number, z: number, y = 0, ry = 0) {
  if (k.lod === 2) return;
  k.at(x, y - 0.18, z, ry, () => {
    for (const s of [-1, 1]) {
      k.box([0.05, 1.8, 0.04], [s * 0.8, 1.08, -0.04], P('timber', '#7d6b52'), { cut: false });
      k.box([0.06, 0.04, 0.5], [s * 0.8, 0.2, -0.02], P('timber', '#7d6b52'), { cut: false });
    }
    k.box([1.9, 1.15, 0.04], [0, 1.45, 0], P('timber', '#8d7a5e'), { cut: false });
    k.box([1.8, 1.05, 0.01], [0, 1.45, 0.023], P('carpet', '#8a7356'), { cut: false });
    if (k.lod) return;
    for (const [px, py, w, h, r] of [
      [-0.6, 1.62, 0.42, 0.55, 2],
      [-0.12, 1.7, 0.3, 0.22, -3],
      [-0.1, 1.35, 0.26, 0.34, 1],
      [0.32, 1.66, 0.22, 0.28, 4],
      [0.65, 1.55, 0.3, 0.4, -2],
      [0.3, 1.2, 0.34, 0.24, -1],
      [-0.62, 1.14, 0.3, 0.2, 2],
    ])
      k.box([w, h, 0.004], [px, py, 0.032], P('stucco', k.pick(['#e6dfcc', '#d9d6cc', '#cfc3a6'])), { cut: false, rz: r });
    for (const [a, b] of [
      [
        [-0.6, 1.75],
        [-0.1, 1.4],
      ],
      [
        [-0.1, 1.4],
        [0.65, 1.62],
      ],
      [
        [-0.1, 1.4],
        [0.3, 1.22],
      ],
    ])
      k.rod([a[0], a[1], 0.04], [b[0], b[1], 0.04], 0.0035, P('flat', '#a62a22'), 3);
  });
}
export const maptable: Plan = (k) => mapAt(k, 0, 0),
  opsdesk: Plan = (k) => screens(k, 0, 0, 0, 0, 3),
  radioset: Plan = (k) => radioAt(k, 0, 0),
  /** Tuned to somebody else's frequency: the field sets the game lets you listen in on. */
  relay: Plan = (k) => {
    k.box([0.9, 0.62, 0.55], [0, 0.31, 0], P('paint', '#54584a'), { col: true });
    for (const s of [-1, 1]) k.box([0.05, 0.66, 0.59], [s * 0.36, 0.31, 0], P('paint', '#454939'), { cut: false });
    k.box([0.62, 0.36, 0.42], [-0.08, 0.8, 0], drab, { cut: false });
    if (k.lod < 2) {
      k.box([0.56, 0.3, 0.01], [-0.08, 0.8, 0.214], P('paint', '#1f2122'), { cut: false });
      k.box([0.26, 0.12, 0.005], [-0.19, 0.85, 0.221], P('flat', '#9fc4a4', { g: 0.7 }), { cut: false });
      for (let i = 0; i < 3; i++) k.cyl(0.028, 0.03, [0.03 + i * 0.075, 0.74, 0.225], P('paint', '#c9c6bc'), 9, { rx: 90 });
      k.box([0.16, 0.06, 0.004], [0.1, 0.87, 0.221], hole, { cut: false });
    }
    // aerial: a mast on three stays with a small array
    k.rod([0.42, 0.2, -0.3], [0.42, 6.2, -0.3], 0.035, galv, 7);
    for (let i = 0; i < 3; i++)
      if (k.lod < 2)
        k.rod([0.42, 4.6, -0.3], [0.42 + Math.sin(i * 2.094 + 0.5) * 2.1, 0, -0.3 + Math.cos(i * 2.094 + 0.5) * 2.1], 0.006, dark, 3);
    k.rod([-0.35, 5.7, -0.3], [1.2, 5.7, -0.3], 0.014, galv, 5);
    for (let i = 0; i < 7; i++) k.rod([-0.3 + i * 0.24, 5.7, -0.72 + i * 0.045], [-0.3 + i * 0.24, 5.7, 0.12 - i * 0.045], 0.008, galv, 4);
    k.cbox([0.1, 6, 0.1], [0.42, 3, -0.3]);
    if (k.lod === 0) k.scan('portable_generator', -1.35, 0, -0.3, 30, { s: 0.8 });
  };

// ------------------------------------------------------------------ freight
const BOX: V3 = [6.06, 2.59, 2.44];
function isoBox(k: Kit, open: boolean) {
  const [L, H, W] = BOX,
    c = P('profile', '#e6e6e2', { u: 0.62 }),
    f = P('paint', '#cfcfca'),
    X = L / 2,
    Z = W / 2,
    y = 0.12;
  // walls
  k.wall([-X + 0.08, Z - 0.03], [X - 0.08, Z - 0.03], y, H - 0.06, 0.05, c, open ? P('profile', '#a8a8a2', { u: 0.62 }) : null);
  k.wall([X - 0.08, -Z + 0.03], [-X + 0.08, -Z + 0.03], y, H - 0.06, 0.05, c, open ? P('profile', '#a8a8a2', { u: 0.62 }) : null);
  k.wall([X - 0.03, Z - 0.08], [X - 0.03, -Z + 0.08], y, H - 0.06, 0.05, c, open ? P('profile', '#a8a8a2', { u: 0.62 }) : null);
  k.poly(
    [
      [-X, H - 0.03, Z],
      [X, H - 0.03, Z],
      [X, H - 0.03, -Z],
      [-X, H - 0.03, -Z],
    ],
    P('profile', '#d9d9d4', { u: 0.62, t: true }),
  );
  if (open)
    k.poly(
      [
        [-X, H - 0.08, -Z],
        [X, H - 0.08, -Z],
        [X, H - 0.08, Z],
        [-X, H - 0.08, Z],
      ],
      P('paint', '#8f8f8a'),
    );
  // frame
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) k.box([0.16, H, 0.16], [a * (X - 0.08), H / 2, b * (Z - 0.08)], f, { fix: true });
    for (const v of [0.08, H - 0.06]) k.box([L, 0.14, 0.1], [0, v, a * (Z - 0.05)], f, { fix: true });
    for (const v of [0.08, H - 0.06]) k.box([0.1, 0.14, W], [a * (X - 0.05), v, 0], f, { fix: true });
    if (k.lod === 0)
      for (const b of [-1, 1])
        for (const v of [0.07, H - 0.06])
          k.box([0.18, 0.125, 0.17], [a * (X - 0.085), v, b * (Z - 0.08)], P('paint', '#a9a9a4'), { cut: false });
  }
  if (k.lod === 0)
    for (const s of [-1, 1])
      k.at(1.9, H - 0.62, s * (Z - 0.024), s > 0 ? 0 : 180, () => text(k, 'MERU 407 215 3', 0.16, P('flat', '#33352f'), 'sans'));
  // doors at the left-hand end
  const leaf = (s: number, turn: number) =>
    k.at(-X + 0.02, 0, s * (Z - 0.1), s * turn, () => {
      const w = Z - 0.12;
      k.box([0.05, H - 0.28, w], [0, H / 2, (-s * w) / 2], c, { fix: true });
      for (const q of [0.28, 0.72]) {
        if (k.lod < 2) k.rod([-0.05, 0.16, -s * w * q], [-0.05, H - 0.16, -s * w * q], 0.018, steel, 6);
        if (k.lod === 0) k.box([0.03, 0.03, 0.34], [-0.07, 1.15, -s * (w * q - 0.12)], steel, { cut: false });
      }
      if (open) k.cbox([0.06, H, w], [0, H / 2, (-s * w) / 2]);
    });
  leaf(1, open ? 118 : 0);
  leaf(-1, open ? 104 : 0);
  if (open) {
    k.box([L - 0.1, 0.06, W - 0.1], [0, 0.13, 0], P('planks', '#94836c'), { fix: true });
    k.cbox([L, 0.16, W], [0, 0.08, 0]);
    k.cbox([L, 0.08, W], [0, H - 0.04, 0]);
  } else k.cbox([L, H, W], [0, H / 2, 0]);
}
export const iso: Plan = (k) => isoBox(k, false),
  iso_open: Plan = (k) => {
    isoBox(k, true);
    crateOf(k, 1.9, 0.17, -0.55, 4);
    crateOf(k, 2.1, 0.17, 0.5, 88, 0.9);
    if (k.lod < 2) k.scan('cardboard_box_01', 0.6, 0.17, -0.8, 30, { s: 1.1, c: CARD });
    k.spot(-0.6, 0.18, 0.4, -90);
  },
  pallet: Plan = (k) => {
    for (let i = 0; i < 7; i++)
      k.box([0.1, 0.022, 0.8], [-0.52 + i * 0.173, 0.133, 0], P('planks', shadeOf('#b9a583', 0.85 + k.rnd() * 0.3)), { cut: false });
    for (const z of [-0.35, 0, 0.35])
      for (const x of [-0.5, 0, 0.5]) k.box([0.12, 0.09, 0.09], [x, 0.076, z], P('planks', '#a08c6d'), { cut: false });
    for (const z of [-0.35, 0, 0.35]) k.box([1.14, 0.022, 0.1], [0, 0.02, z], P('planks', '#a08c6d'), { cut: false });
    k.cbox([1.2, 0.15, 0.8], [0, 0.07, 0]);
  },
  /** Stores under a net on two pallets. */
  stores: Plan = (k) => {
    k.at(-0.62, 0, 0, 0, () => pallet(k));
    k.at(0.62, 0, 0, 0, () => pallet(k));
    for (const z of [-0.27, 0.25])
      for (const i of [0, 1]) ammoCrate(k, -0.62 + k.rnd() * 0.03, 0.145 + i * 0.38, z, k.rnd() * 4 - 2, { col: false, tone: '#6d6c4c' });
    ammoCrate(k, -0.58, 0.905, -0.06, 5, { col: false });
    packingCase(k, 0.44, 0.145, -0.04, 91, { w: 0.86, h: 0.6, d: 0.56, col: false });
    packingCase(k, 0.99, 0.145, 0.14, 88, { w: 0.5, h: 0.42, d: 0.44, col: false });
    k.scan('cardboard_box_01', 0.44, 0.75, -0.05, 24, { s: 1.1, far: 2, c: CARD });
    k.cbox([1.24, 1.2, 1.0], [-0.62, 0.6, 0]);
    k.cbox([1.24, 0.8, 1.0], [0.62, 0.4, 0]);
  };
void rail;

// ------------------------------------------------------------------ airfield
/** Steel hangar for something with wings: open towards the front. */
export const hangar: Plan = (k) => {
  const X = 15,
    Z = 12,
    H = 6.6,
    R = 3.4,
    c = P('profile', '#aeb3ac'),
    inn = P('profile', '#93968f'),
    red = P('paint', '#6f7672');
  k.wall([X, Z], [X, -Z], -1, H, 0.12, c, inn, [
    { x: 5, y: 3.8, w: 5, h: 1.2, fill: win({ frame: '#5b615d', nx: 5, ny: 1, recess: 0.03 }) },
    { x: 17, y: 3.8, w: 5, h: 1.2, fill: win({ frame: '#5b615d', nx: 5, ny: 1, recess: 0.03 }) },
  ]);
  k.wall([X, -Z], [-X, -Z], -1, H, 0.12, c, inn, [
    { x: 25, y: 0.02, w: 1.4, h: 2.3, fill: door({ leaf: '#5f655f', frame: '#474c49' }) },
    { x: 8, y: 0.02, w: 4.2, h: 3.6 },
  ]);
  k.wall([-X, -Z], [-X, Z], -1, H, 0.12, c, inn, [
    { x: 7, y: 3.8, w: 5, h: 1.2, fill: win({ frame: '#5b615d', nx: 5, ny: 1, recess: 0.03 }) },
    { x: 19, y: 3.8, w: 5, h: 1.2, fill: win({ frame: '#5b615d', nx: 5, ny: 1, recess: 0.03 }) },
  ]);
  // front: an opening 24 m wide with the leaves pushed to the sides
  k.wall([-X, Z], [-X + 3, Z], -1, H, 0.12, c, inn);
  k.wall([X - 3, Z], [X, Z], -1, H, 0.12, c, inn);
  k.wall([-X + 3, Z], [X - 3, Z], 5.9, H, 0.12, c, inn, [], { ends: true });
  for (const s of [-1, 1])
    for (let i = 0; i < 2; i++)
      k.at(s * (X - 2.2 + (i ? -2.6 : 0)), 0, Z + 0.22 + i * 0.2, 0, () => {
        k.box([4.6, 5.9, 0.12], [0, 2.95, 0], P('profile', '#9aa39c'), { fix: true, col: true });
        if (k.lod < 2)
          for (const [bx, by, w, h] of [
            [0, 0.1, 4.6, 0.2],
            [0, 5.8, 4.6, 0.2],
            [-2.2, 2.95, 0.2, 5.9],
            [2.2, 2.95, 0.2, 5.9],
            [0, 2.95, 4.6, 0.14],
          ])
            k.box([w, h, 0.17], [bx, by, 0], red, { cut: false });
      });
  for (const e of [-1, 1]) k.at(0, 0, e * Z, e > 0 ? 0 : 180, () => k.gable(X * 2, H, R, 0.12, c, inn));
  k.at(0, 0, 0, 90, () =>
    roof(k, {
      l: Z * 2,
      w: X * 2,
      y: H,
      rise: R,
      over: 0.4,
      verge: 0.3,
      paint: P('profile', '#8f958f'),
      under: inn,
      trim: '#5b615d',
      gutter: '#5b615d',
      ridge: '#7d837e',
      rafters: false,
      t: 0.08,
    }),
  );
  // portal frames
  if (k.lod < 2)
    for (let z = -Z + 0.35; z <= Z; z += (Z * 2 - 0.7) / 5) {
      for (const s of [-1, 1]) {
        k.box([0.3, H, 0.16], [s * (X - 0.3), H / 2, z], red, { fix: true });
        beam(k, [s * (X - 0.3), H - 0.1, z], [0, H + R - 0.35, z], 0.16, 0.34, red);
        beam(k, [s * (X - 0.3), H - 1.4, z], [s * (X - 3.4), H + 0.35, z], 0.12, 0.2, red);
      }
      if (k.lod === 0) k.rod([-X + 0.4, H + 0.1, z], [X - 0.4, H + 0.1, z], 0.03, red, 5);
    }
  k.box([X * 2, 0.16, Z * 2], [0, -0.05, 0], slab, { col: true });
  k.cpoly([
    [-12, 0.03, Z + 0.5],
    [12, 0.03, Z + 0.5],
    [12, -0.1, Z + 1.6],
    [-12, -0.1, Z + 1.6],
  ]);
  for (const s of [-1, 1]) strip(k, [s * 0.1, -Z + 2], [s * 0.1, Z], 0.12, 0.036, P('flat', '#c9a43a'));
  for (const x of [-8, 0, 8])
    for (const z of [-6, 5]) {
      if (k.lod === 0) k.scan('hanging_industrial_lamp', x, H + 0.55, z, 0, { s: 1.2 });
      k.lamp(x, H - 0.8, z, 8);
    }
  if (k.lod < 2) {
    k.box([0.9, 0.9, 7], [X - 0.8, 0.45, -6], P('paint', '#7c8583'), { col: true });
    k.box([1.0, 0.05, 7.1], [X - 0.8, 0.93, -6], P('timber', '#a58f70', { t: true }), { cut: false });
    k.scan('metal_tool_chest', 11.2, 0.03, -Z + 2.6, 200, { col: true });
    k.scan('tool_cart', 5.4, 0.03, -Z + 3.2, 30, { col: true });
    for (let i = 0; i < 5; i++) k.scan('metal_jerrycan', -X + 0.8, 0.03, -4 + i * 0.42, 90 + i * 6);
  }
  crateOf(k, -X + 1.4, 0.03, 4.5, 88);
  crateOf(k, -X + 1.4, 0.03, 5.6, 92);
  k.spot(-X + 2.2, 0.04, -9.2, 60);
  k.spot(12.4, 0.04, 2.5, -90);
  k.at(0, 7.1, Z + 0.02, 0, () => sign(k, ['KESTREL'], 5.2, 1.1, '#59605d', '#dcdad2', { f: 'sans', size: 0.78 }));
};
/** Corrugated half-round hut. */
export const quonset: Plan = (k) => {
  const R = 3.2,
    L = 11,
    c = P('corrugated', '#b9bbaf'),
    inn = P('corrugated', '#8d8f86'),
    n = [18, 12, 8][k.lod];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI,
      b = ((i + 1) / n) * Math.PI,
      q = (t: number, z: number, s: number) => ({
        p: [Math.cos(t) * (R - (s < 0 ? 0.07 : 0)), Math.sin(t) * (R - (s < 0 ? 0.07 : 0)) * 0.98 + 0.12, z] as V3,
        n: [Math.cos(t) * s, Math.sin(t) * s, 0] as V3,
        u: z,
        v: t * R,
      });
    k.mesh([q(a, L / 2, 1), q(a, -L / 2, 1), q(b, -L / 2, 1), q(b, L / 2, 1)], [0, 1, 2, 0, 2, 3], c);
    k.mesh([q(a, -L / 2, -1), q(a, L / 2, -1), q(b, L / 2, -1), q(b, -L / 2, -1)], [0, 1, 2, 0, 2, 3], inn);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI,
      b = ((i + 1) / 6) * Math.PI;
    k.cpoly([
      [Math.cos(a) * R, Math.sin(a) * R, L / 2],
      [Math.cos(a) * R, Math.sin(a) * R, -L / 2],
      [Math.cos(b) * R, Math.sin(b) * R, -L / 2],
      [Math.cos(b) * R, Math.sin(b) * R, L / 2],
    ]);
  }
  for (const e of [-1, 1])
    k.at(0, 0, e * (L / 2 - 0.15), e > 0 ? 0 : 180, () => {
      const arc: [number, number][] = Array.from({ length: 13 }, (_, i) => [
        Math.cos((i / 12) * Math.PI) * (R - 0.02),
        Math.sin((i / 12) * Math.PI) * (R - 0.02) * 0.98 + 0.12,
      ]);
      const wn = win({ frame: '#4b504b', nx: 2, ny: 2, recess: 0.03 }),
        holes: Hole[] = [
          { x: 0, y: 0.05, w: e > 0 ? 2.0 : 1.1, h: 2.2 },
          { x: -1.9, y: 1.0, w: 0.9, h: 0.9 },
          { x: 1.9, y: 1.0, w: 0.9, h: 0.9 },
        ];
      k.slab([[-R + 0.02, -0.6], [R - 0.02, -0.6], ...arc], 0.1, P('siding', '#b4b5a6'), {
        holes: holes.map((h) => [
          [h.x - h.w / 2, h.y],
          [h.x + h.w / 2, h.y],
          [h.x + h.w / 2, h.y + h.h],
          [h.x - h.w / 2, h.y + h.h],
        ]),
      });
      k.at(holes[0].x, holes[0].y, 0, 0, () => door({ leaf: '#5c6156', frame: '#4b504b', two: e > 0, open: 110 })(k, holes[0]));
      for (const h of holes.slice(1)) k.at(h.x, h.y, 0, 0, () => wn(k, h));
      for (const s of [-1, 1]) k.cbox([R - holes[0].w / 2, 2.4, 0.12], [s * (R + holes[0].w / 2) * 0.5, 1.2, -0.05]);
      k.cbox([2.2, 0.9, 0.12], [0, 2.75, -0.05]);
      wallLamp(k, 0, 2.55, 0.02);
    });
  k.box([R * 2 + 0.1, 0.3, L], [0, -0.08, 0], conc, { col: true, skip: 'y' });
  // the sheets stand on a sill on either side
  for (const s of [-1, 1]) k.box([0.15, 0.17, L - 0.02], [s * (R - 0.045), 0.145, 0], P('timber', '#77705f'), { skip: 'y' });
  shelf(k, -2.3, -2.6, 90, 0.08, 1.8, 1.5, '#7a7d72', 'jars');
  shelf(k, 2.3, -2.6, -90, 0.08, 1.8, 1.5, '#7a7d72', 'books');
  crateOf(k, -2.1, 0.08, 1.4, 85);
  crateOf(k, -2.05, 0.08, 2.5, 95);
  if (k.lod < 2) table(k, 1.9, 1.4, 90, 2, 0.8, '#8d7f69', 0.08);
  for (const z of [-2.6, 2.6]) {
    if (k.lod === 0) k.scan('hanging_industrial_lamp', 0, R - 0.1, z, 0, { s: 0.8 });
    k.lamp(0, 2.3, z, 5);
  }
  k.spot(1.9, 0.09, -4.5, -60);
};
/** Control tower: three floors of concrete, a glazed cab on top. */
export const atc: Plan = (k) => {
  const W = 6.4,
    h = [3.5, 3.2, 3.2],
    top = shell(k, {
      w: W,
      d: W,
      h,
      out: P('concrete', '#c9c6ba'),
      inn: P('plaster', '#cfd2c6'),
      jamb: conc2,
      floor: P('floortile', '#b7b3a6'),
      ceil: P('concrete', '#c4c0b4'),
      foot: { h: 0.7, p: conc2, by: 0.12 },
      doors: [{ side: 0, x: 4.8, w: 1.3, h: 2.25, style: { leaf: '#56605f', frame: '#3f4644' } }],
      win: (s, f) =>
        f || s === 2 ? { n: 2, w: 1.5, h: 1.1, y: 1.1, style: { frame: '#3f4644', nx: 2, ny: 1, recess: 0.16, sill: conc2 } } : null,
      stair: { x: -2.35, z: 2.5, w: 1.15, run: 4.4, upto: 3, rail: '#59605d' },
    });
  if (k.lod < 2) {
    screens(k, 1.6, -2.3, 0.02, 0, 3);
    shelf(k, 2.8, 0.2, -90, 3.5, 1.6, 2.0, '#6d7270', 'books');
    table(k, 1.2, -2.2, 0, 1.8, 0.8, '#8b8b82', 3.5);
    chair(k, 1.2, -1.4, 180, '#5a5f5c', 3.5);
    crateOf(k, 2.3, 6.7, -2.2, 6);
  }
  k.spot(2.2, 0.03, 1.2, -90);
  k.spot(2.4, 6.72, 1.6, -120);
  // gallery
  const G = 4.5,
    y = top;
  for (const [x0, x1, z0, z1] of [
    [-G, G, W / 2 - 0.3, G],
    [-G, G, -G, -W / 2 + 0.3],
    [-G, -W / 2 + 0.3, -W / 2 + 0.3, W / 2 - 0.3],
    [W / 2 - 0.3, G, -W / 2 + 0.3, W / 2 - 0.3],
  ])
    deck(k, x0, x1, z0, z1, y, 0.24, slab, conc);
  for (let s = 0; s < 4; s++)
    k.at(0, 0, 0, s * 90, () => {
      k.box([G * 2, 0.34, 0.1], [0, y - 0.1, G], conc2, { cut: true });
      for (const hh of [0.55, 1.05]) k.rod([-G, y + hh, G - 0.06], [G, y + hh, G - 0.06], 0.024, P('paint', '#c9a43a'), 5);
      if (k.lod < 2)
        for (let i = 0; i <= 6; i++)
          k.rod(
            [-G + 0.06 + i * ((G * 2 - 0.12) / 6), y, G - 0.06],
            [-G + 0.06 + i * ((G * 2 - 0.12) / 6), y + 1.05, G - 0.06],
            0.02,
            P('paint', '#c9a43a'),
            5,
          );
      k.cbox([G * 2, 1.05, 0.06], [0, y + 0.52, G - 0.06], true);
      for (const x of [-2.6, 2.6]) beam(k, [x, y - 1.1, W / 2], [x, y - 0.12, G - 0.2], 0.16, 0.2, conc2);
      // cab: glass that leans outwards
      const a = 3.0,
        b = 3.45,
        y1 = y + 0.95,
        y2 = y + 2.9;
      k.box([a * 2, 0.95, 0.12], [0, y + 0.475, a - 0.06], P('profile', '#9aa09a'), { fix: true, col: s !== 2 });
      if (s === 2) k.cbox([a * 2 - 1.6, 0.95, 0.12], [0.8, y + 0.475, a - 0.06]);
      k.poly(
        [
          [-a, y1, a],
          [a, y1, a],
          [b, y2, b],
          [-b, y2, b],
        ],
        P('glass', '#1c2624'),
        { cut: false },
      );
      k.poly(
        [
          [a, y1, a - 0.03],
          [-a, y1, a - 0.03],
          [-b, y2, b - 0.03],
          [b, y2, b - 0.03],
        ],
        P('glass', '#1c2624'),
        { cut: false },
      );
      if (k.lod < 2)
        for (let i = 0; i <= 4; i++)
          k.rod([-a + (i * a) / 2, y1, a], [-b + (i * b) / 2, y2, b], i % 4 ? 0.022 : 0.05, P('paint', '#4b514e'), 5);
      k.cbox([b * 2, 1.95, 0.1], [0, y + 1.9, a + 0.2]);
      k.box([b * 2 + 0.7, 0.4, 0.12], [0, y2 + 0.2, b + 0.3], P('profile', '#9aa09a'), { fix: true });
    });
  k.box([7.6, 0.16, 7.6], [0, y + 3.2, 0], P('concrete', '#b4b0a5'), { col: true });
  k.box([5.6, 0.04, 5.6], [0, y + 2.93, 0], P('plaster', '#d9d7cc'), { cut: true });
  screens(k, 0, -1.9, y + 0.01, 180, 3, ['radar', 'log', 'map']);
  screens(k, 1.9, 0.2, y + 0.01, -90, 3);
  chair(k, 0.4, -1.1, 0, '#4d5250', y + 0.01);
  k.lamp(0, y + 2.4, 0, 5);
  // on the roof
  k.rod([1.8, y + 3.2, 1.8], [1.8, y + 7.2, 1.8], 0.05, P('paint', '#c25a3a'), 7);
  k.rod([-2, y + 3.2, -2], [-2, y + 5.4, -2], 0.03, galv, 6);
  k.lathe(
    [
      [0, 0],
      [0.55, 0.1],
      [0.7, 0.28],
    ],
    [-0.6, y + 3.9, 0.6],
    P('paint', '#dcdcd6'),
    14,
    { rx: 40 },
  );
  k.rod([-0.6, y + 3.2, 0.6], [-0.6, y + 3.95, 0.6], 0.05, galv, 6);
  k.box([0.14, 0.14, 0.14], [1.8, y + 7.25, 1.8], P('flat', '#ff5a3a', { g: 1 }), { cut: false });
};

// ------------------------------------------------------------------ radar
/** White ball on a concrete drum: it can be seen from everywhere. */
export const radome: Plan = (k) => {
  const R = 8.6,
    y = 10.2,
    n = [3, 2, 2][k.lod],
    phi = (1 + Math.sqrt(5)) / 2;
  let v: V3[] = (
      [
        [-1, phi, 0],
        [1, phi, 0],
        [-1, -phi, 0],
        [1, -phi, 0],
        [0, -1, phi],
        [0, 1, phi],
        [0, -1, -phi],
        [0, 1, -phi],
        [phi, 0, -1],
        [phi, 0, 1],
        [-phi, 0, -1],
        [-phi, 0, 1],
      ] as V3[]
    ).map((q) => {
      const l = Math.hypot(...q);
      return [q[0] / l, q[1] / l, q[2] / l];
    }),
    t = [
      0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8,
      3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
    ];
  for (let q = 0; q < n; q++) {
    const m = new Map<string, number>(),
      out: number[] = [],
      mid = (a: number, b: number) => {
        const key = a < b ? `${a}.${b}` : `${b}.${a}`;
        if (!m.has(key)) {
          const p = [v[a][0] + v[b][0], v[a][1] + v[b][1], v[a][2] + v[b][2]],
            l = Math.hypot(...p);
          m.set(key, v.length);
          v = [...v, [p[0] / l, p[1] / l, p[2] / l]];
        }
        return m.get(key)!;
      };
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i], t[i + 1], t[i + 2]],
        ab = mid(a, b),
        bc = mid(b, c),
        ca = mid(c, a);
      out.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
    }
    t = out;
  }
  for (let i = 0; i < t.length; i += 3) {
    const q = [v[t[i]], v[t[i + 1]], v[t[i + 2]]].map(([a, b, c]): V3 => [a * R, y + b * R, c * R]);
    if (Math.max(q[0][1], q[1][1], q[2][1]) < 4.7) continue;
    k.mesh(
      q.map((p, e) => ({ p, n: v[t[i + e]], u: p[0] * 0.3, v: p[1] * 0.3 })),
      [0, 1, 2],
      P('stucco', shadeOf('#f3f3ee', 0.97 + k.rnd() * 0.03), { u: 2 }),
    );
    if (k.lod === 0)
      for (let e = 0; e < 3; e++)
        if (q[e][1] > q[(e + 1) % 3][1] || (q[e][1] === q[(e + 1) % 3][1] && q[e][0] > q[(e + 1) % 3][0]))
          k.rod(q[e], q[(e + 1) % 3], 0.055, P('flat', '#d2d2ca'), 4);
  }
  // drum with a door, a walkway around it
  const seg = 16;
  for (let i = 0; i < seg; i++)
    k.at(0, 0, 0, (i * 360) / seg, () => {
      const w = 2 * 6.9 * Math.tan(Math.PI / seg);
      if (i === 0)
        k.wall([-w / 2, 6.9], [w / 2, 6.9], -1.5, 5, 0.35, conc, conc2, [
          { x: w / 2, y: 0.03, w: 1.5, h: 2.4, fill: door({ leaf: '#59605c', frame: '#454b48', open: 112 }) },
        ]);
      else if (i % 4 === 2)
        k.wall([-w / 2, 6.9], [w / 2, 6.9], -1.5, 5, 0.35, conc, conc2, [
          { x: w / 2, y: 2.2, w: 1.5, h: 0.8, fill: win({ frame: '#454b48', nx: 2, ny: 1, recess: 0.18 }) },
        ]);
      else k.wall([-w / 2, 6.9], [w / 2, 6.9], -1.5, 5, 0.35, conc, conc2);
      const o = 8.3;
      k.box([2 * o * Math.tan(Math.PI / seg), 0.2, 1.7], [0, 5.0, o - 0.85], slab, { col: true });
      k.rod([-1.65, 6.05, o - 0.1], [1.65, 6.05, o - 0.1], 0.025, P('paint', '#c9a43a'), 5);
      if (k.lod < 2) k.rod([1.62, 5.1, o - 0.1], [1.62, 6.05, o - 0.1], 0.025, P('paint', '#c9a43a'), 5);
      k.cbox([3.3, 1.0, 0.06], [0, 5.6, o - 0.1], true);
    });
  k.lathe(
    [
      [0, 0.02],
      [6.7, 0.02],
    ],
    [0, 0, 0],
    P('floortile', '#b7b3a6'),
    24,
    { cut: true },
  );
  k.ccyl(6.8, 0.4, [0, -0.18, 0], 16);
  k.lathe(
    [
      [6.7, 4.88],
      [0, 4.88],
    ],
    [0, 0, 0],
    P('concrete', '#a9a69b'),
    24,
  );
  k.ccyl(6.8, 0.16, [0, 4.96, 0], 16);
  k.ccyl(7.4, 11, [0, 10.5, 0], 12);
  // what is inside: consoles in a half ring, the pedestal of the antenna in the middle
  k.lathe(
    [
      [1.5, 0],
      [1.4, 0.3],
      [1.15, 0.5],
      [1.1, 4.9],
    ],
    [0, 0, 0],
    P('paint', '#8f9791'),
    18,
    { col: true },
  );
  for (const a of [130, 180, 230]) k.at(0, 0, 0, a, () => screens(k, 0, 4.9, 0.02, 180, 3, ['radar', 'log', 'radar']));
  for (const a of [150, 210]) k.at(0, 0, 0, a, () => chair(k, 0, 3.8, 0, '#4d5250', 0.02));
  for (let i = 0; i < 4; i++)
    k.at(0, 0, 0, i * 90 + 45, () => {
      if (k.lod === 0) k.box([1.2, 0.05, 0.16], [0, 4.82, 4], P('flat', '#f4f1e6', { g: 0.85 }), { cut: false });
      k.lamp(0, 4.1, 4, 5);
    });
  k.at(0, 0, 0, 90, () => {
    k.box([2.6, 2.1, 0.7], [0, 1.05, 5.9], P('paint', '#7c8583'), { col: true });
    if (k.lod === 0)
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 6; j++)
          k.box(
            [0.5, 0.03, 0.01],
            [-0.95 + i * 0.63, 0.5 + j * 0.25, 5.545],
            P('flat', (i * 3 + j) % 4 ? '#26282a' : '#8fd08a', { g: (i * 3 + j) % 4 ? 0 : 0.8 }),
            { cut: false, ry: 180 },
          );
  });
  k.spot(-3.9, 0.04, 3.2, 150);
  k.spot(4.4, 0.04, 2.0, 230);
};
/** Dish on a pedestal. */
export const dish: Plan = (k) => {
  k.box([3, 0.5, 3], [0, 0, 0], conc, { col: true });
  k.lathe(
    [
      [0.9, 0.2],
      [0.75, 2.2],
      [0.5, 2.5],
      [0.5, 3.1],
    ],
    [0, 0, 0],
    P('paint', '#d3d4cd'),
    14,
    { col: true },
  );
  k.at(
    0,
    3.4,
    0,
    0,
    () => {
      k.box([0.9, 0.9, 1.0], [0, 0, -0.2], P('paint', '#b9bbb4'), { cut: false });
      const pr: [number, number][] = Array.from({ length: 8 }, (_, i) => [(i / 7) * 3.1, 0.5 + (i / 7) ** 2 * 1.05]);
      k.lathe(
        [...pr].reverse().map(([r, y]): [number, number] => [r, y]),
        [0, 0, 0],
        P('paint', '#e4e4de'),
        28,
        { rx: 90 },
      );
      k.lathe(
        pr.map(([r, y]): [number, number] => [r, y - 0.05]),
        [0, 0, 0],
        P('paint', '#c4c6bf'),
        28,
        { rx: 90 },
      );
      for (let i = 0; i < 3; i++)
        k.rod([Math.sin(i * 2.094) * 2.2, Math.cos(i * 2.094) * 2.2, 1.0], [0, 0, 2.7], 0.03, P('paint', '#b9bbb4'), 5);
      k.lathe(
        [
          [0.16, -0.2],
          [0.22, 0.15],
          [0, 0.25],
        ],
        [0, 0, 2.7],
        P('paint', '#6d716d'),
        10,
        { rx: 90 },
      );
      k.cbox([4.6, 4.6, 0.9], [0, 0, 1.0]);
    },
    -38,
  );
  k.box([0.8, 1.2, 0.5], [1.9, 0.6, -1.4], P('paint', '#9aa09a'), { col: true });
};
/** Lattice mast, 26 m, on stays. */
export const mast: Plan = (k) => {
  const H = 26,
    r = 0.55,
    c = (y: number) => P('paint', Math.floor(y / 4.35) % 2 ? '#dcd9d0' : '#b5432e'),
    pt = (i: number, y: number): V3 => [Math.sin((i * 2 * Math.PI) / 3) * r, y, Math.cos((i * 2 * Math.PI) / 3) * r],
    st = k.lod === 0 ? 1.45 : k.lod === 1 ? 2.9 : 4.35;
  k.box([2, 0.8, 2], [0, 0, 0], conc, { col: true });
  for (let i = 0; i < 3; i++) {
    for (let y = 0.3; y < H - 0.1; y += 4.35) k.rod(pt(i, y), pt(i, Math.min(H, y + 4.35)), 0.045, c(y), k.lod ? 4 : 6);
    for (let y = 0.3, j = 0; y < H - st; y += st, j++) {
      k.rod(pt(i, y), pt((i + 1) % 3, y + st), 0.018, c(y), 3);
      if (k.lod === 0) k.rod(pt(i, y), pt((i + 1) % 3, y), 0.016, c(y), 3);
    }
    const a = (i * 2 * Math.PI) / 3 + 0.5;
    for (const [y, d] of [
      [11, 8],
      [22, 12],
    ])
      k.rod([Math.sin(a) * r, y, Math.cos(a) * r], [Math.sin(a) * d, 0, Math.cos(a) * d], k.lod ? 0.02 : 0.012, dark, 3);
    k.box([0.5, 0.5, 0.5], [Math.sin(a) * 12, 0.1, Math.cos(a) * 12], conc, { cut: false });
  }
  k.cbox([1.0, H, 1.0], [0, H / 2, 0]);
  for (const [y, a] of [
    [18, 40],
    [20.4, 160],
    [15, 260],
  ])
    k.at(0, y, 0, a, () => {
      k.lathe(
        [
          [0.62, 0],
          [0.62, 0.26],
          [0, 0.34],
        ],
        [0, 0, r],
        P('paint', '#dededa'),
        14,
        { rx: 90 },
      );
    });
  for (let i = 0; i < 3; i++)
    k.at(0, 24.5, 0, i * 120, () => k.box([0.24, 1.7, 0.1], [0, 0, r + 0.2], P('paint', '#d3d4cd'), { cut: false }));
  k.box([0.2, 0.2, 0.2], [0, H + 0.1, 0], P('flat', '#ff5a3a', { g: 1 }), { cut: false });
};

// ------------------------------------------------------------------ bunkers
/** Six-sided pillbox with firing slits, half in the ground, turf on its roof. */
export const pillbox: Plan = (k) => {
  const R = 3.1,
    H = 2.35,
    w = 2 * R * Math.tan(Math.PI / 6);
  for (let i = 0; i < 6; i++)
    k.at(0, 0, 0, i * 60, () => {
      const h: Hole[] = i === 3 ? [{ x: w / 2, y: 0.02, w: 1.05, h: 2.0 }] : [{ x: w / 2, y: 1.2, w: 1.7, h: 0.42 }];
      k.wall([-w / 2, R], [w / 2, R], -1.2, H, 0.55, P('concrete', shadeOf('#bdb8ab', 0.93 + k.rnd() * 0.1)), conc2, h);
      if (i !== 3 && k.lod < 2) k.box([2.1, 0.1, 0.2], [0, 1.68, R + 0.02], conc2, { cut: false });
      if (i % 2 === 0 && i) bags(k, line([-1.2, R + 0.34], [1.2, R + 0.34]), 4);
    });
  k.lathe(
    [
      [R * 1.24, H],
      [R * 1.24, H + 0.42],
      [R * 1.05, H + 0.62],
      [0, H + 0.86],
    ],
    [0, 0, 0],
    conc,
    6,
    { ry: 30, cut: true },
  );
  // turf, cut to the shape of the roof and grown over its edge here and there
  {
    const around = [36, 18, 12][k.lod],
      rings = [7, 4, 2][k.lod],
      flat = 1.24 * R * Math.cos(Math.PI / 6),
      at = (a: number, f: number): V3 => {
        const q = ((a + Math.PI / 6) % (Math.PI / 3)) - Math.PI / 6,
          r = (flat / Math.cos(q)) * f * (0.93 + 0.03 * Math.sin(a * 5 + 1) + 0.02 * Math.sin(a * 11)),
          // as high as the slab here, and a hand's breadth of soil on it
          c = (r * Math.cos(q)) / Math.cos(Math.PI / 6),
          on = c > R * 1.05 ? H + 0.42 + ((1.24 * R - c) / (0.19 * R)) * 0.2 : H + 0.62 + (1 - c / (1.05 * R)) * 0.24,
          x = Math.sin(a) * r,
          z = Math.cos(a) * r;
        return [x, on + 0.15 * (1 - f ** 5) - 0.03 * f ** 5 + 0.03 * Math.sin(x * 2.3 + z) * Math.cos(z * 2.9 - x * 0.7) * (1 - f), z];
      },
      v: Parameters<Kit['mesh']>[0] = [],
      t: number[] = [];
    for (let j = 0; j <= rings; j++)
      for (let i = 0; i <= around; i++) {
        const a = ((i % around) / around) * 2 * Math.PI,
          f = (1 - j / rings) ** 0.8,
          p = at(a, f),
          e = [at(a + 0.05, Math.max(f, 0.05)), at(a, Math.max(0.05, f) - 0.04), at(a, Math.max(0.05, f))],
          u = [0, 1, 2].map((h) => e[0][h] - e[2][h]),
          w = [0, 1, 2].map((h) => e[1][h] - e[2][h]),
          n: V3 = j === rings ? [0, 1, 0] : [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]],
          l = Math.hypot(...n) * (n[1] < 0 ? -1 : 1);
        v.push({ p, n: [n[0] / l, n[1] / l, n[2] / l], u: p[0], v: p[2] });
        if (i === around || j === rings) continue;
        const b = j * (around + 1) + i;
        t.push(b, b + 1, b + around + 2);
        if (j < rings - 1) t.push(b, b + around + 2, b + around + 1);
      }
    k.mesh(v, t, P('grass', '#a9a084'));
  }
  k.lathe(
    [
      [R * 1.2, H - 0.01],
      [0, H - 0.01],
    ],
    [0, 0, 0],
    conc2,
    6,
    { ry: 30 },
  );
  k.ccyl(R * 1.24, 0.9, [0, H + 0.45, 0], 6);
  k.lathe(
    [
      [0, 0.03],
      [R, 0.03],
    ],
    [0, 0, 0],
    conc,
    6,
    { ry: 30 },
  );
  k.ccyl(R, 0.5, [0, -0.22, 0], 6);
  k.lamp(0, 1.9, 0, 4);
  k.spot(1.3, 0.05, 0.6, 200);
};
/** The command bunker: a room of concrete with a flat roof, earth heaped against three sides, blast doors in the front wall. */
export const hq: Plan = (k) => {
  const X = BERM.x,
    Z0 = 0,
    Z1 = -BERM.back,
    H = 5.2,
    TOP = 7.2,
    EDGE = 7.75,
    // the walls are thick enough to hide the step in the ground
    T1 = 1.15,
    IX = X + 0.05 - T1,
    IZ = Z1 - 0.05 + T1,
    out = P('concrete', '#b7b3a7'),
    inn = P('concrete', '#c3c2b6'),
    cope = P('concrete', '#a5a195'),
    trim = P('paint', '#c9a43a');
  k.wall([-X, Z0], [X, Z0], -1.5, EDGE, 0.9, out, inn, [{ x: X, y: 0.02, w: 5.2, h: 4.2 }]);
  k.wall([X + 0.05, Z0], [X + 0.05, Z1 - 0.05], -1.5, TOP, T1, out, inn);
  k.wall([X + 0.05, Z1 - 0.05], [-X - 0.05, Z1 - 0.05], -1.5, TOP, T1, out, inn);
  k.wall([-X - 0.05, Z1 - 0.05], [-X - 0.05, Z0], -1.5, TOP, T1, out, inn);
  // the front wall runs on to both sides and comes down with the earth it holds
  const flat = 1.6,
    low = 1.25,
    run = BERM.shoulder - X - flat,
    fall = EDGE - low;
  for (const s of [-1, 1]) {
    const q: [number, number][] = [
      [X, -1.5],
      [BERM.shoulder + 0.4, -1.5],
      [BERM.shoulder + 0.4, low],
      [BERM.shoulder, low],
      [X + flat, EDGE],
      [X, EDGE],
    ];
    k.at(0, 0, 0.05, 0, () => k.slab(s > 0 ? q : q.map(([x, y]): [number, number] => [-x, y]).reverse(), 1.15, out));
    for (let i = 0; i < 5; i++) {
      const x = X + flat + ((i + 0.5) * run) / 5,
        h = EDGE - ((i + 0.5) * fall) / 5;
      k.cbox([run / 5, h + 1.5, 1.15], [s * x, (h - 1.5) / 2, -0.52]);
    }
    k.cbox([flat, EDGE + 1.5, 1.15], [s * (X + flat / 2), (EDGE - 1.5) / 2, -0.52]);
    // coping
    k.box([Math.hypot(run, fall) + 0.1, 0.16, 1.4], [s * (X + flat + run / 2), low + fall / 2 + 0.05, -0.5], cope, {
      rz: (-s * Math.atan2(fall, run) * 180) / Math.PI,
      cut: true,
    });
    k.box([0.95, EDGE + 1.6, 0.42], [s * X, (EDGE - 1.6) / 2, 0.14], cope, { fix: true, cut: true });
    k.box([1.0, 6.4, 1.6], [s * 3.4, 2.2, 0.75], conc2, { fix: true, col: true });
  }
  k.box([(X + flat) * 2 + 0.1, 0.16, 1.4], [0, EDGE + 0.06, -0.5], cope, { cut: true });
  k.box([8.4, 1.5, 2.4], [0, 5.3, 1.1], conc2, { fix: true, col: true });
  k.at(0, 5.35, 2.32, 0, () => {
    text(k, 'LEVEL 1', 0.5, P('flat', '#3a3d38'), 'sans');
  });
  // the roof: gravel between low kerbs, and what a room full of people needs to breathe
  k.poly(
    [
      [X + 0.05, TOP, Z0],
      [X + 0.05, TOP, Z1 - 0.05],
      [-X - 0.05, TOP, Z1 - 0.05],
      [-X - 0.05, TOP, Z0],
    ],
    P('gravel', '#cbdfe4'),
  );
  k.cbox([X * 2, 0.4, 21], [0, TOP - 0.2, Z1 / 2]);
  k.box([X * 2 + 0.1, 0.3, 0.34], [0, TOP, Z1 + 0.12], cope, { cut: true });
  for (const s of [-1, 1]) {
    k.box([0.34, 0.3, 21], [s * (X - 0.12), TOP, Z1 / 2], cope, { cut: true });
    // air shafts
    k.at(s * 7.4, TOP, -7.5 - s * 3.5, 0, () => {
      k.box([1.7, 1.5, 1.7], [0, 0.7, 0], conc2, { fix: true, col: true });
      k.box([2.1, 0.18, 2.1], [0, 1.54, 0], cope, { fix: true });
      if (k.lod === 2) return;
      for (const a of [0, 90, 180, 270])
        k.at(0, 0.8, 0, a, () => {
          k.box([1.1, 0.8, 0.02], [0, 0, 0.85], P('flat', '#20221f'), { cut: false, skip: 'z' });
          for (let i = 0; i < 6; i++) k.box([1.14, 0.03, 0.12], [0, -0.34 + i * 0.136, 0.88], steel, { cut: false, rx: 32 });
        });
    });
    // whip aerials on their feet
    k.at(s * 11.2, TOP, -17.6, 0, () => {
      k.box([0.5, 0.18, 0.5], [0, 0.08, 0], conc2, { cut: false });
      k.rod([0, 0.1, 0], [0, 0.9, 0], 0.05, P('paint', '#4b5047'), 7);
      if (k.lod < 2) k.rod([0, 0.9, 0], [s * 0.1, 5.4, 0.08], 0.014, P('flat', '#2b2d28'), 5);
    });
  }
  for (const [x, z] of [
    [-3.2, -5],
    [3.4, -10.5],
    [-2.6, -16.5],
  ])
    k.lathe(
      [
        [0.16, -0.05],
        [0.16, 0.55],
        [0.36, 0.58],
        [0.34, 0.72],
        [0.12, 0.84],
        [0, 0.86],
      ],
      [x, TOP, z],
      steel,
      14,
    );
  // hatch
  k.at(8.6, TOP, -16.6, 12, () => {
    k.box([1.5, 0.55, 1.5], [0, 0.24, 0], conc2, { fix: true, col: true });
    k.box([1.2, 0.09, 1.2], [0, 0.56, 0], P('paint', '#5b6259'), { cut: false });
    if (k.lod < 2) k.rod([-0.3, 0.68, 0.35], [0.3, 0.68, 0.35], 0.025, steel, 6);
  });
  // two firing positions behind the edge
  for (const x of [-8.2, 8.8])
    k.at(x, TOP, -1.75, 0, () => {
      bags(k, line([-1.7, 0.45], [1.7, 0.45]), 6);
      bags(k, line([-1.75, 0.1], [-1.75, -1.3]), 4);
      k.cbox([3.7, 1.05, 0.5], [0, 0.5, 0.45]);
      k.cbox([0.5, 0.75, 1.6], [-1.75, 0.35, -0.6]);
    });
  // blast doors, half open
  for (const s of [-1, 1])
    k.at(s * 2.55, 0, -0.7, s * (s > 0 ? 74 : 96), () => {
      k.box([2.5, 4.1, 0.34], [-s * 1.25, 2.08, 0], P('paint', '#6d746c'), { fix: true, col: true });
      if (k.lod === 2) return;
      for (const y of [0.7, 2.1, 3.5]) k.box([2.5, 0.16, 0.44], [-s * 1.25, y, 0], P('paint', '#555b54'), { cut: false });
      for (const e of [-1, 1])
        for (let i = 0; i < 5; i++) k.box([0.3, 0.16, 0.01], [-s * 1.25 + (i - 2) * 0.44, 0.24, e * 0.18], trim, { cut: false, rz: 45 });
    });
  // floor, ceiling, pillars
  deck(k, -IX, IX, IZ, Z0, 0.03, 0.4, P('slab', '#bdbab0'), conc);
  k.poly(
    [
      [-X, H, Z1],
      [X, H, Z1],
      [X, H, Z0],
      [-X, H, Z0],
    ],
    conc2,
  );
  k.cbox([X * 2, 0.4, 21], [0, H + 0.2, Z1 / 2]);
  for (const x of [-5.4, 5.4]) for (const z of [-5, -10.5, -16]) k.box([0.8, H, 0.8], [x, H / 2, z], conc, { fix: true, col: true });
  for (const x of [-5.4, 5.4]) k.box([0.6, 0.6, 20], [x, H - 0.3, -10.5], conc2, { cut: true });
  for (const s of [-1, 1]) strip(k, [s * 2.4, -0.4], [s * 2.4, -9], 0.12, 0.036, trim);
  // staff floor: a step up, map table, screens on the back wall
  k.box([15, 0.36, 6.4], [0, 0.18, -17], P('floortile', '#8f8f86'), { fix: true });
  k.cbox([15, 0.36, 6.4], [0, 0.18, -17]);
  k.cpoly([
    [-7.5, 0.03, -13],
    [7.5, 0.03, -13],
    [7.5, 0.37, -13.8],
    [-7.5, 0.37, -13.8],
  ]);
  mapAt(k, 0, -16.6, 0.36, 0);
  for (const x of [-4.8, 4.8]) screens(k, x, -18.9, 0.36, 0, 4, x < 0 ? ['map', 'log', 'log', 'radar'] : ['log', 'map', 'radar', 'log']);
  k.box([9.4, 2.9, 0.16], [0, 3.1, IZ + 0.08], P('paint', '#1d1f20'), { cut: false });
  for (let i = 0; i < 3; i++) {
    k.box([2.9, 2.5, 0.02], [-3.05 + i * 3.05, 3.1, IZ + 0.17], P('flat', ['#4d6b70', '#66705c', '#4d6b70'][i], { g: 0.5 }), {
      cut: false,
      skip: 'z',
    });
    if (k.lod === 0)
      for (let q = 0; q < 9; q++)
        k.box(
          [0.3 + ((q * 5 + i * 3) % 7) * 0.22, 0.03, 0.004],
          [-3.05 + i * 3.05 - 0.5, 2.1 + q * 0.24, IZ + 0.185],
          P('flat', q % 4 ? '#c9d6cf' : '#d98a5a', { g: 0.8 }),
          { cut: false },
        );
  }
  radioAt(k, -10.6, -15, 0.03, 90);
  radioAt(k, -10.6, -17.2, 0.03, 90);
  for (const [x, z, r] of [
    [9.8, -4, 90],
    [9.8, -5.3, 84],
    [11, -4.6, 95],
    [-10, -4.2, 2],
    [-10.2, -5.6, 88],
  ])
    crateOf(k, x, 0.03, z, r);
  shelf(k, 11.6, -12, -90, 0.03, 2.4, 2.4, '#6d7270', 'books');
  shelf(k, 11.6, -15, -90, 0.03, 2.4, 2.4, '#6d7270', 'jars');
  if (k.lod < 2)
    for (const z of [-3, -8, -13, -18]) k.rod([0.15 - IX, H - 0.5, z], [0.15 - IX, H - 0.5, z - 4.6], 0.12, P('paint', '#a5a89f'), 8);
  for (const x of [-9, 0, 9])
    for (const z of [-4, -10, -16.5]) {
      if (k.lod === 0) k.box([1.5, 0.07, 0.26], [x, H - 0.05, z], P('flat', '#f4f1e6', { g: 0.9 }), { cut: false });
      k.lamp(x, H - 1, z, 6.5);
    }
  k.spot(7.6, 0.4, -18.4, -20);
  k.spot(-7.6, 0.4, -16, 90);
  k.spot(10.4, 0.05, -8, -90);
  k.spot(-10.8, 0.05, -9.6, 90);
};

// ------------------------------------------------------------------ fuel, fields, pads
export const fueltank: Plan = (k) => {
  const c = P('paint', '#d3d2c8'),
    R = 3.6,
    H = 5.4;
  k.lathe(
    [
      [R, -0.6],
      [R, H],
      [R - 0.05, H + 0.06],
      [0, H + 0.75],
    ],
    [0, 0, 0],
    c,
    30,
    { cut: true },
  );
  k.ccyl(R, H + 1, [0, H / 2, 0], 14);
  for (const y of [1.8, 3.6])
    k.lathe(
      [
        [R + 0.02, y],
        [R + 0.03, y + 0.02],
        [R + 0.02, y + 0.04],
      ],
      [0, 0, 0],
      P('paint', '#a8a79d'),
      30,
    );
  k.lathe(
    [
      [R + 0.6, -0.5],
      [R + 0.6, 0.18],
      [R - 0.1, 0.18],
    ],
    [0, 0, 0],
    conc,
    24,
  );
  // stair around the shell
  const n = [26, 13, 0][k.lod];
  for (let i = 0; i < n; i++) {
    const a = 0.4 + (i / n) * 2.1,
      y = 0.3 + (i / n) * (H - 0.2);
    k.at(Math.sin(a) * (R + 0.42), y, Math.cos(a) * (R + 0.42), (a * 180) / Math.PI, () => {
      k.box([0.34, 0.03, 0.75], [0, 0, 0], galv, { cut: false });
      k.rod([0, 0, 0.36], [0, 1.0, 0.36], 0.014, trimY, 4);
    });
  }
  const q = (t: number, r: number, y: number): V3 => {
    const a = 0.4 + (t / 18) * 2.1;
    return [Math.sin(a) * (R + r), y + (t / 18) * (H - 0.2), Math.cos(a) * (R + r)];
  };
  if (k.lod < 2)
    k.tube(
      Array.from({ length: 19 }, (_, i) => q(i, 0.78, 1.3)),
      0.02,
      trimY,
      6,
      { caps: true },
    );
  for (let i = 0; i < 18 && k.lod < 2; i++) {
    // what the steps are fixed to, and what holds that
    for (const r of [0.05, 0.8]) beam(k, q(i, r, 0.27), q(i + 1, r, 0.27), 0.03, 0.17, galv);
    if (i % 3 === 1) {
      beam(k, q(i, 0.02, 0.18), q(i, 0.82, 0.18), 0.05, 0.06, galv);
      beam(k, q(i, 0.02, -0.42), q(i, 0.8, 0.14), 0.04, 0.05, galv);
    }
  }
  if (k.lod < 2) {
    const n = k.lod ? 18 : 36,
      round = (i: number, y: number): V3 => [Math.sin((i / n) * 6.2832) * (R - 0.1), y, Math.cos((i / n) * 6.2832) * (R - 0.1)];
    for (const y of [0.55, 1.0])
      k.tube(
        Array.from({ length: n }, (_, i) => round(i, H + y)),
        0.02,
        trimY,
        6,
        { closed: true },
      );
    for (let i = 0; i < n; i += n / 18) k.rod(round(i, H), round(i, H + 1), 0.02, trimY, 5);
  }
  k.tube(
    [
      [0, 0.6, R + 0.1],
      [0, 0.6, R + 1.2],
      [0, 0.56, R + 1.42],
      [0, 0.4, R + 1.5],
      [0, -0.3, R + 1.5],
    ],
    0.14,
    P('paint', '#a65a3a'),
    12,
    { soft: 2 },
  );
  // the valve: body, flanges, spindle
  for (const z of [0.12, 0.7, 1.1]) k.cyl(0.21, 0.05, [0, 0.6, R + z], P('paint', '#a65a3a'), 12, { rx: 90 });
  k.cyl(0.17, 0.26, [0, 0.68, R + 0.9], P('paint', '#a65a3a'), 10);
  k.rod([0, 0.7, R + 0.9], [0, 0.97, R + 0.9], 0.022, P('plating', '#8f918c'), 6);
  k.rod([-0.28, 0.95, R + 0.9], [0.28, 0.95, R + 0.9], 0.016, P('paint', '#a62a22'), 5);
  k.rod([0, 0.95, R + 0.62], [0, 0.95, R + 1.18], 0.016, P('paint', '#a62a22'), 5);
  k.lathe(
    [
      [0.3, -0.03],
      [0.3, 0.03],
      [0, 0.04],
    ],
    [0, 0.95, R + 0.9],
    P('paint', '#a62a22'),
    12,
  );
  if (k.lod === 0)
    k.at(0, 0, 0, -28, () => {
      k.at(0, 3.0, R + 0.02, 0, () => text(k, 'JP-8', 0.9, P('flat', '#33352f'), 'sans'));
      k.at(0, 2.2, R + 0.02, 0, () => text(k, 'NO SMOKING', 0.3, P('flat', '#a62a22'), 'sans'));
    });
};
const trimY = P('paint', '#c9a43a');
/** Rubber fuel bladder in its earth berm. */
export const bladder: Plan = (k) => {
  const rub = P('cloth', '#6a6249', { u: 3 }),
    n = [10, 6, 3][k.lod],
    W = 6,
    D = 4.4,
    v: { p: V3; n: V3; u: number; v: number }[] = [],
    t: number[] = [];
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * 2 - 1,
        q = (j / n) * 2 - 1,
        f = (1 - Math.abs(u) ** 5) * (1 - Math.abs(q) ** 5);
      v.push({
        p: [u * (W / 2), 0.05 + 0.95 * Math.sqrt(Math.max(0, f)), -q * (D / 2)],
        n: [Math.sign(u) * Math.abs(u) ** 4, 0.6, -Math.sign(q) * Math.abs(q) ** 4],
        u: u * 3,
        v: q * 2.2,
      });
      if (i < n && j < n) {
        const a = j * (n + 1) + i;
        t.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1);
      }
    }
  k.mesh(v, t, rub);
  k.cbox([W, 0.95, D], [0, 0.45, 0]);
  k.cyl(0.16, 0.12, [0.8, 1.02, 0.4], P('plating', '#8f918c'), 10);
  k.rod([0.8, 1.02, 0.4], [3.4, 0.2, 2.6], 0.05, dark, 6);
  // the bank: a rounded heap, never quite even, with a sheet of rubber on the inside
  const A = W / 2 + 1.35,
    B = D / 2 + 1.35,
    // away from the crest, and how high there
    cut: [number, number][] = [
      [1.25, -0.12],
      [0.8, 0.14],
      [0.42, 0.46],
      [0.12, 0.64],
      [-0.14, 0.64],
      [-0.4, 0.46],
      [-0.95, 0.04],
    ],
    use = k.lod === 0 ? cut : k.lod === 1 ? [cut[0], cut[2], cut[3], cut[4], cut[6]] : [cut[0], cut[3], cut[4], cut[6]],
    rough = (x: number, z: number) =>
      0.05 * Math.sin(x * 2.1 + z * 1.3) + 0.035 * Math.sin(x * 4.7 - z * 3.6 + 1) + 0.03 * Math.sin(x * 0.9 - z * 7.1);
  k.poly(
    [
      [-A, 0.045, B],
      [A, 0.045, B],
      [A, 0.045, -B],
      [-A, 0.045, -B],
    ],
    P('cloth', '#2f322d'),
    { cut: false },
  );
  for (const [dx, dz, half, off] of [
    [0, 1, A, B],
    [1, 0, B, A],
    [0, -1, A, B],
    [-1, 0, B, A],
  ]) {
    const m = k.lod === 0 ? 12 : k.lod === 1 ? 5 : 1,
      at = (i: number, [o, y]: [number, number]): V3 => {
        const t0 = ((i / m) * 2 - 1) * (half + o),
          x = dx * (off + o) + dz * t0,
          z = dz * (off + o) - dx * t0,
          r = y > 0.1 ? rough(x, z) : 0;
        // sideways only between the corners, where two banks meet
        const w = r * Math.sin((i / m) * Math.PI);
        return [x + dx * w, y + r, z + dz * w];
      },
      sheet = (row: [number, number][], paint: Paint) => {
        const v2: { p: V3; n: V3; u: number; v: number }[] = [],
          t2: number[] = [];
        row.forEach((c, j) => {
          for (let i = 0; i <= m; i++) {
            const p0 = at(i, c),
              a0 = at(Math.max(0, i - 1), c),
              a1 = at(Math.min(m, i + 1), c),
              b0 = at(i, row[Math.max(0, j - 1)]),
              b1 = at(i, row[Math.min(row.length - 1, j + 1)]),
              e = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]],
              f = [b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]],
              q: V3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]],
              l = Math.hypot(...q) * (q[1] < 0 ? -1 : 1);
            v2.push({ p: p0, n: [q[0] / l, q[1] / l, q[2] / l], u: (i / m) * half * 0.8, v: j * 0.22 });
            if (i < m && j < row.length - 1) {
              const g = j * (m + 1) + i;
              t2.push(g, g + 1, g + m + 2, g, g + m + 2, g + m + 1);
            }
          }
        });
        k.mesh(v2, t2, paint);
      },
      inner = use.findIndex(([o]) => o < 0);
    sheet(use.slice(0, inner + 1), soil);
    sheet(use.slice(inner), P('cloth', '#363a34'));
    const c4 = (o: number, y: number, e: number): V3 => [dx * (off + o) + dz * e * (half + o), y, dz * (off + o) - dx * e * (half + o)];
    k.cpoly([c4(1.25, -0.1, -1), c4(1.25, -0.1, 1), c4(0, 0.64, 1), c4(0, 0.64, -1)]);
    k.cpoly([c4(0, 0.64, -1), c4(0, 0.64, 1), c4(-0.95, 0.02, 1), c4(-0.95, 0.02, -1)]);
  }
};
const TAR = P('asphalt', '#b9b8b4'),
  PAD = P('slab', '#b4b1a8'),
  T = 0.1;
/** A slab whose edges run out into the grass. */
function tarmac(k: Kit, w: number, d: number, p: Paint, soft = [true, true, true, true]) {
  const x = w / 2,
    z = d / 2,
    e = 0.7;
  k.poly(
    [
      [-x, T, z],
      [x, T, z],
      [x, T, -z],
      [-x, T, -z],
    ],
    p,
    { cut: false },
  );
  const edge: [V3, V3, V3, V3][] = [
    [
      [-x, T, z],
      [-x, -0.12, z + e],
      [x, -0.12, z + e],
      [x, T, z],
    ],
    [
      [x, T, z],
      [x + e, -0.12, z],
      [x + e, -0.12, -z],
      [x, T, -z],
    ],
    [
      [x, T, -z],
      [x, -0.12, -z - e],
      [-x, -0.12, -z - e],
      [-x, T, -z],
    ],
    [
      [-x, T, -z],
      [-x - e, -0.12, -z],
      [-x - e, -0.12, z],
      [-x, T, z],
    ],
  ];
  edge.forEach((q, i) => {
    if (soft[i]) {
      k.poly(q, P('gravel', '#bac6c4'), { cut: false });
      k.cpoly(q);
    }
  });
  k.cbox([w, 0.5, d], [0, T - 0.25, 0]);
}
const mark = (k: Kit, x: number, z: number, w: number, d: number, c = '#cfcdc4') =>
  k.poly(
    [
      [x - w / 2, T + 0.012, z + d / 2],
      [x + w / 2, T + 0.012, z + d / 2],
      [x + w / 2, T + 0.012, z - d / 2],
      [x - w / 2, T + 0.012, z - d / 2],
    ],
    P('flat', c),
    { cut: false },
  );
const runwayEnd =
  (course: string): Plan =>
  (k) => {
    tarmac(k, 23, 22, TAR, [true, false, true, true]);
    for (let i = 0; i < 8; i++) mark(k, -6, -9 + i * 2.57, 8, 1.3);
    for (const s of [-1, 1]) mark(k, 0, s * 10.2, 23, 0.4);
    // read by somebody coming in over the threshold
    k.at(1.2, T + 0.013, 0, -90, () => k.at(0, 0, 0, 0, () => text(k, course, 5, P('flat', '#cfcdc4'), 'sans'), -90));
    if (k.lod === 0)
      for (let i = 0; i < 8; i++)
        k.lathe(
          [
            [0.12, 0],
            [0.12, 0.16],
            [0, 0.26],
          ],
          [-11.8, T - 0.05, -9 + i * 2.57],
          P('flat', '#8fe08a', { g: 0.9 }),
          8,
        );
  };
export const runway: Plan = (k) => {
    tarmac(k, 23, 22, TAR, [true, false, true, false]);
    mark(k, 0, 0, 11, 0.5);
    for (const s of [-1, 1]) mark(k, 0, s * 10.2, 23, 0.4);
    if (k.lod === 0)
      for (const s of [-1, 1])
        k.lathe(
          [
            [0.12, 0],
            [0.12, 0.16],
            [0.07, 0.24],
            [0, 0.26],
          ],
          [0, T, s * 11.4],
          P('flat', '#ffe9b8', { g: 0.9 }),
          8,
        );
    // tyres have left their rubber
    for (const z of [-3.1, 2.9])
      k.poly(
        [
          [-11.5, T + 0.006, z + 0.5],
          [11.5, T + 0.006, z + 0.7],
          [11.5, T + 0.006, z - 0.5],
          [-11.5, T + 0.006, z - 0.6],
        ],
        P('asphalt', '#7d7c79'),
        { cut: false },
      );
  },
  runway_09 = runwayEnd('09'),
  runway_27 = runwayEnd('27'),
  taxiway: Plan = (k) => {
    tarmac(k, 12, 20, TAR, [false, true, false, true]);
    mark(k, 0, 0, 0.25, 20, '#c9a43a');
  },
  apron: Plan = (k) => {
    tarmac(k, 24, 24, PAD);
    for (let i = -2; i <= 2; i++) {
      mark(k, i * 4.8, 0, 0.05, 24, '#77756e');
      mark(k, 0, i * 4.8, 24, 0.05, '#77756e');
    }
  },
  helipad: Plan = (k) => {
    k.lathe(
      [
        [8.3, -0.12],
        [7.6, T],
        [0, T],
      ],
      [0, 0, 0],
      PAD,
      28,
    );
    k.ccyl(7.8, 0.5, [0, T - 0.25, 0], 18);
    const ring = (r0: number, r1: number, c: string) =>
      k.lathe(
        [
          [r1, T + 0.012],
          [r0, T + 0.012],
        ],
        [0, 0, 0],
        P('flat', c),
        36,
      );
    ring(6.2, 6.6, '#d9d7cd');
    for (const x of [-1.5, 1.5]) mark(k, x, 0, 0.75, 5, '#d9d7cd');
    mark(k, 0, 0, 2.4, 0.75, '#d9d7cd');
    if (k.lod < 2)
      for (let i = 0; i < 8; i++) {
        const [x, z] = [Math.sin(i * 0.785) * 7.3, Math.cos(i * 0.785) * 7.3];
        k.lathe(
          [
            [0.1, 0],
            [0.1, 0.035],
            [0.06, 0.05],
          ],
          [x, T, z],
          dark,
          10,
        );
        k.lathe(
          [
            [0.055, 0.045],
            [0.05, 0.085],
            [0, 0.1],
          ],
          [x, T, z],
          P('flat', '#9fe0a4', { g: 0.95 }),
          8,
        );
      }
  };
/** Sailcloth on a hoop that turns with the wind: a light breeze fills the mouth, the tail hangs. */
export const windsock: Plan = (k) => {
  const pole = P('paint', '#dcdad0'),
    Y = 6.1,
    X = 0.24,
    L = 3.1,
    R0 = 0.33,
    R1 = 0.12,
    around = [20, 12, 7][k.lod],
    per = [5, 3, 1][k.lod];
  k.rod([0, -0.4, 0], [0, 6.62, 0], 0.045, pole, 8, true);
  k.cbox([0.12, 6.6, 0.12], [0, 3.3, 0]);
  // the middle of the sleeve, and which way it runs there
  const mid = (t: number): [number, number, number] => {
    let x = X,
      y = Y;
    const n = 24;
    for (let i = 0; i < n; i++) {
      const a = lean(((i + 0.5) / n) * t);
      x += (Math.cos(a) * L * t) / n;
      y -= (Math.sin(a) * L * t) / n;
    }
    return [x, y, lean(t)];
  };
  const lean = (t: number) => 0.05 + 0.75 * t ** 1.4;
  const skin = (t: number, a: number, more = 0): V3 => {
    const [x, y, q] = mid(t),
      r = (R0 + (R1 - R0) * t) * (1 + 0.07 * t * Math.sin(3 * a + 7 * t) + 0.04 * Math.sin(5 * a - 9 * t) * t) + more,
      up = Math.cos(a) * r * (1 - 0.3 * t),
      side = Math.sin(a) * r * (1 + 0.12 * t);
    return [x + Math.sin(q) * up, y + Math.cos(q) * up, side];
  };
  const sleeve = (t0: number, t1: number, inside: boolean, paint: Paint) => {
    const v: Parameters<Kit['mesh']>[0] = [],
      f: number[] = [],
      e = 0.004,
      out = inside ? -1 : 1;
    for (let j = 0; j <= per; j++)
      for (let i = 0; i <= around; i++) {
        const t = t0 + ((t1 - t0) * j) / per,
          a = (i / around) * 2 * Math.PI,
          q = skin(t, a),
          A = skin(t, a + e),
          T = skin(t + e, a),
          u = [A[0] - q[0], A[1] - q[1], A[2] - q[2]],
          w = [T[0] - q[0], T[1] - q[1], T[2] - q[2]],
          n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
          l = Math.hypot(n[0], n[1], n[2]) * -out;
        v.push({ p: q, n: [n[0] / l, n[1] / l, n[2] / l], u: a * 0.3, v: t * L });
      }
    for (let j = 0; j < per; j++)
      for (let i = 0; i < around; i++) {
        const q = j * (around + 1) + i,
          w = q + around + 1;
        if (inside) f.push(q, q + 1, w, q + 1, w + 1, w);
        else f.push(q, w, q + 1, q + 1, w, w + 1);
      }
    k.mesh(v, f, paint);
  };
  for (let i = 0; i < 5; i++) {
    sleeve(i / 5, (i + 1) / 5, false, P('cloth', i % 2 ? '#e2ddcf' : '#c8552a', { u: 0.8 }));
    sleeve(i / 5, (i + 1) / 5, true, P('cloth', i % 2 ? '#a9a598' : '#8c4022', { u: 0.8 }));
  }
  if (k.lod === 2) return;
  // hoop, and the two arms that carry it
  const n = k.lod ? 10 : 20,
    ring = Array.from({ length: n }, (_, i) => skin(0, (i / n) * 2 * Math.PI, 0.006));
  k.tube(ring, 0.011, steel, 6, { closed: true });
  for (const s of [1, -1]) {
    k.rod([0, Y + s * 0.34, 0], [X, Y + s * 0.34, 0], 0.012, steel, 5, true);
    k.lathe(
      [
        [0.062, -0.05],
        [0.062, 0.05],
      ],
      [0, Y + s * 0.34, 0],
      steel,
      10,
    );
  }
};

// ------------------------------------------------------------------ the dam
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as V3,
  between = (a: V3, b: V3, f: number) => a.map((q, i) => q + (b[i] - q) * f) as V3;
/** Where water has run down a wall for years: dark or limy at the top, lost at the sides and on the way down. */
function stain(k: Kit, on: (u: number, v: number) => V3, n: V3, wall: string, tone: string, wide: number, long: number) {
  const a = rgb(wall),
    b = rgb(tone),
    rows = k.lod ? 5 : 9,
    v: Parameters<Kit['mesh']>[0] = [],
    t: number[] = [];
  let mid = 0;
  for (let j = 0; j <= rows; j++) {
    const q = j / rows,
      w = wide * (1 - 0.6 * q) * (0.75 + 0.5 * k.rnd()),
      deep = (1 - q) ** 0.9 * (0.55 + 0.4 * k.rnd());
    mid = Math.max(-wide * 0.25, Math.min(wide * 0.25, mid + (k.rnd() - 0.5) * wide * 0.2));
    for (const [u, f] of [
      [-1, 0],
      [-0.3, 1],
      [0.35, 0.85],
      [1, 0],
    ])
      v.push({ p: on(mid + u * w, q * long), n, u: mid + u * w, v: q * long, c: between(a, b, f * deep) });
    if (j) for (let i = 0; i < 3; i++) t.push(j * 4 + i - 4, j * 4 + i, j * 4 + i + 1, j * 4 + i - 4, j * 4 + i + 1, j * 4 + i - 3);
  }
  k.film(() => k.mesh(v, t, P('concrete', wall)));
}
/** The joint between two blocks that were poured one after the other. */
function joint(k: Kit, on: (u: number, v: number) => V3, n: V3, left: string, right: string, long: number) {
  const rows = Math.max(1, Math.round(long / 5)),
    v: Parameters<Kit['mesh']>[0] = [],
    t: number[] = [];
  for (let j = 0; j <= rows; j++) {
    for (const [u, c] of [
      [-0.16, rgb(left)],
      [0, rgb('#4f4b43')],
      [0.16, rgb(right)],
    ] as [number, V3][])
      v.push({ p: on(u, (j / rows) * long), n, u, v: (j / rows) * long, c });
    if (j) for (let i = 0; i < 2; i++) t.push(j * 3 + i - 3, j * 3 + i, j * 3 + i + 1, j * 3 + i - 3, j * 3 + i + 1, j * 3 + i - 2);
  }
  k.film(() => k.mesh(v, t, P('concrete', left)));
}
/** Ninety metres of concrete. Origin on the axis of the crest at the level of the loch; east (+x) is the drop. */
export const dam: Plan = (k) => {
  const HL = 52,
    C = 4.2,
    A = 4.6,
    n = 13,
    w = (HL * 2) / n,
    /** a place on the slope of the back, going down from (x0, y0) to (x1, y1), and which way it faces */
    down = (x0: number, y0: number, x1: number, y1: number) => {
      const l = Math.hypot(x1 - x0, y1 - y0),
        [dx, dy] = [(x1 - x0) / l, (y1 - y0) / l],
        nor: V3 = [-dy, dx, 0];
      return {
        l,
        nor,
        at:
          (z: number, out: number) =>
          (u: number, v: number): V3 => [x0 + dx * v - dy * out, y0 + dy * v + dx * out, z - u],
      };
    },
    back = down(6.2, -2, 25.5, -37),
    brow = down(A, 1.6, 6.2, -2),
    chute = down(5.2, -2.4, 24, -37),
    tones = Array.from({ length: n }, () => shadeOf('#c3beb1', 0.9 + k.rnd() * 0.16));
  for (let i = 0; i < n; i++) {
    const z0 = -HL + i * w,
      mid = z0 + w / 2,
      bay = Math.abs(mid) < 12.5,
      c = P('concrete', tones[i]),
      prof: [number, number][] = bay
        ? [
            [-A - 1.5, -9],
            [-A, -4],
            [-A, 0.35],
            [-1.5, 1.1],
            [1.6, 0.6],
            [5.2, -2.4],
            [24, -37],
            [24, -39],
            [-A - 1.5, -39],
          ]
        : [
            [-A - 1.5, -9],
            [-A, -4],
            [-A, C - 0.5],
            [A, C - 0.5],
            [A, 1.6],
            [6.2, -2],
            [25.5, -37],
            [25.5, -39],
            [-A - 1.5, -39],
          ];
    k.at(0, 0, z0 + w, 0, () => k.slab([...prof].reverse(), w, c));
    if (i && k.lod < 2) {
      const wet = bay && Math.abs(z0) < 11,
        s = wet ? chute : back;
      joint(k, s.at(z0, 0.03), s.nor, tones[i], tones[i - 1], s.l);
      if (!wet) joint(k, brow.at(z0, 0.03), brow.nor, tones[i], tones[i - 1], brow.l);
      if (!wet) joint(k, (u, v) => [-A - 0.03, C - 0.6 - v, z0 + u], [-1, 0, 0], tones[i - 1], tones[i], 5);
    }
    k.at(0, 0, z0 + w, 0, () => k.cslab(prof, w));
    // steps and stains down the back
    if (!bay && k.lod < 2) {
      for (let j = 0; j < 5; j++) {
        const t = (j + 0.5) / 5;
        k.box([0.5, 0.35, w - 0.1], [6.3 + t * 19.2, -2.2 - t * 34.8, mid], conc2, { cut: true });
      }
      // side by side, never one on the other: most start under the crest, some at one of the steps
      const N = 6;
      for (let j = 0; j < N; j++) {
        const r = [k.rnd(), k.rnd(), k.rnd(), k.rnd(), k.rnd()],
          lane = (w - 0.8) / N,
          from = r[0] < 0.6 ? 0 : (1 + Math.floor(r[1] * 3)) * (back.l / 5) - back.l / 10 + 0.3,
          wide = lane * (0.16 + 0.24 * r[2]),
          on = back.at(z0 + 0.4 + lane * (j + 0.5), 0.05);
        if (r[4] > 0.86) continue;
        stain(
          k,
          (u, v) => on(u, v + from),
          back.nor,
          tones[i],
          k.pick(['#6d685c', '#787264', '#646358', '#d9d5c8']),
          wide,
          Math.min(5 + r[3] * 19, back.l - from - 1),
        );
      }
    }
  }
  // walls on both sides of the chute
  for (const s of [-1, 1]) {
    const q = Math.atan2(chute.nor[0], chute.nor[1]) / (Math.PI / 180);
    k.at(5.2, -2.4, s * 12.2, 0, () => k.box([chute.l, 2.6, 0.7], [chute.l / 2, 0.35, 0], conc, { fix: true }), 0, -q);
  }
  // piers, gates and the bridge over the spillway
  for (let i = 0; i < 4; i++) {
    const z = -12 + i * 8;
    k.box([9.6, 7.6, 1.4], [0.2, 0, z], conc, { fix: true, col: true });
    k.lathe(
      [
        [0.7, -4],
        [0.7, 4.2],
      ],
      [-4.6, 0, z],
      conc,
      12,
      { arc: [180, 360] },
    );
    if (i < 3)
      k.at(-1.4, 1.6, z + 4, 0, () => {
        // a gate of steel, bowed towards the water
        for (let q = 0; q < 5; q++) {
          const a0 = (q / 5 - 0.5) * 0.9,
            a1 = ((q + 1) / 5 - 0.5) * 0.9,
            R = 4;
          const f = (a: number, z2: number): V3 => [R - Math.cos(a) * R - 0.9, Math.sin(a) * R, z2];
          k.poly([f(a0, -3.3), f(a0, 3.3), f(a1, 3.3), f(a1, -3.3)], P('paint', '#6d7f86'));
          k.poly(
            [f(a0, 3.3), f(a0, -3.3), f(a1, -3.3), f(a1, 3.3)].map(([x, y, z2]): V3 => [x + 0.12, y, z2]),
            P('paint', '#5a6a70'),
          );
          if (k.lod < 2) k.box([0.3, 0.12, 6.5], [f(a0, 0)[0] + 0.25, f(a0, 0)[1], 0], P('paint', '#5a6a70'), { cut: false });
        }
        k.cbox([0.4, 3.4, 6.6], [-0.9, 0, 0]);
      });
  }
  deck(k, -A, A, -HL, HL, C, 0.55, TAR, conc2);
  for (const s of [-1, 1]) {
    k.box([0.4, 0.95, HL * 2], [s * (A - 0.1), C - 0.4, 0], conc2, { fix: true });
    // the parapet leaves room for the doors of the gatehouses
    for (const [a, b] of s < 0
      ? [
          [-HL, -18.5],
          [-16.5, 16.5],
          [18.5, HL],
        ]
      : [[-HL, HL]]) {
      k.box([0.35, 1.0, b - a], [s * (A - 0.18), C + 0.5, (a + b) / 2], conc, { fix: true, col: true });
      k.box([0.5, 0.14, b - a], [s * (A - 0.18), C + 1.05, (a + b) / 2], conc2, { cut: true });
    }
    k.poly(
      [
        [s * 3.5 - 0.09, C + 0.012, HL],
        [s * 3.5 + 0.09, C + 0.012, HL],
        [s * 3.5 + 0.09, C + 0.012, -HL],
        [s * 3.5 - 0.09, C + 0.012, -HL],
      ],
      P('flat', '#cfcdc4'),
      { cut: false },
    );
    if (k.lod < 2)
      for (let i = 0; i < 6; i++) {
        const z = -40 + i * 16;
        k.rod([s * (A + 0.0), C + 1.1, z], [s * (A + 0.0), C + 6, z], 0.06, P('paint', '#59605d'), 7);
        k.rod([s * A, C + 6, z], [s * (A - 1.5), C + 6.3, z], 0.045, P('paint', '#59605d'), 6);
        k.box([0.7, 0.1, 0.24], [s * (A - 1.7), C + 6.3, z], P('paint', '#3a3f3d'), { cut: false });
        k.box([0.5, 0.03, 0.18], [s * (A - 1.7), C + 6.24, z], P('flat', '#ffe2b0', { g: 1 }), { cut: false });
      }
  }
  for (let i = 0; i < 16; i++)
    k.poly(
      [
        [-0.07, C + 0.012, -46 + i * 6.1 + 1.5],
        [0.07, C + 0.012, -46 + i * 6.1 + 1.5],
        [0.07, C + 0.012, -46 + i * 6.1 - 1.5],
        [-0.07, C + 0.012, -46 + i * 6.1 - 1.5],
      ],
      P('flat', '#cfcdc4'),
      { cut: false },
    );
  // two gatehouses on the water side
  for (const s of [-1, 1])
    k.at(-A - 2.7, C, s * 17.5, 90, () => {
      const W = 5.4,
        D = 5.2,
        H = 4.4;
      k.box([W + 0.5, 14, D + 0.3], [0, -7.02, 0], conc, { fix: true, col: true });
      const wn = { x: W / 2, y: 1.5, w: 1.6, h: 1.4, fill: win({ frame: '#454b48', nx: 3, ny: 2, recess: 0.18, sill: conc2 }) };
      k.wall([-W / 2, D / 2], [W / 2, D / 2], 0, H, 0.35, P('blocks', '#c6c0b1'), P('plaster', '#cfd0c4'), [
        { x: W / 2, y: 0.03, w: 1.4, h: 2.4, fill: door({ leaf: '#59605c', frame: '#454b48', open: 100 }) },
      ]);
      k.wall([W / 2, D / 2], [W / 2, -D / 2], 0, H, 0.35, P('blocks', '#c6c0b1'), P('plaster', '#cfd0c4'), [wn]);
      k.wall([W / 2, -D / 2], [-W / 2, -D / 2], 0, H, 0.35, P('blocks', '#c6c0b1'), P('plaster', '#cfd0c4'), [wn]);
      k.wall([-W / 2, -D / 2], [-W / 2, D / 2], 0, H, 0.35, P('blocks', '#c6c0b1'), P('plaster', '#cfd0c4'), [wn]);
      k.box([W + 0.9, 0.35, D + 0.9], [0, H + 0.17, 0], conc2, { fix: true, col: true });
      k.box([W + 0.3, 0.5, D + 0.3], [0, H + 0.55, 0], P('blocks', '#c6c0b1'), { fix: true, col: true });
      k.poly(
        [
          [-W / 2, 0.03, D / 2],
          [W / 2, 0.03, D / 2],
          [W / 2, 0.03, -D / 2],
          [-W / 2, 0.03, -D / 2],
        ],
        P('floortile', '#a9a599'),
      );
      if (k.lod < 2) {
        k.box([1.6, 1.3, 0.7], [-1.3, 0.65, -1.6], P('paint', '#6d7f86'), { col: true });
        k.lathe(
          [
            [0.5, -0.04],
            [0.56, 0],
            [0.5, 0.04],
            [0.46, 0],
            [0.5, -0.04],
          ],
          [-1.3, 1.1, -1.2],
          P('paint', '#a62a22'),
          20,
          { rx: 90 },
        );
        for (const a of [0, 60, 120]) k.box([1.0, 0.04, 0.04], [-1.3, 1.1, -1.2], P('paint', '#a62a22'), { rz: a, cut: false });
      }
      k.lamp(0, 3.4, 0, 5);
      if (k.lod === 0) k.box([0.8, 0.05, 0.16], [0, H - 0.04, 0], P('flat', '#f4f1e6', { g: 0.85 }), { cut: false });
      wallLamp(k, 1.4, 2.7, D / 2 + 0.02);
      k.spot(1.3, 0.05, -1.4, 0);
    });
  k.at(-A + 0.01, 1.4, -34, -90, () => text(k, '1938', 1.3, P('concrete', '#8d8879'), 'serif'));
  // powerhouse at the foot
  k.at(29, -34, 0, 90, () => {
    const wall = P('blocks', '#b9b3a4'),
      tar = P(TAR.s, '#8d8c88');
    k.wall(
      [-17, 4.5],
      [17, 4.5],
      -2.5,
      6.5,
      0.5,
      wall,
      conc2,
      Array.from({ length: 7 }, (_, i) => ({
        x: 3.5 + i * 4.5,
        y: 0,
        w: 2.6,
        h: 5.2,
        fill: win({ frame: '#454b48', nx: 4, ny: 7, recess: 0.28, sill: conc2, glass: true, curtain: null }),
      })),
    );
    k.box([34, 9, 8.4], [0, 2, -0.3], wall, { fix: true });
    for (let i = 0; i < 8; i++) k.box([0.7, 9, 0.22], [-15.75 + i * 4.5, 2, 4.6], conc2, { cut: false });
    // a flat roof with a rim, what the turbines breathe through, and daylight for the hall
    k.box([35, 0.5, 10], [0, 6.7, 0], conc2, { fix: true });
    k.box([34.2, 0.04, 9.2], [0, 6.96, 0], tar, { fix: true });
    for (const s of [-1, 1]) {
      k.box([35, 0.4, 0.35], [0, 7.14, s * 4.82], conc2, { fix: true });
      k.box([0.35, 0.4, 9.3], [s * 17.32, 7.14, 0], conc2, { fix: true });
    }
    if (k.lod < 2) {
      for (let i = 0; i < 4; i++) {
        const x = -12.6 + i * 8.4;
        k.lathe(
          [
            [0.42, 0],
            [0.42, 0.75],
            [0.72, 0.8],
            [0.66, 1.0],
            [0, 1.14],
          ],
          [x, 6.97, -2.6],
          galv,
          14,
        );
        if (i < 3) {
          k.box([5.4, 0.45, 2.0], [x + 4.2, 7.18, 1.2], conc2, { cut: false });
          k.box([5.2, 0.05, 1.8], [x + 4.2, 7.43, 1.2], P('glass', '#39413f'), { cut: false });
          for (let q = 0; q < 7; q++) k.box([0.06, 0.05, 1.8], [x + 1.8 + q * 0.8, 7.47, 1.2], dark, { cut: false });
        }
      }
      k.box([1.1, 0.7, 1.1], [14.6, 7.3, 1.4], P('paint', '#5f624a'), { cut: false });
      k.rod([15.8, 6.97, -3.4], [15.8, 9.6, -3.4], 0.05, galv, 6);
    }
    k.cbox([34, 9, 9], [0, 2, 0]);
  });
};
/** Round intake tower on its islet. */
export const intake: Plan = (k) => {
  const R = 5,
    seg = 12,
    w = 2 * R * Math.tan(Math.PI / seg),
    H = 8.4;
  for (let i = 0; i < seg; i++)
    k.at(0, 0, 0, (i * 360) / seg, () => {
      const h: Hole[] = [];
      if (i === 0) h.push({ x: w / 2, y: 0.03, w: 1.5, h: 2.4, fill: door({ leaf: '#59605c', frame: '#454b48', open: 105 }) });
      if (i % 3 === 0)
        h.push({
          x: w / 2,
          y: 5.2,
          w: 1.1,
          h: 1.7,
          arch: 'round',
          fill: win({ frame: '#454b48', nx: 2, ny: 3, recess: 0.2, sill: conc2 }),
        });
      else if (i % 3 === 1 && i !== 1)
        h.push({ x: w / 2, y: 1.6, w: 0.9, h: 1.1, fill: win({ frame: '#454b48', nx: 1, ny: 2, recess: 0.2 }) });
      k.wall([-w / 2, R], [w / 2, R], -4, H, 0.4, P('castle', '#d8d2c5'), P('concrete', '#c9c5b9'), h, { from: i * 1.63 });
    });
  for (const [y0, y1, by] of [
    [-4, 0.5, 0.35],
    [4.1, 4.4, 0.16],
    [H, H + 0.4, 0.5],
  ])
    k.lathe(
      [
        [R - 0.2, y0],
        [R * 1.035 + by, y0],
        [R * 1.035 + by, y1],
        [R - 0.2, y1 + 0.06],
      ],
      [0, 0, 0],
      conc2,
      seg,
      { ry: 15 },
    );
  k.lathe(
    [
      [0, 0.03],
      [R, 0.03],
    ],
    [0, 0, 0],
    P('floortile', '#a9a599'),
    seg,
  );
  k.ccyl(R, 0.6, [0, -0.27, 0], 12);
  // floor above, with a stair along the wall
  const y = 4.3;
  deck(k, -3.4, 3.4, -4.7, 1.2, y, 0.25, P('plating', '#b9bbb4'), steel, [-3.3, -2.1, -3.9, 0.3]);
  deck(k, -3.0, 3.0, 1.2, 4.2, y, 0.25, P('plating', '#b9bbb4'), steel);
  for (const x of [-1.8, 1.8]) for (const z of [-3, 2.6]) k.rod([x, 0, z], [x, y - 0.2, z], 0.09, P('paint', '#6d7f86'), 8);
  k.at(-2.7, 0.03, 0.9, 0, () =>
    stairs(k, { w: 1.1, rise: y - 0.03, run: 4.7, paint: P('plating', '#b9bbb4'), rail: '#c9a43a', right: true, left: true }),
  );
  k.lathe(
    [
      [0, H + 3.0],
      [0.16, H + 2.9],
      [0.1, H + 2.6],
    ],
    [0, 0, 0],
    P('paint', '#59605d'),
    8,
  );
  k.lathe(
    [
      [R + 0.7, H + 0.44],
      [R * 0.6, H + 1.9],
      [0, H + 2.7],
    ],
    [0, 0, 0],
    P('slate', '#a9b0ac'),
    seg,
    { ry: 15, cut: true, col: true },
  );
  k.lathe(
    [
      [R * 0.6, H + 1.85],
      [R - 0.3, H + 0.4],
    ].reverse() as [number, number][],
    [0, 0, 0],
    P('planks', '#8d7f6b'),
    seg,
    { ry: 15 },
  );
  // gate gear upstairs, racks of controls below
  for (const x of [0.4, 2.2]) {
    if (k.lod === 2) continue;
    k.box([0.9, 1.1, 0.9], [x, y + 0.55, -2.6], P('paint', '#6d7f86'), { col: true });
    k.lathe(
      [
        [0.45, -0.03],
        [0.5, 0],
        [0.45, 0.03],
        [0.41, 0],
        [0.45, -0.03],
      ],
      [x, y + 1.2, -2.1],
      P('paint', '#a62a22'),
      18,
      { rx: 90 },
    );
    k.rod([x, y + 1.1, -2.6], [x, H + 0.6, -2.6], 0.06, steel, 7);
  }
  screens(k, 2.4, -2.7, 0.03, -35, 2, ['radar', 'log']);
  crateOf(k, 1.6, y, 2.4, 25);
  k.lamp(0, 3.4, 0, 6);
  k.lamp(0, y + 3, 0, 6);
  k.spot(2.6, 0.05, 1.6, -120);
  k.spot(2.6, y + 0.01, 0.4, -90);
};
export const silo: Plan = (k) => {
  const c = P('corrugated', '#c9cbc6'),
    R = 2.3,
    H = 9.4;
  k.lathe(
    [
      [R, 0],
      [R, H],
    ],
    [0, 0, 0],
    c,
    28,
    { cut: true },
  );
  k.lathe(
    [
      [R + 0.12, H - 0.02],
      [0.45, H + 1.35],
      [0.4, H + 1.6],
      [0, H + 1.68],
    ],
    [0, 0, 0],
    P('profile', '#b4b7b2'),
    24,
  );
  k.ccyl(R, H + 1, [0, H / 2, 0], 12);
  k.lathe(
    [
      [R + 0.35, -0.6],
      [R + 0.35, 0.22],
      [R - 0.1, 0.24],
    ],
    [0, 0, 0],
    conc,
    22,
  );
  for (let y = 1.2; y < H; y += 1.4)
    k.lathe(
      [
        [R + 0.015, y],
        [R + 0.035, y + 0.03],
        [R + 0.015, y + 0.06],
      ],
      [0, 0, 0],
      galv,
      28,
    );
  for (const x of [-0.2, 0.2]) k.rod([x, 0.4, R + 0.16], [x, H + 0.3, R + 0.16], 0.016, galv, 4);
  if (k.lod === 0) for (let y = 0.6; y < H; y += 0.3) k.rod([-0.2, y, R + 0.16], [0.2, y, R + 0.16], 0.011, galv, 4);
  if (k.lod < 2)
    for (let y = 2.6; y < H; y += 1.1)
      k.lathe(
        [
          [0.42, 0],
          [0.42, 0.05],
        ],
        [0, y, R + 0.3],
        galv,
        12,
        { arc: [-100, 100] },
      );
  k.rod([1.4, H + 0.9, 0], [3.6, 2.6, 0], 0.16, galv, 9);
};

// ------------------------------------------------------------------ what the fighting left
/** Heap of brick, slabs and beams. */
const RED = ['#7b4a3c', '#895848', '#6e4439', '#91705f', '#64443b'],
  GREY = ['#8f8574', '#9d9381', '#7f7566', '#857a6a'];
export const rubble: Plan = (k) => heap(k, 2.6, 1.15, 90, RED),
  rubble2: Plan = (k) => heap(k, 1.6, 0.6, 46, GREY),
  crater: Plan = hit;
/** What is left of a terraced house: walls bitten down brick by brick, a chimney, half a floor and the timbers that came down. */
const wreck =
  (
    W: number,
    D: number,
    tops: number[][],
    o: { seed: number; stack: number; out?: Paint; rooms: [string, string]; /** which side wall still carries the floor */ side: 1 | -1 },
  ): Plan =>
  (k) => {
    const X = W / 2,
      Z = D / 2,
      T = 0.34,
      Y = 3.05,
      { seed, out, rooms, side: e } = o,
      wood = P('planks', '#75634f'),
      brick = P('brick', out ? '#d8bfb0' : '#e6cfc2'),
      inn: [Paint, number, number][] = [
        [P('plaster', rooms[0]), -0.2, Y - 0.24],
        [P('plaster', rooms[1]), Y + 0.02, 99],
      ],
      hit = (s: number, a: [number, number], b: [number, number], gaps: Gap[], ends?: Parameters<typeof broken>[3]['ends']) =>
        broken(k, a, b, { t: T, top: tops[s], gaps, out, inn, brick, seed: seed + s, ends }),
      high = (s: number) =>
        [W * 0.25, W * 0.72].filter((x) => topAt(tops[s], x / W) > 5.9).map((x): Gap => ({ x, y: 3.9, w: 1.05, h: 1.65 })),
      front = hit(0, [-X, Z], [X, Z], [{ x: 1.5, y: 0, w: 1.15, h: 2.35 }, { x: W - 2.2, y: 0.9, w: 1.7, h: 1.6 }, ...high(0)]),
      back = hit(2, [X, -Z], [-X, -Z], [{ x: W * 0.55, y: 0, w: 1.25, h: 2.3 }, ...high(2)]),
      // one board: a single plank out of the photograph
      board = (w: number, l: number, at: V3, turn: { ry?: number; rz?: number }) => {
        const size = w / (1.6 * 0.104),
          seam = k.pick([0.061, 0.168, 0.279, 0.394, 0.504, 0.616, 0.729, 0.841]);
        k.box([w - 0.005, 0.03, l], at, P('planks', shadeOf('#96806a', 0.86 + k.rnd() * 0.26), { u: size }), {
          ...turn,
          from: [(seam + 0.004) * 1.6 * size + w / 2, k.rnd() * 7],
          cut: l > 1.6,
        });
      };
    hit(1, [X, Z], [X, -Z], [], [front, back]);
    hit(3, [-X, -Z], [-X, Z], [], [back, front]);
    k.poly(
      [
        [-X + 0.1, 0.04, Z - 0.1],
        [X - 0.1, 0.04, Z - 0.1],
        [X - 0.1, 0.04, -Z + 0.1],
        [-X + 0.1, 0.04, -Z + 0.1],
      ],
      P('planks', '#7d6b59'),
    );
    k.cbox([W, 0.4, D], [0, -0.16, 0]);
    // half of the floor above still hangs on: joists, and boards across them
    const u0 = X - T,
      u1 = -X * 0.1,
      z0 = -Z + T,
      z1 = Z * 0.35;
    k.cbox([u0 - u1, 0.2, z1 - z0], [(e * (u0 + u1)) / 2, Y - 0.1, (z0 + z1) / 2]);
    if (k.lod === 2) k.box([u0 - u1, 0.2, z1 - z0], [(e * (u0 + u1)) / 2, Y - 0.1, (z0 + z1) / 2], P('planks', '#7f6d5a'), { cut: false });
    else {
      const n = k.lod ? 6 : 12,
        m = k.lod ? 9 : Math.round((u0 - u1) / 0.16),
        w = (u0 - u1) / m;
      for (let i = 0; i < n; i++) {
        const l = u0 - u1 + (k.rnd() - 0.4) * 0.9;
        k.box([l, 0.17, 0.065], [e * (u0 - l / 2), Y - 0.12, z0 + 0.1 + ((z1 - z0 - 0.2) * i) / (n - 1)], wood, { cut: false });
      }
      for (let i = 0; i < m; i++) {
        const open = Math.max(0, (i / m - 0.62) / 0.38); // towards the hole boards are short, or gone
        if (k.rnd() < open * 0.5) continue;
        const l = (z1 - z0) * (1 - open * 0.35 * k.rnd()) - k.rnd() * 0.45;
        board(w, l, [e * (u0 - w * (i + 0.5)), Y - 0.015, z0 + l / 2], { rz: k.rnd() * 1.6 - 0.8 });
      }
      for (let i = 0; i < 6; i++)
        k.at(
          e * (u1 - 0.35),
          Y - 0.08 - k.rnd() * 0.1,
          z0 + 0.5 + i * 0.75,
          90 + k.rnd() * 14 - 7,
          () => board(0.16, 0.9 + k.rnd() * 0.9, [0, 0, 0], {}),
          -e * (8 + k.rnd() * 16),
        );
    }
    // what came down with the roof
    for (let i = 0; i < 4; i++)
      beam(
        k,
        [e * (u1 - 0.3), Y - 0.25, z0 + 0.6 + i * 1.3],
        [-e * X * (0.55 + k.rnd() * 0.3), 0.35, z0 + 0.8 + i * 1.2],
        0.1,
        0.17,
        P('planks', '#5f4f41'),
      );
    for (let i = 0; i < 3; i++)
      beam(
        k,
        [e * (u0 - 0.1), Y + 3.0 - i * 0.5, z0 + 2.7 + i * 0.7],
        [e * (u0 - 2.4 - k.rnd() * 0.9), Y + 0.08, z0 + 1.6 + i * 1.1],
        0.08,
        0.15,
        P('planks', '#574a3e'),
      );
    chimneyStack(k, -X + T, -Z * 0.35, 90, o.stack, brick, seed);
    k.at(-e * X * 0.45, 0, -Z * 0.2, 30, () => heap(k, 1.9, 0.95, 70, RED));
    k.at(-X * 0.35, 0, Z + 1.2, 110, () => heap(k, 1.5, 0.5, 50, RED));
    k.spot(e * (X - 1.3), 0.06, -Z + 1.4, -e * 40);
    k.spot(e * (X - 1.5), Y + 0.01, -Z + 2.4, -e * 90);
  };
/** A chimney that outlived its house, with a fireplace on each floor; its back is at x, z. */
function chimneyStack(k: Kit, x: number, z: number, ry: number, h: number, brick: Paint, seed: number) {
  const w = 0.65,
    d = 0.6,
    side = { t: 0.118, brick, jag: 0.16 };
  k.at(x, 0, z, ry, () => {
    broken(k, [-w, d], [w, d], {
      ...side,
      top: [h, h + 0.12, h - 0.25],
      seed: seed + 5,
      gaps: [
        { x: w, y: 0, w: 0.86, h: 0.84 },
        { x: w, y: 3.12, w: 0.6, h: 0.66 },
      ],
      stone: P('blocks', '#cfc6b4'),
      frame: undefined,
    });
    broken(k, [w, d - 0.118], [w, 0], { ...side, top: [h - 0.25, h - 0.1], seed: seed + 6 });
    broken(k, [w, 0], [-w, 0], { ...side, top: [h - 0.1, h + 0.2, h], seed: seed + 7 });
    broken(k, [-w, 0], [-w, d - 0.118], { ...side, top: [h, h], seed: seed + 8 });
    for (const [y, a, b] of [
      [0, 0.86, 0.84],
      [3.12, 0.6, 0.66],
    ]) {
      k.box([a + 0.1, b + 0.05, 0.02], [0, y + b / 2, d - 0.42], P('flat', '#17120f'), { cut: false });
      k.box([a + 0.5, 0.06, 0.2], [0, y + b + 0.24, d + 0.08], P('blocks', '#cfc6b4'), { cut: false });
    }
  });
}
const topAt = (t: number[], f: number) => {
  const q = f * (t.length - 1),
    i = Math.min(t.length - 2, Math.floor(q));
  return t[i] + (t[i + 1] - t[i]) * (q - i);
};
export const ruin1 = wreck(
    8.4,
    8,
    [
      [6.6, 6.9, 5.2, 3.4, 2.6],
      [2.6, 1.2, 1.0, 3.6],
      [3.8, 5.6, 7.2, 7.4],
      [7.4, 8.2, 7.8, 6.6],
    ],
    { seed: 11, stack: 8.9, rooms: ['#cfc3ab', '#a7b0a0'], side: -1 },
  ),
  ruin2 = wreck(
    9.6,
    7.6,
    [
      [1.4, 2.8, 3.0, 6.4, 7.0],
      [7.0, 7.8, 7.6, 7.2],
      [7.2, 6.8, 4.0, 1.6, 1.2],
      [1.2, 0.9, 1.4],
    ],
    { seed: 31, stack: 6.9, out: P('stucco', '#cfc3ab'), rooms: ['#c9c1ae', '#b99f8c'], side: 1 },
  );
/** Net on four poles: patches of cloth that let half of the sun through. */
/** Poles, guy ropes and edge rope of a camouflage net. The cloth itself is cut out like leaves, see nature.mjs. */
const net =
  (id: string): Plan =>
  (k) => {
    const o = NETS[id],
      { half: S, up, middle } = o,
      pole = P('paint', '#5a5a45'),
      rope = P('cloth', '#6b6650'),
      n = [12, 6, 3][k.lod];
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        // both go on into the ground, for uneven places
        k.rod([a * S, -0.9, b * S], [a * S, up + 0.07, b * S], 0.03, pole, 8, true);
        if (middle) k.rod([a * S, up, b * S], [a * (S + 2.2), -0.91, b * (S + 2.2)], 0.007, rope, 4);
        k.cbox([0.08, up, 0.08], [a * S, up / 2, b * S]);
      }
    if (middle) {
      k.rod([0, -0.9, 0], [0, up - 0.02, 0], 0.035, pole, 8, true);
      // a plate on top, so that the pole does not poke through
      k.cyl(0.13, 0.025, [0, up - 0.05, 0], pole, 10);
      k.cbox([0.08, up, 0.08], [0, up / 2, 0]);
    }
    for (const [ax, az, bx, bz] of [
      [-1, -1, 1, -1],
      [1, -1, 1, 1],
      [1, 1, -1, 1],
      [-1, 1, -1, -1],
    ])
      k.tube(
        Array.from({ length: n + 1 }, (_, i): V3 => {
          const x = (ax + ((bx - ax) * i) / n) * S,
            z = (az + ((bz - az) * i) / n) * S;
          return [x, drape(o, x, z) - 0.015, z];
        }),
        0.008,
        rope,
        5,
      );
  };
export const camonet = net('camonet'),
  camonet2 = net('camonet2'),
  camonet3 = net('camonet3');
/** Goods shed by the line: brick, big doors to the platform and to the yard. */
export const depot: Plan = (k) => {
  const X = 11,
    Z = 4.6,
    H = 5.0,
    br = P('brick', '#d3b9a6'),
    inn = P('brick', '#c9b3a2'),
    st: WinStyle = { frame: '#5b615d', nx: 4, ny: 3, recess: 0.2, sill: conc2, lintel: conc2 },
    gate = (x: number): Hole => ({ x, y: 0.02, w: 3.2, h: 3.4 }),
    W = (x: number): Hole => ({ x, y: 1.7, w: 1.7, h: 1.9, fill: win(st) });
  k.wall([-X, Z], [X, Z], -1, H, 0.35, br, inn, [W(2), gate(6.2), W(11), gate(15.8), W(20)]);
  k.wall([X, Z], [X, -Z], -1, H, 0.35, br, inn, [
    { x: Z, y: 0.03, w: 1.3, h: 2.3, fill: door({ leaf: '#59605c', frame: '#454b48', open: 100 }) },
  ]);
  k.wall([X, -Z], [-X, -Z], -1, H, 0.35, br, inn, [W(2), gate(6.2), W(11), gate(15.8), W(20)]);
  k.wall([-X, -Z], [-X, Z], -1, H, 0.35, br, inn, [W(2.6), W(6.6)]);
  for (const s of [-1, 1])
    for (const x of [-4.8, 4.8]) {
      k.box([3.4, 3.5, 0.1], [x + s * 3.5, 1.76, s * (Z + 0.12)], P('siding', '#6d7268'), { fix: true, col: true });
      k.box([7.2, 0.12, 0.12], [x + s * 1.7, 3.6, s * (Z + 0.1)], dark, { cut: false });
    }
  for (const e of [-1, 1]) k.at(e * X, 0, 0, e * 90, () => k.gable(Z * 2, H, 2.6, 0.35, br, inn));
  roof(k, { l: X * 2, w: Z * 2, y: H, rise: 2.6, over: 0.9, verge: 0.3, paint: P('slate', '#aeb1ae'), trim: '#59605d', ridge: '#6d7371' });
  k.box([X * 2, 0.4, Z * 2], [0, -0.17, 0], slab, { col: true, skip: 'y' });
  for (const x of [-7.4, -3.7, 0, 3.7, 7.4]) {
    k.box([0.24, 0.3, Z * 2], [x, H + 0.05, 0], P('planks', '#7d6a56'), { cut: true });
    beam(k, [x, H + 0.15, -0.05], [x, H + 2.4, -0.05], 0.18, 0.18, P('planks', '#7d6a56'));
  }
  for (const x of [-7, 0, 7]) {
    if (k.lod === 0) k.scan('hanging_industrial_lamp', x, H - 0.1, 0, 0, { s: 0.9 });
    k.lamp(x, H - 1, 0, 6);
  }
  for (const [x, z, r] of [
    [-9.4, -2.6, 90],
    [-9.4, -1.2, 86],
    [-8, -2.8, 4],
    [8.6, 2.6, 92],
    [0.2, 0.1, 40],
  ])
    crateOf(k, x, 0.03, z, r);
  k.scan('hand_truck', 1.8, 0.03, 0.6, 30, { far: 2 });
  packingCase(k, 8.9, 0.03, -2.8, 12);
  packingCase(k, 7.6, 0.03, -2.9, 40, { w: 0.7, h: 0.56, d: 0.6 });
  k.at(0, 4.2, -Z - 0.03, 180, () => sign(k, ['HARROW GOODS'], 4.4, 0.62, '#3c4542', '#dcdad2', { f: 'sans', size: 0.36 }));
  k.spot(-9.6, 0.04, 2.8, 90);
  k.spot(9.4, 0.04, 0.4, -90);
};
export { crateOf };

// ------------------------------------------------------------------ round the camp
/** Seven metres of galvanised pole with two floodlights. */
export const lightpole: Plan = (k) => {
  const H = 7,
    n = 12;
  k.box([0.62, 0.5, 0.62], [0, 0.06, 0], conc2, { col: true });
  k.lathe(
    [
      [0.17, 0.31],
      [0.17, 0.335],
      [0.09, 0.34],
      [0.085, 1.0],
      [0.07, 3.6],
      [0.055, H],
    ],
    [0, 0, 0],
    galv,
    n,
  );
  k.ccyl(0.1, H, [0, H / 2, 0], 6);
  k.box([1.7, 0.07, 0.07], [0, H - 0.12, 0], galv, { cut: false });
  if (k.lod < 2) {
    for (const s of [-1, 1]) k.rod([s * 0.5, H - 0.14, 0], [0, H - 0.6, 0], 0.016, galv, 5);
    k.box([0.24, 0.34, 0.14], [0, 1.45, 0.13], P('paint', '#6d716c'), { cut: false });
    k.box([0.2, 0.3, 0.01], [0, 1.45, 0.203], P('paint', '#7d827c'), { cut: false });
    k.box([0.1, 0.1, 0.004], [0, 1.52, 0.21], P('flat', '#c9a53a'), { cut: false });
    k.rod([0.06, 0.4, 0.075], [0.06, 1.3, 0.085], 0.014, dark, 5);
    if (k.lod === 0)
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        k.rod([a * 0.13, 0.33, b * 0.13], [a * 0.13, 0.39, b * 0.13], 0.014, steel, 6, true);
  }
  for (const s of [-1, 1])
    k.at(
      s * 0.62,
      H - 0.06,
      0.05,
      s * 24,
      () => {
        k.box([0.5, 0.36, 0.06], [0, 0, 0], dark, { cut: false });
        k.box([0.44, 0.3, 0.02], [0, 0, 0.031], P('flat', '#eef3ff', { g: 1 }), { cut: false });
        if (k.lod === 0) {
          for (let i = 0; i < 9; i++) k.box([0.012, 0.32, 0.07], [-0.2 + i * 0.05, 0, -0.055], dark, { cut: false });
          for (const e of [-1, 1]) k.box([0.02, 0.2, 0.12], [e * 0.262, 0, -0.03], galv, { cut: false });
        }
      },
      46,
    );
  k.glim(0, H - 0.1, 0.12, 520, 26, '#e6edff', [0, -0.75, 0.66]);
};
/** Steel ammunition can with its carrying handle. */
function can(k: Kit, x: number, y: number, z: number, ry = 0, c = '#535a41') {
  const p = P('paint', c);
  k.at(x, y, z, ry, () => {
    k.box([0.15, 0.18, 0.28], [0, 0.09, 0], p, { cut: false });
    if (k.lod) return;
    k.box([0.158, 0.03, 0.288], [0, 0.178, 0], P('paint', shadeOf(c, 0.86)), { cut: false });
    k.rod([0, 0.2, -0.06], [0, 0.2, 0.06], 0.008, steel, 5, true);
    k.box([0.004, 0.05, 0.16], [0.077, 0.11, 0], P('flat', '#c0a640'), { cut: false });
  });
}
/** Where one draws ammunition: a fly of canvas on poles, a counter, and racks behind it. */
export const supply_point: Plan = (k) => {
  const X = 2.9,
    F = 1.75,
    B = -2.75,
    M = (F + B) / 2,
    top = 2.98,
    eave = 2.32,
    pole = P('paint', '#8b8f86'),
    tarp = P('cloth', '#646650', { u: 2.4 }),
    under = P('cloth', '#4c4e3f', { u: 2.4 }),
    ply = P('timber', '#8b8265', { u: 1.2 });
  // the fly, sagging between its poles
  const nx = k.lod ? 6 : 12,
    nz = k.lod ? 4 : 8,
    H = (x: number, z: number) => {
      const f = Math.abs(z - M) / (F - M),
        along = Math.abs(Math.sin((x / X) * Math.PI));
      return top + (eave - top) * f - 0.11 * along * (0.4 + 0.6 * f) - 0.09 * Math.sin(f * Math.PI) - 0.015 * Math.sin(x * 9 + z * 4);
    },
    v = (up: number) => {
      const o: { p: V3; n: V3; u: number; v: number }[] = [];
      for (let j = 0; j <= nz; j++)
        for (let i = 0; i <= nx; i++) {
          const x = -X - 0.12 + ((X * 2 + 0.24) * i) / nx,
            z = B - 0.1 + ((F - B + 0.2) * j) / nz,
            e = 0.05,
            nn = [-(H(x + e, z) - H(x - e, z)) / (2 * e), 1, -(H(x, z + e) - H(x, z - e)) / (2 * e)],
            l = Math.hypot(...nn) * up;
          o.push({ p: [x, H(x, z) + (up > 0 ? 0.012 : 0), z], n: [nn[0] / l, nn[1] / l, nn[2] / l], u: x * 0.42, v: z * 0.42 });
        }
      return o;
    },
    tri = (flip: boolean) => {
      const t: number[] = [];
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          const a = j * (nx + 1) + i,
            b = a + 1,
            c = a + nx + 1,
            d = c + 1;
          t.push(...(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
        }
      return t;
    };
  k.mesh(v(1), tri(false), tarp);
  k.mesh(v(-1), tri(true), under);
  for (const x of [-X, 0, X])
    for (const z of [B, M, F]) {
      if (z === M && x === 0) continue;
      const h = z === M ? top : eave;
      k.rod([x, 0, z], [x, h - 0.01, z], 0.028, pole, k.lod ? 5 : 8);
      k.cbox([0.09, h, 0.09], [x, h / 2, z]);
      if (k.lod === 0) k.rod([x, h - 0.03, z], [x, h + 0.09, z], 0.012, steel, 5, true);
      if (z === M || k.lod === 2) continue;
      const s = z === F ? 1 : -1;
      k.rod([x, h, z], [x * 1.08, 0.02, z + s * 1.25], 0.006, P('cloth', '#77725c'), 4);
      k.rod([x * 1.08, -0.05, z + s * 1.25], [x * 1.09, 0.14, z + s * 1.36], 0.014, steel, 5, true);
    }
  k.rod([-X, top - 0.02, M], [X, top - 0.02, M], 0.024, pole, 6);
  // a duckboard floor
  for (let i = 0; i < (k.lod === 2 ? 0 : 9); i++)
    k.box([5.5, 0.03, 0.2], [0, 0.03, -2.45 + i * 0.29], P('timber', k.pick(['#8c7f68', '#94876f', '#85785f'])), { cut: false });
  // the counter
  k.box([4.3, 0.05, 0.72], [0, 0.98, 0.72], ply, { cut: false });
  k.box([4.2, 0.92, 0.03], [0, 0.49, 1.02], P('timber', '#6a6d52', { u: 1.4 }), { cut: false });
  k.cbox([4.3, 1.0, 0.72], [0, 0.5, 0.72]);
  for (const x of [-2.1, -0.7, 0.7, 2.1]) {
    k.box([0.07, 0.95, 0.07], [x, 0.47, 0.42], ply, { cut: false });
    if (k.lod < 2) k.box([0.07, 0.95, 0.02], [x, 0.48, 1.045], P('timber', '#5d6048'), { cut: false });
  }
  k.at(0, 0.52, 1.037, 0, () => text(k, 'SUPPLY', 0.3, P('flat', '#cfc9b2'), 'sans'));
  if (k.lod < 2) {
    for (const [x, z, r] of [
      [-1.85, 0.72, 4],
      [-1.62, 0.7, -3],
      [-1.74, 0.73, 0],
    ] as const)
      can(k, x, z === 0.73 ? 1.2 : 1.005, z, r);
    // plates, a ledger, a lamp
    for (let i = 0; i < 4; i++)
      k.box([0.26, 0.026, 0.32], [1.72 + i * 0.008, 1.02 + i * 0.028, 0.72], P('paint', i % 2 ? '#3c3f3a' : '#474a44'), {
        cut: false,
        ry: i * 4 - 5,
      });
    k.scan('classic_laptop', 1.12, 1.005, 0.66, 170, { s: 0.55, far: 1 });
    k.box([0.24, 0.012, 0.33], [0.2, 1.012, 0.78], P('timber', '#6d5338'), { cut: false, ry: 12 });
    k.box([0.21, 0.004, 0.29], [0.2, 1.02, 0.775], P('stucco', '#e2ddcd'), { cut: false, ry: 12 });
    k.box([0.4, 0.26, 0.28], [-0.95, 1.135, 0.74], P('paint', '#5c6152'), { cut: false, ry: -8 });
    if (k.lod === 0) k.at(-0.93, 1.14, 0.882, -8, () => text(k, 'FIRST AID', 0.055, P('flat', '#e8e4d8'), 'sans'));
  }
  // racks
  for (const rx of [-1.45, 1.05]) {
    k.cbox([2.0, 1.9, 0.5], [rx, 0.95, -2.35]);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) k.box([0.04, 1.9, 0.04], [rx + a * 0.98, 0.95, -2.35 + b * 0.22], galv, { cut: false });
    for (let i = 0; i < 4; i++) {
      const y = 0.16 + i * 0.56;
      k.box([2.0, 0.03, 0.48], [rx, y, -2.35], galv, { cut: false });
      if (k.lod === 2) continue;
      let x = rx - 0.86;
      while (x < rx + 0.8) {
        const what = k.rnd();
        if (what < 0.5) {
          can(k, x, y + 0.015, -2.33, 180 + k.rnd() * 6, k.pick(['#535a41', '#5a5f47', '#4b5240']));
          if (k.rnd() < 0.45 && i < 3) can(k, x, y + 0.21, -2.33, 180 + k.rnd() * 9);
          x += 0.19;
        } else if (what < 0.8) {
          const w = 0.26 + k.rnd() * 0.16,
            h = 0.18 + k.rnd() * 0.2;
          k.box([w, h, 0.36], [x + w / 2 - 0.07, y + 0.015 + h / 2, -2.35], P('timber', k.pick(['#a58d68', '#9b8462', '#7d7a5e'])), {
            cut: false,
            ry: k.rnd() * 8 - 4,
          });
          x += w + 0.05;
        } else x += 0.18 + k.rnd() * 0.12;
      }
    }
  }
  ammoCrate(k, 2.42, 0.05, -1.2, 91);
  ammoCrate(k, 2.4, 0.43, -1.22, 87);
  ammoCrate(k, 2.43, 0.81, -1.16, 94, { col: false });
  k.scan('metal_jerrycan', -2.55, 0.05, -1.5, 70, { far: 1 });
  k.scan('metal_jerrycan', -2.5, 0.05, -1.15, 96, { far: 1 });
  // light under the ridge
  if (k.lod < 2) {
    k.box([1.1, 0.05, 0.1], [0, top - 0.32, M + 0.4], P('flat', '#f4f1e4', { g: 0.95 }), { cut: false });
    for (const s of [-1, 1]) k.rod([s * 0.4, top - 0.3, M + 0.4], [s * 0.4, top - 0.06, M + 0.05], 0.004, dark, 3);
  }
  k.lamp(0, top - 0.55, M + 0.4, 4.4);
  k.glim(0, top - 0.4, M + 0.6, 70, 13, '#ffe9c8');
};
