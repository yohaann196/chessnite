/** Windows, doors, roofs, stairs: the parts that buildings.ts puts together. */
import { arch, type Hole, type Kit, P, type Paint, type V3 } from './kit.ts';

export const WHITE = '#e6e2d8',
  OAK = '#8d6b49',
  IRON = '#2a2927',
  LEAD = '#5d6263',
  BRASS = '#b98f4a';
const wood = (c: string) => P('paint', c, { u: 0.8 });

/** Sweep a cross-section (outwards, upwards) along a level line. The front is to the right-hand side of the way from a to b. */
export function mould(
  k: Kit,
  prof: [number, number][],
  a: V3,
  b: V3,
  paint: Paint,
  o: { caps?: boolean; smooth?: boolean; cut?: boolean } = {},
) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    L = Math.hypot(dx, dz),
    ux = dx / L,
    uz = dz / L,
    ox = -uz,
    oz = ux,
    at = (t: number, [q, y]: [number, number]): V3 => [a[0] + ux * t + ox * q, a[1] + (b[1] - a[1]) * (t / L) + y, a[2] + uz * t + oz * q];
  let v = 0;
  for (let i = 0; i < prof.length - 1; i++) {
    const p = prof[i],
      q = prof[i + 1],
      l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 1e-5) continue;
    k.poly([at(0, p), at(L, p), at(L, q), at(0, q)], paint, {
      ux: [ux, 0, uz],
      uy: Math.abs(q[1] - p[1]) > Math.abs(q[0] - p[0]) ? [0, 1, 0] : [ox, 0, oz],
      cut: o.cut,
    });
    v += l;
  }
  void v;
  if (o.caps) {
    k.poly(
      prof.map((p) => at(L, p)),
      paint,
      { cut: false },
    );
    k.poly(
      [...prof].reverse().map((p) => at(0, p)),
      paint,
      { cut: false },
    );
  }
}
export const halfRound = (r: number, n = 6, y = 0): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => [r - Math.cos((i / n) * Math.PI) * r, y - Math.sin((i / n) * Math.PI) * r]);

