import { BRIDGES, CAMPS, FALLS, POI, RELAYS, STRIP, TUNNEL, mulberry } from './world.ts';

/** One placed prefab. y is an offset from the ground, tilt leans it (degrees), snow whitens upward faces. */
export interface Placed {
  p: string;
  x: number;
  z: number;
  /** degrees; 0 faces south, 90 east */ ry: number;
  s?: number | [number, number, number];
  y?: number;
  /** y is a height over the loch, not over the ground */ abs?: boolean;
  /** lean with the slope beneath, like anything standing on wheels */ lie?: boolean;
  /** a four-metre piece of fence or wall that climbs with the ground */ rake?: boolean;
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
  /** how much of it is still grown over, away from the roads: 0 to 1 */ green?: number;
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
/** Things that stand on wheels or lie about take on the slope of the ground. */
const LIE =
  /^(truck|mrap|jeep|apc|tankwreck|carwreck|car$|cart$|howitzer|sam$|mortar|mg$|crater|rubble|stores|pallet|nest|heliwreck|iso|bladder|barrier|logs|camonet)/;
const RAKE = /^(chainlink|drystone|fence|ironfence|wire|sandwall)$/;
const put = (p: string, x: number, z: number, ry = 0, o: Partial<Placed> = {}) => {
  out.push({ p, x: ox + x, z: oz + z, ry, ...(o.abs ? null : LIE.test(p) ? { lie: true } : RAKE.test(p) ? { rake: true } : null), ...o });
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
/** Pieces round a circle; `gates` are the angles (0 south, 90 east) left open, each `open` metres wide. */
const ring = (
  p: string,
  x: number,
  z: number,
  r: number,
  gates: number[] = [],
  o: { open?: number; len?: number; turn?: number } & Partial<Placed> = {},
) => {
  const { open = 9, len = 4, turn = 0, ...rest } = o,
    n = Math.max(3, Math.round((2 * Math.PI * r) / len));
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * 360;
    if (gates.some((g) => Math.abs(((a - g + 540) % 360) - 180) * (Math.PI / 180) * r < open / 2)) continue;
    const q = (a * Math.PI) / 180;
    put(p, x + Math.sin(q) * r, z + Math.cos(q) * r, a + turn, { s: [(2 * Math.PI * r) / n / len, 1, 1], ...rest });
  }
};
const loop = (p: string, pts: [number, number][], gaps: Record<number, number> = {}, o: Partial<Placed> = {}) =>
  pts.forEach((a, i) => run(p, a, pts[(i + 1) % pts.length], { gap: gaps[i], ...o }));

// ---------------------------------------------------------------- Camp Anvil
at('anvil');
{
  const W = 40,
    N = -36,
    S = 40;
  run('hesco2', [-W, N], [-6, N]);
  run('hesco2', [6, N], [W, N]);
  run('hesco2', [W, S], [-W, S]);
  for (const s of [-1, 1]) {
    run('hesco2', [s * W, N], [s * W, -4]);
    run('hesco2', [s * W, 8], [s * W, S]);
    put('watchtower', s * 36.4, N + 4, 0);
    put('watchtower', s * 36.4, S - 6, 180);
  }
  all([
    // three gates
    ['booth', 5.6, -31.6, 270],
    ['boom', 0.4, -38, 180],
    ['nest', -9, -40, 200],
    ['nest', 10, -40, 160],
    ['barrier', -2.4, -44, 8],
    ['barrier', 2.6, -48, -6],
    ['barrier', -2.2, -52, 10],
    ['wire', -12, -42.5, 4],
    ['wire', 14, -42.8, -4],
    ['booth', 35.6, -4.6, 0],
    ['boom', 42, 2, 90],
    ['nest', 44, -8, 80],
    ['barrier', 47, 0, 82],
    ['barrier', 51, 4.4, 95],
    ['booth', -35.6, -4.6, 0],
    ['boom', -42, 2, 270],
    ['nest', -44, 11, 280],
    ['barrier', -48, 4, 84],
    // landing pads
    ['helipad', -30, -24],
    ['helipad', -13, -24],
    ['heli_parked', -29.5, -22.4, 20, { y: 0.06 }],
    ['windsock', -21.4, -33, 40],
    ['floodlight', -25.5, -32.4, 214],
    ['floodlight', -21.5, -15, 180],
    ['stores', -22, -9, 20],
    ['stores', -18.4, -8.4, 80],
    ['jeep', -12, -8, 100],
    ['truck_tan', -7.6, -12.6, 8],
    ['jerrycan', -26.2, -5.6, 30],
    ['jerrycan', -25.8, -6.2, 50],
    ['drum', -26, -12],
    ['drum2', -25.4, -12.6],
    // motor pool
    ['quonset', 32.3, -23.9, 180, { tint: '#d8dccb' }],
    ['mrap', 8.4, -28, 0],
    ['mrap', 13, -28.4, 3],
    ['truck', 18, -28.2, -2],
    ['apc_tan', 23.6, -28, 0],
    ['camonet2', 13.4, -11.9, 4],
    ['jeep', 13.4, -12, 92],
    ['toolcart', 26.6, -14.6, 40],
    ['toolchest', 28.4, -15.6, 180],
    ['tyres', 27, -22],
    ['tyres', 27.4, -21],
    ['generator', 29.4, -13.4, 90],
    ['iso_open', 34.6, -12, 0, { tint: '#a9b08e' }],
    ['iso', 22, -5.4, 0, { tint: '#9aa27f' }],
    ['iso', 28.6, -5.6, 2, { tint: '#b9a582' }],
    // staff
    ['ops_tent', 10, 15, 180, { tag: 'briefing' }],
    ['aid_tent', 20, 15, 180],
    ['sandwall', 5.4, 8.8, 0],
    ['sandwall', 14.8, 8.8, 0],
    ['mast', 26, 28, 0],
    ['dish', 34, 14, 200],
    ['generator', 15, 21.6, 0],
    ['cabin', 34.4, 24, 270, { tint: '#c3c7b1' }],
    ['iso', 32.4, 32, 90, { tint: '#9aa27f' }],
    ['howitzer', 0, 31, 180],
    ['howitzer', 7.4, 31.6, 184],
    ['sandwall', -0.4, 24.8, 0],
    ['sandwall', 7.4, 25.2, 0],
    ['stores', 3.8, 33.4, 90],
    ['stores', 11.6, 34, 100],
    ['ammobox', 11.8, 30, 20],
    // quarters
    ['gp_tent', -10, 15, 180],
    ['gp_tent', -19.6, 15, 180],
    ['gp_tent', -29.2, 15, 180],
    ['gp_tent', -13, 31, 0],
    ['gp_tent', -22.6, 31, 0],
    ['sandwall', -14.8, 9, 0],
    ['sandwall', -24.4, 9, 0],
    ['picnic', -30.6, 27.3, 0],
    ['picnic', -31, 31.4, 4],
    ['camonet2', -29.8, 29.9, 0],
    ['supply_point', -34.9, 23.4, 90, { tag: 'trader' }],
    ['crate', -37.4, 19.6, 10],
    ['crate2', -36.2, 19.2, 60],
    ['bins', -35.6, 34.6, 90],
    ['binbag', -36, 32.8, 40],
    ['lightpole', -5.4, -3.4, 60],
    ['lightpole', 5.6, 7.6, 200],
    ['lightpole', 26, 7.4, 230],
    ['lightpole', -25, -4, 40],
    ['lightpole', -33.6, 19.4, 60],
    ['target', -6, 37, 180],
    ['target', -3, 37, 180],
    ['notice', 7.3, -41.3, 180],
  ]);
  ground('path', 0, 2, { w: 78, d: 74, soft: 4, green: 0.5 });
  ground('grass', -33.6, -11, { w: 9, d: 15, soft: 3 });
}

// ---------------------------------------------------------------- Harrow Sidings
at('sidings');
{
  const Z = TUNNEL.z - oz; // the main line
  put('tunnel', TUNNEL.x - ox, Z, 90);
  for (let i = 0; i < 15; i++) put('track', -107 + i * 10, Z, 0);
  for (let i = 0; i < 6; i++) put('track', -17 + i * 10, Z + 5, 0);
  for (let i = 0; i < 5; i++) put('track', -1 + i * 10, Z + 10, 0);
  // turnouts
  for (const [x, z] of [
    [-34, Z + 1.3],
    [-26, Z + 3.8],
    [-18, Z + 6.3],
    [-10, Z + 8.8],
  ])
    put('track', x, z, -17.4, { s: [0.84, 1, 1] });
  all([
    ['buffer', 37.6, Z, 180],
    ['buffer', 37.6, Z + 5, 180],
    ['buffer', 42.6, Z + 10, 180],
    ['shunter', -6, Z, 270],
    ['flatcar', 5, Z, 90],
    ['boxcar', 16.7, Z, 90],
    ['boxcar', 28.4, Z, 90, { tint: '#c9d0c8' }],
    ['tanker', 2, Z + 5, 90],
    ['tanker', 13.7, Z + 5, 90],
    ['boxcar', 29, Z + 5, 90, { tint: '#d8c3b0' }],
    ['flatcar', 12, Z + 10, 90],
    ['boxcar', 23.7, Z + 10, 90],
    ['depot', -9, 1, 0, { tag: 'depot' }],
    ['platform', 8, Z - 4.1, 0],
    ['platform', 16, Z - 4.1, 0],
    ['platform', 24, Z - 4.1, 0],
    ['stores', 13, Z - 4, 10, { y: 1.3 }],
    ['handtruck', 20.6, Z - 4.4, 60, { y: 1.3 }],
    ['lightpole', 4.6, Z - 5.4, 20],
    ['lightpole', 27, Z - 5.4, -20],
    ['signal', -40, Z - 2.6, 270],
    ['signal', 32.6, Z - 2.4, 90],
    ['watertower', -32, 1, 0],
    ['cabin', -25, -7.4, 0],
    // containers waiting for a train that will not come
    ['iso', 17, -8, 90, { tint: '#8a5a48' }],
    ['iso', 20, -8, 90, { tint: '#6c7f86' }],
    ['iso', 23, -8.2, 90, { tint: '#8d8a6c' }],
    ['iso', 20, -8, 90, { y: 2.62, tint: '#9a6a52' }],
    ['iso_open', 28.7, -4.5, 0, { tint: '#6c7f86' }],
    ['iso', 32, -14, 4, { tint: '#8a5a48' }],
    ['iso', 32, -14, 6, { y: 2.62, tint: '#7a8a76' }],
    ['iso', 25, -15, 2, { tint: '#5f7079' }],
    ['crane', 11, -3, 60],
    ['truck_grey', 4, -8.4, 96],
    ['jeep_grey', -14, -9.4, 100],
    ['goods', -3, 7.6, 0],
    ['crate', -17.6, 7.4, 20],
    ['reel', -21, 3, 40],
    ['drum', -20.6, -2.6],
    ['drum2', -21, -3.4],
    ['nest', 6, -16, 190],
    ['nest', -28, -15, 200],
    ['sandwall', 13, -14.4, 10],
    ['carwreck', -3, -17, 60],
    ['barrier', 0, -13.6, 80],
    ['barrier', -0.7, -8.6, 96],
    ['floodlight', 14, 2, 210],
    ['floodlight', -30, 8, 120],
    ['generator', 15.6, 1.4, 0],
    ['mg', 6, -15.6, 190],
    ['telegraph', 36, -8, 0],
    ['telegraph', -44, -6, 0],
    ['crater', -12, 25.4, 0],
    ['tyres', 34, 6],
  ]);
  run('chainlink', [44, 28], [-20, 28], { gap: 9 });
  run('chainlink', [44, -18], [44, -8.6]);
  run('chainlink', [44, -2.6], [44, 28]);
  ground('path', 4, -4, { w: 78, d: 26, soft: 5 });
  ground('litter', -30, Z, { w: 150, d: 7, soft: 2 });
}

// ---------------------------------------------------------------- The Intake
at('intake');
all([
  ['intake', 0, 0, 260],
  ['nest', -9.6, -2, 262],
  ['sandwall', -8, 6, 300],
  ['radioset', 6.6, 5, 40],
  ['stores', 7, -5, 120],
  ['jerrycan', 5.6, -7.4, 10],
  ['floodlight', -5, 9, 300],
  ['generator', -6.6, -8, 40],
  ['boat', 17.6, 9.4, 60, { y: 0, tag: 'water' }],
  ['boat', 13.6, 15.8, 30, { y: 0, tag: 'water' }],
]);
ground('path', 0, 0, { r: 9, soft: 4 });

// ---------------------------------------------------------------- Carrow Dam
at('dam');
{
  const Y = 4.2,
    up = { y: Y, abs: true };
  put('dam', 0, 0, 0, { y: 0, abs: true, tag: 'dam' });
  all([
    ['barrier', -1.6, -26, 4, up],
    ['barrier', 1.4, -30, -5, up],
    ['barrier', 1.8, 27, 3, up],
    ['barrier', -1.2, 31, -6, up],
    ['jeep_grey', -1.8, -8, 4, up],
    ['truck_grey', 1.8, 9, 178, up],
    ['stores', 1.9, -19, 90, up],
    ['sandwall', -1.7, 18, 0, up],
    ['sandwall', 1.7, -22.4, 0, up],
    ['ammobox', -2.4, 14, 90, up],
  ]);
  all([
    ['pillbox', 8, 61, 40],
    ['pillbox', -13, -59.6, 210],
    ['cabin', 12, -63, 300],
    ['twall', -4, 53, 0],
    ['nest', 2, -56, 200],
    ['floodlight', -5, -52, 160],
    ['floodlight', 1.2, 43.8, 340],
    ['booth', -0.8, 57.4, 270],
    ['notice', 5, 58, 0],
    ['generator', 13, -59, 0],
    ['mrap_grey', -8, 66, 170],
  ]);
  ground('path', 0, 60, { r: 12, soft: 4 });
  ground('path', 0, -56, { r: 7, soft: 4 });
}

// ---------------------------------------------------------------- Station Nine
at('station');
{
  const gate = 61;
  ring('chainlink', 0, 0, 23, [gate], { open: 9 });
  const g = (gate * Math.PI) / 180;
  put('chaingate', Math.sin(g) * 23, Math.cos(g) * 23, gate);
  all([
    ['radome', 1, -7.6, 30, { tag: 'radome' }],
    ['quonset', -14.6, 5, 0, { snow: 0.3 }],
    ['dish', -2, 14.4, 140],
    ['dish', 15.4, -10, 80],
    ['iso', -13, -9.4, 60, { tint: '#7a8a8c' }],
    ['iso_open', 8, 16, 200, { tint: '#8d8a6c' }],
    ['generator', -8.6, 12, 0],
    ['generator', -8.8, 13.4, 0],
    ['gastank', -7.4, 11.4],
    ['gastank', -7, 11.8],
    ['nest', 14.6, 3, 70],
    ['sandwall', 9.6, 9, 60],
    ['jeep_grey', 11, 4.4, 50],
    ['stores', -5, 7.6, 40],
    ['floodlight', 17, 12, 230],
    ['floodlight', -18, -5, 100],
    ['radioset', 6.6, 6.4, 200],
    ['drum', -10.4, 12.6],
    ['drum2', -10.8, 11.8],
    ['notice', 25, 15.6, 61],
    ['barrier', 21.6, 9.6, 60],
  ]);
  ground('path', 2, 4, { r: 15, soft: 6 });
}

// ---------------------------------------------------------------- Kestrel Airfield
ox = 0;
oz = 0;
{
  const X = 27.5,
    Z = -346,
    A = -323;
  for (let i = 0; i < 9; i++) put(i === 0 ? 'runway_09' : i === 8 ? 'runway_27' : 'runway', X + i * 23, Z, i === 8 ? 180 : 0);
  for (let i = 0; i < 6; i++) put('apron', 48 + i * 24.4, A, 0);
  put('taxiway', 205, -325, 0);
  put('taxiway', 22, -325, 0);
  all([
    ['hangar', 58, -298.6, 180, { tag: 'hangar' }],
    ['hangar', 128, -298.6, 180, { tag: 'hangar2' }],
    ['atc', 154, -302, 180, { tag: 'tower' }],
    ['airlifter', 172, -321, 0, { y: 0.06, tag: 'airlifter' }],
    ['uav', 62, -322, 200, { y: 0.06 }],
    ['uav', 45, -324, 176, { y: 0.06 }],
    ['helipad', 24, -308],
    ['heli_parked', 24, -307, 160, { y: 0.06 }],
    // its walls stand where the ground has a grid line at every level of detail
    ['hq', STRIP.x, -368, 0, { tag: 'hq' }],
    ['fueltank', 176, -300, 0],
    ['fueltank', 186, -299.6, 90],
    ['quonset', 200, -303, 180],
    ['quonset', 210, -303, 180],
    ['quonset', 78, -304, 180, { tint: '#d9dcd6' }],
    ['sam', 232, -348, 300],
    ['sam', 4, -350, 40],
    ['dish', 219.4, -309.4, 200],
    ['windsock', 218, -331, 20],
    ['truck_grey', 100, -318, 80],
    ['mrap_grey', 109, -326, 250],
    ['mrap_grey', 116, -325, 252],
    ['apc', 84, -323, 160],
    ['jeep_grey', 141, -316, 200],
    ['jeep_grey', 138, -359.5, 90],
    ['stores', 73, -313, 10, { y: 0.06 }],
    ['stores', 113, -312.6, 90, { y: 0.06 }],
    ['stores', 161, -309, 40],
    ['goods', 144.6, -312, 180],
    ['iso', 222, -302, 90, { tint: '#6c7f86' }],
    ['iso', 225, -302, 90, { tint: '#8d8a6c' }],
    ['iso', 222, -302, 90, { y: 2.62, tint: '#8a5a48' }],
    ['iso_open', 90.6, -330.5, 4, { tint: '#6c7f86', y: 0.06 }],
    ['iso', 100, -304, 90, { tint: '#8a5a48' }],
    // before the command bunker
    ['twall', 104, -361.6, 0],
    ['twall', 108, -361.6, 0],
    ['twall', 132, -361.6, 0],
    ['twall', 136, -361.6, 0],
    ['nest', 113, -361.6, 0],
    ['nest', 127, -361.6, 0],
    ['mg', 113, -361, 0],
    ['mg', 127, -361, 0],
    ['floodlight', 111, -365, 20],
    ['floodlight', 129, -365, 340],
    ['mast', 158, -366, 60],
    ['pillbox', 84, -285, 30],
    ['pillbox', 12, -352, 300],
    ['pillbox', 236, -330, 80],
    ['nest', 98, -286, 0],
    ['booth', 97.4, -292, 270],
    ['boom', 92, -289.6, 0, { rake: true }],
    ['barrier', 90, -283, 6],
    ['barrier', 94.4, -279, -8],
    ['wire', 103, -285.6, 10],
    ['wire', 107, -286.4, 12],
    ['notice', 87.4, -282, 0],
    ['bladder', 217.2, -320.5, 90],
    ['tyres', 74, -309],
    ['toolcart', 53, -312, 30, { y: 0.06 }],
    ['generator', 148, -307, 0],
    ['drum', 191, -296],
    ['drum2', 191.6, -295.4],
    ['drum', 192, -296.4],
    ['lightpole', 88, -300, 90],
    ['lightpole', 96.6, -311, 200],
    ['lightpole', 146, -308.6, 180],
    ['lightpole', 194, -309, 180],
  ]);
  run('chainlink', [98, -289], [106, -285]);
  run('chainlink', [144, -294], [223, -294]);
  run('chainlink', [223, -294], [225, -336]);
  run('chainlink', [0, -300], [40, -293]);
  run('chainlink', [0, -300], [-6, -352]);
  ground('path', 120, -331, { w: 236, d: 70, soft: 7 });
  ground('path', 120, -363, { w: 46, d: 10, soft: 2 });
}

// ---------------------------------------------------------------- Weir Farm
at('farm');
all([
  ['farmhouse', -12, -18, 24],
  ['barn', 10, -26, 200],
  ['shed', -30, -24, 60],
  ['well', -2, -12],
  ['cottage2', 38, 0, 262, { tint: '#f7f1e4' }],
  ['cart', 2, -14, 40],
  ['haybale', 15.8, -15.1, 20],
  ['haybale', 18.2, -15.6, 25],
  ['haybale', 17, -13.6, 70],
  ['haybale', -9.4, -31, 80],
  ['haybale', 21, 1.5, 30],
  ['haybale', 27, 12.6, 110],
  ['haybale', 14.6, 21, 60],
  ['bale', 13.4, -17.8, 10],
  ['bale', 13.6, -17.2, 100, { y: 0.48 }],
  ['wheelbarrow', -6, -10.4, 200],
  ['jerrycan', -26.4, -19.4, 30],
  ['toolchest', -27, -18.4, 60],
  ['barrel', -17.4, -11.6],
  ['bins', -20, -13, 24],
  ['truck_grey', -14, -1.6, 96],
  ['nest', -30, 2.6, 250],
  ['sandwall', -20, -8.6, 20],
  ['carwreck', 14, -7.4, 60],
  ['crater', 26, -9.6],
  ['crater', -20, 24],
  ['crater', -31, 33],
  ['crater', 20, 28],
  ['silo', 22, -30],
  ['stores', 2.6, -20.5, 30],
  ['ruin2', 34, -22, 230],
  ['rubble2', 28.6, -18, 40],
  ['lamp', -4, -5.6],
  ['lamp', -36, 6.6],
  ['telegraph', -44, 7, 90],
  ['car', 6, -8.6, 100],
  ['ladder', 5.8, -20.9, 200],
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
run('fence', [-10, -35.5], [-4.4, -36.2]);
run('fence', [4.4, -37.2], [28, -40]);
run('fence', [-40, -14], [-34, -36]);
ground('path', 0, -11, { w: 46, d: 10, ry: -4, soft: 3 });
ground('wheat', -26, 25, { w: 36, d: 30, soft: 0.4 });
ground('wheat', 60, 12, { w: 24, d: 44, ry: 8, soft: 0.4 });
ground('soil', 24, 24, { w: 34, d: 28, soft: 0.8 });

// ---------------------------------------------------------------- St Brannoc’s
at('brannoc');
all([
  ['church', -3, -24, 0],
  ['colonial', 18, -11, 212, { tag: 'trader2' }],
  ['colonial', 29, 6, 262, { tint: '#efe6d2' }],
  ['ruin2', 17, 21, 188],
  ['colonial', -2, 24, 176],
  ['colonial', -20, 18, 146, { tint: '#e8d9c0' }],
  ['barn', -32, 0, 82],
  ['shed', 34, 26, 220],
  ['ruin1', 40, -14, 250],
  ['well', 2, 3],
  ['cart', -8, 7, 30],
  ['haybale', -24, 9, 70],
  ['bale', -24, 7, 0],
  ['lamp', -6, -4.6],
  ['lamp', 9, 6],
  ['lamp', -12, 13],
  ['lamp', 22, -1.6],
  ['stump', -28, 20, 0],
  ['logs', 38, 12, 60],
  ['notice', -9.4, -4.2, 20],
  ['barrel', 12.4, 17, 0],
  ['wheelbarrow', -21, 11, 300],
  ['apc', 6.4, -4.6, 60],
  ['nest', -14, -1, 262],
  ['nest', 12, 9, 60],
  ['sandwall', 8.4, 13, 100],
  ['sandwall', -5.4, 15.2, 10],
  ['carwreck', 25, 14, 120],
  ['stores', -4.4, -9, 4],
  ['camonet', -14.4, -9, 10],
  ['mortar', -13, -9, 160],
  ['stores', -16, -8.4, 70],
  ['crater', 9, 30],
  ['crater', -10, 34],
  ['crater', 27, 17],
  ['rubble', 23.6, 17, 40],
  ['wire', -20, 0, 80],
  ['wire', -21, 4, 86],
  ['barrier', 16, -1.4, 80],
  ['radioset', 1.4, -9.6, 10],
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

// ---------------------------------------------------------------- Harrow
at('harrow');
{
  const W: Record<string, number> = {
    baker1: 6.5,
    baker2: 6.5,
    baker3: 7.5,
    barber: 6.5,
    bookshop: 6.5,
    tailor: 6.5,
    pub: 8.1,
    ruin1: 8.8,
    ruin2: 10,
  };
  /** a terrace from `from` along the street, sides: n s e w */
  const terrace = (side: 'n' | 's' | 'e' | 'w', from: number, dir: 1 | -1, names: string[]) => {
    let a = from;
    for (const n of names) {
      const c = a + (dir * W[n]) / 2,
        F = n.startsWith('ruin') ? 13.4 : 14.3; // middle of a house from the middle of the street
      a += dir * W[n];
      if (side === 'n') put(n, c, -F, 0);
      else if (side === 's') put(n, c, F, 180);
      else if (side === 'w') put(n, -F, c, 90);
      else put(n, F, c, 270);
    }
  };
  terrace('n', -9, -1, ['pub', 'bookshop', 'ruin1', 'baker3', 'baker2', 'tailor']);
  terrace('n', 9, 1, ['barber', 'baker1', 'ruin2', 'baker3', 'baker2']);
  terrace('s', -9, -1, ['tailor', 'baker3', 'ruin1', 'bookshop']);
  terrace('w', -26, -1, ['ruin2', 'baker2', 'pub']);
  terrace('e', -26, -1, ['baker2', 'ruin1', 'baker3']);
  terrace('w', 26, 1, ['ruin1', 'baker3', 'barber', 'baker2']);
  terrace('s', 32, 1, ['bookshop', 'ruin2', 'baker2']);
  terrace('e', 36, 1, ['pub', 'baker2']);
  // the square with the clock, and what the shelling left of the rest
  all([
    ['clocktower', 19.5, 19, 225, { tag: 'clock' }],
    ['fountain', 0, 0],
    ['cabinet', 45.6, -7.6, 0],
    ['cabinet', -8.85, 47, 90],
    ['postbox', 9.4, -7.2, 0],
    ['bins', -17.4, 7.6, 180],
    ['bins', 40, 7.6, 180],
    ['binbag', -18.8, 7.5, 40],
    ['binbag', 41.2, 7.4, 120],
    ['terrace_set', -11.4, -7.1, 20, { tilt: 78, tiltDir: 40, y: 0.3 }],
    ['car', 24.6, -3.9, 90],
    ['carwreck', -25, 3.6, 262],
    ['carwreck', -40.6, -2.6, 70],
    ['car', 3.8, 43, 180],
    ['carwreck', -3.4, -40, 20],
    ['carwreck', 38, 3.2, 284],
    ['goods', -7.4, 24, 90],
    ['crate', 9.4, -24.6, 10],
    ['crate', 9.2, -23.2, 60],
    ['barrel', -9.4, -24],
    ['notice', -7.2, -7.4, 45],
    ['shed', 34, -34, 270],
    ['vault', -40, -36, 90, { tag: 'shelter' }],
    ['cottage2', 48, 34, 250],
    // the old front line runs across the square
    ['tankwreck', 5, -14.4, 28],
    ['apc', -30, -2.4, 96],
    ['twall', -13.4, 3.2, 90],
    ['twall', -13.4, -3.2, 90],
    ['nest', 14, 1.4, 262],
    ['nest', -2.4, 14.6, 176],
    ['sandwall', 3.4, 12.4, 6],
    ['sandwall', -10.4, 7.1, 45],
    ['sandwall', 10.3, 10.4, 135],
    ['hesco', 0, 33, 2],
    ['hesco', 33.6, 0.6, 90],
    ['hesco', 1, -33.4, -4],
    ['wire', -4.4, 32, 0],
    ['wire', 4.6, 34, 4],
    ['wire', 34.8, 4, 88],
    ['wire', -4, -34, 0],
    ['barrier', 3.4, -29.4, 20],
    ['barrier', -2.2, 27, 160],
    ['barrier', 28, -2.4, 70],
    ['mg', 14, 0.8, 262],
    ['stores', 11.6, 25, 80],
    ['stores', -11, -11.4, 40],
    ['ammobox', -5.5, 15.5, 30],
    ['truck_grey', 24.2, 13.2, 92],
    ['radioset', 13.6, 12, 220],
    ['rubble', -9.6, 31.6, 20],
    ['rubble', 9.8, -40, 80],
    ['rubble', -29.4, 9.4, 140],
    ['rubble2', 40.4, 9.8, 10],
    ['rubble2', -8.6, -30, 50],
    ['rubble2', 16, 28.4, 90],
    ['rubble2', -46, 8.8, 60],
    ['crater', 4.4, 5.4],
    ['crater', -20.6, -1],
    ['crater', 20, 2.2],
    ['crater', 1.6, -22, 70],
    ['crater', -1.2, 40, 30],
    ['crater', 46, -1, 100],
    ['crater', 27, 26, 60],
    ['floodlight', 9.6, 13.4, 200],
    ['generator', 9.8, 16, 90],
    ['drum', 8.6, 17.2],
    ['drum', 9, 18.1],
    ['tyres', 30.4, -6.4],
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

// ---------------------------------------------------------------- Carrow Abbey
at('abbey');
all([
  ['abbey', -6, -6, 52, { tag: 'abbey' }],
  ['vault', 8, -26, 230],
  ['cottage2', 24, 20, 230, { tint: '#d9d5cc' }],
  ['statue_angel', 29.6, -15.2, 220],
  ['statue_angel', -20, 18, 100, { tilt: 7, tiltDir: 30 }],
  ['pier', 13.4, 16.4, 52],
  ['pier', 17.4, 11.3, 52],
  ['lamp', 11, 19, 0],
  ['lamp', 20, 8, 0],
  ['notice', 21.4, 10.6, 80],
  ['well', 4, 28],
  ['cart', 30, 8, 140],
  // mortar pits in the old cloister garden
  ['mortar', -24, -14, 120],
  ['mortar', -27, -9, 110],
  ['sandwall', -22, -17.4, 30],
  ['sandwall', -29.6, -6, 100],
  ['stores', -21.4, -5.2, 70],
  ['stores', -25.6, -4.4, 20],
  ['camonet', -28.5, -9.7, 24],
  ['gp_tent', -13.9, 24.5, 140],
  ['nest', 24.2, 12, 70],
  ['nest', 12, 29.6, 20],
  ['sandwall', 18.6, 18.4, 52],
  ['jeep_grey', 28.6, 14, 100],
  ['truck_grey', 6, 34, 60],
  ['wire', 29.9, 19.2, 60],
  ['wire', 27.8, 23.4, 56],
  ['floodlight', 15, 23, 40],
  ['generator', 13.4, 24.6, 0],
  ['radioset', -4, 21, 20],
  ['crater', 18, -4],
  ['crater', -14, 30.6],
  ['rubble', -16.6, -13.6, 30],
  ['rubble2', 6.4, 9.6, 80],
]);
for (let i = 0; i < 24; i++) {
  const c = i % 6,
    r = Math.floor(i / 6);
  put(
    `grave${1 + ((i * 2) % 5)}`,
    22.4 + c * 2.35 + ((i * 7) % 3) * 0.4 - r * 0.7,
    -30.6 + r * 4.2 + ((i * 5) % 3) * 0.4,
    20 + ((i * 47) % 21) - 10,
    { tilt: (i * 5) % 11, tiltDir: i * 67 },
  );
}
loop(
  'ironfence',
  [
    [20.4, -33.4],
    [36.2, -32.2],
    [33.2, -12.4],
    [17.4, -14.8],
  ],
  { 2: 2 },
);
run('drystone', [-30, 24], [-8, 34], { gap: 2 });
ground('path', 10, 10, { w: 7, d: 26, ry: 52, soft: 2 });

// ---------------------------------------------------------------- Dunmore Quarry
at('quarry');
all([
  // the ammunition dump on the quarry floor
  ['quonset', -15, -13, 0],
  ['quonset', 8, 12, 270],
  ['iso', 5, -15, 90, { tint: '#6c7f86' }],
  ['iso', 8, -15.2, 90, { tint: '#8a5a48' }],
  ['iso_open', 13.4, -14, 270, { tint: '#8d8a6c' }],
  ['iso', 5, -15, 90, { y: 2.62, tint: '#8d8a6c' }],
  ['stores', 1.4, -8, 10],
  ['stores', 4.4, -8.4, 4],
  ['stores', 7.6, -8, 88],
  ['stores', -10, -5.4, 30],
  ['ammobox', -8, -4.6, 60],
  ['camonet2', 6, -7.8, 0],
  ['howitzer_grey', -13, 9, 262],
  ['howitzer_grey', -13.6, 16, 258],
  ['sandwall', -19.4, 9, 90],
  ['sandwall', -19.8, 16, 88],
  ['stores', -8.4, 12.4, 80],
  ['truck_grey', 13.6, 0.8, 200],
  ['truck_grey', 18, 2, 196],
  ['jeep_grey', 5, -0.6, 150],
  ['crane', 20, -8, 260],
  ['cabin', 10, 18.6, 190],
  ['shed', 21, 12, 262],
  ['watchtower', -23.2, -7.5, 90],
  ['pillbox', -25, 2, 262],
  ['nest', -21, 24, 300],
  ['nest', 6, -24, 180],
  ['booth', -17, 27, 200],
  ['generator', 14.6, 16, 90],
  ['floodlight', -2, 14, 180],
  ['floodlight', 12, -7, 220],
  ['floodlight', -19, -3.4, 60],
  ['toolchest', 17.4, 9, 260],
  ['drum', 14.4, 9.4],
  ['drum2', 15, 10],
  ['drum', 14, 10.4],
  ['jerrycan', 15.4, 8.8, 0],
  ['gastank', 16.4, 13.8, 0],
  ['reel', 22, -2, 20],
  ['notice', -24, 8, 262],
  ['telegraph', -30, 0, 60],
  ['tyres', 20, 6, 0],
  ['barrier', 0, -27, 90],
  ['barrier', -26, 9, 100],
]);
ground('path', 0, 2, { r: 27, soft: 8 });

// ---------------------------------------------------------------- Blackwater Moss
at('moss');
all([
  ['heliwreck', 15, -7, 238, { tag: 'wreck' }],
  ['cottage2', -10, -24, 160, { tilt: 3, tiltDir: 80, tint: '#a9a795' }],
  ['crater', 21, -13, 40],
  ['crater', 9, -13, 10],
  ['stores', 20, -2, 40],
  ['crate', 11, -14.6, 60],
  ['crate2', 24, -8, 20],
  ['tent', 37, -7, 262],
  ['tent', 35, 1.4, 285],
  ['campfire', 30.6, -3.6],
  ['floodlight', 23.4, 1.6, 235],
  ['floodlight', 5.6, -12, 70],
  ['generator', 24, 3.6, 30],
  ['nest', 31, 9.4, 60],
  ['sandwall', 9.4, 1.4, 160],
  ['jeep_grey', 40, 7.4, 214],
  ['radioset', 27.6, -0.4, 160],
  ['notice', 17.4, 0.4, 90],
  ['boat', -28, -4.4, 70, { y: 0, tag: 'water' }],
  ['boat', 12.6, 10.6, 200, { y: 0, tag: 'water' }],
  ['cart', 27, -14, 20, { tilt: 8, tiltDir: 200, y: -0.25 }],
  ['shed', -26, -14, 60, { tilt: 4, tiltDir: 260 }],
  ['fence', 24, -18, 40, { tilt: 7, tiltDir: 60 }],
]);
// planks over the water to the shed, and a jetty
put('boardwalk', -23.4, -3.6, 8, { y: 0.62, tag: 'flat' });
put('boardwalk', 16.4, 6.6, 10, { y: 0.62, tag: 'flat' });

// ---------------------------------------------------------------- Pine End
at('sawmill');
all([
  ['sawmill', -2, -8, 14, { tag: 'mill' }],
  ['logs', 11, -7, 100],
  ['logs', 13.4, -2, 96],
  ['logs', 11.6, -12.1, 84],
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
  ['truck_grey', 6, 4.6, 60],
  ['nest', -17.6, 5, 262],
  ['nest', 8, 17.4, 20],
  ['sandwall', 3, -1.4, 14],
  ['mg', -17, 5, 262],
  ['stores', 1.6, 2.8, 30],
  ['radioset', 16.6, 7.6, 280],
  ['ladder', 5.4, -11, 104],
  ['toolchest', 6.6, -9, 104],
  ['barrel', 11.4, 5.6],
  ['jerrycan', 10.9, 1.9, 0],
  ['drum', 7.6, -13],
  ['lamp', 0, 2.4],
  ['notice', 4, 9.4, 150],
  ['reel', -9, 0, 40],
]);
ground('path', 0, 0, { r: 17, soft: 6 });
ground('litter', 0, 0, { r: 9, soft: 5 });

// ---------------------------------------------------------------- Fort Gair
at('gair');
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
    // the garrison
    ['quonset', -18, 11, 90],
    ['quonset', -18, 2, 90],
    ['gp_tent', 19, 12, 270],
    ['iso', 21, -3, 90, { tint: '#6c7f86' }],
    ['iso', 21, -10, 88, { tint: '#8d8a6c' }],
    ['iso_open', -22, -10, 90, { tint: '#8a5a48' }],
    ['shed', 21, -20, 300],
    ['dish', -20, -20.6, 60],
    ['apc', 9.6, 20, 200],
    ['truck_grey', -9, 19, 176],
    ['jeep_grey', 14.6, 2, 210],
    ['floodlight', -7, 23.6, 20],
    ['floodlight', 7, 23.6, -20],
    ['floodlight', 22, 4, 250],
    ['floodlight', -12, -10, 60],
    ['generator', -13, 23.4, 0],
    ['generator', 12.6, -20, 0],
    ['nest', 0, 12.6, 0],
    ['mg', 0, 13.2, 0],
    ['sandwall', -7.6, 1.6, 0],
    ['sandwall', 8.6, 1.6, 0],
    ['sandwall', -8.4, -4, 90],
    ['nest', -6, 40, 340],
    ['nest', 8, 38.6, 20],
    ['booth', 10, 35.6, 270],
    ['boom', 0, 43, 0, { rake: true }],
    ['barrier', -2.6, 48, 0],
    ['barrier', 3, 51, 10],
    ['barrier', -2, 54, -8],
    ['ammobox', 10, 12, 20],
    ['ammobox', 10.6, 13.4, 60],
    ['stores', -13.6, -5.6, 90],
    ['stores', 14, -14.6, 0],
    ['drum', 24.6, 18],
    ['drum2', 24.4, 19],
    ['drum', 25.2, 19.6],
    ['well', 11, -5],
    ['lamp', -6, 6],
    ['lamp', 7, 6],
    ['notice', 4.4, 39.4, 0],
    ['jerrycan', -8, 22.6, 20],
    ['tyres', 25, 21.4],
    ['radioset', 10, -7.4, 90],
  ]);
  ground('cobble', 0, 14, { w: 9, d: 34, soft: 1.5 });
  ground('path', 0, 0, { w: 52, d: 52, soft: 2 });
}

// ---------------------------------------------------------------- Ardlair House
at('ardlair');
put('manor', 0, -20, 0, { tag: 'manor' });
all([
  ['fountain', 0, 8],
  ['barn', 35, -22, 280, { tint: '#e9e2d2' }],
  ['cottage2', 33, 28, 250],
  ['shed', -36, -26, 80],
  ['pier', -4.6, 38],
  ['pier', 4.6, 38],
  ['mrap_grey', 11, 3, 290],
  ['jeep_grey', 15.4, 8, 300],
  ['jeep_grey', 16.4, 12, 290],
  ['car', 20, -4, 60],
  ['truck_grey', 28, -8, 200],
  ['ops_tent', -20, 8, 90],
  ['dish', -28, -6, 40],
  ['iso', 24, 20, 20, { tint: '#6c7f86' }],
  ['iso_open', 25.6, 14.4, 200, { tint: '#8d8a6c' }],
  ['floodlight', -19, -5, 30],
  ['floodlight', 19, -9, -30],
  ['floodlight', -9, 30, 160],
  ['generator', -21.6, -6.6, 0],
  ['generator', -22.6, -7.6, 0],
  ['notice', 6.6, 40.6, 0],
  ['nest', -9, 40.6, 350],
  ['nest', 10, 40.6, 14],
  ['nest', -5.6, -4.6, 340],
  ['nest', 6.2, -4.9, 20],
  ['booth', 10, 33.5, 270],
  ['boom', 0, 42.4, 0],
  ['barrier', -3, 46, 20],
  ['barrier', 2.6, 49.4, -8],
  ['sandwall', -13, 14, 60],
  ['stores', -14.6, 1.6, 80],
  ['stores', 23, -13, 10],
  ['radioset', -13.4, 11, 260],
  ['camonet', 16, 10, 24],
  ['watering', -25, 13, 90],
  ['crater', 12.4, 23],
]);
for (const s of [-1, 1]) {
  for (const z of [32, 22]) put('lamp', s * 5, z);
  for (const x of [8, 17]) put('lamp', s * x, -3);
  // clipped hedges along the drive
  for (let i = 0; i < 5; i++) put('hedge', s * 7.4, 18 + i * 4.05, 90);
}
run('ironfence', [-42, 38], [-6, 38]);
run('ironfence', [6, 38], [42, 38]);
ground('path', 0, 8, { r: 13, soft: 0.8 });
ground('path', 0, 26, { w: 7, d: 30, soft: 0.8 });
ground('path', 0, -3.4, { w: 46, d: 6.4, soft: 0.8 });

// ---------------------------------------------------------------- Harrow Falls
at('falls');
all([
  ['lodge', 7, 7, 300, { tag: 'lodge' }],
  ['firepit', -3, 1.6],
  ['stump', -5, 0],
  ['nest', -8.4, 4, 300],
  ['sandwall', -8.4, 10.4, 330],
  ['tent', -4, 8, 160],
  ['stores', -1.3, 9.4, 40],
  ['radioset', 2, -1.6, 220],
  ['jeep_grey', -5, -6, 40],
  ['logs', 13, -12, 40],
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

// ---------------------------------------------------------------- checkpoints, relays, bridges, things along the way
ox = 0;
oz = 0;
for (const c of CAMPS) {
  const r = mulberry(c.x * 31 + c.z * 7 + 99),
    a0 = r() * 360,
    round = (p: string, a: number, d: number, ry = a + 180, o: Partial<Placed> = {}) => {
      const q = ((a0 + a) * Math.PI) / 180;
      put(p, c.x + Math.sin(q) * d, c.z + Math.cos(q) * d, a0 + ry, o);
    };
  // earth walls on three sides, the way in at 205 degrees
  for (const a of c.tier > 2 ? [-28, 4, 36, 68, 100, 262, 294] : [-28, 4, 36, 100, 294]) round(c.tier > 2 ? 'hesco2' : 'hesco', a, 11.4, a);
  round('gp_tent', 12, 4.6, 102);
  // a jeep under a net, or a truck
  if (c.tier % 2) {
    round('camonet2', 256, 6.9, 272);
    round('jeep_grey', 253, 7.7, 152);
  } else round('truck_grey', 261, 7.4, 172);
  round('nest', 186, 10.4, 186);
  round('nest', 226, 11, 226);
  if (c.tier > 1) round('mg', 186, 11, 186);
  if (c.tier > 2) round('mortar', 118, 7.4, 118);
  round('watchtower', 140, 9, 300);
  round('radioset', 326, 8.6, 150);
  round('stores', 56, 9.1, 130);
  round('ammobox', 95, 5.6, 20, { lie: true });
  round('campfire', 144, 3.1, 0);
  round('floodlight', 312, 8.6, 132);
  round('generator', 320, 9.6, 212);
  round('drum', 74, 8.8, 0);
  round('drum2', 80, 8.5, 0);
  round('barrier', 206, 13.6, 206);
  round('wire', 170, 13.2, 170);
  round('wire', 242, 13.4, 242);
  ground('path', c.x, c.z, { r: 10, soft: 5 });
}
for (const r of RELAYS) {
  put('relay', r.x, r.z, r.ry, { tag: 'relay' });
  put('sandwall', r.x + 2.6, r.z + 2.4, 24);
  put('ammobox', r.x - 1.6, r.z + 1.8, 60);
}
for (const b of BRIDGES) if (!b.half) put('bridge', b.x, b.z, b.ry, { y: b.y, tag: 'bridge' });
all([
  ['footbridge', -234.6, -223.6, 128, { y: 0.3 }],
  ['cart', 226, 262, 80],
  ['haybale', 288, 206, 30],
  ['haybale', 294, 196, 80],
  ['haybale', 330, 246, 10],
  ['shed', 316, 268, 250],
  ['cottage', -108, 168, 200],
  ['ruin1', 96, 60, 300],
  ['cottage', -60, 196, 160],
  ['cottage2', 146, 244, 170],
  ['ruin2', -268, 28, 60],
  ['shed', -60, -88, 40],
  ['cottage2', 44, -152, 250],
  ['tent', -86, 246, 80],
  ['campfire', -88, 243],
  ['lodge', -256, -160, 120],
  ['logs', -262, -166, 30],
  ['stump', -249.4, -163.6],
  ['pillbox', -330, 304, 70],
  ['pillbox', 143, 48, 230],
  ['pillbox', -36, -127, 340],
  ['well', -128, -40],
  ['cart', 202, -96, 20],
  // what the last convoy left behind
  ['truck_tan', 24, 172, 214, { tint: '#8d8378' }],
  ['mrap', 14, 142, 196, { tint: '#6d675f' }],
  ['crater', 15, 162],
  ['crater', 6, 128, 60],
  ['tankwreck', -30, 6, 250],
  ['carwreck', 58, 8, 120],
  ['carwreck', -104, -10, 70],
  ['tankwreck', 58, -26, 90],
  ['crater', 74, -28],
  ['crater', -72, 8, 20],
  ['carwreck', 152, 262, 100],
  ['carwreck', -198, 222, 30],
  ['tankwreck', 224, -112, 120],
  ['crater', 212, -84, 40],
  ['carwreck', 10, -204, 14],
  ['crater', 20, -171, 0],
  ['jeep_grey', 262, 196, 200],
  ['barrier', 6, 92, 0],
  ['barrier', 10.6, 96, 10],
  ['nest', 13, 100, 10],
  ['sandwall', 1, 98, 0],
]);
run('drystone', [168, 250], [196, 242]);
run('drystone', [104, 262], [128, 268]);
run('drystone', [18, 96], [20, 132]);
run('drystone', [-6, 74], [-4, 104]);
run('fence', [-44, 207], [-72, 199]);
run('fence', [64, 20], [96, 34]);
run('drystone', [-74, -14], [-108, -26]);
run('drystone', [30, -66], [36, -100]);
// a telegraph line from town to the quarry and to the farm
for (const [x, z] of [
  [76, -36],
  [112, -50],
  [150, -68],
  [190, -86],
  [226, -106],
  [266, 130],
  [263, 172],
  [259, 214],
  [98, 263],
  [128, 264],
  [160, 264],
  [200, 256],
])
  put('telegraph', x, z, (x * 7 + z * 3) % 20);

// This list knows no heights. Measured against the finished ground, these stood badly: nobody runs a fence up a rock face, so
// those pieces are left out, and what hung in the air on one side is set down by so many metres.
const CLIFF: [string, number, number][] = [
  ['chainlink', -304.8, -299.2],
  ['chainlink', -301.7, -301.7],
  ['chainlink', -295.8, -312],
  ['chainlink', -295.1, -316],
  ['fence', -245, -264.3],
  ['fence', -241.4, -262.4],
  ['fence', -238.4, -259.7],
  ['wire', -292.9, -198.6],
];
const LOWER: [string, number, number, number][] = [
  ['relay', 146, -222, 0.25],
  ['sandwall', -308.4, -309, 0.25],
  ['wire', -300.5, -212.2, 0.25],
  ['gp_tent', 244.6, -226.2, -0.04],
  ['chainlink', 169.7, -294, 0.25],
  ['chainlink', 173.6, -294, 0.25],
  ['chainlink', 177.6, -294, 0.2],
  ['chainlink', 221, -294, 0.2],
  ['chainlink', 217.1, -294, 0.2],
  ['wire', -128.3, -100.5, 0.2],
  ['heliwreck', -125, -193, 0.15],
  ['hesco2', 10, 288, 0.15],
  ['telegraph', 150, -68, 0.2],
];
const the = (p: string, x: number, z: number) => {
  const i = out.findIndex((o) => o.p === p && Math.hypot(o.x - x, o.z - z) < 0.5);
  if (i < 0) throw new Error(`no ${p} at ${x}, ${z}`);
  return i;
};
for (const [p, x, z, d] of LOWER) out[the(p, x, z)].y = (out[the(p, x, z)].y ?? 0) - d;
for (const [p, x, z] of CLIFF) out.splice(the(p, x, z), 1);

export const LAYOUT: Placed[] = out;
export const GROUND: Patch[] = patches;
/** A point on or beside something that stands in the valley: what it is, roughly where, then metres to its left and in front of it. */
export function by(p: string, x: number, z: number, side = 0, front = 0): [number, number] {
  let q: Placed | null = null,
    d = 12;
  for (const o of out) {
    const e = o.p === p ? Math.hypot(o.x - x, o.z - z) : 99;
    if (e < d) {
      d = e;
      q = o;
    }
  }
  if (!q) throw new Error(`no ${p} near ${x}, ${z}`);
  const a = (q.ry * Math.PI) / 180;
  return [q.x + Math.cos(a) * side + Math.sin(a) * front, q.z - Math.sin(a) * side + Math.cos(a) * front];
}

export interface Spot {
  x: number;
  z: number;
  y: number;
  ry: number;
  /** y is a height over the loch, as for its owner */ abs?: boolean;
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
        y: (b.y ?? 0) + y * s[1],
        ry: b.ry + yaw,
        ...(b.abs || b.tag === 'bridge' || b.tag === 'flat' ? { abs: true } : null),
        owner: i,
      });
    }
  });
  return list;
}
