import { BOARDS, BRIDGES, CAMPS, FALLS, PEAK, POI, QUAY, mulberry, rawHeight } from './world.ts';

/** One placed prefab. y is an offset from the ground, tilt leans it (degrees), snow whitens upward faces. */
export interface Placed {
  p: string;
  x: number;
  z: number;
  /** degrees; 0 faces south, 90 east */ ry: number;
  s?: number | [number, number, number];
  y?: number;
  tilt?: number;
  tiltDir?: number;
  snow?: number;
  tint?: string;
  tag?: string;
}
/** Ground that people have made: yards, streets, fields. Rectangles turn like prefabs; r makes a circle. */
export interface Patch {
  g: 'path' | 'cobble' | 'soil' | 'sand' | 'litter' | 'grass' | 'wheat';
  x: number;
  z: number;
  w?: number;
  d?: number;
  r?: number;
  ry?: number;
  /** width of the ragged edge */ soft?: number;
}

const out: Placed[] = [],
  patches: Patch[] = [];
let ox = 0,
  oz = 0;
const at = (id: string) => {
  ox = POI[id].x;
  oz = POI[id].z;
};
type Row = [string, number, number, number?, Partial<Placed>?];
const put = (p: string, x: number, z: number, ry = 0, o: Partial<Placed> = {}) => {
  out.push({ p, x: ox + x, z: oz + z, ry, ...o });
};
const all = (rows: Row[]) => rows.forEach(([p, x, z, ry, o]) => put(p, x, z, ry, o));
const ground = (g: Patch['g'], x: number, z: number, o: Omit<Patch, 'g' | 'x' | 'z'>) => patches.push({ g, x: ox + x, z: oz + z, ...o });
/** Four-metre pieces from a to b, stretched to fit. `gap` leaves out one of them. */
const run = (p: string, a: [number, number], b: [number, number], o: { gap?: number; len?: number } & Partial<Placed> = {}) => {
  const { gap, len = 4, ...rest } = o,
    dx = b[0] - a[0],
    dz = b[1] - a[1],
    l = Math.hypot(dx, dz),
    n = Math.max(1, Math.round(l / len)),
    ry = (Math.atan2(-dz, dx) * 180) / Math.PI;
  for (let i = 0; i < n; i++)
    if (i !== gap) put(p, a[0] + (dx * (i + 0.5)) / n, a[1] + (dz * (i + 0.5)) / n, ry, { s: [l / n / len, 1, 1], ...rest });
};
const loop = (p: string, pts: [number, number][], gaps: Record<number, number> = {}, o: Partial<Placed> = {}) =>
  pts.forEach((a, i) => run(p, a, pts[(i + 1) % pts.length], { gap: gaps[i], ...o }));

// ---------------------------------------------------------------- Sherwood: a village around its green
at('sherwood');
all([
  // south side of the road
  ['cottage', -35, 15.5, 184],
  ['cottage2', -22.5, 14.8, 178, { tint: '#f6efe2' }],
  ['inn', -3, 16.4, 180],
  ['cottage', 14.5, 14.8, 176, { tint: '#fbf4e6' }],
  ['cottage2', 27, 15, 183],
  // around the green
  ['farmhouse', -38, -13, 84],
  ['cottage2', -27, -30, 12],
  ['cottage', -14, -32, 0, { tint: '#f4ecdc' }],
  ['cottage', 12.5, -13, 270],
  ['barn', 30, -17, 186],
  ['cottage2', 13, -29, 262, { tint: '#efe7d8' }],
  // the green
  ['well', -9.5, -9.5],
  ['stall_a', -13.5, -5.4, 4],
  ['stall_b', -19, -5.2, -6],
  ['stall_c', -24.6, -5.8, 8, { tag: 'trader' }],
  ['seat', -21, -14, 40],
  ['seat', -12.6, -19.5, 200],
  ['picnic', -26.5, -17, 20],
  ['notice', -4.6, -5.6, 30],
  ['post_sherwood', 4.8, -4.6],
  ['postbox', 5.6, 7.2, 180],
  ['lamp', -5.4, 6.6],
  ['lamp', 8.4, -5.4],
  ['lamp', -29.6, 6.4],
  ['lamp', 22.6, 6.2],
  ['telegraph', 34, 7.6, 90],
  ['telegraph', 6.4, -22, 0],
  ['cart', -14, 7.8, 12],
  ['goods', 8.6, 9.8, 20],
  ['barrel', -11.4, 9.2],
  ['barrel', -12.2, 9.9],
  ['crate', 5.4, 10.4, 80],
  ['haybale', 21.4, -13.6, 20],
  ['haybale', 22.4, -15.6, 75],
  ['bale', 23.6, -12.4, 40],
  ['wheelbarrow', 24, -9.6, 130],
  ['bins', 33.6, 11, 200],
  ['planter', 11.6, 10.2, 180],
  ['basket', -20.6, -3.8, 20],
  ['gnome', -31.4, 9.8, 160],
  ['watering', -30.6, 10.2, 70],
  // archery butts
  ['target', 43.6, -20, 270],
  ['target', 44.6, -14, 270],
  ['target', 43.8, -8, 270],
  ['crate2', 33.5, -6.6, 10],
]);
run('picket', [-41, 9.4], [-29.4, 9.4], { gap: 1 });
run('picket', [-28, 9], [-17, 9], { gap: 1 });
run('picket', [9, 9.2], [20, 9.2], { gap: 1 });
run('picket', [21.4, 9.2], [33, 9.2], { gap: 1 });
run('fence', [20, -26.6], [44, -26.6]);
run('fence', [47, -25], [47, -3]);
run('drystone', [-44, -24], [-32, -36]);
run('drystone', [-32, -37.6], [-6, -38.6]);
ground('path', -17, -6.6, { w: 22, d: 5, soft: 1.4 });
ground('path', -3, 8.6, { w: 20, d: 7, soft: 1.6 });
ground('path', 30, -9, { w: 22, d: 9, soft: 2.4 });

