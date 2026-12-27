import { createNoise2D } from 'simplex-noise';

/**
 * The island as data: coastline, places, roads, rivers and the height and region functions.
 * Shared by the offline baker (tools/world/bake.ts), the game and the tests.
 */
export const HALF = 400; // land and walk grid lie within -400..400
export const TERRAIN = 1024; // terrain width in metres
export const SEA = 0;

export type Biome = 'meadow' | 'beech' | 'dry' | 'pine' | 'mire' | 'quarry' | 'moor';
export const BIOMES: Biome[] = ['meadow', 'beech', 'dry', 'pine', 'mire', 'quarry', 'moor'];

export interface Poi {
  id: string;
  name: string;
  x: number;
  z: number;
  /** level ground */ r: number;
  h: number;
  /** width of the slope around it */ fall: number;
  tier: number;
  text: string;
}
const poi = (id: string, name: string, x: number, z: number, r: number, h: number, fall: number, tier: number, text: string): Poi => ({
  id,
  name,
  x,
  z,
  r,
  h,
  fall,
  tier,
  text,
});
export const POIS: Poi[] = [
  poi('sherwood', 'Sherwood', 50, 250, 46, 9.5, 34, 1, 'Robin’s village. Good beer, bad fences.'),
  poi('benbow', 'Benbow Harbour', -232, 316, 34, 1.9, 24, 1, 'Fish, rope and people who ask no questions.'),
  poi('howards', 'Howards End', 252, 250, 52, 12, 34, 1, 'The last working farm on the island.'),
  poi('hollow', 'Sleepy Hollow', -166, 140, 42, 16, 30, 2, 'Lovely in autumn. Leave before dark.'),
  poi('baker', 'Baker Street', 0, 0, 58, 17, 40, 2, 'The only town. All roads lead here.'),
  poi('avalon', 'Avalon', 205, 62, 15, 2.6, 10, 2, 'Bring a boat, or swim.'),
  poi('carfax', 'Carfax Abbey', -252, -76, 38, 27, 34, 3, 'Roof missing since 1539.'),
  poi('bend', 'Big Bend', 280, -126, 31, 12, 12, 3, 'The railway got this far and no further.'),
  poi('mire', 'Grimpen Mire', -140, -186, 30, 1.1, 30, 3, 'Keep to the boards.'),
  poi('onion', 'Big Onion Camp', -190, -322, 20, 38, 18, 3, 'The largest logging camp in the north woods.'),
  poi('heights', 'Wuthering Heights', 196, -300, 17, 41, 20, 4, 'Windy.'),
  poi('chateau', 'Château d’If', 318, -300, 45, 9.5, 9, 4, 'Easy to get into.'),
  poi('pemberley', 'Pemberley', -70, -312, 48, 36, 30, 4, 'Head office of the Estate. Visitors by appointment.'),
  poi('falls', 'Reichenbach Falls', -222, -264, 15, 28.4, 14, 4, 'People keep falling off it.'),
  poi('camelot', 'Camelot', 92, -330, 50, 43, 28, 5, 'Where the board sits.'),
];
export const POI = Object.fromEntries(POIS.map((p) => [p.id, p])) as Record<string, Poi>;
/** Places whose ground may roll a little; the others are level. */
const ROLLING = new Set(['sherwood', 'howards', 'hollow', 'carfax', 'mire', 'heights', 'onion']);
export const PEAK = { x: -318, z: -318, r: 8, h: 104 };

