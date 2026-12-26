import { BRIDGE, CAMPS, POI, SHRINES, mulberry, rawHeight } from './world.ts';

/** One placed prefab. y is an offset from the ground, tilt leans it (degrees), snow whitens upward faces. */
export interface Placed {
  p: string;
  x: number;
  z: number;
  ry: number;
  s?: number | [number, number, number];
  y?: number;
  tilt?: number;
  tiltDir?: number;
  snow?: number;
  tint?: string;
  tag?: string;
}

const out: Placed[] = [];
let ox = 0,
  oz = 0;
const at = (id: string) => {
  ox = POI[id].x;
  oz = POI[id].z;
};
const put = (p: string, x: number, z: number, ry = 0, o: Partial<Placed> = {}) => {
  out.push({ p, x: ox + x, z: oz + z, ry, ...o });
};
const NIGHT = '#6f6a86';

// ---------------------------------------------------------------- Pawn's Landing: the starting position, built as a village
at('landing');
for (let i = 0; i < 8; i++) {
  const x = (i - 3.5) * 9.6 + (i < 4 ? -1.2 : 1.2);
  put('cottage', x, -15, 180, { tint: ['#ffffff', '#fff1e0', '#f2f4ff'][i % 3] });
  if (i !== 3) put('fence', x + 4.8, -17.5, 0, { s: [0.62, 1, 1] });
}
(['towerhouse', 'house2', 'townhouse', 'inn', 'shop', 'townhouse', 'house2', 'towerhouse'] as const).forEach((p, i) =>
  put(p, [-39.5, -29.5, -18.5, -7, 5.5, 17, 28.5, 38.5][i], p === 'inn' ? 20 : 18, 180, { tag: p === 'shop' ? 'pawnshop' : undefined }),
);
put('fountain', -9, 1.5);
put('pedestal', 9.5, 1.5);
put('statue_pawn', 9.5, 1.5, 180, { s: 6.4, y: 1.18, tint: '#ffd98a' });
for (const x of [-30, -18, 0, 20, 32]) {
  put('lamp', x, -7.5);
  put('lamp', x + 4, 8.6);
}
put('stall', -22, 2.6, 180);
put('stall', -26, 2.8, 170);
put('cart', 24, 3.4, 200);
put('applecrate', -23.5, 4.3, 20);
put('carrotcrate', -20.4, 4.4, -15);
put('sack', -28, 4.4, 40);
put('barrel', 12.4, 11.6);
put('barrel', 13.4, 12.2);
put('crate', -1.5, 12, 12);
put('bench', -9, -3.6);
put('bench', -14.2, 1.5, 90);
put('well', 34, 2);
for (let i = 0; i < 4; i++) put('dummy', 44 + (i % 2) * 3.2, -9 + i * 4.4, -90);
put('weaponstand', 41, 6.5, 30);
put('haybale', 48.5, 9.4, 20);
put('haybale', 47, 11.2, 80);
put('signpost', 3.2, -23.5, 10);
put('banner_w', -4, -9.5, 180);
put('banner_w', 4, -9.5, 180);
put('wagon', -36, 3, 75);

// ---------------------------------------------------------------- Sicilian Shore
at('shore');
/** first z (southward) where the ground drops under water */
export const shoreZ = (x: number, z0 = 330) => {
  for (let z = z0; z < 420; z += 1) if (rawHeight(x, z) < -0.25) return z;
  return 400;
};
put('lighthouse', -28, 14, 160);
put('cottage', -4, -14, 180);
put('cottage', 12, -10, 200, { tint: '#eaf4ff' });
put('house2', 24, 6, 250);
put('shop', -14, 6, 90, { s: 0.9 });
put('cottage', 14, 14, 330);
for (const x of [-6, 8, 26]) {
  const z = shoreZ(ox + x) - oz;
  put('dock', x, z + 3.2, 0, { y: 0, tag: 'water' });
  put('boat', x + 3.6, z + 4.5, 12 + x, { y: 0, tag: 'water' });
  put('barrel', x - 1.9, z - 4.6);
  put('crate', x + 2.3, z - 4.8, 25);
}
put('campfire', 2, 3);
put('bench', 2, 5.4);
put('bench', -0.6, 3, 90);
put('stall', 4, -4, 20);
put('lamp', -8, -4);
put('lamp', 17, 1);
put('signpost', 1, -20, 60);
put('sack', 6, -2.6);
put('applecrate', 6.2, -4.2, 40);
put('wagon', 19, -16, 120);