// ---------------------------------------------------------------- Benbow Harbour
at('benbow');
{
  const zq = QUAY.z - oz; // the edge of the quay
  for (let i = 0; i < 6; i++) put('quay', QUAY.x0 + 5 + i * 10.2 - ox, zq - 1.1, 0, { y: QUAY.h, tag: 'flat', s: [1.02, 1, 1] });
  const x0 = QUAY.x0 - ox;
  all([
    ['tavern', x0 + 8, 7, 0],
    ['harbour', x0 + 18, 7.4, 2],
    ['harbourshop', x0 + 27, 7, 0, { tag: 'chandler' }],
    ['harbour', x0 + 36, 7.2, -2, { tint: '#eef0ea' }],
    ['harbour', x0 + 45, 7, 0, { tint: '#f4ead8' }],
    ['cottage2', x0 + 55.5, 4, -34],
    ['harbour', x0 + 13, -9.5, 180, { tint: '#f1ece0' }],
    ['cottage', x0 + 24, -10, 176],
    ['harbour', x0 + 42, -9.5, 184],
    ['cottage2', x0 + 53, -11, 190],
    ['dock', x0 + 13, zq + 6.4, 0, { y: 0.55, tag: 'flat' }],
    ['dock', x0 + 40, zq + 6.4, 0, { y: 0.55, tag: 'flat' }],
    ['smack', x0 + 19.5, zq + 6.6, 184, { y: 0, tag: 'water' }],
    ['smack', x0 + 33.6, zq + 7.8, 4, { y: 0, tag: 'water', tint: '#e9e4da' }],
    ['boat', x0 + 9.6, zq + 5.4, 12, { y: 0, tag: 'water' }],
    ['boat', x0 + 43.6, zq + 6.4, 168, { y: 0, tag: 'water' }],
    ['boat', x0 + 45.4, zq + 3, 100, { y: 0, tag: 'water' }],
    ['buoy', x0 + 26, zq + 30, 0, { y: 0, tag: 'water' }],
    ['buoy', x0 + 14, zq + 62, 40, { y: 0, tag: 'water' }],
    ['lobsterpots', x0 + 22.5, 20.6, 8],
    ['lobsterpots', x0 + 48, 20.4, 170],
    ['netrack', x0 + 31, 19.4, 0],
    ['netrack', x0 + 35.4, 19.2, 6],
    ['drum', x0 + 4.6, 17.4],
    ['drum2', x0 + 5.4, 18.2],
    ['drum', x0 + 5.6, 17.2],
    ['crate', x0 + 17, 20.8, 86],
    ['crate', x0 + 17.4, 19.6, 60],
    ['barrel', x0 + 3.2, 11.6],
    ['barrel', x0 + 12.6, 12.4],
    ['goods', x0 + 39.4, 20, 190],
    ['seat', x0 + 22.8, 12.4],
    ['lamp', x0 + 4, 21.6],
    ['lamp', x0 + 20, 21.6],
    ['lamp', x0 + 36, 21.6],
    ['lamp', x0 + 52, 21.6],
    ['stall_a', x0 + 44.6, 15.4, 190],
    ['postbox', x0 + 22.6, 14],
    ['handtruck', x0 + 29.2, 13.4, 130],
    ['car', x0 + 32.6, -2, 92],
    ['cart', x0 + 8, -3.4, 95],
    ['bins', x0 + 13.4, 1.6, 180],
    ['telegraph', x0 + 58, -4.6, 0],
    ['post_sherwood', x0 + 57, -0.4, 200],
    ['crane', x0 + 50.6, 17, 20],
    ['notice', x0 + 1.4, 19.4, 120],
  ]);
  ground('cobble', x0 + 28, 13.6, { w: 60, d: 22, soft: 1 });
  ground('path', x0 + 28, -2, { w: 66, d: 8, soft: 2 });
  ox = oz = 0;
  put('lighthouse', -308, 374, 40);
  put('cottage2', -297.5, 367, 210);
  put('boat', -276, 296, 30, { y: 0.05, tilt: 9, tiltDir: 60 });
  run('drystone', [-314, 361], [-300, 356], { gap: 1 });
}

