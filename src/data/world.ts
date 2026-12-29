import { createNoise2D } from 'simplex-noise';
import { atOnce } from '../core/turns.ts';

/**
 * The glen as data: the ring of mountains, places, roads, rivers and the height and region functions.
 * Shared by the offline baker (tools/world/bake.ts), the game and the tests.
 */
export const HALF = 400; // land and walk grid lie within -400..400
export const TERRAIN = 1024; // terrain width in metres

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
  poi('anvil', 'Camp Anvil', 50, 250, 50, 9.5, 34, 1, 'Forward base. Everything we have in the glen is inside this wall.'),
  poi('sidings', 'Harrow Sidings', -232, 306, 42, 6, 26, 1, 'Freight yard. The line south is cut at the tunnel.'),
  poi('farm', 'Weir Farm', 252, 250, 52, 12, 34, 1, 'The family got out. The barn is in use.'),
  poi('brannoc', 'St Brannoc’s', -166, 140, 42, 16, 30, 2, 'Shelled twice. The bell tower still has a view.'),
  poi('harrow', 'Harrow', 0, 0, 58, 17, 40, 2, 'The only town. Street fighting since day two.'),
  poi('intake', 'The Intake', 205, 62, 15, 2.6, 10, 2, 'Water for the turbines goes in here.'),
  poi('abbey', 'Carrow Abbey', -252, -76, 38, 27, 34, 3, 'No roof, thick walls. Good place for an aid station.'),
  poi('quarry', 'Dunmore Quarry', 280, -126, 31, 12, 12, 3, 'Their explosives come from here.'),
  poi('moss', 'Blackwater Moss', -140, -186, 30, 1.1, 30, 3, 'Your helicopter went down here.'),
  poi('sawmill', 'Pine End', -190, -322, 20, 38, 18, 3, 'Sawmill, turned into a workshop for trucks.'),
  poi('dam', 'Carrow Dam', 326, 76, 34, 4.2, 0, 3, 'Whoever holds the crest holds both roads.'),
  poi('gair', 'Fort Gair', 318, -300, 45, 9.5, 9, 4, 'Built in 1794 to keep people out. Now it keeps them in.'),
  poi('ardlair', 'Ardlair House', -70, -312, 48, 36, 30, 4, 'Headquarters of the Meridian Group.'),
  poi('falls', 'Harrow Falls', -222, -264, 15, 28.4, 14, 4, 'Loud enough to walk past a sentry.'),
  poi('station', 'Station Nine', -318, -318, 25, 112, 0, 4, 'Radar. It sees everything that flies.'),
  poi('airfield', 'Kestrel Airfield', 120, -331, 46, 43, 0, 5, 'One runway, two hangars, one very thick door.'),
];
export const POI = Object.fromEntries(POIS.map((p) => [p.id, p])) as Record<string, Poi>;
/** Places whose ground may roll a little; the others are level. */
const ROLLING = new Set(['farm', 'brannoc', 'abbey', 'moss', 'sawmill']);
export const PEAK = { x: -318, z: -318, r: 25, h: 112 };
/** Level ground of the airfield. */
export const STRIP = { x: 120, z: -332, w: 256, d: 72, h: 43 };

type P2 = [number, number];
/** The foot of the mountains, clockwise from the north-west, before noise. */
export const OUTLINE: P2[] = [
  [-366, -376],
  [-262, -392],
  [-186, -372],
  [-112, -388],
  [-50, -376],
  [4, -380],
  [60, -394],
  [130, -392],
  [200, -396],
  [262, -386],
  [318, -404],
  [396, -392],
  [412, -330],
  [408, -262],
  [388, -210],
  [364, -118],
  [380, -62],
  [360, -6],
  [352, 40],
  [352, 112],
  [350, 146],
  [344, 178],
  [392, 236],
  [370, 300],
  [328, 330],
  [300, 372],
  [226, 350],
  [172, 384],
  [106, 356],
  [54, 366],
  [8, 326],
  [-34, 336],
  [-64, 356],
  [-112, 346],
  [-160, 372],
  [-232, 372],
  [-300, 366],
  [-352, 344],
  [-338, 300],
  [-372, 256],
  [-376, 196],
  [-344, 142],
  [-318, 96],
  [-292, 44],
  [-300, 0],
  [-322, -34],
  [-312, -78],
  [-330, -132],
  [-364, -172],
  [-352, -206],
  [-388, -250],
  [-392, -318],
];
/** The old fort stands on a rock in a mountain lake. */
const ISLET = { x: 318, z: -300, r: 57, shore: 90 };
export const TUNNEL = { x: -344, z: 318, h: 6 };

