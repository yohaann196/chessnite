/** What a prop is made of, how much it takes to break it, and how it blocks movement. Anything not listed is a permanent building. */
export type Mat = 'wood' | 'stone' | 'metal' | 'cloth' | 'plant' | 'crystal';
export interface PropInfo {
  mat: Mat;
  hp: number;
  shape: 'box' | 'cyl' | 'none';
  gain: number;
  shrink?: number;
  top?: number;
}
const p = (mat: Mat, hp: number, shape: PropInfo['shape'], gain: number, o: Partial<PropInfo> = {}): PropInfo => ({
  mat,
  hp,
  shape,
  gain,
  ...o,
});
export const PROPS: Record<string, PropInfo> = {
  barrel: p('wood', 50, 'cyl', 8),
  crate: p('wood', 60, 'box', 10),
  haybale: p('plant', 40, 'cyl', 6),
  sack: p('cloth', 30, 'cyl', 4),
  bench: p('wood', 60, 'box', 8),
  table: p('wood', 60, 'box', 8),
  workbench: p('wood', 80, 'box', 10),
  stall: p('wood', 100, 'box', 14, { top: 1.1 }),
  cart: p('wood', 110, 'box', 14, { top: 1.0 }),
  wagon: p('wood', 110, 'box', 14),
  fence: p('wood', 60, 'box', 6),
  signpost: p('wood', 70, 'cyl', 6),
  dummy: p('wood', 120, 'cyl', 6),
  weaponstand: p('wood', 80, 'box', 8),
  applecrate: p('wood', 30, 'box', 5),
  carrotcrate: p('wood', 30, 'box', 5),
  vase: p('stone', 25, 'cyl', 5),
  tent: p('cloth', 120, 'none', 10),
  palisade: p('wood', 180, 'box', 14),
  hedge: p('plant', 80, 'box', 5),
  lamp: p('metal', 90, 'cyl', 8),
  banner_w: p('wood', 60, 'cyl', 5),
  banner_b: p('wood', 60, 'cyl', 5),
  crystal: p('crystal', 150, 'cyl', 25, { shrink: 0.7 }),
  ironfence: p('metal', 120, 'box', 10),
  boat: p('wood', 110, 'box', 14),
  anvil: p('metal', 160, 'cyl', 20),
  cauldron: p('metal', 100, 'cyl', 12),
  cage: p('metal', 100, 'box', 12),
  campfire: p('wood', 60, 'none', 6),
  torch: p('wood', 30, 'none', 2),
  windmill_blades: p('wood', 1e9, 'none', 0),
};

export type NatureKind = 'tree' | 'bush' | 'rock' | 'plant';
export interface NatureInfo {
  kind: NatureKind;
  mat: Mat;
  r: number;
  h: number;
  hp: number;
  gain: number;
  /** metres it is drawn at full scale */ far: number;
}
const n = (kind: NatureKind, mat: Mat, r: number, h: number, hp: number, gain: number, far = 900): NatureInfo => ({
  kind,
  mat,
  r,
  h,
  hp,
  gain,
  far,
});
export const NATURE: Record<string, NatureInfo> = {
  oak1: n('tree', 'wood', 0.42, 4.5, 160, 24),
  oak2: n('tree', 'wood', 0.42, 4.5, 160, 24),
  oak3: n('tree', 'wood', 0.4, 5.5, 160, 24),
  oak4: n('tree', 'wood', 0.36, 5.5, 140, 22),
  oak5: n('tree', 'wood', 0.4, 4.5, 160, 24),
  pine1: n('tree', 'wood', 0.3, 5, 140, 22),
  pine2: n('tree', 'wood', 0.3, 5, 140, 22),
  pine3: n('tree', 'wood', 0.28, 5, 130, 22),
  pine4: n('tree', 'wood', 0.34, 7, 160, 26),
  pine5: n('tree', 'wood', 0.32, 6, 150, 24),
  great1: n('tree', 'wood', 0.95, 9, 280, 46),
  great2: n('tree', 'wood', 0.95, 10, 280, 46),
  great3: n('tree', 'wood', 0.9, 9, 260, 42),
  great4: n('tree', 'wood', 0.9, 10, 260, 42),
  dead1: n('tree', 'wood', 0.42, 6, 120, 18),
  dead2: n('tree', 'wood', 0.42, 7, 120, 18),
  dead3: n('tree', 'wood', 0.4, 9, 120, 18),
  dead4: n('tree', 'wood', 0.4, 9, 120, 18),
  bush: n('bush', 'plant', 0.85, 1.1, 40, 4, 260),
  bushflower: n('bush', 'plant', 0.85, 1.1, 40, 4, 260),
  fern: n('plant', 'plant', 0, 0, 0, 0, 90),
  plant: n('plant', 'plant', 0, 0, 0, 0, 90),
  clover: n('plant', 'plant', 0, 0, 0, 0, 60),
  flower1: n('plant', 'plant', 0, 0, 0, 0, 80),
  flower2: n('plant', 'plant', 0, 0, 0, 0, 80),
  shroom: n('plant', 'plant', 0, 0, 0, 0, 60),
  shelfshroom: n('plant', 'plant', 0, 0, 0, 0, 60),
  rock1: n('rock', 'stone', 1.45, 1.75, 220, 34),
  rock2: n('rock', 'stone', 1.35, 1.5, 200, 30),
  rock3: n('rock', 'stone', 1.15, 1.75, 200, 30),
  path1: n('plant', 'stone', 0, 0, 0, 0, 90),
  path2: n('plant', 'stone', 0, 0, 0, 0, 90),
  path3: n('plant', 'stone', 0, 0, 0, 0, 80),
  path4: n('plant', 'stone', 0, 0, 0, 0, 80),
  pebble1: n('plant', 'stone', 0, 0, 0, 0, 50),
  pebble2: n('plant', 'stone', 0, 0, 0, 0, 50),
};
export const NATURE_IDS = Object.keys(NATURE);