// ---------------------------------------------------------------- Howards End: the farm
at('howards');
all([
  ['farmhouse', -12, -18, 24],
  ['barn', 10, -26, 200],
  ['windmill', 36, -30, 215],
  ['sails', 36, -30, 215, { tag: 'blades' }],
  ['shed', -30, -24, 60],
  ['well', -2, -12],
  ['cottage2', 38, 0, 262, { tint: '#f7f1e4' }],
  ['cart', 2, -14, 40],
  ['haybale', 16, -15, 20],
  ['haybale', 18.2, -15.6, 25],
  ['haybale', 17, -13.6, 70],
  ['haybale', 0, -30, 80],
  ['haybale', 21, 1.5, 30],
  ['haybale', 27, 12.6, 110],
  ['haybale', 14.6, 21, 60],
  ['bale', 13.4, -17.8, 10],
  ['bale', 13.6, -17.2, 100, { y: 0.48 }],
  ['wheelbarrow', -6, -10.4, 200],
  ['scarecrow', -26, 21, 20],
  ['scarecrow', 24, 24, 200],
  ['jerrycan', -26.4, -19.4, 30],
  ['toolchest', -27, -18.4, 60],
  ['barrel', -17.4, -11.6],
  ['basket', -8.6, -10, 0],
  ['bins', -20, -13, 24],
  ['stall_b', -14, -1.6, 184],
  ['lamp', -4, -5.6],
  ['lamp', -36, 6.6],
  ['picnic', -20, -7.4, 60],
  ['telegraph', -44, 7, 90],
  ['car', 6, -8.6, 100],
  ['ladder', 4.6, -20.4, 200],
  ['bale', 7.4, -19, 40],
]);
loop(
  'fence',
  [
    [-46, 8],
    [-6, 8],
    [-6, 42],
    [-46, 42],
  ],
  { 0: 5, 1: 3 },
);
loop(
  'drystone',
  [
    [4, 6],
    [44, 8],
    [42, 38],
    [4, 42],
  ],
  { 0: 2, 3: 4 },
);
run('fence', [-6, -36], [28, -40]);
run('fence', [-40, -14], [-34, -36]);
ground('path', 0, -11, { w: 46, d: 10, ry: -4, soft: 3 });
ground('wheat', -26, 25, { w: 36, d: 30, soft: 0.4 });
ground('wheat', 60, 12, { w: 24, d: 44, ry: 8, soft: 0.4 });
ground('soil', 24, 24, { w: 34, d: 28, soft: 0.8 });
for (let i = 0; i < 26; i++)
  put(
    i % 3 ? 'pumpkin' : 'pumpkins',
    10 + (i % 7) * 4.6 + ((i * 7) % 5) * 0.4,
    13 + Math.floor(i / 7) * 6.4 + ((i * 11) % 5) * 0.4,
    i * 61,
  );

// ---------------------------------------------------------------- Sleepy Hollow
at('hollow');
all([
  ['church', -3, -24, 0],
  ['colonial', 18, -11, 212, { tag: 'trader2' }],
  ['colonial', 29, 6, 262, { tint: '#efe6d2' }],
  ['colonial', 17, 21, 188, { tint: '#d9dccf' }],
  ['colonial', -2, 24, 176],
  ['colonial', -20, 18, 146, { tint: '#e8d9c0' }],
  ['barn', -32, 0, 82],
  ['shed', 34, 26, 220],
  ['well', 2, 3],
  ['cart', -8, 7, 30],
  ['seat', 6, -1, 300],
  ['seat', -1.4, 7.6, 170],
  ['pumpkins', -5.4, -9.6, 30],
  ['pumpkins', 1.6, -10, 200],
  ['pumpkins', 13, 14.6, 90],
  ['pumpkin', 23, 0.4],
  ['pumpkins', -14, 11, 0],
  ['pumpkin', -23, 5, 40],
  ['haybale', -24, 9, 70],
  ['haybale', -25.8, 11, 20],
  ['bale', -24, 7, 0],
  ['lamp', -6, -4.6],
  ['lamp', 9, 6],
  ['lamp', -12, 13],
  ['lamp', 22, -1.6],
  ['post_hollow', 6.4, 9.4, 30],
  ['stump', -28, 20, 0],
  ['logs', 38, 12, 60],
  ['notice', -9.4, -4.2, 20],
  ['barrel', 12.4, 17, 0],
  ['crate', 13, 16, 30],
  ['wheelbarrow', -21, 11, 300],
  ['statue_angel', 13, -30, 200],
]);
for (let i = 0; i < 17; i++)
  put(
    `grave${1 + ((i * 3) % 5)}`,
    9 + (i % 4) * 3.1 + ((i * 7) % 3) * 0.3,
    -40 + Math.floor(i / 4) * 4.4 + ((i * 5) % 3) * 0.3,
    ((i * 47) % 13) - 6,
    { tilt: (i * 7) % 6, tiltDir: i * 70 },
  );
loop(
  'ironfence',
  [
    [4, -42],
    [24, -42],
    [24, -20],
    [6, -18],
  ],
  { 3: 3, 2: 2 },
);
ground('path', 0, 2, { r: 13, soft: 4 });
ground('path', 4, -10, { w: 6, d: 16, soft: 1.6 });
ground('litter', 14, -31, { w: 22, d: 24, soft: 2 });