type P2 = [number, number];
/** The coast, clockwise from the north-west, before noise. */
const OUTLINE: P2[] = [
  [-350, -370],
  [-262, -396],
  [-186, -368],
  [-112, -390],
  [-50, -374],
  [4, -352],
  [40, -372],
  [92, -396],
  [158, -380],
  [206, -344],
  [222, -304],
  [254, -250],
  [298, -211],
  [348, -212],
  [388, -178],
  [358, -118],
  [392, -62],
  [364, -6],
  [388, 44],
  [360, 88],
  [386, 132],
  [350, 190],
  [394, 246],
  [370, 300],
  [318, 326],
  [300, 376],
  [226, 346],
  [172, 392],
  [106, 350],
  [54, 388],
  [-8, 340],
  [-60, 372],
  [-112, 336],
  [-150, 388],
  [-184, 380],
  [-195, 347],
  [-206, 341],
  [-262, 341],
  [-272, 350],
  [-282, 388],
  [-320, 396],
  [-352, 352],
  [-330, 300],
  [-374, 256],
  [-376, 196],
  [-334, 140],
  [-366, 74],
  [-322, 20],
  [-310, -30],
  [-297, -78],
  [-322, -132],
  [-374, -172],
  [-352, -206],
  [-392, -250],
  [-380, -318],
];
const ISLET = { x: 318, z: -300, r: 57 };
export const QUAY = { z: 341, x0: -262, x1: -206, h: 1.9 };

export const ROADS: P2[][] = [
  [
    [50, 252],
    [50, 224],
    [34, 196],
    [12, 160],
    [8, 110],
    [0, 62],
    [0, 0],
  ],
  [
    [50, 252],
    [96, 252],
    [130, 260],
    [170, 258],
    [205, 248],
    [252, 252],
  ],
  [
    [50, 252],
    [2, 252],
    [-24, 268],
    [-60, 292],
    [-120, 312],
    [-180, 320],
    [-232, 318],
  ],
  [
    [34, 196],
    [-15, 194],
    [-70, 178],
    [-120, 152],
    [-166, 140],
  ],
  [
    [0, 0],
    [-62, -2],
    [-120, -18],
    [-170, -48],
    [-212, -66],
    [-244, -64],
  ],
  [
    [0, 0],
    [62, 12],
    [112, 34],
    [140, 50],
  ],
  [
    [0, 0],
    [8, -62],
    [26, -120],
    [18, -180],
    [4, -232],
    [-26, -262],
    [-70, -282],
  ],
  [
    [4, -232],
    [40, -252],
    [76, -268],
    [92, -300],
    [92, -330],
  ],
  [
    [0, 0],
    [60, -22],
    [128, -48],
    [190, -78],
    [236, -104],
    [280, -122],
  ],
  [
    [280, -122],
    [284, -156],
    [302, -186],
    [316, -206],
    [318, -228],
    [318, -250],
    [318, -290],
  ],
  [
    [-244, -64],
    [-232, -124],
    [-196, -162],
    [-140, -186],
    [-78, -204],
    [-28, -216],
    [4, -232],
  ],
  [
    [-166, 140],
    [-182, 190],
    [-206, 240],
    [-222, 282],
    [-232, 318],
  ],
  [
    [280, -122],
    [262, -160],
    [230, -196],
    [206, -244],
    [190, -276],
    [160, -304],
    [128, -306],
    [92, -300],
  ],
  [
    [-140, -186],
    [-162, -214],
    [-180, -246],
    [-222, -264],
    [-216, -296],
    [-240, -336],
    [-288, -358],
    [-340, -346],
    [-362, -306],
    [-346, -268],
    [-318, -262],
    [-300, -282],
    [-304, -304],
    [-318, -318],
  ],
  [
    [-180, -246],
    [-186, -284],
    [-190, -322],
  ],
  [
    [252, 252],
    [262, 200],
    [268, 150],
    [272, 106],
    [274, 76],
    [276, 46],
    [272, 4],
    [276, -44],
    [282, -84],
    [280, -122],
  ],
  [
    [-232, 318],
    [-268, 326],
    [-292, 344],
    [-306, 362],
  ],
];
export const RIVERS: P2[][] = [
  [
    [236, 70],
    [250, 73],
    [274, 76],
    [318, 66],
    [356, 78],
    [392, 84],
    [440, 84],
  ],
  [
    [-140, -186],
    [-200, -200],
    [-262, -192],
    [-330, -200],
    [-368, -188],
    [-440, -184],
  ],
];
/** Stone bridges, 34 m long; the road meets them 3.95 m above y. */
export const BRIDGES = [
  { x: 274, z: 76, ry: 3, y: -0.5 },
  { x: 318, z: -228, ry: 0, y: 1.4 },
];
export const DECK = 3.95;
/** Reichenbach: the pool, the way uphill, and the stream (x, z, level of the water). */
export const FALLS = {
  x: -250,
  z: -250,
  r: 12.5,
  ux: -Math.SQRT1_2,
  uz: -Math.SQRT1_2,
  top: 57,
  level: 27,
  above: [
    [-292, -290, 66],
    [-280, -279, 61],
    [-262, -262, 57],
  ] as [number, number, number][],
  below: [
    [-250, -250, 27],
    [-240, -237, 26.6],
    [-233, -221, 18],
    [-242, -207, 6],
    [-256, -195, 0],
    [-262, -190, -0.4],
  ] as [number, number, number][],
};
/** Garden chess boards. */
export const BOARDS: { id: string; x: number; z: number; ry: number }[] = [
  { id: 's1', x: 112, z: 206, ry: 10 },
  { id: 's2', x: -72, z: 236, ry: -20 },
  { id: 's3', x: -284, z: 84, ry: 30 },
  { id: 's4', x: 108, z: -112, ry: 0 },
  { id: 's5', x: 318, z: 172, ry: 15 },
  { id: 's6', x: -188, z: -110, ry: -12 },
  { id: 's7', x: 146, z: -226, ry: 25 },
  { id: 's8', x: -136, z: -286, ry: 0 },
];
/** Checkpoints of the Estate. */
export const CAMPS: { id: string; x: number; z: number; tier: number }[] = [
  { id: 'c1', x: 128, z: 316, tier: 1 },
  { id: 'c2', x: -30, z: 128, tier: 1 },
  { id: 'c3', x: 172, z: 158, tier: 1 },
  { id: 'c4', x: -306, z: 210, tier: 2 },
  { id: 'c5', x: -92, z: 62, tier: 2 },
  { id: 'c6', x: 326, z: 2, tier: 2 },
  { id: 'c7', x: -112, z: -98, tier: 3 },
  { id: 'c8', x: 66, z: -186, tier: 3 },
  { id: 'c9', x: -306, z: -216, tier: 3 },
  { id: 'c10', x: 186, z: -150, tier: 3 },
  { id: 'c11', x: 244, z: -246, tier: 4 },
  { id: 'c12', x: -140, z: -356, tier: 4 },
];

