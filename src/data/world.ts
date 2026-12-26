import { createNoise2D } from 'simplex-noise';

/**
 * The island as data: board maths, places, roads, rivers and the height/biome functions.
 * Shared by the offline baker (tools/world/bake.ts), the game and the tests.
 */
export const HALF = 400; // the board spans -400..400
export const SQUARE = 100; // one chess square
export const TILE = 12.5; // mown tiles, 8x8 per square
export const TERRAIN = 1024; // terrain width in metres
export const SEA = 0;

const FILES = 'abcdefgh';
export const fileOf = (x: number) => Math.max(0, Math.min(7, Math.floor((x + HALF) / SQUARE)));
export const rankOf = (z: number) => Math.max(1, Math.min(8, Math.floor((HALF - z) / SQUARE) + 1));
export const squareName = (x: number, z: number) => `${FILES[fileOf(x)]}${rankOf(z)}`;
export const squareCentre = (name: string) => ({ x: -350 + FILES.indexOf(name[0]) * SQUARE, z: 350 - (Number(name[1]) - 1) * SQUARE });
/** a1 is dark, like a real board; the same rule repeats on the small tiles. */
export const isLightTile = (x: number, z: number) => ((Math.floor((x + HALF) / TILE) + Math.floor((HALF - z) / TILE)) & 1) === 1;
export const isLightSquare = (x: number, z: number) => ((fileOf(x) + rankOf(z)) & 1) === 0;

export type Biome = 'meadow' | 'crimson' | 'gold' | 'pine' | 'swamp' | 'desert' | 'ebony';
export const BIOMES: Biome[] = ['meadow', 'crimson', 'gold', 'pine', 'swamp', 'desert', 'ebony'];

export interface Poi {
  id: string;
  name: string;
  x: number;
  z: number;
  r: number;
  h: number;
  fall: number;
  tier: number;
  text: string;
}
export const POIS: Poi[] = [
  { id: 'landing', name: 'Pawn’s Landing', x: 50, z: 250, r: 44, h: 9, fall: 34, tier: 1, text: 'Where every game begins.' },
  { id: 'shore', name: 'Sicilian Shore', x: -238, z: 332, r: 34, h: 3.2, fall: 26, tier: 1, text: 'Sharp rocks, sharper lines.' },
  {
    id: 'fields',
    name: 'Fianchetto Fields',
    x: 255,
    z: 252,
    r: 52,
    h: 11,
    fall: 34,
    tier: 1,
    text: 'Farmland laid out on the long diagonal.',
  },
  { id: 'hollow', name: 'Knight’s Hollow', x: -165, z: 140, r: 40, h: 15, fall: 30, tier: 2, text: 'Every path here turns a corner.' },
  { id: 'tilted', name: 'Tilted Rooks', x: 0, z: 0, r: 60, h: 17, fall: 40, tier: 2, text: 'Control the centre. If it stays up.' },
  { id: 'lake', name: 'Lake Zugzwang', x: 205, z: 62, r: 16, h: 2.6, fall: 10, tier: 2, text: 'Any move makes it worse.' },
  { id: 'basilica', name: 'Bishop’s Basilica', x: -250, z: -82, r: 44, h: 27, fall: 34, tier: 3, text: 'Enter on the diagonal.' },
  { id: 'gorge', name: 'Gambit Gorge', x: 285, z: -122, r: 30, h: 12, fall: 12, tier: 3, text: 'Give something up to get through.' },
  { id: 'swamp', name: 'Stalemate Swamp', x: -140, z: -186, r: 30, h: 1.1, fall: 30, tier: 3, text: 'Nobody wins. Nobody leaves.' },
  { id: 'rampart', name: 'Rook’s Rampart', x: 318, z: -300, r: 50, h: 33, fall: 30, tier: 4, text: 'Straight walls, straight shots.' },
  {
    id: 'palace',
    name: 'Queen’s Gambit Palace',
    x: -78,
    z: -318,
    r: 46,
    h: 36,
    fall: 30,
    tier: 4,
    text: 'Accepted or declined, she still wins.',
  },
  { id: 'citadel', name: 'Checkmate Citadel', x: 78, z: -332, r: 52, h: 43, fall: 30, tier: 5, text: 'The last square on the board.' },
  { id: 'peak', name: 'Endgame Peak', x: -306, z: -306, r: 9, h: 104, fall: 14, tier: 4, text: 'Kings walk alone up here.' },
];
export const POI = Object.fromEntries(POIS.map((p) => [p.id, p])) as Record<string, Poi>;