// ---------------------------------------------------------------- Baker Street
at('baker');
{
  const W: Record<string, number> = { baker1: 6.5, baker2: 6.5, baker3: 7.5, barber: 6.5, bookshop: 6.5, tailor: 6.5, pub: 8.1 },
    F = 14.3; // middle of a house from the middle of the street
  /** a terrace from `from` along the street, sides: n s e w */
  const terrace = (side: 'n' | 's' | 'e' | 'w', from: number, dir: 1 | -1, names: string[]) => {
    let a = from;
    for (const n of names) {
      const c = a + (dir * W[n]) / 2;
      a += dir * W[n];
      if (side === 'n') put(n, c, -F, 0);
      else if (side === 's') put(n, c, F, 180);
      else if (side === 'w') put(n, -F, c, 90);
      else put(n, F, c, 270);
    }
  };
  terrace('n', -9, -1, ['pub', 'bookshop', 'baker2', 'baker3', 'baker2', 'tailor']);
  terrace('n', 9, 1, ['barber', 'baker1', 'baker2', 'baker3', 'baker2']);
  terrace('s', -9, -1, ['tailor', 'baker3', 'baker2', 'bookshop', 'baker2']);
  terrace('w', -26, -1, ['baker3', 'baker2', 'pub', 'baker2']);
  terrace('e', -26, -1, ['baker2', 'bookshop', 'baker3', 'baker2']);
  terrace('w', 26, 1, ['baker2', 'baker3', 'barber', 'baker2']);
  terrace('s', 30, 1, ['bookshop', 'baker3', 'baker2']);
  terrace('e', 34, 1, ['pub', 'baker2', 'tailor']);
  // the square with the clock
  all([
    ['clocktower', 19.5, 19, 225],
    ['fountain', 0, 0],
    ['statue_bust', 11.6, 26.6, 230],
    ['seat', 14.4, 13.4, 210],
    ['seat', 25.4, 14, 180],
    ['seat', 13.4, 20.6, 300],
    ['stall_c', 22, 27.4, 200, { tag: 'trader' }],
    ['stall_a', 26.4, 24.4, 235],
    ['stall_b', -9.6, 9.8, 135],
    ['terrace_set', -11.4, -7.1, 20],
    ['terrace_set', -14.6, -7, 70],
    ['terrace_set', 10.6, 38.5, 0],
    ['postbox', 9.4, -7.2, 0],
    ['postbox', -9.4, -30, 90],
    ['cabinet', 45.6, -7.6, 0],
    ['cabinet', -9.2, 47, 90],
    ['bins', -17.4, 7.6, 180],
    ['bins', 40, 7.6, 180],
    ['binbag', -18.8, 7.5, 40],
    ['binbag', 41.2, 7.4, 120],
    ['planter', 14.6, -7.2],
    ['planter', 16.8, -7.2],
    ['car', 24.6, -3.9, 90],
    ['car', -25, 3.8, 270],
    ['car', -40.6, -3.8, 90],
    ['car', 3.8, 43, 180],
    ['car', -3.8, -40, 0],
    ['cart', 36, 3.6, 275],
    ['goods', -7.4, 24, 90],
    ['handtruck', -8.6, 27, 100],
    ['crate', 9.4, -24.6, 10],
    ['crate', 9.2, -23.2, 60],
    ['barrel', -9.4, -24],
    ['barrel', -10.2, -24.4],
    ['post_baker', 6.9, 6.9, 45],
    ['notice', -7.2, -7.4, 45],
    ['bookshop', -36.4, 40, 180, { tint: '#ece4d6' }],
    ['shed', 34, -34, 270],
    ['vault', -40, -36, 90],
    ['cottage2', 48, 34, 250],
  ]);
  for (const s of [-1, 1]) {
    for (const x of [12, 25, 38, 51]) for (const z of [-1, 1]) if (!(s > 0 && z > 0 && x < 30)) put('lamp', s * x, z * 6.1, 0);
    for (const z of [18, 31, 44]) for (const x of [-1, 1]) if (!(x > 0 && s > 0 && z < 30)) put('lamp', x * 6.1, s * z, 90);
    // pavements
    for (let i = 0; i < 5; i++) {
      const x = s * (13.5 + i * 10);
      put('pave', x, -6.9, 0);
      if (!(s > 0 && i < 2)) put('pave', x, 6.9, 180);
      if (i < 4) {
        const z = s * (17 + i * 10);
        if (s < 0 || i > 1) put('pave', 6.9, z, 270);
        put('pave', -6.9, z, 90);
      }
    }
  }
  loop(
    'ironfence',
    [
      [8, 8],
      [29, 8],
      [29, 31],
      [8, 31],
    ],
    { 0: 2, 1: 3, 2: 2, 3: 3 },
  );
  ground('cobble', 0, 0, { w: 116, d: 11.6, soft: 0.5 });
  ground('cobble', 0, 0, { w: 11.6, d: 116, soft: 0.5 });
  ground('cobble', 0, 0, { r: 13, soft: 0.6 });
  ground('path', 19, 19, { r: 8.4, soft: 1 });
  ground('path', 18.5, 19.5, { w: 3, d: 23, soft: 0.8 });
  ground('path', 18.5, 19.5, { w: 21, d: 3, soft: 0.8 });
}

// ---------------------------------------------------------------- Avalon
at('avalon');
all([
  ['temple', 0, -1, 0],
  ['statue_angel', 6.4, 5.4, 60],
  ['seat', -5.4, 4, 220],
  ['lamp', 4.4, -5.6],
  ['boat', -14.6, 6, 70, { y: 0, tag: 'water' }],
]);
{
  let x = 138;
  while (rawHeight(x, 52) > 0.1 && x < 190) x += 1;
  ox = oz = 0;
  all([
    ['boathouse', x + 3, 40, 90, { y: 0.9, tag: 'flat' }],
    ['dock', x + 4, 52, 90, { y: 0.55, tag: 'flat' }],
    ['boat', x + 7, 48.8, 78, { y: 0, tag: 'water' }],
    ['boat', x + 5, 55.4, 110, { y: 0, tag: 'water' }],
    ['cottage', x - 15, 40, 70],
    ['firepit', x - 6, 56],
    ['seat', x - 8.6, 56, 90],
    ['stump', x - 5, 59, 20],
    ['lamp', x - 3, 49.4],
    ['post_baker', x - 11, 54, 0],
    ['lobsterpots', x - 2.4, 45, 90],
    ['picnic', 208, 112, 30],
  ]);
}

// ---------------------------------------------------------------- Carfax Abbey
at('carfax');
all([
  ['abbey', -6, -6, 52, { tag: 'abbey' }],
  ['vault', 8, -26, 230],
  ['cottage2', 24, 20, 230, { tint: '#d9d5cc' }],
  ['statue_angel', 14, -16, 220],
  ['statue_angel', -20, 18, 100, { tilt: 7, tiltDir: 30 }],
  ['pier', 13.4, 16.4, 52],
  ['pier', 17.4, 11.3, 52],
  ['lamp', 11, 19, 0],
  ['lamp', 20, 8, 0],
  ['notice', 21.4, 10.6, 80],
  ['wheelbarrow', 9, 24, 20],
  ['well', 4, 28],
  ['cart', 30, 8, 140],
]);
for (let i = 0; i < 24; i++) {
  const c = i % 6,
    r = Math.floor(i / 6);
  put(
    `grave${1 + ((i * 2) % 5)}`,
    13 + c * 2.9 + ((i * 7) % 3) * 0.4 - r * 1.6,
    -30 + r * 4.4 + ((i * 5) % 3) * 0.4,
    20 + ((i * 47) % 21) - 10,
    { tilt: (i * 5) % 11, tiltDir: i * 67 },
  );
}
run('ironfence', [2, -36], [32, -32]);
run('ironfence', [33, -31], [30, -10], { gap: 3 });
run('drystone', [-30, 24], [-8, 34], { gap: 2 });
ground('path', 10, 10, { w: 7, d: 26, ry: 52, soft: 2 });