// ---------------------------------------------------------------- Fianchetto Fields
at('fields');
put('barn', -14, -20, 90);
put('windmill', 30, -26, 200);
put('windmill_blades', 30, -26, 200, { tag: 'blades' });
put('cottage', 4, -30, 150);
put('house2', -34, -6, 100);
put('cottage', 38, 4, 270);
put('wagon', -4, -10, 30);
put('well', -22, -4);
put('towerhouse', 40, 30, 200);
for (let i = 0; i < 9; i++) put('haybale', -18 + (i % 3) * 2.2 + ((i * 7) % 3) * 0.3, -33 + Math.floor(i / 3) * 2.4, i * 37);
for (const [x, z, r] of [
  [-6, 14, 0],
  [18, 2, 90],
  [6, 26, 0],
  [30, 14, 90],
])
  put('dummy', x, z, r, { s: 1.25 });
for (let i = 0; i < 9; i++) {
  put('fence', -31 + i * 4, 37.5);
  if (i !== 4) put('fence', -31 + i * 4, -0.6);
}
for (let i = 0; i < 9; i++) {
  put('fence', -33, 1.5 + i * 4, 90);
  put('fence', 43 - 38 + 33, 7.5 + i * 3.4 + 0, 90, { s: [0.85, 1, 1] });
}
put('carrotcrate', -3, -13.5, 10);
put('applecrate', -1.6, -13.8, 50);
put('sack', -8, -9, 10);
put('signpost', -40, 6, 80);
put('lamp', -28, -12);
put('lamp', 0, -16);
put('stall', 8, -14, 180);

// ---------------------------------------------------------------- Knight's Hollow
at('hollow');
put('barn', -18, 2, 90);
put('barn', 4, -20, 0);
put('house2', -20, 22, 130);
put('cottage', 24, -18, 230);
put('pedestal', 0, 2, 0, { s: 1.3 });
put('statue_knight', 0, 2, 135, { s: 9, y: 1.5 });
for (let i = 0; i < 20; i++) {
  const a = (i / 20) * Math.PI * 2;
  if (i === 4 || i === 14) continue;
  put('fence', 16 + Math.sin(a) * 13, 17 + Math.cos(a) * 13, (a * 180) / Math.PI);
}
for (const [x, z, r] of [
  [-7, -7, 20],
  [-8.8, -7.6, 60],
  [12, -8, 0],
  [-10, 11, 90],
])
  put('haybale', x, z, r);
put('weaponstand', 7, 6, 150);
put('banner_w', 5, 11, 225);
put('banner_w', 27, 6, 225);
put('lamp', -8, 4);
put('lamp', 9, -8);
put('wagon', 26, -4, 40);
put('signpost', 14, 0, 45);
put('barrel', -9, -14);
put('crate', -10.4, -13, 20);

// ---------------------------------------------------------------- Tilted Rooks
at('tilted');
put('rooktower', -31, -29, 40, { tilt: 6.5, tiltDir: 60 });
put('rooktower', 33, 31, 215, { tilt: 7, tiltDir: 235 });
put('fountain', 0, 0);
for (const [p, x, z, r] of [
  ['inn', 14.5, -17, 0],
  ['townhouse', 27, -13, 0],
  ['house2', 39, -14, 0],
  ['house2', 15, -36, 270],
  ['townhouse', 28, -33, 180],
  ['towerhouse', 42, -32, 0],
  ['cottage', 30, -47, 0],
  ['shop', -14.5, -15, 0],
  ['townhouse', -13, -30, 90],
  ['house2', -14, -44, 90],
  ['house2', -45, -12, 0],
  ['cottage', -50, -26, 90],
  ['house2', -14, 16, 180],
  ['inn', -27, 18.5, 180],
  ['townhouse', -40, 16, 180],
  ['townhouse', -13, 32, 90],
  ['house2', -28, 38, 0],
  ['towerhouse', -44, 34, 90],
  ['cottage', -14, 46, 90],
  ['townhouse', 13.5, 14, 180],
  ['house2', 14, 29, 270],
  ['townhouse', 47, 14, 180],
  ['cottage', 14, 43, 270],
  ['house2', 50, 27, 270],
] as [string, number, number, number][])
  put(p, x, z, r);