// ------------------------------------------------------------------ windows
export interface WinStyle {
  frame?: string;
  /** panes across and up */
  nx?: number;
  ny?: number;
  /** two sliding halves */
  sash?: boolean;
  /** panes that cannot be seen or shot through */
  glass?: boolean;
  sill?: Paint | null;
  lintel?: Paint | null;
  shutters?: string | null;
  recess?: number;
  curtain?: string | null;
  lit?: number;
}
export const win =
  (o: WinStyle = {}) =>
  (k: Kit, h: Hole) => {
    const { nx = 2, ny = 3, recess = 0.12, glass = false } = o,
      fr = wood(o.frame ?? WHITE),
      w = h.w,
      H = h.h,
      top = arch(h, 8),
      spring = top[0][1];
    if (o.sill) k.box([w + 0.2, 0.075, 0.2], [0, -0.037, 0.03], o.sill, { skip: 'z' });
    if (o.lintel && k.lod < 2) {
      if (o.lintel.s === 'brick' || o.lintel.s === 'tanbrick')
        k.box([w + 0.26, 0.23, 0.05], [0, H + 0.115, 0.0], { ...o.lintel, t: true }, { skip: 'z', fix: true });
      else k.box([w + 0.36, 0.2, 0.06], [0, H + 0.1, 0.0], o.lintel, { skip: 'z' });
    }
    if (glass || k.lod === 2) {
      const lit = o.lit ?? 0,
        z = k.lod === 2 ? -0.05 : -recess - 0.045,
        // drawn curtains and the dark room behind, seen through reflections
        cur = o.curtain === null ? null : (o.curtain ?? k.pick(['#8d8676', '#9a9384', '#6f6a60', '#857a68'])),
        s = cur && k.lod < 2 ? 0.14 + k.rnd() * 0.16 : 0,
        pane = (x0: number, x1: number, c: string) => {
          const q: V3[] = [
            [x0, 0, z],
            [x1, 0, z],
          ];
          for (let i = top.length - 1; i >= 0; i--) if (top[i][0] >= x0 - 1e-6 && top[i][0] <= x1 + 1e-6) q.push([top[i][0], top[i][1], z]);
          if (!h.arch) q.splice(2, 9, [x1, H, z], [x0, H, z]);
          k.poly(q, P('glass', c, { g: lit }), { nor: [0, 0, 1], cut: false });
        };
      if (s && !h.arch) {
        pane(-w / 2, -w / 2 + s * w, cur!);
        pane(-w / 2 + s * w, w / 2 - s * w, '#23272a');
        pane(w / 2 - s * w, w / 2, cur!);
      } else pane(-w / 2, w / 2, '#23272a');
    }
    if (k.lod === 2) return;
    const z = -recess,
      f = 0.065,
      bar = (sx: number, sy: number, x: number, y: number, d = 0.05, dz = 0) => k.box([sx, sy, d], [x, y, z + dz], fr, { cut: false });
    if (h.arch) {
      k.tube(
        top.map(([x, y]): V3 => [x * 0.97, y - 0.03, z]),
        f / 2,
        fr,
        4,
        { same: true },
      );
      bar(f, spring, -w / 2 + f / 2, spring / 2, 0.08);
      bar(f, spring, w / 2 - f / 2, spring / 2, 0.08);
    } else {
      bar(f, H, -w / 2 + f / 2, H / 2, 0.09);
      bar(f, H, w / 2 - f / 2, H / 2, 0.09);
      bar(w - 2 * f, f, 0, H - f / 2, 0.09);
    }
    bar(w - 2 * f, f * 1.2, 0, f * 0.6, 0.09);
    if (k.lod === 0) {
      const yOf = (x: number) => {
        for (let i = 0; i < top.length - 1; i++)
          if (x >= top[i][0] && x <= top[i + 1][0])
            return top[i][1] + ((top[i + 1][1] - top[i][1]) * (x - top[i][0])) / (top[i + 1][0] - top[i][0] || 1);
        return H;
      };
      for (let i = 1; i < nx; i++) {
        const x = -w / 2 + (w * i) / nx,
          mid = i * 2 === nx && !o.sash;
        bar(mid ? 0.075 : 0.024, yOf(x) - f, x, yOf(x) / 2, mid ? 0.06 : 0.034, 0.005);
      }
      for (let j = 1; j < ny; j++) {
        const y = (spring * j) / (h.arch ? ny - 1 : ny),
          mid = o.sash && j * 2 === ny;
        bar(w - f * 2, mid ? 0.055 : 0.024, 0, y, mid ? 0.07 : 0.034, 0.004);
      }
    } else {
      if (nx > 1) bar(0.05, H - f, 0, H / 2, 0.03);
      if (ny > 1) bar(w - f * 2, 0.04, 0, H / 2, 0.03);
    }
    if (o.shutters) {
      const lw = w / 2 + 0.03;
      for (const s of [-1, 1]) {
        const open = 2 + k.rnd() * 9;
        k.at((s * w) / 2, 0, 0.035, s * -open, () => {
          k.box([lw, H, 0.035], [(s * lw) / 2, H / 2, 0], P('siding', o.shutters!, { u: 0.34 }), { fix: true, cut: false });
          if (k.lod === 0)
            for (const y of [0.09, H / 2, H - 0.09])
              k.box([lw, 0.09, 0.016], [(s * lw) / 2, y, 0.024], wood(o.shutters!), { skip: 'z', cut: false });
          if (k.lod === 0)
            for (const x of [0.04, lw - 0.04])
              k.box([0.075, H, 0.014], [s * x, H / 2, 0.023], wood(o.shutters!), { skip: 'z', cut: false });
        });
      }
    }
  };