// ---------------------------------------------------------------- Big Bend: the end of the railway
at('bend');
{
  const z = -134 - oz;
  for (let i = 0; i < 6; i++) put('track', 26 - i * 10, z, 0);
  all([
    ['tunnel', 311.6 - ox, z, 270, { tag: 'tunnel' }],
    ['engine', 14, z, 0],
    ['minecart', -8, z, 0],
    ['minecart', -10.4, z, 0],
    ['crane', -21, z - 5, 30],
    ['watertower', 22, z + 7, 0],
    ['cabin', -2, z - 8.4, 0],
    ['cabin', 6, z - 9, -8],
    ['tent', -20, 14, 60],
    ['tent', -14, 19, 20],
    ['tent', -4, 21, -10],
    ['shed', 17, -21, 300],
    ['campfire', -11, 10],
    ['stump', -13.4, 8.6],
    ['crate', -9, 12, 40],
    ['watchtower', 20, 17, 200],
    ['generator', 9.6, z - 5, 90],
    ['floodlight', 11, z + 4.4, 230],
    ['floodlight', -15, z + 4.6, 160],
    ['toolchest', 4, z - 5.6, 0],
    ['toolcart', 1.6, z - 5, 40],
    ['drum', -13.6, z - 4.6],
    ['drum2', -12.8, z - 5],
    ['drum', -13.4, z - 3.8],
    ['ammobox', 18, z - 4.4, 80],
    ['ammobox', 18.4, z - 5.8, 60],
    ['jerrycan', 10.4, z - 6, 0],
    ['gastank', 8.8, z - 6, 0],
    ['logs', -26, z + 5.6, 95],
    ['wheelbarrow', -17, z + 3.8, 200],
    ['reel', 14, z + 4.4, 20],
    ['notice', -24, 6, 90],
    ['post_bend', 5, -2.6, 0],
    ['telegraph', -30, 0, 60],
    ['tyres', 21, -14, 0],
    ['car', 24, 2, 160],
    ['barrier', 3, -30, 90],
  ]);
  ground('path', 0, 2, { r: 27, soft: 8 });
  ground('path', 0, z, { w: 66, d: 7, soft: 2 });
}

// ---------------------------------------------------------------- Grimpen Mire
at('mire');
all([
  ['cottage2', 15, -13, 210, { tilt: 3, tiltDir: 80, tint: '#a9a795' }],
  ['post_mire', 21, 1.6, 0],
  ['notice', 17.6, 3.4, 90],
  ['tent', 23, 14, 250],
  ['campfire', 19, 11],
  ['boat', -9, 9, 50, { y: 0, tag: 'water' }],
  ['boat', 8, 17, 200, { y: 0, tag: 'water' }],
  ['cart', 27, -6, 20, { tilt: 8, tiltDir: 200, y: -0.25 }],
  ['grave5', 11, -20, 30, { tilt: 9, tiltDir: 100 }],
  ['grave1', 13.6, -21, 10, { tilt: 12, tiltDir: 30 }],
  ['lamp', 9.8, -1.8],
  ['shed', -26, -14, 60, { tilt: 4, tiltDir: 260 }],
  ['fence', 24, -14, 40, { tilt: 7, tiltDir: 60 }],
]);
for (const [x, z, r] of [
  [-20.6, 0.2, 90],
  [-9, 0, 90],
  [2.6, 0.4, 92],
  [14, 1.2, 95],
  [-3, -9.6, 8],
  [-4.6, -21, 8],
])
  put('boardwalk', x, z, r, { y: 0.62, tag: 'flat' });

// ---------------------------------------------------------------- Big Onion Camp
at('onion');
all([
  ['sawmill', -2, -8, 14, { tag: 'mill' }],
  ['logs', 11, -7, 100],
  ['logs', 13.4, -2, 96],
  ['logs', 11.6, -11.6, 84],
  ['logs', -13, -3, 20],
  ['tent', -14, 8, 120],
  ['tent', -8, 14, 160],
  ['tent', 14, 10, 230],
  ['cabin', 14, 3.6, 280],
  ['campfire', -4, 7.6],
  ['stump', -6.4, 6.4],
  ['stump', -2.4, 9.8, 60],
  ['stump', 6, 14, 30],
  ['stump', -15, 1, 90],
  ['cart', 6, 4, 60],
  ['wheelbarrow', 2, -1.4, 200],
  ['ladder', 5.4, -11, 104],
  ['toolchest', 6.6, -9, 104],
  ['barrel', 11.4, 5.6],
  ['jerrycan', 11.6, 1.8, 0],
  ['drum', 7.6, -13],
  ['lamp', 0, 2.4],
  ['notice', 4, 9.4, 150],
  ['reel', -9, 0, 40],
]);
ground('path', 0, 0, { r: 17, soft: 6 });
ground('litter', 0, 0, { r: 9, soft: 5 });