for (const [x, z] of [
  [6, 11],
  [-6, 11],
  [6, -11],
  [-6, -11],
  [5, 24],
  [-5, 24],
  [5, -26],
  [-5, -26],
  [5, 40],
  [-5, -40],
  [23, 5],
  [23, -5],
  [-23, 5],
  [-23, -5],
  [39, 5],
  [-39, -5],
])
  put('lamp', x, z);
for (const [x, z, r] of [
  [8.5, 6.4, 215],
  [-8.5, 6.6, 145],
  [8.6, -6.5, 325],
])
  put('stall', x, z, r);
put('cart', -9, -7, 40);
put('bench', 0, 6.4);
put('bench', 0, -6.4);
put('signpost', 6.4, 0, 0);
put('banner_w', 9, 0, 90);
put('banner_w', -9, 0, 270);
for (const [p, x, z, r] of [
  ['barrel', 21, -10, 0],
  ['barrel', 20.2, -10.8, 0],
  ['crate', -20, 11, 20],
  ['crate', -21.2, 11.6, 60],
  ['sack', 9.6, 24, 0],
  ['applecrate', 10.4, 5, 30],
  ['carrotcrate', -10.6, 5, 0],
  ['crate', 9, -24, 40],
  ['barrel', -9, 38, 0],
  ['wagon', 32, 6.5, 85],
  ['vase', -9.4, -21, 0],
] as [string, number, number, number][])
  put(p, x, z, r);

// ---------------------------------------------------------------- Lake Zugzwang
at('lake');
put('ruin_arch', 0, -5, 20);
put('column_ruin', -7, 2, 40);
put('column_ruin', 6, 4, 200);
put('statue_rook', 0.5, 3, 10, { s: 5, tilt: 14, tiltDir: 40, y: -0.4 });
put('crystal', 7.5, -4.5, 0, { s: 0.7 });
{
  let x = 145;
  while (rawHeight(x, 52) > -0.2 && x < 190) x += 1;
  ox = 0;
  oz = 0;
  put('dock', x + 3.4, 52, 90, { y: 0, tag: 'water' });
  put('boat', x + 6.5, 48.6, 78, { y: 0, tag: 'water' });
  put('boat', 196, 74, 200, { y: 0, tag: 'water' });
  put('cottage', x - 13, 44, 70);
  put('campfire', x - 6, 56);
  put('bench', x - 8.5, 56, 90);
  put('lamp', x - 3, 49);
  put('signpost', x - 14, 55, 0);
}

// ---------------------------------------------------------------- Bishop's Basilica
at('basilica');
put('basilica', -8, -10, 45, { tag: 'basilica' });
for (const s of [-1, 1]) {
  put('pedestal', 12 + s * 7, 10 - s * 7, 0, { s: 1.1 });
  put('statue_bishop', 12 + s * 7, 10 - s * 7, 45, { s: 6.4, y: 1.3 });
}
for (let i = 0; i < 5; i++) for (const s of [-1, 1]) put('hedge', 16 + i * 3.1 + s * 4.6, 14 + i * 3.1 - s * 4.6, -45, { s: 0.92 });
put('cottage', 20, -22, 215);
put('house2', -26, 20, 120, { tint: '#efe6ff' });
put('cottage', -14, 28, 160);
put('well', 2, 22);
put('towerhouse', 30, -8, 260);
for (const [x, z] of [
  [8, 4],
  [4, 8],
  [19, 15],
  [15, 19],
])
  put('lamp', x, z);
for (let i = 0; i < 6; i++) put('ironfence', 6 + i * 2, -27, 0);
for (let i = 0; i < 5; i++) {
  put('ironfence', 5, -26 + i * 2, 90);
}
for (let i = 0; i < 6; i++)
  put('statue_pawn', 7.5 + (i % 3) * 3.4, -23.6 + Math.floor(i / 3) * 4, i * 20, {
    s: 1.8,
    y: -0.25,
    tilt: (i * 5) % 9,
    tiltDir: i * 60,
    tint: '#b9b4c4',
  });

// ---------------------------------------------------------------- Gambit Gorge
at('gorge');
for (const [x, z, r] of [
  [-10, -9, 40],
  [4, -14, 5],
  [15, -5, -60],
  [-14, 7, 100],
  [12, 11, 200],
])
  put('tent', x, z, r);