// ------------------------------------------------------------------ doors
export interface DoorStyle {
  leaf?: string;
  frame?: string;
  kind?: 'plank' | 'panel' | 'glazed' | 'none';
  /** degrees it stands open; null: shut */
  open?: number | null;
  two?: boolean;
  /** small window above */
  light?: number;
  step?: Paint | null;
  lintel?: Paint | null;
}
export const door =
  (o: DoorStyle = {}) =>
  (k: Kit, h: Hole) => {
    const { leaf = '#4a5a48', frame = WHITE, kind = 'panel', open = 100, two = false, light = 0 } = o,
      w = h.w,
      H = arch(h)[0][1],
      f = 0.085,
      fr = wood(frame),
      z = -0.13,
      top = H - light;
    if (o.step) k.box([w + 0.5, 0.16, 0.6], [0, -0.09, 0.3], o.step, { skip: 'yz', col: true });
    if (o.lintel && k.lod < 2) k.box([w + 0.4, 0.24, 0.06], [0, h.h + 0.12, 0], o.lintel, { skip: 'z' });
    if (k.lod === 2) {
      if (open === null)
        k.poly(
          [
            [-w / 2, 0, -0.06],
            [w / 2, 0, -0.06],
            [w / 2, H, -0.06],
            [-w / 2, H, -0.06],
          ],
          P('siding', leaf),
          { nor: [0, 0, 1] },
        );
      return;
    }
    for (const s of [-1, 1]) k.box([f, H, 0.14], [s * (w / 2 - f / 2), H / 2, z], fr, { cut: false });
    k.box([w - 2 * f, f, 0.14], [0, H - f / 2, z], fr, { cut: false });
    if (light) {
      k.box([w - 2 * f, f, 0.14], [0, top, z], fr, { cut: false });
      k.poly(
        [
          [-w / 2 + f, top, z],
          [w / 2 - f, top, z],
          [w / 2 - f, H - f, z],
          [-w / 2 + f, H - f, z],
        ],
        P('glass', '#23272a'),
        { cut: false },
      );
      if (k.lod === 0) for (const x of [-w / 6, w / 6]) k.box([0.025, light, 0.03], [x, top + light / 2, z + 0.01], fr, { cut: false });
    }
    if (kind === 'none') return;
    const lw = (w - 2 * f) / (two ? 2 : 1),
      lh = top - f * (light ? 0.5 : 1),
      paint = kind === 'plank' ? P('planks', leaf) : wood(leaf);
    for (const s of two ? [-1, 1] : [-1])
      k.at(s * (w / 2 - f), 0, z - 0.04, open === null ? 0 : s * -open, () => {
        const m = -s * (lw / 2);
        k.box([lw - 0.01, lh, 0.05], [m, lh / 2, 0], paint, { fix: true, cut: false });
        if (open === null) k.cbox([lw, lh, 0.07], [m, lh / 2, 0]);
        if (k.lod) return;
        if (kind === 'plank') {
          for (const y of [0.25, lh * 0.55, lh - 0.25]) k.box([lw - 0.06, 0.14, 0.025], [m, y, -0.036], paint, { cut: false });
          for (const y of [0.32, lh - 0.32])
            k.box([lw * 0.7, 0.045, 0.012], [m + s * lw * 0.13, y, 0.03], P('paint', IRON), { cut: false });
        } else {
          const cols = lw > 0.75 ? 2 : 1,
            rows =
              kind === 'glazed'
                ? [
                    [0.12, 0.62],
                    [0.74, 1.0],
                  ]
                : [
                    [0.1, 0.36],
                    [0.42, 0.72],
                    [0.78, 0.94],
                  ];
          rows.forEach(([a, b], r) => {
            for (let c = 0; c < cols; c++) {
              const pw = (lw - 0.13 * (cols + 1)) / cols,
                x = m - lw / 2 + 0.13 + pw / 2 + c * (pw + 0.13);
              if (kind === 'glazed' && r === 1) continue;
              for (const q of [-1, 1]) {
                k.box([pw, (b - a) * lh, 0.012], [x, ((a + b) / 2) * lh, q * 0.029], paint, { cut: false, skip: q > 0 ? 'z' : 'Z' });
                k.box([pw - 0.09, (b - a) * lh - 0.09, 0.012], [x, ((a + b) / 2) * lh, q * 0.038], paint, {
                  cut: false,
                  skip: q > 0 ? 'z' : 'Z',
                });
              }
            }
          });
          if (kind === 'glazed')
            for (const q of [-1, 1])
              k.poly(
                q > 0
                  ? [
                      [m - lw / 2 + 0.12, lh * 0.52, 0.027],
                      [m + lw / 2 - 0.12, lh * 0.52, 0.027],
                      [m + lw / 2 - 0.12, lh * 0.93, 0.027],
                      [m - lw / 2 + 0.12, lh * 0.93, 0.027],
                    ]
                  : [
                      [m + lw / 2 - 0.12, lh * 0.52, -0.027],
                      [m - lw / 2 + 0.12, lh * 0.52, -0.027],
                      [m - lw / 2 + 0.12, lh * 0.93, -0.027],
                      [m + lw / 2 - 0.12, lh * 0.93, -0.027],
                    ],
                P('glass', '#23272a'),
                { cut: false },
              );
        }
        for (const q of [-1, 1]) {
          const x = m - s * (lw / 2 - 0.08);
          k.cyl(0.026, 0.05, [x, 1.02, q * 0.05], P('plating', BRASS), 8, { rx: 90 });
          k.lathe(
            [
              [0, -0.03],
              [0.026, -0.018],
              [0.032, 0],
              [0.026, 0.018],
              [0, 0.03],
            ],
            [x, 1.02, q * 0.085],
            P('plating', BRASS),
            8,
            { rx: 90 },
          );
        }
      });
  };