type P2 = [number, number];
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
    [255, 252],
  ],
  [
    [50, 252],
    [2, 252],
    [-24, 268],
    [-60, 296],
    [-135, 318],
    [-200, 330],
    [-238, 332],
  ],
  [
    [34, 196],
    [-15, 194],
    [-70, 178],
    [-120, 152],
    [-165, 140],
  ],
  [
    [0, 0],
    [-62, -2],
    [-120, -18],
    [-170, -48],
    [-212, -72],
    [-250, -82],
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
    [-26, -268],
    [-78, -318],
  ],
  [
    [4, -232],
    [40, -262],
    [70, -284],
    [78, -332],
  ],
  [
    [0, 0],
    [60, -22],
    [128, -48],
    [190, -78],
    [238, -104],
    [285, -122],
  ],
  [
    [285, -122],
    [318, -150],
    [326, -198],
    [318, -248],
    [318, -300],
  ],
  [
    [-250, -82],
    [-238, -132],
    [-196, -166],
    [-140, -186],
    [-78, -204],
    [-28, -216],
    [4, -232],
  ],
  [
    [-165, 140],
    [-182, 190],
    [-206, 240],
    [-228, 290],
    [-238, 332],
  ],
  [
    [318, -300],
    [262, -318],
    [196, -328],
    [134, -330],
    [78, -332],
  ],
  [
    [-140, -186],
    [-162, -216],
    [-196, -238],
    [-236, -262],
    [-262, -238],
    [-308, -234],
    [-348, -258],
    [-362, -306],
    [-342, -350],
    [-300, -362],
    [-262, -340],
    [-254, -304],
    [-274, -278],
    [-304, -280],
    [-322, -296],
    [-318, -310],
    [-306, -306],
  ],
  [
    [255, 252],
    [262, 200],
    [268, 150],
    [272, 106],
    [274, 76],
    [276, 46],
    [272, 4],
    [276, -44],
    [284, -84],
    [285, -122],
  ],
];
export const RIVERS: P2[][] = [
  [
    [214, 62],
    [244, 72],
    [274, 76],
    [318, 66],
    [362, 78],
    [430, 84],
  ],
  [
    [-140, -186],
    [-200, -200],
    [-262, -192],
    [-330, -204],
    [-440, -196],
  ],
];
export const BRIDGE = { x: 274, z: 76, ry: 3 };
export const SHRINES: { id: string; x: number; z: number; ry: number }[] = [
  { id: 's1', x: 112, z: 204, ry: 10 },
  { id: 's2', x: -72, z: 236, ry: -20 },
  { id: 's3', x: -296, z: 96, ry: 30 },
  { id: 's4', x: 108, z: -112, ry: 0 },
  { id: 's5', x: 344, z: 168, ry: 15 },
  { id: 's6', x: -332, z: -92, ry: -12 },
  { id: 's7', x: 196, z: -232, ry: 25 },
  { id: 's8', x: -306, z: -306, ry: 0 },
];
export const CAMPS: { id: string; x: number; z: number; tier: number }[] = [
  { id: 'c1', x: 128, z: 316, tier: 1 },
  { id: 'c2', x: -30, z: 128, tier: 1 },
  { id: 'c3', x: 172, z: 158, tier: 1 },
  { id: 'c4', x: -318, z: 206, tier: 2 },
  { id: 'c5', x: -92, z: 62, tier: 2 },
  { id: 'c6', x: 344, z: 4, tier: 2 },
  { id: 'c7', x: -112, z: -98, tier: 3 },
  { id: 'c8', x: 66, z: -186, tier: 3 },
  { id: 'c9', x: -236, z: -262, tier: 3 },
  { id: 'c10', x: 196, z: -160, tier: 3 },
  { id: 'c11', x: 232, z: -262, tier: 4 },
  { id: 'c12', x: -176, z: -352, tier: 4 },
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

// ------------------------------------------------------------------ biomes
const SEEDS: [Biome, number, number, number][] = [
  ['meadow', 50, 250, 1.25],
  ['meadow', 160, 190, 1.1],
  ['meadow', 0, 60, 1.2],
  ['meadow', -40, 170, 1],
  ['meadow', 250, 260, 1.2],
  ['meadow', 130, 60, 1.1],
  ['meadow', 260, 60, 0.9],
  ['crimson', -200, 140, 1.15],
  ['crimson', -310, 60, 1.1],
  ['crimson', -190, 40, 1],
  ['crimson', -250, -70, 1.05],
  ['crimson', -320, 230, 1],
  ['crimson', -120, 100, 0.8],
  ['gold', 60, -140, 1.1],
  ['gold', -50, -110, 1.05],
  ['gold', 130, -200, 1],
  ['gold', 150, -90, 0.9],
  ['gold', -20, -200, 0.9],
  ['pine', -300, -290, 1.25],
  ['pine', -220, -285, 1],
  ['pine', -345, -170, 0.95],
  ['pine', -180, -350, 0.9],
  ['swamp', -140, -186, 1.15],
  ['swamp', -215, -198, 0.85],
  ['desert', 290, -120, 1.25],
  ['desert', 345, -30, 1.05],
  ['desert', 225, -130, 0.9],
  ['desert', 345, -205, 1],
  ['ebony', 78, -332, 1.2],
  ['ebony', -78, -326, 1.1],
  ['ebony', 200, -320, 1.1],
  ['ebony', 318, -310, 1.1],
  ['ebony', 0, -290, 1],
];
/** Biome weights at a point (sums to 1). Edges are warped so borders look natural. */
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
/** signed distance to the coast, positive inland */
export function coast(x: number, z: number) {
  const R = 95,
    lim = 396,
    qx = Math.abs(x) - (lim - R),
    qz = Math.abs(z) - (lim - R);
  const d = R - (Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0));
  return d + fbm(n1, x * 0.012 + 9, z * 0.012, 3) * 20 - 6;
}
const terrace = (h: number, step: number, sharp: number) => {
  const i = Math.floor(h / step),
    f = h / step - i;
  return (i + smooth(0.5 - sharp, 0.5 + sharp, f)) * step;
};