// ------------------------------------------------------------------ noise
export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const n1 = createNoise2D(mulberry(64)),
  n2 = createNoise2D(mulberry(1851)),
  n3 = createNoise2D(mulberry(1972)),
  n4 = createNoise2D(mulberry(8));
export function fbm(n: (x: number, y: number) => number, x: number, y: number, oct: number, gain = 0.5) {
  let s = 0,
    a = 1,
    t = 0;
  for (let i = 0; i < oct; i++) {
    s += n(x, y) * a;
    t += a;
    a *= gain;
    x = x * 2.03 + 17.3;
    y = y * 2.03 - 9.1;
  }
  return s / t;
}
export const noise = { hills: n1, detail: n2, warp: n3, patch: n4 };
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function segDist(x: number, z: number, line: P2[]) {
  let best = 1e9,
    along = 0,
    bx = 0,
    bz = 0,
    run = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i],
      dx = line[i + 1][0] - ax,
      dz = line[i + 1][1] - az,
      l2 = dx * dx + dz * dz,
      t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const px = ax + dx * t,
      pz = az + dz * t,
      d = Math.hypot(x - px, z - pz),
      l = Math.sqrt(l2);
    if (d < best) {
      best = d;
      along = run + l * t;
      bx = px;
      bz = pz;
    }
    run += l;
  }
  return { d: best, along, x: bx, z: bz };
}