put('campfire', 0, 0);
put('watchtower', -4, 16, 160);
put('watchtower', 18, -16, 20);
put('banner_b', -4, -5, 40);
put('banner_b', 6, -4, -30);
put('cage', 7, 3, 20);
put('cage', 9.4, 4.4, 60);
put('stall', -7, 2, 80);
put('ruin_arch', -22, 7, 65, { s: 1.4 });
for (let i = 0; i < 7; i++) {
  const a = -0.9 + i * 0.36;
  put('palisade', Math.sin(a) * 25, Math.cos(a) * 25, (a * 180) / Math.PI);
}
for (const [p, x, z] of [
  ['crate', -4, -11],
  ['crate', -2.7, -11.6],
  ['barrel', 10, -10],
  ['barrel', 10.9, -9.4],
  ['weaponstand', 3, 6],
  ['sack', -9, -3],
  ['cauldron', 0, 0],
  ['wagon', 14, 3],
] as [string, number, number][])
  put(p, x, z, x * 31);

// ---------------------------------------------------------------- Stalemate Swamp
at('swamp');
put('cottage', 14, -12, 210, { tilt: 4, tiltDir: 80, tint: '#8f9a80' });
put('cauldron', 8, -8);
put('ruin_arch', -12, 6, 70, { tilt: 5, tiltDir: 30, tint: '#a9b596' });
put('statue_queen', -20, -14, 60, { s: 11, tilt: 28, tiltDir: 130, y: -1.6, tint: '#a8b39a' });
put('statue_king', 24, 16, 200, { s: 11, tilt: 24, tiltDir: 300, y: -1.8, tint: '#55525f' });
for (const [x, z, r] of [
  [-5, -16, 0],
  [2, 14, 40],
  [-22, 10, 90],
  [20, 2, 10],
  [-8, 22, 60],
])
  put('column_ruin', x, z, r, { tint: '#aab59a' });
for (const [x, z, r] of [
  [-9, 0, 90],
  [2.6, 0.4, 92],
  [14, 1.4, 96],
])
  put('dock', x, z, r, { y: 0.55, tag: 'flat' });
put('crystal', -24, -4, 0, { s: 0.9 });
put('crystal', 6, 24, 40, { s: 0.7 });
put('cage', 11, -5.5, 30);
put('lamp', -3, 3.4);
put('lamp', 9, -1.8);
put('tent', 22, -14, 250);

// ---------------------------------------------------------------- Rook's Rampart: everything at right angles
at('rampart');
{
  const H = 30;
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    put('bastion_w', sx * H, sz * H);
  put('gate_w', 0, H, 0);
  put('gate_w', -H, 0, 270);
  for (const s of [-1, 1])
    for (const k of [0, 1]) {
      const c = 13 + k * 10.5;
      put('wall_w', s * c, H, 0, { s: [0.9, 1, 1] });
      put('wall_w', -H, s * c, 270, { s: [0.9, 1, 1] });
    }
  for (let i = 0; i < 5; i++) {
    const c = -24 + i * 12;
    put('wall_w', c, -H, 180);
    put('wall_w', H, c, 90);
  }
  put('steps_w', 14, H - 3.4, 90);
  put('steps_w', H - 3.4, -14, 180);
  put('steps_w', -14, -H + 3.4, 270);
  put('rooktower', 14, -13, 180, { s: 1.05 });
  put('towerhouse', -19, -19, 90);
  put('house2', -18, 18, 0);
  put('barn', 20, 14, 270, { s: 0.9 });
  for (const [x, z, r] of [
    [-6, -20, 0],
    [-1, -21, 0],
    [4, 20, 180],
  ])
    put('tent', x, z, r, { tint: '#9fb6e8' });
  for (const [p, x, z, r] of [
    ['weaponstand', -8, 14, 0],
    ['weaponstand', -4.6, 14, 0],
    ['anvil', -9, 8, 40],
    ['barrel', -24, 8, 0],
    ['barrel', -24, 9.2, 0],
    ['crate', -24, -8, 0],
    ['crate', -24, -9.4, 0],
    ['dummy', 4, 6, 270],
    ['dummy', 4, 9, 270],
    ['banner_w', -5, 24, 0],
    ['banner_w', 5, 24, 0],
    ['banner_w', -24, 5, 270],
    ['banner_w', -24, -5, 270],
    ['campfire', -3, -15, 0],
    ['lamp', 6, -6, 0],
    ['lamp', 22, -6, 0],
    ['lamp', -12, 4, 0],
  ] as [string, number, number, number][])
    put(p, x, z, r);
}

