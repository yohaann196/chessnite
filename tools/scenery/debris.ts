/** Broken things: thrown-up earth, heaps of masonry and the pieces that lie about on them. */
import { createNoise2D } from 'simplex-noise';
import MEANS from '../../src/data/surfacemeans.json' with { type: 'json' };
import { type Kit, P, type Paint, type V3 } from './kit.ts';
import { shadeOf } from './parts.ts';

export function seeded(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  byte = (hex: string): V3 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as V3,
  linear = (v: number) => v ** 2.2;
/** The paint that makes a surface look like `want` on average. */
function tint(surface: string, want: V3): V3 {
  const m = (MEANS as unknown as Record<string, V3>)[surface];
  return want.map((w, i) => Math.min(1, (linear(w) / m[i]) ** (1 / 2.2))) as V3;
}

const looks = (surface: string, want: string, u = 1, k = 1) =>
  P(
    surface,
    `#${tint(surface, byte(shadeOf(want, k)))
      .map((v) =>
        Math.round(v * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`,
    { u },
  );

/** A broken piece: a box with its corners knocked about, `rough` from 0 to 1. */
export function chunk(k: Kit, s: V3, at: V3, paint: Paint, o: { ry?: number; rx?: number; rz?: number; rough?: number } = {}) {
  const j = o.rough ?? 0.35,
    p: V3[] = [];
  for (let i = 0; i < 8; i++) p.push([0, 1, 2].map((a) => (i & (1 << a) ? 1 : -1) * s[a] * (0.5 - k.rnd() * j * 0.5)) as V3);
  const shift: [number, number] = [k.rnd() * 3, k.rnd() * 3];
  k.at(
    ...at,
    o.ry ?? k.rnd() * 360,
    () => {
      for (const [a, b, c, d] of [
        [0, 4, 6, 2],
        [1, 3, 7, 5],
        [0, 1, 5, 4],
        [2, 6, 7, 3],
        [0, 2, 3, 1],
        [4, 5, 7, 6],
      ])
        for (const t of [
          [a, b, c],
          [a, c, d],
        ])
          k.poly(
            t.map((i) => p[i]),
            paint,
            { cut: false, o: shift },
          );
    },
    o.rx ?? 0,
    o.rz ?? 0,
  );
}

type Height = (x: number, z: number) => number;
/** Loose ground that rises and falls as `h` says and takes its colour from `c`. */
function earth(k: Kit, R: number, rings: number, seg: number, h: Height, c: (x: number, z: number, y: number) => V3, paint: Paint) {
  const v: { p: V3; n: V3; u: number; v: number; c: V3 }[] = [],
    t: number[] = [],
    e = R / rings / 2;
  for (let j = 0; j <= rings; j++)
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * 2 * Math.PI,
        r = (1 - j / rings) ** 0.9 * R,
        x = Math.sin(a) * r,
        z = Math.cos(a) * r,
        y = h(x, z);
      v.push({ p: [x, y, z], n: [h(x - e, z) - h(x + e, z), 2 * e, h(x, z - e) - h(x, z + e)], u: x, v: z, c: c(x, z, y) });
      if (i === seg || j === rings) continue;
      const b = j * (seg + 1) + i;
      t.push(b, b + 1, b + seg + 2);
      if (j < rings - 1) t.push(b, b + seg + 2, b + seg + 1);
    }
  k.mesh(v, t, paint);
}
/** Something to stand on: the same ground, coarser. */
function footing(k: Kit, R: number, rings: number, seg: number, h: Height) {
  const at = (j: number, i: number): V3 => {
    const a = (i / seg) * 2 * Math.PI,
      r = (j / rings) * R;
    return [Math.sin(a) * r, h(Math.sin(a) * r, Math.cos(a) * r), Math.cos(a) * r];
  };
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) k.cpoly([at(j, i), at(j + 1, i), at(j + 1, i + 1), at(j, i + 1)]);
}