// ------------------------------------------------------------------ regions
const SEEDS: [Biome, number, number, number][] = [
  ['meadow', 50, 250, 1.25],
  ['meadow', 160, 190, 1.1],
  ['meadow', 0, 60, 1.2],
  ['meadow', -40, 170, 1],
  ['meadow', 130, 60, 1.1],
  ['meadow', 260, 60, 0.9],
  ['meadow', -232, 330, 0.85],
  ['meadow', -70, -312, 1.05],
  ['meadow', 0, -40, 1],
  ['dry', 252, 252, 1.2],
  ['dry', 330, 170, 0.8],
  ['dry', 70, -130, 1.05],
  ['dry', -50, -110, 1],
  ['dry', 150, -80, 0.9],
  ['beech', -200, 140, 1.15],
  ['beech', -310, 60, 1.1],
  ['beech', -190, 40, 1],
  ['beech', -250, -60, 1.05],
  ['beech', -320, 230, 1],
  ['beech', -120, 100, 0.8],
  ['pine', -300, -290, 1.25],
  ['pine', -210, -300, 1.1],
  ['pine', -345, -180, 0.95],
  ['pine', -160, -352, 0.85],
  ['pine', -160, -250, 0.7],
  ['mire', -140, -186, 1.15],
  ['mire', -215, -198, 0.85],
  ['quarry', 290, -126, 1.25],
  ['quarry', 345, -40, 1],
  ['quarry', 225, -130, 0.9],
  ['quarry', 340, -190, 0.9],
  ['moor', 92, -330, 1.2],
  ['moor', 200, -296, 1.2],
  ['moor', 130, -220, 1.05],
  ['moor', 318, -300, 1.1],
  ['moor', 10, -256, 1],
];
/** Weights of the regions at a point (sums to 1). Edges are warped so borders look natural. */
export function biomeWeights(x: number, z: number, out = new Float32Array(BIOMES.length)) {
  const wx = x + fbm(n3, x * 0.011, z * 0.011, 3) * 30,
    wz = z + fbm(n3, x * 0.011 + 50, z * 0.011 - 40, 3) * 30;
  out.fill(0);
  let best = 0;
  for (const [b, sx, sz, w] of SEEDS) {
    const d = ((wx - sx) ** 2 + (wz - sz) ** 2) / (w * w);
    const k = Math.exp(-d / 5200);
    const i = BIOMES.indexOf(b);
    if (k > out[i]) out[i] = k;
    best = Math.max(best, k);
  }
  let sum = 0;
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.pow(out[i] / (best + 1e-30), 3.2);
    sum += out[i];
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
const tmpW = new Float32Array(BIOMES.length);
export function biomeAt(x: number, z: number): Biome {
  const w = biomeWeights(x, z, tmpW);
  let b = 0;
  for (let i = 1; i < w.length; i++) if (w[i] > w[b]) b = i;
  return BIOMES[b];
}

// ------------------------------------------------------------------ height
const shoreline: P2[] = (() => {
  const out: P2[] = [],
    n = OUTLINE.length;
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => OUTLINE[(i + k + n) % n]);
    for (let k = 0; k < 4; k++) {
      const t = k / 4,
        f = (q: 0 | 1) =>
          0.5 *
          (2 * b[q] +
            (c[q] - a[q]) * t +
            (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
            (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  return out;
})();
/** signed distance to the coast, positive inland */
export function coast(x: number, z: number) {
  let best = 1e9,
    inside = false;
  for (let i = 0, j = shoreline.length - 1; i < shoreline.length; j = i++) {
    const [ax, az] = shoreline[i],
      [bx, bz] = shoreline[j],
      ex = bx - ax,
      ez = bz - az,
      wx = x - ax,
      wz = z - az,
      t = Math.max(0, Math.min(1, (wx * ex + wz * ez) / (ex * ex + ez * ez))),
      dx = wx - ex * t,
      dz = wz - ez * t;
    best = Math.min(best, dx * dx + dz * dz);
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  const d = inside ? Math.sqrt(best) : -Math.sqrt(best),
    // no accidents of nature at the quay and the bridge
    calm = Math.min(smooth(20, 60, Math.hypot(Math.max(0, Math.abs(x + 234) - 30), z - 341)), smooth(26, 60, Math.hypot(x - 318, z + 228))),
    rough = fbm(n1, x * 0.014 + 9, z * 0.014, 4, 0.55) * 17 * calm,
    islet = ISLET.r - Math.hypot(x - ISLET.x, z - ISLET.z) + fbm(n2, x * 0.03, z * 0.03, 3) * 7 * calm;
  return Math.max(d + rough, islet);
}
const terrace = (h: number, step: number, sharp: number) => {
  const i = Math.floor(h / step),
    f = h / step - i;
  return (i + smooth(0.5 - sharp, 0.5 + sharp, f)) * step;
};
/** distance to a line of points with levels, and the level there */
export function along(x: number, z: number, line: [number, number, number][]) {
  let d = 1e9,
    y = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az, ay] = line[i],
      [bx, bz, by] = line[i + 1],
      ex = bx - ax,
      ez = bz - az,
      t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez))),
      q = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (q < d) {
      d = q;
      y = ay + (by - ay) * t;
    }
  }
  return { d, y };
}