// ---------------------------------------------------------------- Queen's Gambit Palace
at('palace');
put('palace', 0, -6, 18);
put('gate_w', 0, 34, 0, { tint: '#fff3ff' });
for (const s of [-1, 1]) {
  put('fountain', s * 16, 16);
  for (let i = 0; i < 4; i++) {
    put('hedge', s * 7.5, 13 + i * 4.3, 90);
    put('hedge', s * (10 + i * 4.2), 25.5, 0);
    put('hedge', s * (20 + (i % 2) * 6), -2 - i * 5, 90);
  }
  put('pedestal', s * 9, 9, 0, { s: 0.9 });
  put('statue_queen', s * 9, 9, 0, { s: 5, y: 1.05 });
  put('townhouse', s * 31, 6, s > 0 ? 270 : 90, { tint: '#ffeaff' });
  put('towerhouse', s * 30, -22, 0, { tint: '#fff0ff' });
  put('wall_w', s * 14.5, 34, 0, { s: [0.8, 0.8, 1], tint: '#fff3ff' });
  put('lamp', s * 4, 27);
  put('lamp', s * 4, 12);
  put('banner_w', s * 13, -4, 90 * s);
  put('bench', s * 16, 21.5);
}
put('hedge', 0, -26, 0, { s: 1.4 });
put('hedge', -7, -25, 10, { s: 1.4 });
put('hedge', 7, -25, -10, { s: 1.4 });

// ---------------------------------------------------------------- Checkmate Citadel
at('citadel');
{
  put('throne_court', 0, -8, 0, { tag: 'throne' });
  put('gate_b', 0, 42, 0, { s: 1.15 });
  for (const s of [-1, 1]) {
    put('bastion_b', s * 37, 41);
    put('bastion_b', s * 40, -34);
    for (const k of [0, 1]) put('wall_b', s * (14.6 + k * 11.4), 42, 0, { s: [0.95, 1, 1] });
    for (let i = 0; i < 5; i++) put('wall_b', s * 39, 30 - i * 12.4, s * 90, { s: [1.04, 1, 1] });
    put('steps_b', s * 15, 38.6, -s * 90);
    put('banner_b', s * 5, 33, 0);
    put('banner_b', s * 5, 20, 0);
    put('lamp', s * 7, 28, 0, { tint: NIGHT });
    put('towerhouse', s * 30, 27, 180, { tint: NIGHT });
    put('tent', s * 18, 29, s * 60);
    put('crystal', s * 31, 14, 20 * s);
    put('crystal', s * 33, -24, 70 * s, { s: 1.3 });
    put('statue_rook', s * 27, 17, 0, { s: 9, tint: '#4a4458' });
    put('weaponstand', s * 12, 33, 0);
    put('crate', s * 22, 34, 20);
    put('barrel', s * 23.6, 34.4);
  }
}