/** Where a shell came down: a bowl, a rim of turned-up ground, and what it threw about. */
export function crater(k: Kit) {
  const n = createNoise2D(seeded(12)),
    R = 3.7,
    shape = (x: number, z: number) => {
      const a = Math.atan2(x, z),
        r = Math.hypot(x, z) || 1e-6;
      return r / (1 + 0.09 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 5 + 2) + 0.16 * n((x / r) * 1.7, (z / r) * 1.7));
    },
    h: Height = (x, z) => {
      const q = shape(x, z),
        a = Math.atan2(x, z),
        // earth flies out in streaks
        streak = 1 + 0.55 * n(Math.cos(a) * 3.4, Math.sin(a) * 3.4),
        rim = 0.3 * Math.exp(-(((q - 1.75) / 0.34) ** 2)),
        apron = 0.17 * smooth(1.1, 1.75, q) * (1 - smooth(1.8, 3, q)) * streak,
        clods = 0.05 * n(x * 2.6, z * 2.6) + 0.032 * n(x * 6.1, z * 6.1) + (k.lod ? 0 : 0.016 * n(x * 13, z * 13));
      return 0.045 + rim + apron + clods * smooth(0.2, 1.2, q) - 0.16 * smooth(2.1, 3.5, q);
    },
    fresh = tint('soil', byte('#6b5a45')),
    damp = tint('soil', byte('#473b2e')),
    burnt = tint('soil', byte('#2b2825'));
  earth(
    k,
    R,
    [26, 13, 6][k.lod],
    [60, 32, 16][k.lod],
    h,
    (x, z, y) => {
      const q = shape(x, z) + 0.28 * n(x * 1.9 + 5, z * 1.9),
        c = mix(damp, fresh, smooth(-0.35, 0.45, n(x * 1.3, z * 1.3) + (y - 0.15) * 1.6));
      return mix(burnt, c, smooth(0.8, 1.75, q));
    },
    P('soil', '#ffffff', { u: 0.8 }),
  );
  footing(k, 2.9, 4, 12, (x, z) => Math.max(0.01, h(x, z) - 0.02));
  const stone = looks('rock', '#8d877c', 0.35),
    clod = P('soil', '#ffffff', { u: 0.5 });
  for (let i = 0; i < [64, 22, 6][k.lod]; i++) {
    const a = k.rnd() * 6.283,
      r = 1.5 + k.rnd() ** 1.3 * 2.9,
      s = 0.08 + k.rnd() ** 3 * 0.26,
      x = Math.sin(a) * r,
      z = Math.cos(a) * r;
    chunk(k, [s, s * 0.72, s * 1.1], [x, Math.max(0, h(x, z)) + s * 0.16, z], i % 3 ? clod : stone, {
      rx: k.rnd() * 60 - 30,
      rz: k.rnd() * 60 - 30,
      rough: 0.6,
    });
  }
}