// ------------------------------------------------------------------ roofs
export interface RoofStyle {
  /** ridge runs along x; `l` long, `w` wide, eaves at `y`, ridge `rise` higher */
  l: number;
  w: number;
  y: number;
  rise: number;
  over?: number;
  verge?: number;
  paint: Paint;
  ridge?: string;
  trim?: string;
  gutter?: string | null;
  rafters?: boolean;
  under?: Paint;
  t?: number;
  /** where rain pipes come down: corners as [-1|1, -1|1] */
  pipes?: [number, number][];
  col?: boolean;
}
export function roof(k: Kit, o: RoofStyle) {
  const { l, w, y, rise, over = 0.45, verge = 0.35, t = 0.13 } = o,
    under = o.under ?? P('planks', '#c9b49a'),
    trim = wood(o.trim ?? WHITE),
    slope = rise / (w / 2),
    A = Math.atan(slope),
    run = w / 2 + over,
    drop = over * slope,
    X = l / 2 + verge,
    lift = t / Math.cos(A);
  for (const s of [1, -1])
    k.at(0, 0, 0, s > 0 ? 0 : 180, () => {
      const e: V3 = [0, y - drop + lift, run],
        r: V3 = [0, y + rise + lift, 0],
        up: V3 = [0, Math.sin(A), -Math.cos(A)];
      k.poly(
        [
          [-X, e[1], e[2]],
          [X, e[1], e[2]],
          [X, r[1], r[2]],
          [-X, r[1], r[2]],
        ],
        o.paint,
        { ux: [1, 0, 0], uy: up, o: [k.rnd() * 5, 0] },
      );
      k.poly(
        [
          [X, e[1] - lift, e[2]],
          [-X, e[1] - lift, e[2]],
          [-X, r[1] - lift, r[2]],
          [X, r[1] - lift, r[2]],
        ],
        under,
        { ux: [1, 0, 0], uy: up },
      );
      if (k.solid && o.col !== false) {
        k.cpoly([
          [-X, e[1], e[2]],
          [X, e[1], e[2]],
          [X, r[1], r[2]],
          [-X, r[1], r[2]],
        ]);
        k.cpoly([
          [-X, e[1] - lift, e[2]],
          [X, e[1] - lift, e[2]],
          [X, r[1] - lift, r[2]],
          [-X, r[1] - lift, r[2]],
        ]);
      }
      // eaves board, verge boards
      k.poly(
        [
          [-X, e[1] - lift, run],
          [X, e[1] - lift, run],
          [X, e[1], run],
          [-X, e[1], run],
        ],
        k.lod === 2 ? o.paint : trim,
      );
      for (const q of [-1, 1]) {
        const x = q * X,
          p: V3[] = [
            [x, e[1] - lift, run],
            [x, r[1] - lift, 0],
            [x, r[1], 0],
            [x, e[1], run],
          ];
        k.poly(q > 0 ? p : p.reverse(), k.lod === 2 ? o.paint : trim);
        if (k.lod < 2)
          k.at(0, 0, 0, 0, () => {
            const a: V3 = [x + q * 0.012, e[1] - lift / 2 - 0.02, run],
              b: V3 = [x + q * 0.012, r[1] - lift / 2 - 0.02, 0];
            beam(k, a, b, 0.035, 0.21, trim);
          });
      }
      // tiles show their thickness at the eaves
      if (k.lod === 0 && (o.paint.s === 'tiles' || o.paint.s === 'slate')) {
        const step = o.paint.s === 'tiles' ? 0.2 : 0.29,
          n = Math.floor((2 * X) / step);
        for (let i = 0; i < n; i++) {
          const x = -X + (i + 0.5) * ((2 * X) / n);
          if (o.paint.s === 'tiles')
            k.lathe(
              [
                [0.075, -0.05],
                [0.075, 0.05],
              ],
              [x, e[1] - 0.012, run + 0.045],
              P('flat', shadeOf('#9c4e2c', 0.8 + k.rnd() * 0.4)),
              5,
              { rx: 90 - (A * 180) / Math.PI, arc: [90, 270] },
            );
          else
            k.box([step * 0.94, 0.02, 0.09], [x, e[1] - 0.0, run + 0.02], P('flat', shadeOf('#6d7377', 0.8 + k.rnd() * 0.4)), {
              rx: (A * 180) / Math.PI,
              cut: false,
              skip: 'z',
            });
        }
      }
      if (o.rafters !== false && k.lod === 0) {
        const n = Math.round(l / 0.75);
        for (let i = 0; i <= n; i++) {
          const x = -l / 2 + 0.08 + ((l - 0.16) * i) / n;
          beam(
            k,
            [x, e[1] - lift - 0.07, run - 0.05],
            [x, e[1] - lift - 0.07 + (over + 0.1) * slope, run - 0.15 - over],
            0.07,
            0.12,
            under,
          );
        }
      }
      if (o.gutter !== null && k.lod < 2) {
        const g = P('paint', o.gutter ?? '#4b4a47'),
          gy = e[1] - lift * 0.55;
        mould(k, [...halfRound(0.065, k.lod ? 3 : 6), [0.12, 0], [0.01, 0]], [-X, gy, run + 0.005], [X, gy, run + 0.005], g, {
          caps: true,
        });
        for (const [px, pz] of o.pipes ?? [
          [1, 1],
          [-1, -1],
        ])
          if (pz === s) {
            const x = px * s * (l / 2 - 0.12),
              wall = w / 2 + 0.07;
            k.tube(
              [
                [x, gy - 0.05, run + 0.07],
                [x, gy - 0.12, run + 0.07],
                [x, gy - 0.32, wall],
                [x, 0.15, wall],
                [x, 0.06, wall + 0.12],
              ],
              0.038,
              g,
              8,
            );
            if (k.lod === 0) for (let yy = 0.8; yy < gy - 0.5; yy += 1.7) k.cyl(0.052, 0.05, [x, yy, wall], g, 8);
          }
      }
    });
  // ridge
  const c = o.ridge ?? (o.paint.s === 'tiles' ? '#9a5232' : '#5f6468');
  if (k.lod === 0) {
    const n = Math.round((2 * X) / 0.42);
    for (let i = 0; i < n; i++) {
      const x = -X + ((i + 0.5) * 2 * X) / n;
      k.lathe(
        [
          [0.115, -0.22],
          [0.125, 0.22],
        ],
        [x, y + rise + lift - 0.035, 0],
        P('flat', shadeOf(c, 0.85 + k.rnd() * 0.3)),
        8,
        { rz: 90, arc: [180, 360] },
      );
    }
  } else k.box([2 * X, 0.09, 0.2], [0, y + rise + lift + 0.01, 0], P('flat', c), { skip: 'y' });
}
/** Four slopes; the ridge runs along x. */
export function hip(k: Kit, o: RoofStyle) {
  const { l, w, y, rise, over = 0.5 } = o,
    t = o.t ?? 0.13,
    slope = rise / (w / 2),
    X = l / 2 + over,
    Zz = w / 2 + over,
    e = y - over * slope + t,
    r = y + rise + t,
    rx = Math.max(0, l / 2 - w / 2),
    under = o.under ?? P('planks', '#c9b49a'),
    trim = wood(o.trim ?? WHITE),
    A = Math.atan(slope);
  for (const s of [1, -1]) {
    k.at(0, 0, 0, s > 0 ? 0 : 180, () => {
      const f: V3[] = [
          [-X, e, Zz],
          [X, e, Zz],
          [rx, r, 0],
          [-rx, r, 0],
        ],
        g: V3[] = [
          [X, e, Zz],
          [X, e, -Zz],
          [rx, r, 0],
        ];
      k.poly(rx > 0.01 ? f : [f[0], f[1], f[2]], o.paint, { ux: [1, 0, 0], uy: [0, Math.sin(A), -Math.cos(A)] });
      k.poly(g, o.paint, { ux: [0, 0, -1], uy: [-Math.cos(A), Math.sin(A), 0] });
      if (o.col !== false) {
        k.cpoly(f);
        k.cpoly(g);
      }
      k.poly(
        [
          [-X, e - t, Zz],
          [X, e - t, Zz],
          [X, e, Zz],
          [-X, e, Zz],
        ],
        trim,
      );
      k.poly(
        [
          [X, e - t, Zz],
          [X, e - t, -Zz],
          [X, e, -Zz],
          [X, e, Zz],
        ],
        trim,
      );
      if (o.gutter !== null && k.lod < 2) {
        const g2 = P('paint', o.gutter ?? '#4b4a47'),
          pr: [number, number][] = [...halfRound(0.07, k.lod ? 3 : 6), [0.13, 0], [0.01, 0]];
        mould(k, pr, [-X, e - 0.05, Zz], [X, e - 0.05, Zz], g2);
        mould(k, pr, [X, e - 0.05, Zz], [X, e - 0.05, -Zz], g2);
      }
      if (k.lod < 2) {
        const c = P('flat', o.ridge ?? (o.paint.s === 'tiles' ? '#9a5232' : LEAD));
        for (const z of [1, -1]) k.rod([X, e, z * Zz], [rx, r, 0], 0.085, c, 6);
      }
    });
  }
  k.poly(
    [
      [-X, e - t, -Zz],
      [X, e - t, -Zz],
      [X, e - t, Zz],
      [-X, e - t, Zz],
    ],
    under,
  );
  if (rx > 0.01 && k.lod < 2) k.rod([-rx, r, 0], [rx, r, 0], 0.1, P('flat', o.ridge ?? (o.paint.s === 'tiles' ? '#9a5232' : LEAD)), 6);
}
export function shadeOf(hex: string, f: number) {
  const n = Number.parseInt(hex.slice(1), 16);
  return `#${[n >> 16, (n >> 8) & 255, n & 255]
    .map((v) =>
      Math.min(255, Math.round(v * f))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}
/** A straight timber between two points, `b` wide and `h` high (measured upright). */
export function beam(k: Kit, a: V3, b: V3, wd: number, h: number, paint: Paint, col = false) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2],
    flat = Math.hypot(dx, dz),
    l = Math.hypot(flat, dy);
  k.at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, (Math.atan2(dx, dz) * 180) / Math.PI, () => {
    k.at(0, 0, 0, 0, () => k.box([wd, h, l], [0, 0, 0], paint, { col }), (-Math.atan2(dy, flat) * 180) / Math.PI);
  });
}

export function chimney(
  k: Kit,
  x: number,
  z: number,
  y0: number,
  y1: number,
  o: { w?: number; d?: number; paint?: Paint; pots?: number } = {},
) {
  const { w = 0.8, d = 0.62, paint = P('brick'), pots = 2 } = o;
  k.box([w, y1 - y0, d], [x, (y0 + y1) / 2, z], paint, { fix: true, skip: 'y', col: true });
  if (k.lod === 2) return;
  k.box([w + 0.1, 0.1, d + 0.1], [x, y1 - 0.32, z], paint, { fix: true });
  k.box([w + 0.16, 0.14, d + 0.16], [x, y1 - 0.02, z], paint, { fix: true });
  k.box([w + 0.04, 0.06, d + 0.04], [x, y1 + 0.08, z], P('concrete', '#b9b2a4'));
  for (let i = 0; i < pots; i++)
    k.lathe(
      [
        [0.13, 0],
        [0.12, 0.06],
        [0.1, 0.4],
        [0.125, 0.43],
        [0.125, 0.47],
        [0.08, 0.47],
        [0.08, 0.2],
      ],
      [x + (i - (pots - 1) / 2) * 0.33, y1 + 0.1, z],
      P('flat', shadeOf('#a8603f', 0.85 + k.rnd() * 0.3)),
      10,
    );
}

// ------------------------------------------------------------------ floors and stairs
/** A level floor from (x0, z0) to (x1, z1) with its top at y, with an opening for the stairs if wanted. */
export function deck(
  k: Kit,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y: number,
  t: number,
  top: Paint,
  under: Paint,
  hole?: [number, number, number, number],
) {
  const parts: [number, number, number, number][] = hole
    ? ([
        [x0, x1, z0, hole[2]],
        [x0, x1, hole[3], z1],
        [x0, hole[0], hole[2], hole[3]],
        [hole[1], x1, hole[2], hole[3]],
      ] as [number, number, number, number][])
    : [[x0, x1, z0, z1]];
  for (const [a, b, c, d] of parts) {
    if (b - a < 0.01 || d - c < 0.01) continue;
    k.poly(
      [
        [a, y, d],
        [b, y, d],
        [b, y, c],
        [a, y, c],
      ],
      top,
    );
    k.poly(
      [
        [a, y - t, c],
        [b, y - t, c],
        [b, y - t, d],
        [a, y - t, d],
      ],
      under,
    );
    k.cbox([b - a, t, d - c], [(a + b) / 2, y - t / 2, (c + d) / 2]);
  }
  if (hole) {
    const [a, b, c, d] = hole;
    k.poly(
      [
        [a, y - t, c],
        [b, y - t, c],
        [b, y, c],
        [a, y, c],
      ],
      under,
    );
    k.poly(
      [
        [b, y - t, d],
        [a, y - t, d],
        [a, y, d],
        [b, y, d],
      ],
      under,
    );
    k.poly(
      [
        [a, y - t, d],
        [a, y - t, c],
        [a, y, c],
        [a, y, d],
      ],
      under,
    );
    k.poly(
      [
        [b, y - t, c],
        [b, y - t, d],
        [b, y, d],
        [b, y, c],
      ],
      under,
    );
  }
}
/** A straight flight that starts at the origin and climbs towards -z. */
export function stairs(
  k: Kit,
  o: {
    w: number;
    rise: number;
    run: number;
    paint: Paint;
    side?: Paint;
    rail?: string | null;
    left?: boolean;
    right?: boolean;
    closed?: boolean;
  },
) {
  const { w, rise, run } = o,
    n = Math.max(3, Math.round(rise / 0.19)),
    r = rise / n,
    g = run / n,
    side = o.side ?? o.paint;
  for (let i = 0; i < n; i++) {
    const z = -i * g;
    if (k.lod < 2) k.box([w, 0.04, g + 0.03], [0, (i + 1) * r - 0.02, z - g / 2 + 0.015], o.paint, { cut: false });
    k.poly(
      [
        [-w / 2, i * r, z],
        [w / 2, i * r, z],
        [w / 2, (i + 1) * r, z],
        [-w / 2, (i + 1) * r, z],
      ],
      side,
      { cut: false },
    );
    // the side of the step
    if (k.lod < 2)
      for (const s of [-1, 1]) {
        const x = (s * w) / 2,
          q: V3[] = [
            [x, i * r, z],
            [x, (i + 1) * r, z - g],
            [x, (i + 1) * r, z],
          ];
        k.poly(s > 0 ? q : q.reverse(), side, { cut: false });
      }
  }
  for (const s of [-1, 1]) {
    const x = (s * w) / 2,
      q: V3[] = o.closed
        ? [
            [x, 0, 0],
            [x, 0, -run],
            [x, rise, -run],
          ]
        : [
            [x, 0, 0],
            [x, 0, -0.28],
            [x, rise - 0.3, -run],
            [x, rise, -run],
          ];
    k.poly(s > 0 ? q : [...q].reverse(), side);
  }
  if (!o.closed)
    k.poly(
      [
        [w / 2, 0, -0.28],
        [-w / 2, 0, -0.28],
        [-w / 2, rise - 0.3, -run],
        [w / 2, rise - 0.3, -run],
      ],
      side,
    );
  k.cpoly([
    [-w / 2, 0, 0.12],
    [w / 2, 0, 0.12],
    [w / 2, rise, -run + g * 0.4],
    [-w / 2, rise, -run + g * 0.4],
  ]);
  k.cpoly([
    [-w / 2, rise, -run + g * 0.4],
    [w / 2, rise, -run + g * 0.4],
    [w / 2, rise, -run],
    [-w / 2, rise, -run],
  ]);
  for (const s of [-1, 1])
    k.cpoly([
      [(s * w) / 2, 0, 0],
      [(s * w) / 2, 0, -run],
      [(s * w) / 2, rise, -run],
    ]);
  if (o.rail === null || k.lod === 2) return;
  const c = wood(o.rail ?? WHITE),
    hr = wood(OAK);
  for (const s of [-1, 1]) {
    if ((s < 0 && !o.left) || (s > 0 && !o.right)) continue;
    const x = s * (w / 2 - 0.05);
    k.box([0.09, 1.1, 0.09], [x, 0.55, -0.05], c, { cut: false });
    k.box([0.09, 1.1, 0.09], [x, rise + 0.55, -run + 0.05], c, { cut: false });
    beam(k, [x, 0.98, -0.05], [x, rise + 0.98, -run + 0.05], 0.06, 0.06, hr);
    if (k.lod === 0) for (let i = 0; i < n; i++) k.box([0.03, 0.92, 0.03], [x, (i + 0.7) * r + 0.5, -(i + 0.5) * g], c, { cut: false });
  }
}
/** Banister on a level edge. */
export function rail(k: Kit, a: V3, b: V3, o: { h?: number; post?: string; bar?: string; gap?: number; col?: boolean } = {}) {
  const { h = 1, gap = 0.13 } = o,
    c = wood(o.post ?? WHITE),
    L = Math.hypot(b[0] - a[0], b[2] - a[2]),
    ry = (Math.atan2(-(b[2] - a[2]), b[0] - a[0]) * 180) / Math.PI;
  k.at(a[0], a[1], a[2], ry, () => {
    if (o.col !== false) k.cbox([L, h, 0.08], [L / 2, h / 2, 0], true);
    k.box([L, 0.055, 0.07], [L / 2, h - 0.02, 0], wood(o.bar ?? OAK));
    if (k.lod === 2) return;
    for (const x of [0.045, L - 0.045]) k.box([0.09, h + 0.06, 0.09], [x, h / 2 + 0.03, 0], c, { cut: false });
    k.box([L, 0.04, 0.05], [L / 2, 0.09, 0], c, { cut: false });
    if (k.lod === 0) {
      const n = Math.max(1, Math.round(L / gap));
      for (let i = 1; i < n; i++) k.box([0.028, h - 0.1, 0.028], [(L * i) / n, h / 2, 0], c, { cut: false });
    }
  });
}
/** Corner stones, long and short by turns. */
export function quoins(k: Kit, x: number, z: number, y0: number, y1: number, sx: number, sz: number, paint: Paint) {
  if (k.lod === 2) return;
  const h = 0.31;
  for (let y = y0, i = 0; y < y1 - 0.1; y += h, i++) {
    const a = i % 2 ? 0.46 : 0.28,
      b = i % 2 ? 0.28 : 0.46,
      hh = Math.min(h - 0.012, y1 - y);
    k.box([a, hh, b], [x - sx * (a / 2 - 0.025), y + hh / 2, z - sz * (b / 2 - 0.025)], paint, { cut: false, skip: 'yY' });
  }
}
/** Lantern on an arm; shines on the wall behind it. */
export function wallLamp(k: Kit, x: number, y: number, z: number, ry = 0) {
  k.at(x, y, z, ry, () => {
    const c = P('paint', IRON);
    if (k.lod < 2) {
      k.box([0.09, 0.18, 0.025], [0, 0, 0.012], c, { cut: false });
      k.rod([0, 0.04, 0.02], [0, 0.12, 0.22], 0.012, c, 5);
      k.lathe(
        [
          [0.075, 0],
          [0.095, 0.24],
          [0.105, 0.25],
          [0.02, 0.35],
          [0, 0.36],
        ],
        [0, -0.22, 0.24],
        c,
        4,
        { ry: 45 },
      );
      k.lathe(
        [
          [0.06, 0.02],
          [0.08, 0.23],
        ],
        [0, -0.22, 0.252],
        P('flat', '#ffd9a0', { g: 0.9 }),
        4,
        { ry: 45 },
      );
    }
    k.lamp(0, -0.12, 0.42, 3.2);
    k.glim(0, -0.14, 0.3, 42, 12);
  });
}