export const ROADS: P2[][] = [
  [
    [50, 252],
    [50, 206],
    [34, 186],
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
    [-60, 286],
    [-120, 298],
    [-180, 300],
    [-232, 295],
  ],
  [
    [34, 186],
    [-15, 190],
    [-70, 178],
    [-112, 154.5],
    [-124, 143],
    [-137, 136.6],
    [-150, 138.4],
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
    [30, 0],
    [56, 1],
    [72, 12],
    [112, 34],
    [140, 50],
  ],
  [
    [0, 0],
    [6, -46],
    [12, -72],
    [17.5, -91],
    [23, -110],
    [26, -130],
    [18, -180],
    [4, -232],
    [-22, -257],
    [-45, -265],
    [-62, -264.4],
    [-70, -272],
    [-70, -286],
  ],
  [
    [4, -232],
    [40, -252],
    [77, -267],
    [90.5, -278],
    [92.5, -291],
    [92, -318],
  ],
  [
    [0, 0],
    [30, 0],
    [55, -2],
    [58, -13],
    [66.5, -24.5],
    [81.4, -30.2],
    [100, -37.3],
    [118.6, -44.4],
    [150, -58],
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
    [-238, -66],
    [-235.8, -78],
    [-238.1, -92],
    [-236.8, -107],
    [-231.6, -124],
    [-196, -162],
    [-140, -186],
    [-78, -204],
    [-28, -216],
    [4, -232],
  ],
  [
    [-166, 140],
    [-176.6, 156],
    [-178, 170],
    [-184, 192],
    [-206, 240],
    [-224, 274],
    [-232, 295],
  ],
  [
    [280, -122],
    [272, -134],
    [271.5, -147],
    [262, -163],
    [230, -196],
    [206, -244],
    [186, -274],
    [165, -288],
    [146, -283.2],
    [126, -282],
    [108, -280.5],
    [90.5, -278],
  ],
  [
    [-140, -186],
    [-150, -194.5],
    [-158, -204.4],
    [-164, -217],
    [-180, -246],
    [-196, -254],
    [-206.5, -266],
    [-216, -271.5],
    [-220, -281],
    [-216, -296],
    [-240, -336],
    [-288, -358],
    [-346, -354],
    [-370, -310],
    [-350, -266],
    [-316, -262],
    [-292, -284],
    [-300, -308],
    [-318, -318],
  ],
  [
    [-180, -246],
    [-186, -284],
    [-190, -322],
  ],
  [
    [206, -244],
    [186, -238],
    [166, -229],
    [150, -225],
  ],
  [
    [252, 252],
    [251.5, 240],
    [249.4, 228],
    [252, 214],
    [264, 203.5],
    [282, 172],
    [306, 146],
    [324, 128],
    [326, 112],
    [326, 76],
    [326, 40],
    [323.6, 18],
    [316.5, 6],
    [300, -4],
    [282, -22],
    [278, -52],
    [282, -84],
    [280, -122],
  ],
];
/** Everything flows from the falls through the moss and the gorge into the loch. */
export const RIVERS: P2[][] = [
  [
    [-262, -190],
    [-200, -200],
    [-140, -186],
    [-100, -160],
    [-62, -124],
    [-20, -102],
    [18, -91],
    [58, -76],
    [84, -56],
    [102, -34],
    [124, -4],
    [146, 26],
    [164, 38],
    [178, 44],
  ],
];
/** Stone bridges, 34 m long; the road meets them 3.95 m above y. The last one is the crest of the dam. */
export const BRIDGES: { x: number; z: number; ry: number; y: number; half?: number }[] = [
  { x: 17.5, z: -91, ry: -16.1, y: 1.1 },
  { x: 100, z: -37.3, ry: -69.1, y: 1.1 },
  { x: 318, z: -228, ry: 0, y: 1.4 },
  { x: 326, z: 76, ry: 0, y: 0.25, half: 44 },
];
export const DECK = 3.95;
/** The dam, its spillway side, and the way down behind it. */
export const DAM = { x: 326, z: 76, half: 46, crest: 4.2, foot: -34 };
/** The river below the dam. */
export const GORGE: P2[] = [
  [352, 76],
  [386, 84],
  [424, 70],
  [470, 82],
  [530, 74],
];
/** Low ground without water over it: the ravine behind the dam. */
export const dry = (x: number, z: number) => x > DAM.x + 2.5 && z > DAM.z - 96 && z < DAM.z + 96;
/** Down there is no way out. */
export const PIT = -15;
/** Harrow Falls: the pool, the way uphill, and the stream (x, z, level of the water). */
export const FALLS = {
  x: -250,
  z: -250,
  r: 12.5,
  ux: -Math.SQRT1_2,
  uz: -Math.SQRT1_2,
  top: 57,
  level: 27,
  above: [
    [-286, -286, 66],
    [-277, -276, 61],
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
/** Field radios that Meridian talks through. Tune in and you hear them. */
export const RELAYS: { id: string; x: number; z: number; ry: number }[] = [
  { id: 'r1', x: 112, z: 206, ry: 10 },
  { id: 'r2', x: -72, z: 236, ry: -20 },
  { id: 'r3', x: -262, z: 92, ry: 30 },
  { id: 'r4', x: 112, z: -116, ry: 0 },
  { id: 'r5', x: 318, z: 186, ry: 15 },
  { id: 'r6', x: -188, z: -110, ry: -12 },
  { id: 'r7', x: 146, z: -222, ry: 25 },
  { id: 'r8', x: -136, z: -286, ry: 0 },
];
/** Meridian checkpoints and outposts. */
export const CAMPS: { id: string; x: number; z: number; tier: number }[] = [
  { id: 'c1', x: 128, z: 312, tier: 1 },
  { id: 'c2', x: -30, z: 128, tier: 1 },
  { id: 'c3', x: 172, z: 158, tier: 1 },
  { id: 'c4', x: -306, z: 210, tier: 2 },
  { id: 'c5', x: -92, z: 62, tier: 2 },
  { id: 'c6', x: 318, z: -40, tier: 2 },
  { id: 'c7', x: -118, z: -92, tier: 3 },
  { id: 'c8', x: 66, z: -186, tier: 3 },
  { id: 'c9', x: -306, z: -200, tier: 3 },
  { id: 'c10', x: 186, z: -150, tier: 3 },
  { id: 'c11', x: 240, z: -226, tier: 4 },
  { id: 'c12', x: -140, z: -350, tier: 4 },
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
  ['dry', -232, 320, 1.0],
  ['pine', -120, 372, 0.7],
  ['pine', 100, 372, 0.7],
  ['pine', 372, 300, 0.8],
  ['pine', -372, 150, 0.7],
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
  ['pine', 330, 40, 0.75],
  ['pine', 330, 116, 0.75],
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
  // pine woods climb the mountains, heather lies above them
  const up = smooth(16, -20, rim(x, z)),
    top = up * smooth(-46, -92, rim(x, z));
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.pow(out[i] / (best + 1e-30), 3.2) * (1 - up);
    if (i === 3) out[i] += (up - top) * 1.2;
    if (i === 6) out[i] += top * 1.2;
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
const RIM = 4,
  rimN = TERRAIN / RIM + 1;
let rimGrid: Float32Array | null = null;
/** Works out the foot of the mountains, which the first question about regions or heights would otherwise do in one go. */
export function* findRim() {
  const g = new Float32Array(rimN * rimN);
  for (let j = 0; j < rimN; j++) {
    for (let i = 0; i < rimN; i++) g[j * rimN + i] = rimAt(i * RIM - TERRAIN / 2, j * RIM - TERRAIN / 2);
    yield;
  }
  return (rimGrid = g);
}
/** Metres to the foot of the mountains: positive in the glen, negative on the slopes. */
export function rim(x: number, z: number) {
  const grid = rimGrid ?? atOnce(findRim()),
    u = Math.max(0, Math.min(rimN - 1.001, (x + TERRAIN / 2) / RIM)),
    v = Math.max(0, Math.min(rimN - 1.001, (z + TERRAIN / 2) / RIM)),
    i = Math.floor(u),
    j = Math.floor(v),
    a = u - i,
    b = v - j,
    q = j * rimN + i;
  return (grid[q] * (1 - a) + grid[q + 1] * a) * (1 - b) + (grid[q + rimN] * (1 - a) + grid[q + rimN + 1] * a) * b;
}
/** Metres to ground where one has business: the glen, the dam and the ravine below it, Station Nine. Negative inside. */
export function kept(x: number, z: number, c = rim(x, z)) {
  const g = Math.min(...GORGE.slice(1).map((b, i) => segDist(x, z, [GORGE[i], b]).d)) - lerp(30, 16, smooth(350, 420, x)),
    dam = Math.max(Math.abs(x - 330) - 36, Math.abs(z - DAM.z) - DAM.half - 18);
  return Math.min(-c - 3, x > 340 ? g : 1e9, dam, Math.hypot(x - PEAK.x, z - PEAK.z) - 58);
}
function rimAt(x: number, z: number) {
  let best = 1e9,
    inside = false;
  const foot = mountainFoot;
  for (let i = 0, j = foot.length - 1; i < foot.length; j = i++) {
    const [ax, az] = foot[i],
      [bx, bz] = foot[j],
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
    // no accidents of nature behind the runway, at the dam and at the tunnel
    calm = Math.min(
      smooth(4, 40, Math.max(Math.abs(x - STRIP.x) - STRIP.w / 2, Math.abs(z - STRIP.z) - STRIP.d / 2)),
      smooth(50, 90, Math.hypot(x - DAM.x, z - DAM.z)),
      smooth(24, 50, Math.hypot(x - TUNNEL.x, z - TUNNEL.z)),
    );
  return d + fbm(n1, x * 0.014 + 9, z * 0.014, 4, 0.55) * 17 * calm;
}
const mountainFoot: P2[] = (() => {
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

/** Height before the mountains rise round the glen and roads are cut. */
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
    h += Math.pow(t, 1.7) * 96 * (0.76 + 0.36 * ridge);
  }
  if (pk < 60) h = lerp(PEAK.h, h, smooth(PEAK.r, 60, pk));
  for (const p of POIS) {
    // level ground for places
    const d = Math.hypot(x - p.x, z - p.z);
    if (p.fall && d < p.r + p.fall)
      h = lerp(
        p.h + (h - p.h) * (ROLLING.has(p.id) ? 0.06 : 0),
        h,
        smooth(p.r * 0.86, p.r + p.fall, d + fbm(n2, x * 0.03, z * 0.03, 2) * 4),
      );
  }
  for (const c of CAMPS) {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < 26) {
      const lvl = campLevel(c);
      h = lerp(lvl, h, smooth(11, 26, d));
    }
  }
  {
    // Harrow Falls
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
  {
    // the airfield
    const d = Math.hypot(Math.max(0, Math.abs(x - STRIP.x) - STRIP.w / 2), Math.max(0, Math.abs(z - STRIP.z) - STRIP.d / 2));
    if (d < 34) h = lerp(STRIP.h, h, smooth(0, 34, d + fbm(n2, x * 0.03, z * 0.03, 2) * 3 * smooth(0, 6, d)));
  }
  // the loch, from the islet to the dam
  const lk = Math.min(
    Math.hypot((x - 205) * 0.92, z - 62) + fbm(n1, x * 0.02, z * 0.02 + 5, 2) * 9,
    segDist(x, z, [
      [236, 66],
      [280, 78],
      [344, 76],
    ]).d *
      1.45 +
      8 +
      fbm(n1, x * 0.02 + 3, z * 0.02, 3) * 26 * smooth(306, 272, x),
  );
  if (lk < 92 && x < 345) {
    const bed = -6 + 9 * smooth(40, 66, lk),
      isl = Math.hypot(x - 205, z - 62);
    h = Math.min(h, lerp(Math.max(bed, isl < 34 ? lerp(3.0, -5.2, smooth(9, 30, isl)) : -99), h, smooth(58, 92, lk)));
  }
  // a ford to the intake, knee deep
  if (z > 74 && z < 124) {
    const f = Math.abs(x - 207 + Math.sin(z * 0.14) * 2.2);
    if (f < 9) h = Math.max(h, lerp(-0.62, -5.2, smooth(2.6, 9, f)));
  }
  for (const r of RIVERS) {
    const s = segDist(x, z, r);
    const d = s.d + fbm(n2, x * 0.04, z * 0.04, 2) * 1.8;
    if (d < 42) h = Math.min(h, lerp(-2.6 + smooth(2.5, 11, d) * 4.4, h, smooth(9, 42, d)));
  }
  {
    // the lake round Fort Gair
    const calm = smooth(24, 60, Math.hypot(x - 318, z + 228)),
      d0 = Math.hypot(x - ISLET.x, z - ISLET.z),
      d =
        d0 +
        fbm(n2, x * 0.03, z * 0.03, 3) * 5 * calm +
        (fbm(n1, x * 0.019 + 7, z * 0.019, 3) * 34 + 6) * calm * smooth(ISLET.r + 4, ISLET.shore, d0);
    if (d > ISLET.r - 7 && d < ISLET.shore + 26) {
      const bed = -5.5 + 7 * smooth(ISLET.r + 9, ISLET.r - 3, d) + 7.5 * smooth(ISLET.shore - 12, ISLET.shore + 1, d);
      h =
        d < ISLET.r + 4
          ? Math.min(h, lerp(h, bed, smooth(ISLET.r - 7, ISLET.r + 2, d)))
          : lerp(Math.min(h, bed), h, smooth(ISLET.shore - 1, ISLET.shore + 24, d));
    }
    // it has not eaten into the airfield: the rock stands up to the fence
    const e = Math.max(x - 226 - fbm(n2, x * 0.05, z * 0.05, 3) * 7, Math.abs(z - STRIP.z) - STRIP.d / 2);
    if (x > 150 && e < 13) h = Math.max(h, lerp(STRIP.h, h, smooth(0, 13, e)));
  }
  {
    // solid rock on both sides of the dam, a deep drop behind it
    const e = Math.abs(z - DAM.z);
    if (x > 300 && x < 360) {
      const side = smooth(DAM.half - 9, DAM.half + 4, e) * smooth(DAM.half + 40, DAM.half + 14, e) * smooth(302, 318, x);
      h = lerp(h, Math.max(DAM.crest, h), side);
      if (Math.abs(x - DAM.x) < 9 && e < DAM.half + 12)
        h = lerp(h, Math.min(h, DAM.crest), smooth(9, 5, Math.abs(x - DAM.x)) * smooth(DAM.half + 12, DAM.half + 4, e));
    }
    if (x > DAM.x) {
      const g = segDist(x, z, GORGE).d + fbm(n2, x * 0.05, z * 0.05, 3) * 4 * smooth(336, 356, x),
        wide = lerp(DAM.half - 8, 12, smooth(332, 372, x)),
        floor = lerp(-6, DAM.foot - (x - 356) * 0.03, smooth(DAM.x + 1, DAM.x + 26, x));
      h = Math.min(h, lerp(floor, Math.max(h, floor), smooth(wide - 8, wide + 34, Math.max(g, x < 356 ? e : 0))));
    }
  }
  {
    // a level bed for the railway, and the cutting in front of its tunnel
    const e = Math.abs(z - TUNNEL.z);
    if (x < -262 && x > -356 && e < 15) h = lerp(h, TUNNEL.h, smooth(15, 6, e) * smooth(-262, -272, x));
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
  for (const p of POIS) if (Math.hypot(x - p.x, z - p.z) < p.r + (p.id === 'intake' ? 45 : 14)) return p.name;
  return null;
}