/** A house that came down: dust and mortar, bricks, lumps of wall, joists. R is the foot, H the height. */
export function heap(k: Kit, R: number, H: number, n: number, tones: string[]) {
  const no = createNoise2D(seeded(Math.round(R * 100))),
    h: Height = (x, z) => {
      const r = Math.hypot(x, z) || 1e-6,
        q = r / (R * (1 + 0.2 * no((x / r) * 1.3, (z / r) * 1.3)));
      return (
        H * Math.max(0, 1 - q) ** 0.85 * (0.9 + 0.22 * no(x * 0.9, z * 0.9)) +
        (0.06 * no(x * 2.4, z * 2.4) + 0.045 * no(x * 5.7, z * 5.7) + (k.lod ? 0 : 0.03 * no(x * 12, z * 12))) * smooth(1.15, 0.8, q) -
        0.1 * smooth(0.8, 1.1, q)
      );
    },
    dust = tint('pebble', byte('#726a5f')),
    red = tint('pebble', byte('#6b574b')),
    dark = tint('pebble', byte('#4a4239'));
  earth(
    k,
    R * 1.15,
    [24, 10, 5][k.lod],
    [54, 24, 12][k.lod],
    h,
    (x, z, y) => mix(mix(dust, red, smooth(-0.2, 0.6, no(x * 1.7, z * 1.7 + 9))), dark, smooth(0.25, -0.05, y) * 0.7),
    P('pebble', '#ffffff', { u: 0.8 }),
  );
  const lie = (reach: number, sunk: number, size: number): V3 => {
    const a = k.rnd() * 6.283,
      r = Math.sqrt(k.rnd()) * R * reach,
      x = Math.sin(a) * r,
      z = Math.cos(a) * r;
    return [x, Math.max(0, h(x, z)) + size * (0.5 - sunk), z];
  };
  // bricks, whole and broken, most of them on the heap itself
  for (let i = 0; i < [n * 4, n, 8][k.lod]; i++) {
    const whole = k.rnd() < 0.34,
      L = whole ? 0.215 : 0.06 + k.rnd() * 0.11,
      p = lie(i % 4 ? 0.98 : 1.32, 0.25, 0.065),
      flat = p[1] < 0.06;
    chunk(k, [L, 0.065, 0.1025], p, looks('concrete', k.pick(tones), 0.4, 0.75 + k.rnd() * 0.45), {
      rough: whole ? 0.1 : 0.34,
      rx: flat ? 0 : k.rnd() * 90 - 45,
      rz: flat ? 0 : k.rnd() * 90 - 45,
    });
  }
  // lumps of wall that held together
  for (let i = 0; i < [Math.round(n * 0.11), Math.round(n * 0.08), 3][k.lod]; i++) {
    const s = 0.3 + k.rnd() * 0.45;
    chunk(k, [s, s * 0.62, 0.23], lie(0.92, 0.3, s * 0.5), P('brick', '#d8b8a4'), {
      rough: 0.4,
      rx: k.rnd() * 90 - 45,
      rz: k.rnd() * 50 - 25,
    });
  }
  // plaster, sills and lintels
  for (let i = 0; i < [8, 6, 3][k.lod]; i++) {
    const s = 0.35 + k.rnd() * 0.6;
    chunk(
      k,
      [s, 0.07 + k.rnd() * 0.08, s * (0.45 + k.rnd() * 0.4)],
      lie(0.95, 0.1, 0.1),
      looks('concrete', '#a39c8d', 1, 0.8 + k.rnd() * 0.3),
      {
        rough: 0.45,
        rx: k.rnd() * 44 - 22,
        rz: k.rnd() * 44 - 22,
      },
    );
  }
  // joists and floorboards, one end up
  for (let i = 0; i < [7, 5, 2][k.lod]; i++) {
    const board = i > 3,
      L = R * (board ? 0.4 : 0.62) * (0.7 + k.rnd() * 0.6),
      a = (i / 7) * 360 + k.rnd() * 40;
    k.at(...lie(0.6, -0.2, 0.2), a, () =>
      chunk(
        k,
        [board ? 0.16 : 0.09, board ? 0.025 : 0.18, L],
        [0, 0.04, 0],
        { ...looks('planks', '#7c6a56', 0.6, 0.75 + k.rnd() * 0.4), t: true },
        {
          rough: 0.16,
          ry: 0,
          rx: -8 - k.rnd() * 24,
          rz: k.rnd() * 50 - 25,
        },
      ),
    );
  }
  // a gas pipe and wires
  if (k.lod === 0)
    for (let i = 0; i < 4; i++) {
      const [x, y, z] = lie(0.7, 0.5, 0.1),
        q: V3 = [x + k.rnd() * 0.7 - 0.35, y + 0.2 + k.rnd() * 0.35, z + k.rnd() * 0.7 - 0.35];
      k.rod([x, y - 0.1, z], q, 0.012, P('rust', '#d8c0b0'), 5, true);
      k.rod(
        q,
        [q[0] + k.rnd() * 0.5 - 0.25, q[1] + k.rnd() * 0.2 - 0.16, q[2] + k.rnd() * 0.5 - 0.25],
        0.012,
        P('rust', '#d8c0b0'),
        5,
        true,
      );
    }
  k.ccyl(R * 0.66, H * 0.75, [0, H * 0.32, 0], 8);
}