// ---------------------------------------------------------------- Wuthering Heights
at('heights');
all([
  ['farmhouse', 0, -4, 205, { tint: '#b9b3a8' }],
  ['shed', -11, 6, 110, { tint: '#b5afa4' }],
  ['well', 6, 8],
  ['cart', -2, 9, 70],
  ['lamp', 4.6, 3],
  ['statue_horse', 11, -8, 230, { s: 0.7, tint: '#a9a59c' }],
  ['grave2', -12, -8, 30],
  ['grave5', -14, -6.6, 24, { tilt: 8, tiltDir: 40 }],
]);
loop(
  'drystone',
  [
    [-17, -15],
    [14, -17],
    [17, 12],
    [-15, 15],
  ],
  { 1: 6, 2: 3 },
);

// ---------------------------------------------------------------- Château d'If: everything at right angles
at('chateau');
{
  const H = 30;
  // corner towers open towards the walks on their two walls
  all([
    ['ctower_i', H, H, 0],
    ['ctower_i', H, -H, 90],
    ['ctower_i', -H, -H, 180],
    ['ctower_i', -H, H, 270, { tag: 'cell' }],
    ['cgate_i', 0, H, 0],
  ]);
  for (const s of [-1, 1]) for (const c of [10.9, 20.7]) put('cwall_i', s * c, H, 0, { s: [0.82, 1, 1] });
  for (const c of [-19.2, -6.4, 6.4, 19.2]) {
    put('cwall_i', c, -H, 180, { s: [1.07, 1, 1] });
    put('cwall_i', H, c, 90, { s: [1.07, 1, 1] });
    put('cwall_i', -H, c, 270, { s: [1.07, 1, 1] });
  }
  all([
    ['csteps_i', 14, H - 2.4, 90],
    ['csteps_i', H - 2.4, -12, 180],
    ['csteps_i', -14, -H + 2.4, 270],
    ['keep', 0, -14, 0, { tint: '#e6d6b8' }],
    ['cabin', -19, 14, 90],
    ['cabin', -19, 6, 90],
    ['tent', 17, 14, 200],
    ['tent', 21, 8, 240],
    ['shed', 21, -20, 300],
    ['watertower', -21, -21, 0],
    ['floodlight', -7, 22, 20],
    ['floodlight', 7, 22, -20],
    ['floodlight', 22, -4, 250],
    ['generator', -9, 23, 0],
    ['sandbags', -4, 17, 0],
    ['sandbags', 4, 17, 0],
    ['sandbags', -10, 6, 60],
    ['sandbags', 11, 2, 110],
    ['barrier', -2.6, 37, 0],
    ['barrier', 3, 39, 10],
    ['ammobox', 10, 12, 20],
    ['ammobox', 10.6, 13.4, 60],
    ['ammobox', -14, -8, 0],
    ['crate', 12, 11.6, 0],
    ['crate', -14.6, -9.6, 40],
    ['drum', 24.6, 18],
    ['drum2', 24.4, 19],
    ['goods', -12, 19, 180],
    ['car', 13, 20, 60],
    ['well', 10, -4],
    ['lamp', -6, 8],
    ['lamp', 7, 8],
    ['campfire', 17, 9.4],
    ['notice', 5.4, 41, 0],
    ['jerrycan', -8, 22.6, 20],
  ]);
  ground('cobble', 0, 14, { w: 9, d: 34, soft: 1.5 });
  ground('path', 0, 0, { w: 52, d: 52, soft: 2 });
  // boats at the foot of the rock
  let z = 46;
  while (rawHeight(ox - 26, oz + z) > -0.6 && z < 70) z++;
  put('boat', -26, z, 80, { y: 0, tag: 'water' });
}

// ---------------------------------------------------------------- Pemberley
at('pemberley');
put('manor', 0, -20, 0, { tag: 'manor' });
all([
  ['fountain', 0, 8],
  ['statue_horse', -13, 4, 30],
  ['statue_bust', 13, 4, 330],
  ['temple', -34, 18, 0],
  ['barn', 35, -22, 280, { tint: '#e9e2d2' }],
  ['cottage2', 33, 28, 250],
  ['shed', -36, -26, 80],
  ['pier', -4.6, 38],
  ['pier', 4.6, 38],
  ['car', 14, -4, 70],
  ['car', 18, -2.4, 60],
  ['car', 22, -0.8, 66],
  ['floodlight', -19, -5, 30],
  ['generator', -20.6, -6.6, 0],
  ['notice', 6.6, 39.6, 0],
  ['barrier', -7, 41, 20],
  ['cabin', 14, 34, 270],
  ['seat', -8.4, 13, 130],
  ['seat', 8.4, 13, 230],
  ['planter', -5.4, -5, 0],
  ['planter', 5.4, -5, 0],
  ['wheelbarrow', -26, 12, 40],
  ['watering', -25, 13, 90],
  ['stall_a', 24, 12, 230],
]);
for (const s of [-1, 1]) {
  for (const z of [32, 22]) put('lamp', s * 5, z);
  for (const x of [8, 17]) put('lamp', s * x, -3);
  // clipped hedges along the drive
  for (let i = 0; i < 5; i++) put('hedge', s * 7.4, 18 + i * 4.05, 90);
}
run('ironfence', [-42, 38], [-6, 38]);
run('ironfence', [6, 38], [42, 38]);
{
  // the maze: hedges on a grid of four metres
  const M = [
    '+--+--+--+--+--+',
    '|     |        |',
    '+  +--+  +--+  +',
    '|  |     |  |  |',
    '+  +  +--+  +  +',
    '|     |        |',
    '+--+  +  +--+--+',
    '|     |  |     |',
    '+  +--+  +  +  +',
    '|           |  |',
    '+--+--+  +--+--+',
  ];
  const mx = -34,
    mz = -8,
    c = 4;
  for (let r = 0; r < M.length; r++)
    for (let q = 0; q < M[r].length; q++) {
      if (r % 2 === 0 && q % 3 === 1 && M[r][q] === '-')
        put('hedge', mx + ((q - 1) / 3 + 0.5) * c, mz + (r / 2) * c, 0, { s: [1.12, 1.25, 1] });
      if (r % 2 === 1 && q % 3 === 0 && M[r][q] === '|')
        put('hedge', mx + (q / 3) * c, mz + ((r - 1) / 2 + 0.5) * c, 90, { s: [1.12, 1.25, 1] });
    }
  put('statue_angel', mx + 2.5 * c, mz + 1.5 * c, 180, { s: 0.8 });
}
ground('path', 0, 8, { r: 13, soft: 0.8 });
ground('path', 0, 26, { w: 7, d: 30, soft: 0.8 });
ground('path', 0, -3.4, { w: 46, d: 6.4, soft: 0.8 });

