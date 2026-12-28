import SIZES from './nature.json' with { type: 'json' };

/** What a prop is made of, how much it takes to break it, and how it blocks movement. Anything not listed is a permanent building. */
export type Mat = 'wood' | 'stone' | 'metal' | 'cloth' | 'plant' | 'crystal';
export interface PropInfo {
  mat: Mat;
  hp: number;
  shape: 'box' | 'cyl' | 'none';
  /** material it gives */ gain: number;
  shrink?: number;
  /** height that blocks, when lower than the thing itself */ top?: number;
}
const p = (mat: Mat, hp: number, shape: PropInfo['shape'], gain: number, o: Partial<PropInfo> = {}): PropInfo => ({
  mat,
  hp,
  shape,
  gain,
  ...o,
});
export const PROPS: Record<string, PropInfo> = {
  // yards and streets
  barrel: p('wood', 60, 'cyl', 10),
  crate: p('wood', 60, 'box', 10),
  crate2: p('wood', 60, 'box', 10),
  goods: p('wood', 80, 'box', 14),
  carton: p('cloth', 20, 'box', 3),
  basket: p('wood', 25, 'box', 4),
  bench: p('wood', 60, 'box', 8),
  seat: p('wood', 70, 'box', 10, { top: 0.5 }),
  picnic: p('wood', 90, 'box', 14),
  terrace_set: p('wood', 60, 'box', 8, { top: 0.75 }),
  ladder: p('wood', 40, 'box', 6),
  planter: p('wood', 50, 'box', 6),
  binbag: p('cloth', 20, 'cyl', 2),
  bins: p('metal', 90, 'box', 12),
  postbox: p('metal', 160, 'cyl', 18),
  cabinet: p('metal', 160, 'box', 18),
  lamp: p('metal', 110, 'cyl', 12, { shrink: 0.3 }),
  lightpole: p('metal', 320, 'cyl', 24, { shrink: 0.12 }),
  notice: p('wood', 60, 'box', 6),
  car: p('metal', 340, 'box', 60, { shrink: 0.94 }),
  tyre: p('cloth', 40, 'cyl', 4),
  tyres: p('cloth', 60, 'cyl', 6),
  telegraph: p('wood', 220, 'cyl', 30, { shrink: 0.5 }),
  // farms and woods
  haybale: p('plant', 60, 'box', 6),
  bale: p('plant', 40, 'box', 4),
  cart: p('wood', 120, 'box', 18, { top: 1.0 }),
  wheelbarrow: p('wood', 50, 'box', 8),
  scarecrow: p('wood', 60, 'cyl', 6, { shrink: 0.3 }),
  gnome: p('stone', 25, 'cyl', 5),
  watering: p('metal', 25, 'cyl', 4),
  pumpkin: p('plant', 15, 'cyl', 1),
  pumpkins: p('plant', 25, 'cyl', 2),
  logs: p('wood', 260, 'box', 60, { shrink: 0.94 }),
  stump: p('wood', 90, 'cyl', 14, { shrink: 0.7 }),
  hedge: p('plant', 140, 'box', 6),
  fence: p('wood', 70, 'box', 8),
  picket: p('wood', 50, 'box', 6),
  drystone: p('stone', 200, 'box', 24),
  ironfence: p('metal', 160, 'box', 16),
  target: p('wood', 90, 'box', 8),
  // harbour
  boat: p('wood', 130, 'box', 18),
  lobsterpots: p('wood', 60, 'box', 8),
  netrack: p('wood', 60, 'box', 8),
  // camps and works
  tent: p('cloth', 140, 'none', 12),
  campfire: p('wood', 70, 'none', 8),
  firepit: p('stone', 90, 'none', 10),
  sandbags: p('cloth', 220, 'box', 6),
  barrier: p('stone', 260, 'box', 26),
  ammobox: p('metal', 90, 'box', 14),
  drum: p('metal', 90, 'cyl', 14),
  drum2: p('metal', 90, 'cyl', 14),
  floodlight: p('metal', 110, 'cyl', 14, { shrink: 0.6 }),
  generator: p('metal', 200, 'box', 30),
  gastank: p('metal', 60, 'cyl', 10),
  jerrycan: p('metal', 40, 'box', 6),
  handtruck: p('metal', 50, 'box', 8),
  toolcart: p('metal', 90, 'box', 14),
  toolchest: p('metal', 90, 'box', 14),
  reel: p('wood', 90, 'cyl', 12),
  minecart: p('metal', 220, 'box', 34),
  stall_a: p('wood', 130, 'box', 18, { top: 1 }),
  stall_b: p('wood', 130, 'box', 18, { top: 1 }),
  stall_c: p('wood', 130, 'box', 18, { top: 1 }),
  // stone
  grave1: p('stone', 110, 'box', 14),
  grave2: p('stone', 110, 'box', 14),
  grave3: p('stone', 110, 'box', 14),
  grave4: p('stone', 110, 'box', 14),
  grave5: p('stone', 110, 'box', 14),
  statue_angel: p('stone', 320, 'cyl', 50, { shrink: 0.8 }),
  statue_bust: p('stone', 260, 'cyl', 40, { shrink: 0.8 }),
  statue_horse: p('stone', 420, 'cyl', 60, { shrink: 0.9 }),
  sails: p('wood', 1e9, 'none', 0),
};
for (const s of ['sherwood', 'baker', 'north', 'mire', 'hollow', 'bend']) PROPS[`post_${s}`] = p('wood', 90, 'cyl', 8, { shrink: 0.12 });

export type NatureKind = 'tree' | 'bush' | 'rock' | 'plant';
export interface NatureInfo {
  kind: NatureKind;
  mat: Mat;
  /** trunk or boulder, metres */ r: number;
  /** height that blocks */ h: number;
  hp: number;
  gain: number;
  /** metres it is drawn at full scale */ far: number;
}
const KIND: [RegExp, NatureKind, Mat, number][] = [
  [/^(oak|beech|pine|dead)/, 'tree', 'wood', 900],
  [/^(bush|gorse)/, 'bush', 'plant', 240],
  [/^(rock|crag)/, 'rock', 'stone', 900],
  [/^stone/, 'plant', 'stone', 40],
  [/^wheat/, 'plant', 'plant', 900],
  [/^reeds/, 'plant', 'plant', 130],
  [/./, 'plant', 'plant', 70],
];
export const NATURE: Record<string, NatureInfo> = Object.fromEntries(
  Object.entries(SIZES).map(([name, s]) => {
    const [, kind, mat, far] = KIND.find(([q]) => q.test(name))!,
      tree = kind === 'tree',
      rock = kind === 'rock';
    return [
      name,
      {
        kind,
        mat,
        far,
        r: tree ? Math.max(0.26, s.r) : rock ? s.r : kind === 'bush' ? 0.8 : 0,
        h: tree ? s.h * 0.55 : rock ? s.h * 0.92 : kind === 'bush' ? 1 : 0,
        hp: tree ? Math.round(90 + s.r * 320) : rock ? Math.round(120 + s.r * 90) : kind === 'bush' ? 40 : 0,
        gain: tree ? Math.round(16 + s.r * 50) : rock ? Math.round(18 + s.r * 14) : kind === 'bush' ? 4 : 0,
      },
    ];
  }),
);
export const NATURE_IDS = Object.keys(NATURE);