/** Height before roads are cut. */
export function rawHeight(x: number, z: number) {
  const north = smooth(330, -340, z);
  let h = 7 + 25 * north;
  const hills = fbm(n1, x * 0.0052, z * 0.0052, 4);
  h += hills * (7 + 6 * north) + fbm(n2, x * 0.021, z * 0.021, 3) * 1.5;
  const w = biomeWeights(x, z, tmpW),
    des = w[5],
    swa = w[4],
    ebo = w[6];
  if (h < 6) h = 6 - (6 - h) * 0.3;
  if (des > 0.02) {
    // mesas
    const m = fbm(n3, x * 0.0125 + 3, z * 0.0125, 3) * 0.5 + 0.5;
    const cut = segDist(x, z, [
      [195, -80],
      [238, -104],
      [285, -122],
      [318, -150],
      [326, -198],
      [322, -245],
    ]).d;
    const floor = 10 + 14 * smooth(-150, -250, z);
    let mesa = floor + terrace(m * 46 * smooth(9, 40, cut), 11.5, 0.13) + fbm(n2, x * 0.05, z * 0.05, 2) * 0.9;
    mesa = lerp(floor, mesa, smooth(8, 20, cut));
    h = lerp(h, mesa, smooth(0.35, 0.8, des));
  }
  if (swa > 0.02) h = lerp(h, 0.32 + fbm(n2, x * 0.03, z * 0.03, 3) * 2.3, smooth(0.25, 0.75, swa));
  if (ebo > 0.02) {
    const r = 1 - Math.abs(fbm(n3, x * 0.011, z * 0.011 + 7, 4));
    h += smooth(0.3, 0.9, ebo) * (r * r * 9 - 3);
  }
  const pk = Math.hypot(x - POI.peak.x, z - POI.peak.z);
  if (pk < 190) {
    const t = 1 - pk / 190,
      ridge = 1 - Math.abs(fbm(n3, x * 0.016, z * 0.016, 4));
    h += Math.pow(t, 1.9) * 92 * (0.72 + 0.42 * ridge) - (pk < 30 ? 0 : 0);
  }
  for (const p of POIS) {
    // level ground for places
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r + p.fall)
      h = lerp(p.h + (h - p.h) * 0.06 * (p.r > 20 ? 1 : 0), h, smooth(p.r * 0.86, p.r + p.fall, d + fbm(n2, x * 0.03, z * 0.03, 2) * 4));
  }
  for (const c of CAMPS) {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < 26) {
      const lvl = campLevel(c);
      h = lerp(lvl, h, smooth(11, 26, d));
    }
  }
  // lake and rivers
  const lk = Math.hypot((x - 205) * 0.92, z - 62) + fbm(n1, x * 0.02, z * 0.02 + 5, 2) * 9;
  if (lk < 92) {
    const bed = -5.2 + 8.2 * smooth(40, 66, lk);
    const isl = Math.hypot(x - 205, z - 62);
    h = Math.min(h, lerp(Math.max(bed, isl < 34 ? lerp(3.0, -5.2, smooth(9, 30, isl)) : -99), h, smooth(58, 92, lk)));
  }
  for (const r of RIVERS) {
    const s = segDist(x, z, r);
    const d = s.d + fbm(n2, x * 0.04, z * 0.04, 2) * 1.8;
    if (d < 42) h = Math.min(h, lerp(-2.6 + smooth(2.5, 11, d) * 4.4, h, smooth(9, 42, d)));
  }
  // coast: beaches in the south, cliffs in the north
  const c = coast(x, z),
    cliff = smooth(-120, -260, z) * 0.85;
  const beach = lerp(26, 12, cliff);
  if (c < 80) {
    const land = smooth(beach * 0.55, beach + 46 * (1 - cliff) + 6, c);
    const shore = c < 0 ? Math.max(-15, c * 0.42 - 0.9) : lerp(-0.9, 2.7, smooth(0, beach * 0.8, c));
    h = lerp(shore, Math.max(h, shore), land);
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

/** Nearest named place, or the square name in the wild. */
export function placeName(x: number, z: number) {
  for (const p of POIS) if (Math.hypot(x - p.x, z - p.z) < p.r + (p.id === 'lake' ? 45 : 14)) return p.name;
  return null;
}