/** Height before roads are cut. */
export function rawHeight(x: number, z: number) {
  const north = smooth(330, -340, z);
  let h = 7 + 25 * north;
  const hills = fbm(n1, x * 0.0052, z * 0.0052, 4);
  h += hills * (7 + 6 * north) + fbm(n2, x * 0.021, z * 0.021, 3) * 1.5;
  const w = biomeWeights(x, z, tmpW),
    qua = w[5],
    mir = w[4],
    moo = w[6];
  if (h < 6) h = 6 - (6 - h) * 0.3;
  if (qua > 0.02) {
    // sandstone steps around the railway
    const m = fbm(n3, x * 0.0125 + 3, z * 0.0125, 3) * 0.5 + 0.5,
      cut = segDist(x, z, [
        [195, -80],
        [236, -104],
        [280, -122],
        [284, -156],
        [302, -186],
        [316, -206],
        [318, -228],
      ]).d,
      floor = 11.5 - 7.5 * smooth(-160, -212, z);
    let mesa = floor + terrace(m * 46 * smooth(9, 40, cut), 11.5, 0.13) + fbm(n2, x * 0.05, z * 0.05, 2) * 0.9;
    mesa = lerp(floor, mesa, smooth(8, 20, cut));
    h = lerp(h, mesa, smooth(0.35, 0.8, qua));
  }
  if (mir > 0.02) h = lerp(h, 0.32 + fbm(n2, x * 0.03, z * 0.03, 3) * 2.3, smooth(0.25, 0.75, mir));
  if (moo > 0.02) {
    const r = 1 - Math.abs(fbm(n3, x * 0.011, z * 0.011 + 7, 4));
    h += smooth(0.3, 0.9, moo) * (r * r * 9 - 3);
  }
  const pk = Math.hypot(x - PEAK.x, z - PEAK.z);
  if (pk < 190) {
    const t = 1 - pk / 190,
      ridge = 1 - Math.abs(fbm(n3, x * 0.016, z * 0.016, 4));
    h += Math.pow(t, 1.9) * 92 * (0.72 + 0.42 * ridge);
  }
  if (pk < 26) h = lerp(PEAK.h, h, smooth(PEAK.r, 26, pk));
  for (const p of POIS) {
    // level ground for places
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r + p.fall)
      h = lerp(p.h + (h - p.h) * (ROLLING.has(p.id) ? 0.06 : 0), h, smooth(p.r * 0.86, p.r + p.fall, d + fbm(n2, x * 0.03, z * 0.03, 2) * 4));
  }
  for (const c of CAMPS) {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < 26) {
      const lvl = campLevel(c);
      h = lerp(lvl, h, smooth(11, 26, d));
    }
  }
  {
    // the bluff with the tunnel, and the gap the tunnel sits in
    const e = Math.abs(z + 134),
      b = smooth(309.4, 311.4, x) * smooth(27, 17, e) * smooth(352, 338, x);
    h = lerp(h, Math.max(h, 19.6 + fbm(n2, x * 0.06, z * 0.06, 2) * 1.4 * smooth(6, 12, e)), b);
    if (x < 324 && x > 300 && e < 5.9) h = 11.9;
  }
  {
    // Reichenbach
    const v = Math.hypot(x - FALLS.x, z - FALLS.z);
    if (v < 26) {
      const up = ((x - FALLS.x) * FALLS.ux + (z - FALLS.z) * FALLS.uz) / Math.max(1, v),
        rim = FALLS.r + 1 + fbm(n2, x * 0.09, z * 0.09, 2) * 1.6,
        wall = Math.max(h, lerp(h, FALLS.top + 1.5, smooth(0.1, 0.65, up)));
      h =
        v < rim
          ? FALLS.level - 0.2 - 1.8 * smooth(rim, 4, v)
          : lerp(FALLS.level + 0.5, wall, smooth(rim, rim + lerp(11, 3.6, smooth(-0.2, 0.3, up)), v));
    }
    for (const [line, bank] of [
      [FALLS.above, 9],
      [FALLS.below, 24],
    ] as const) {
      if (line === FALLS.below && v < FALLS.r) continue;
      const s = along(x, z, line);
      if (s.d < bank) h = Math.min(h, lerp(s.y - 0.7 + smooth(1.2, 4, s.d) * 1.6, h, smooth(3.4, bank, s.d)));
    }
  }
  // lake and rivers
  const lk = Math.hypot((x - 205) * 0.92, z - 62) + fbm(n1, x * 0.02, z * 0.02 + 5, 2) * 9;
  if (lk < 92) {
    const bed = -5.2 + 8.2 * smooth(40, 66, lk);
    const isl = Math.hypot(x - 205, z - 62);
    h = Math.min(h, lerp(Math.max(bed, isl < 34 ? lerp(3.0, -5.2, smooth(9, 30, isl)) : -99), h, smooth(58, 92, lk)));
  }
  // a ford to the island, knee deep
  if (z > 74 && z < 124) {
    const f = Math.abs(x - 207 + Math.sin(z * 0.14) * 2.2);
    if (f < 9) h = Math.max(h, lerp(-0.62, -5.2, smooth(2.6, 9, f)));
  }
  for (const r of RIVERS) {
    const s = segDist(x, z, r);
    const d = s.d + fbm(n2, x * 0.04, z * 0.04, 2) * 1.8;
    if (d < 42) h = Math.min(h, lerp(-2.6 + smooth(2.5, 11, d) * 4.4, h, smooth(9, 42, d)));
  }
  // coast: beaches in the south, cliffs in the north and below the abbey
  const c = coast(x, z);
  if (c < 80) {
    const cliff = Math.max(smooth(-110, -240, z), smooth(80, 45, Math.hypot(x + 306, z + 76))) * 0.86,
      beach = lerp(24, 9, cliff),
      land = smooth(beach * 0.55, beach + 46 * (1 - cliff) + 5, c),
      shore = c < 0 ? Math.max(-15, c * 0.42 - 0.9) : lerp(-0.9, 2.7, smooth(0, beach * 0.8, c));
    h = lerp(shore, Math.max(h, shore), land);
  }
  {
    // harbour: a level front and deep water right behind the wall
    const u = smooth(QUAY.x0 - 9, QUAY.x0 + 1, x) * smooth(QUAY.x1 + 9, QUAY.x1 - 1, x);
    if (u > 0) {
      if (z <= QUAY.z) h = lerp(h, QUAY.h, u * smooth(QUAY.z - 40, QUAY.z - 24, z));
      else h = lerp(h, Math.min(h, -4.2), u * smooth(QUAY.z + 0.2, QUAY.z + 1.4, z));
    }
  }
  return h;
}
const levels = new Map<string, number>();
function campLevel(c: { id: string; x: number; z: number }) {
  let v = levels.get(c.id);
  if (v === undefined) {
    levels.set(c.id, 0);
    let s = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const nn = smooth(330, -340, c.z + Math.sin(a) * 26);
      s += 7 + 25 * nn + fbm(n1, (c.x + Math.cos(a) * 26) * 0.0052, (c.z + Math.sin(a) * 26) * 0.0052, 4) * (7 + 6 * nn);
    }
    v = Math.max(2.5, s / 8);
    levels.set(c.id, v);
  }
  return v;
}

/** Name of the place at this point, or null in the open country. */
export function placeName(x: number, z: number) {
  for (const p of POIS) if (Math.hypot(x - p.x, z - p.z) < p.r + (p.id === 'avalon' ? 45 : 14)) return p.name;
  return null;
}