// ---------------------------------------------------------------- Camelot
at('camelot');
{
  const X = 38,
    Z0 = -36,
    Z1 = 42;
  all([
    ['ctower_c', X, Z1, 0],
    ['ctower_c', X, Z0, 90],
    ['ctower_c', -X, Z0, 180],
    ['ctower_c', -X, Z1, 270],
    ['cgate_c', 0, Z1, 0],
    ['roundtable', 0, -6, 0, { tag: 'throne' }],
  ]);
  for (const s of [-1, 1]) {
    for (const c of [12.9, 26.7]) put('cwall_c', s * c, Z1, 0, { s: [1.15, 1, 1] });
    for (let i = 0; i < 6; i++) put('cwall_c', s * X, 3 + (i - 2.5) * 11.53, s * 90, { s: [0.965, 1, 1] });
  }
  for (let i = 0; i < 6; i++) put('cwall_c', (i - 2.5) * 11.2, Z0, 180, { s: [0.935, 1, 1] });
  all([
    ['csteps_c', 14, Z1 - 2.4, 90],
    ['csteps_c', X - 2.4, 6, 180],
    ['csteps_c', -X + 2.4, 6, 0],
    ['keep', 23, -22, 270],
    ['keep', -24, -21, 90],
    ['cottage', -28, 27, 130, { tint: '#eee6d6' }],
    ['cottage2', 27, 28, 220, { tint: '#eee6d6' }],
    ['barn', -26, 8, 90],
    ['stall_a', 20, 12, 260],
    ['stall_c', 20, 18, 280],
    ['well', 14, 24],
    ['tent', 27, 8, 250],
    ['cabin', -11, 30, 200],
    ['floodlight', -14, 4, 60],
    ['floodlight', 14, 4, -60],
    ['floodlight', -9, 36, 10],
    ['generator', -13, 34, 0],
    ['sandbags', -4, 26, 0],
    ['sandbags', 4, 26, 0],
    ['sandbags', -7, 14, 20],
    ['sandbags', 7, 14, -20],
    ['barrier', -3, 50, 10],
    ['barrier', 3, 51, -8],
    ['target', -31, -5, 80],
    ['target', -31, 0, 90],
    ['haybale', -20, 15, 0],
    ['haybale', -18, 16.4, 50],
    ['goods', 17, 27, 200],
    ['cart', 9, 31, 120],
    ['ammobox', -16, 26, 30],
    ['ammobox', -15.4, 27.4, 0],
    ['car', 10, 36, 80],
    ['car', 24, 36.4, 95],
    ['lamp', -5, 20],
    ['lamp', 5, 20],
    ['lamp', -13, -20],
    ['lamp', 13, -20],
    ['notice', 6.6, 49, 0],
    ['campfire', 23, 10.4],
  ]);
  ground('cobble', 0, 20, { w: 9, d: 46, soft: 1.4 });
  ground('path', 0, 3, { w: 68, d: 70, soft: 3 });
}

// ---------------------------------------------------------------- Reichenbach Falls
at('falls');
all([
  ['lodge', 7, 7, 300, { tag: 'lodge' }],
  ['seat', -10, 5, 300],
  ['seat', -8, 9, 320],
  ['firepit', -3, 1.6],
  ['stump', -5, 0],
  ['logs', 13, -6, 40],
  ['lamp', -1, 8],
  ['notice', -12.4, 0.6, 60],
  ['telegraph', 14, 0, 30],
]);
ground('path', -2, 2, { r: 10, soft: 5 });
{
  // a rail along the pool
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a0 = 1.05 + i * 0.27,
      a = a0 + 0.135;
    ox = oz = 0;
    put('fence', FALLS.x + Math.sin(a) * (FALLS.r + 2.6), FALLS.z + Math.cos(a) * (FALLS.r + 2.6), (a * 180) / Math.PI, {
      s: [0.98, 0.9, 1],
    });
  }
}