// ---------------------------------------------------------------- camps, shrines, bridge, wild landmarks
ox = 0;
oz = 0;
for (const c of CAMPS) {
  const r = mulberry(c.x * 31 + c.z * 7 + 99),
    a0 = r() * 360;
  put('campfire', c.x, c.z);
  const n = 2 + (c.tier > 1 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const a = a0 + i * (300 / n) + r() * 20,
      q = (a * Math.PI) / 180;
    put('tent', c.x + Math.sin(q) * 6.4, c.z + Math.cos(q) * 6.4, a + 180);
  }
  const b = ((a0 - 40) * Math.PI) / 180;
  put('banner_b', c.x + Math.sin(b) * 4.4, c.z + Math.cos(b) * 4.4, a0);
  for (let i = 0; i < 4; i++) {
    const a = a0 + 200 + i * 23,
      q = (a * Math.PI) / 180;
    put('palisade', c.x + Math.sin(q) * 10.5, c.z + Math.cos(q) * 10.5, a);
  }
  for (let i = 0; i < 3; i++) {
    const q = r() * 6.28,
      d = 7.5 + r() * 2;
    put(['crate', 'barrel', 'sack'][i], c.x + Math.sin(q) * d, c.z + Math.cos(q) * d, r() * 360);
  }
  if (c.tier > 1) {
    const q = ((a0 + 150) * Math.PI) / 180;
    put('watchtower', c.x + Math.sin(q) * 10, c.z + Math.cos(q) * 10, a0 + 330);
  }
  put('bench', c.x + Math.sin(b + 2.2) * 2.6, c.z + Math.cos(b + 2.2) * 2.6, (b + 2.2) * 57.3);
  put('weaponstand', c.x + Math.sin(b + 0.7) * 5, c.z + Math.cos(b + 0.7) * 5, r() * 360);
}
for (const s of SHRINES) put('shrine', s.x, s.z, s.ry, { tag: s.id, snow: s.id === 's8' ? 0.8 : 0 });
put('bridge', BRIDGE.x, BRIDGE.z, BRIDGE.ry, { y: 0, tag: 'bridge' });
const BLACK = '#4a4556';
for (const [p, x, z, ry, s, tilt, dir, tint, y] of [
  ['statue_queen', 118, 112, 30, 15, 82, 40, '', 0.6],
  ['statue_knight', -62, -146, 200, 14, 12, 90, BLACK, -1.4],
  ['statue_king', 170, -20, 120, 14, 20, 200, '', -2.2],
  ['statue_rook', -110, 226, 20, 14, 26, 320, BLACK, -1.6],
  ['statue_bishop', -196, 28, 70, 15, 18, 150, '', -1.8],
  ['statue_pawn', -8, 300, 0, 11, 80, 100, BLACK, 0.9],
  ['statue_pawn', 330, 330, 0, 13, 22, 20, '', -1.2],
  ['statue_knight', 352, 96, 270, 13, 16, 120, '', -1.4],
  ['statue_bishop', 140, -276, 160, 15, 30, 260, BLACK, -2.4],
  ['statue_rook', -330, 20, 45, 13, 78, 60, '', 0.9],
  ['statue_king', -282, -334, 135, 9, 8, 60, '', -0.6],
] as [string, number, number, number, number, number, number, string, number][])
  put(p, x, z, ry, { s, tilt, tiltDir: dir, tint: tint || undefined, y });
for (const [x, z, r] of [
  [14, 158, 20],
  [-20, 198, 100],
  [130, 256, 0],
  [-64, 292, 40],
  [272, 150, 10],
  [30, -118, 0],
  [2, -228, 30],
  [-122, -22, 80],
  [190, -82, 60],
  [-200, 236, 0],
  [320, -152, 40],
  [-240, -136, 20],
])
  put('signpost', x, z, r);

export const LAYOUT: Placed[] = out;

/** Chest positions inside prefabs: local x, height above the building base, z, yaw. */
const CHEST_SPOTS: Record<string, [number, number, number, number, number][]> = {
  // x, y, z, yaw, chance
  cottage: [[-1.1, 0.05, -2.3, 0, 0.45]],
  house2: [[1.9, 3.1, -2.9, 0, 0.7]],
  townhouse: [[1.8, 3.1, 1.9, 180, 0.7]],
  inn: [
    [2.7, 3.1, 4.6, 180, 0.9],
    [-3.1, 0.05, 4.6, 90, 0.4],
  ],
  barn: [[0, 0.05, -4.4, 0, 0.8]],
  shop: [],
  rooktower: [[0, 16.05, 0, 0, 1]],
  basilica: [[0, 0.62, -9.2, 0, 1]],
  palace: [[0, 0.58, 0, 0, 1]],
  watchtower: [[0, 4.12, 0.9, 0, 0.7]],
  tent: [[-0.7, 0.05, -1.2, 0, 0.3]],
  ruin_arch: [[0, 0.05, -1.6, 0, 0.5]],
  bastion_b: [[0, 9.05, 0, 0, 1]],
  bastion_w: [[0, 9.05, 0, 0, 0.6]],
  dock: [[0, 0.12, 4.6, 180, 0.6]],
};
export interface Spot {
  x: number;
  z: number;
  y: number;
  ry: number;
  owner: number;
}
/** The chest list is stable, so saves can store opened chests by index. */
export function chestSpots(): Spot[] {
  const r = mulberry(777),
    list: Spot[] = [];
  LAYOUT.forEach((b, i) => {
    for (const [x, y, z, yaw, chance] of CHEST_SPOTS[b.p] ?? []) {
      if (r() > chance) continue;
      const a = (b.ry * Math.PI) / 180,
        s = typeof b.s === 'number' ? b.s : 1;
      list.push({
        x: b.x + (Math.cos(a) * x + Math.sin(a) * z) * s,
        z: b.z + (-Math.sin(a) * x + Math.cos(a) * z) * s,
        y: y * s,
        ry: b.ry + yaw,
        owner: i,
      });
    }
  });
  return list;
}