// ---------------------------------------------------------------- checkpoints, chess, bridges, things along the way
ox = 0;
oz = 0;
for (const c of CAMPS) {
  const r = mulberry(c.x * 31 + c.z * 7 + 99),
    a0 = r() * 360,
    ring = (p: string, a: number, d: number, ry = a + 180, o: Partial<Placed> = {}) => {
      const q = ((a0 + a) * Math.PI) / 180;
      put(p, c.x + Math.sin(q) * d, c.z + Math.cos(q) * d, a0 + ry, o);
    };
  put(c.tier % 2 ? 'campfire' : 'firepit', c.x, c.z);
  ring('cabin', 0, 7.6, 180);
  ring('tent', 70, 6.8, 250);
  if (c.tier > 1) ring('tent', 118, 7, 298);
  ring('floodlight', 38, 7.4, 218);
  ring('generator', 32, 9, 122);
  ring('notice', 205, 10.4, 205);
  ring('sandbags', 190, 8.4, 190);
  ring('sandbags', 172, 8.6, 172);
  ring('barrier', 222, 10.6, 222);
  ring('barrier', 152, 10.4, 152);
  ring('ammobox', 92, 4.6, r() * 360);
  ring(['crate', 'goods', 'toolchest'][Math.floor(r() * 3)], 318, 6, r() * 360);
  ring('drum', 334, 8.6, 0);
  ring('seat', 245, 2.7, 65);
  if (c.tier > 1) ring('watchtower', 268, 10, 88);
  else ring('car', 275, 8, 200);
  ground('path', c.x, c.z, { r: 8.6, soft: 5 });
}
for (const s of BOARDS) put('chessboard', s.x, s.z, s.ry, { tag: s.id });
for (const b of BRIDGES) put('bridge', b.x, b.z, b.ry, { y: b.y, tag: 'bridge' });
all([
  // signs where roads meet
  ['post_sherwood', 13, 160, 40],
  ['post_hollow', 30, 199, 100],
  ['post_sherwood', -64, 288, 40],
  ['post_bend', 276.5, 152, 10],
  ['post_north', 31, -120, 0],
  ['post_north', 9.5, -226, 60],
  ['post_mire', -122, -12, 40],
  ['post_bend', 128, -42.6, 20],
  ['post_hollow', -200, 238, 0],
  ['post_north', 285, -160, 30],
  ['post_mire', -176, -240, 50],
  ['post_north', 200, -248, 80],
  // the summit
  ['campfire', PEAK.x, PEAK.z, 0, { snow: 0.6 }],
  ['tent', PEAK.x - 4, PEAK.z - 3, 60, { snow: 0.7 }],
  ['notice', PEAK.x + 4, PEAK.z + 4, 40, { snow: 0.5 }],
  // odds and ends in the country
  ['footbridge', -234.6, -223.6, 128, { y: 0.3 }],
  ['smack', 66, 372, 70, { tilt: 17, tiltDir: 200, y: 0.4 }],
  ['boat', 180, 372, 20, { y: 0.1 }],
  ['boat', -354, 262, 80, { y: 0.1, tilt: 10, tiltDir: 50 }],
  ['picnic', 88, 178, 30],
  ['picnic', -36, 300, 60],
  ['seat', 142, 338, 180],
  ['scarecrow', 300, 214, 40],
  ['cart', 226, 262, 80],
  ['haybale', 288, 206, 30],
  ['haybale', 294, 196, 80],
  ['haybale', 330, 246, 10],
  ['shed', 316, 268, 250],
  ['cottage', -108, 168, 200],
  ['cottage2', 96, 60, 300],
  ['cottage', -60, 196, 160],
  ['cottage2', 146, 244, 170],
  ['farmhouse', 132, -26, 200],
  ['barn', 146, -34, 260],
  ['cottage', -268, 28, 60],
  ['shed', -60, -88, 40],
  ['cottage2', 44, -152, 250],
  ['tent', -86, 246, 80],
  ['campfire', -88, 243],
  ['lodge', -256, -160, 120],
  ['logs', -262, -166, 30],
  ['stump', -250, -164],
  ['tent', 330, 118, 210],
  ['firepit', 327, 122],
  ['watchtower', -346, 318, 200],
  ['temple', 60, -78, 0],
  ['vault', -124, 40, 90],
  ['statue_angel', -218, 86, 300, { tilt: 6, tiltDir: 100 }],
  ['well', -128, -40],
  ['cart', 196, -96, 20],
]);
run('drystone', [168, 250], [196, 242]);
run('drystone', [104, 262], [128, 268]);
run('drystone', [18, 96], [20, 132]);
run('drystone', [-6, 74], [-4, 104]);
run('fence', [-44, 202], [-72, 194]);
run('fence', [64, 20], [96, 34]);
run('drystone', [-74, -14], [-108, -26]);
run('drystone', [30, -66], [36, -100]);
// a telegraph line from town to the railway and to the farm
for (const [x, z] of [
  [76, -36],
  [112, -50],
  [150, -68],
  [190, -86],
  [226, -106],
  [266, 130],
  [263, 172],
  [259, 214],
  [84, 258],
  [120, 264],
  [160, 264],
  [200, 256],
])
  put('telegraph', x, z, (x * 7 + z * 3) % 20);

export const LAYOUT: Placed[] = out;
export const GROUND: Patch[] = patches;

export interface Spot {
  x: number;
  z: number;
  y: number;
  ry: number;
  owner: number;
}
/**
 * Where chests can stand: `spots` come with the buildings (x, y, z, turn). The list is stable, so saves can store
 * opened chests by index.
 */
export function chestSpots(spots: Record<string, number[][]>): Spot[] {
  const r = mulberry(777),
    list: Spot[] = [];
  LAYOUT.forEach((b, i) => {
    for (const [x, y, z, yaw] of spots[b.p] ?? []) {
      if (r() > (b.p === 'tent' || b.p === 'cabin' ? 0.4 : 0.72)) continue;
      const a = (b.ry * Math.PI) / 180,
        s = Array.isArray(b.s) ? b.s : [b.s ?? 1, b.s ?? 1, b.s ?? 1],
        X = x * s[0],
        Z = z * s[2];
      list.push({
        x: b.x + Math.cos(a) * X + Math.sin(a) * Z,
        z: b.z - Math.sin(a) * X + Math.cos(a) * Z,
        y: y * s[1],
        ry: b.ry + yaw,
        owner: i,
      });
    }
  });
  return list;
}
