import type { HeroId } from './types.ts';

export type WeaponClass =
  | 'bow'
  | 'rifle'
  | 'shotgun'
  | 'heavy'
  | 'smg'
  | 'sniper'
  | 'lmg'
  | 'launcher'
  | 'seeker'
  | 'pistol'
  | 'flame'
  | 'post';
/** what leaves the barrel */
export type Round = 'bullet' | 'arrow' | 'shell' | 'missile' | 'flame';

export interface WeaponInfo {
  /** also the name of its model */ id: string;
  name: string;
  cls: WeaponClass;
  kind: string;
  text: string;
  /** whose signature weapon this is */ hero?: HeroId;
  mag: number;
  /** seconds */ reload: number;
  /** rounds a second */ rate: number;
  fire: 'auto' | 'single' | 'burst' | 'draw';
  /** rounds in a burst, or seconds to full draw */ n?: number;
  dmg: number;
  /** times the damage on a head */ head: number;
  pellets: number;
  /** full damage up to here, and `far` times less than half from there on, metres */ near: number;
  far: number;
  /** metres a second */ speed: number;
  /** fall, metres a second squared */ drop: number;
  /** degrees off, from the hip and aimed */ spread: [number, number];
  /** degrees up a shot, and how much of it goes sideways */ kick: number;
  /** field of view while aiming, times */ zoom: number;
  /** looks through a scope */ scope?: boolean;
  round: Round;
  /** people it goes through */ pierce: number;
  /** metres at which it is heard */ loud: number;
  sound: string;
  blast?: { r: number; dmg: number };
  /** seconds */ burn?: number;
  slow?: number;
  mark?: number;
  /** share of the damage that comes back as health */ leech?: number;
  bounce?: number;
  /** a cloud that stays */ gas?: number;
  /** follows whoever is aimed at, degrees a second */ home?: number;
  /** breaks into so many on the way */ split?: number;
  /** goes off this near to somebody */ fuse?: number;
  /** splinters that find people behind */ shards?: number;
  /** every n-th round burns */ tracer?: number;
}

type Base = Omit<WeaponInfo, 'id' | 'name' | 'text' | 'hero'>;
const BOW: Base = {
  cls: 'bow',
  kind: 'Compound bow',
  mag: 8,
  reload: 1.6,
  rate: 1.7,
  fire: 'draw',
  n: 0.7,
  dmg: 88,
  head: 1.75,
  pellets: 1,
  near: 80,
  far: 160,
  speed: 74,
  drop: 8.5,
  spread: [0.7, 0.05],
  kick: 0.6,
  zoom: 0.62,
  round: 'arrow',
  pierce: 1,
  loud: 9,
  sound: 'bow',
};
const RIFLE: Base = {
  cls: 'rifle',
  kind: 'Carbine',
  mag: 30,
  reload: 2.1,
  rate: 11.5,
  fire: 'auto',
  dmg: 19,
  head: 1.7,
  pellets: 1,
  near: 45,
  far: 130,
  speed: 430,
  drop: 6,
  spread: [1.7, 0.18],
  kick: 0.42,
  zoom: 0.62,
  round: 'bullet',
  pierce: 0,
  loud: 95,
  sound: 'rifle',
};
const SHOTGUN: Base = {
  cls: 'shotgun',
  kind: 'Pump shotgun',
  mag: 7,
  reload: 2.9,
  rate: 1.35,
  fire: 'single',
  dmg: 10,
  head: 1.35,
  pellets: 9,
  near: 9,
  far: 30,
  speed: 300,
  drop: 7,
  spread: [4.2, 2.9],
  kick: 3.4,
  zoom: 0.76,
  round: 'bullet',
  pierce: 0,
  loud: 90,
  sound: 'shotgun',
};
const HEAVY: Base = {
  cls: 'heavy',
  kind: 'Anti-materiel rifle',
  mag: 5,
  reload: 3,
  rate: 1,
  fire: 'single',
  dmg: 94,
  head: 1.9,
  pellets: 1,
  near: 180,
  far: 400,
  speed: 640,
  drop: 5,
  spread: [5, 0.03],
  kick: 4.6,
  zoom: 0.34,
  scope: true,
  round: 'bullet',
  pierce: 6,
  loud: 190,
  sound: 'heavy',
};
const SMG: Base = {
  cls: 'smg',
  kind: 'Submachine gun',
  mag: 32,
  reload: 1.8,
  rate: 14.5,
  fire: 'auto',
  dmg: 13,
  head: 1.6,
  pellets: 1,
  near: 22,
  far: 75,
  speed: 290,
  drop: 8,
  spread: [1.5, 0.4],
  kick: 0.3,
  zoom: 0.7,
  round: 'bullet',
  pierce: 0,
  loud: 16,
  sound: 'smg',
};
const SNIPER: Base = {
  cls: 'sniper',
  kind: 'Bolt-action rifle',
  mag: 5,
  reload: 2.8,
  rate: 0.8,
  fire: 'single',
  dmg: 98,
  head: 2.2,
  pellets: 1,
  near: 220,
  far: 420,
  speed: 560,
  drop: 5.5,
  spread: [4.5, 0.02],
  kick: 3.2,
  zoom: 0.26,
  scope: true,
  round: 'bullet',
  pierce: 1,
  loud: 150,
  sound: 'sniper',
};
const LMG: Base = {
  cls: 'lmg',
  kind: 'Machine gun',
  mag: 100,
  reload: 4.4,
  rate: 12,
  fire: 'auto',
  dmg: 17,
  head: 1.5,
  pellets: 1,
  near: 60,
  far: 170,
  speed: 420,
  drop: 6,
  spread: [2.6, 0.5],
  kick: 0.36,
  zoom: 0.66,
  round: 'bullet',
  pierce: 1,
  loud: 120,
  sound: 'lmg',
};
const LAUNCHER: Base = {
  cls: 'launcher',
  kind: 'Grenade launcher',
  mag: 6,
  reload: 3.6,
  rate: 1.6,
  fire: 'single',
  dmg: 30,
  head: 1,
  pellets: 1,
  near: 200,
  far: 300,
  speed: 54,
  drop: 9.8,
  spread: [1.4, 0.35],
  kick: 2.4,
  zoom: 0.76,
  round: 'shell',
  pierce: 0,
  loud: 70,
  sound: 'launcher',
  blast: { r: 4, dmg: 62 },
};
const SEEKER: Base = {
  cls: 'seeker',
  kind: 'Guided launcher',
  mag: 4,
  reload: 3.2,
  rate: 1.7,
  fire: 'single',
  dmg: 26,
  head: 1,
  pellets: 1,
  near: 200,
  far: 300,
  speed: 40,
  drop: 0,
  spread: [1.2, 0.3],
  kick: 1.6,
  zoom: 0.7,
  round: 'missile',
  pierce: 0,
  loud: 70,
  sound: 'seeker',
  blast: { r: 2.9, dmg: 42 },
  home: 150,
};
const PISTOL: Base = {
  cls: 'pistol',
  kind: 'Pistol',
  mag: 15,
  reload: 1.3,
  rate: 6,
  fire: 'single',
  dmg: 24,
  head: 1.8,
  pellets: 1,
  near: 22,
  far: 65,
  speed: 300,
  drop: 8,
  spread: [1.1, 0.25],
  kick: 1.1,
  zoom: 0.76,
  round: 'bullet',
  pierce: 0,
  loud: 70,
  sound: 'pistol',
};

const LIST: WeaponInfo[] = [
  // signature weapons, one version for each outfit
  { ...BOW, id: 'bow', hero: 'hood', name: 'Aspen 70', text: 'Silent. Draw fully and one arrow is usually enough.' },
  {
    ...BOW,
    id: 'bow_2',
    hero: 'hood',
    name: 'Aspen 70 HE',
    text: 'Explosive tips. Less punch, but it catches everyone nearby.',
    dmg: 44,
    pierce: 0,
    loud: 45,
    blast: { r: 3.4, dmg: 58 },
  },
  {
    ...BOW,
    id: 'bow_3',
    hero: 'hood',
    name: 'Aspen 70 Ember',
    text: 'Burning tips set the target alight, and the ground around it.',
    dmg: 52,
    pierce: 0,
    burn: 4,
  },
  { ...RIFLE, id: 'rifle', hero: 'mulan', name: 'KR-5', text: 'Fast and steady, good at almost any distance.' },
  {
    ...RIFLE,
    id: 'rifle_2',
    hero: 'mulan',
    name: 'KR-5 Marksman',
    text: 'Three hard rounds for each pull of the trigger.',
    fire: 'burst',
    n: 3,
    rate: 2.7,
    dmg: 27,
    near: 80,
    far: 200,
    spread: [1.9, 0.1],
    zoom: 0.44,
    kick: 0.5,
  },
  {
    ...RIFLE,
    id: 'rifle_3',
    hero: 'mulan',
    name: 'KR-5 Quiet',
    text: 'Suppressed. Whoever it hits is marked for your squad.',
    dmg: 17,
    loud: 20,
    sound: 'quiet',
    mark: 3,
  },
  { ...SHOTGUN, id: 'shotgun', hero: 'red', name: 'Doorman 12', text: 'Nine pellets at once. Get close.' },
  {
    ...SHOTGUN,
    id: 'shotgun_2',
    hero: 'red',
    name: 'Doorman Slug',
    text: 'One heavy slug that flies true to fifty metres.',
    pellets: 1,
    dmg: 76,
    head: 1.7,
    near: 40,
    far: 90,
    spread: [1.6, 0.15],
  },
  {
    ...SHOTGUN,
    id: 'shotgun_3',
    hero: 'red',
    name: 'Doorman Flare',
    text: 'Burning pellets. They go on hurting after you have moved on.',
    pellets: 7,
    dmg: 8.5,
    burn: 2.5,
  },
  { ...HEAVY, id: 'heavy', hero: 'nemo', name: 'Narwhal .50', text: 'Goes through people, doors and whoever is behind them.' },
  {
    ...HEAVY,
    id: 'heavy_2',
    hero: 'nemo',
    name: 'Narwhal HE',
    text: 'The round explodes on the first thing it meets.',
    dmg: 66,
    pierce: 0,
    blast: { r: 2.4, dmg: 38 },
  },
  {
    ...HEAVY,
    id: 'heavy_3',
    hero: 'nemo',
    name: 'Narwhal Splinter',
    text: 'Breaks up on impact and catches two more people close by.',
    dmg: 80,
    pierce: 0,
    shards: 2,
  },
  { ...SMG, id: 'smg', hero: 'drac', name: 'Vesper 9', text: 'Suppressed and very fast. Made for short distances.' },
  {
    ...SMG,
    id: 'smg_2',
    hero: 'drac',
    name: 'Vesper Ricochet',
    text: 'Rounds bounce off walls twice and hit harder each time.',
    dmg: 12,
    bounce: 2,
  },
  {
    ...SMG,
    id: 'smg_3',
    hero: 'drac',
    name: 'Vesper Red',
    text: 'A quarter of the damage you do comes back as health.',
    dmg: 11.5,
    leech: 0.25,
  },
  { ...SNIPER, id: 'sniper', hero: 'frost', name: 'Boreal .338', text: 'One round, then work the bolt. Make it count.' },
  {
    ...SNIPER,
    id: 'sniper_2',
    hero: 'frost',
    name: 'Boreal Heavy',
    text: 'A heavier round. Whoever survives it can barely walk.',
    dmg: 90,
    slow: 3,
  },
  {
    ...SNIPER,
    id: 'sniper_3',
    hero: 'frost',
    name: 'Boreal Semi',
    text: 'No bolt to work: ten rounds, less damage, second chances.',
    dmg: 54,
    rate: 2.7,
    mag: 10,
    kick: 1.8,
  },
  {
    ...LAUNCHER,
    id: 'launcher',
    hero: 'henry',
    name: 'Drumfire 40',
    text: 'Six grenades, one after another. Mind the arc.',
  },
  {
    ...LAUNCHER,
    id: 'launcher_2',
    hero: 'henry',
    name: 'Drumfire Airburst',
    text: 'Goes off in the air next to people. Cover does not help them.',
    blast: { r: 3.6, dmg: 54 },
    fuse: 2.6,
  },
  {
    ...LAUNCHER,
    id: 'launcher_3',
    hero: 'henry',
    name: 'Drumfire Gas',
    text: 'Leaves a cloud that stings for five seconds.',
    blast: { r: 2.6, dmg: 26 },
    gas: 5,
  },
  { ...LMG, id: 'lmg', hero: 'bunyan', name: 'Ox 762', text: 'A hundred rounds in the box. Plant your feet.' },
  {
    ...LMG,
    id: 'lmg_2',
    hero: 'bunyan',
    name: 'Ox 762 Tracer',
    text: 'Every fourth round sets something on fire.',
    dmg: 15.5,
    tracer: 4,
    burn: 2,
  },
  {
    ...LMG,
    id: 'lmg_3',
    hero: 'bunyan',
    name: 'Ox 762 Pin',
    text: 'Holds people where they are: hits slow them down.',
    dmg: 15.5,
    slow: 0.9,
  },
  {
    ...SEEKER,
    id: 'seeker',
    hero: 'icarus',
    name: 'Swift 4',
    text: 'Four small missiles that follow whoever you aim at.',
  },
  {
    ...SEEKER,
    id: 'seeker_2',
    hero: 'icarus',
    name: 'Swift Cluster',
    text: 'Each missile splits into three on the way.',
    dmg: 10,
    blast: { r: 2.4, dmg: 24 },
    split: 3,
  },
  {
    ...SEEKER,
    id: 'seeker_3',
    hero: 'icarus',
    name: 'Swift Pair',
    text: 'Fires two at once, straight and fast, without guidance.',
    pellets: 2,
    dmg: 20,
    speed: 72,
    home: 0,
    blast: { r: 2.8, dmg: 34 },
  },
  // weapons that are lying about
  { ...PISTOL, id: 'pistol', name: 'P17', text: 'Light, quick to draw, better than nothing.' },
  { ...PISTOL, id: 'pistol_army', name: 'M9', text: 'Officer’s sidearm. A little slower, a little harder.', dmg: 29, rate: 4.6, mag: 12 },
  {
    ...SMG,
    id: 'machine_pistol',
    name: 'MPK',
    text: 'Empties itself in under two seconds.',
    mag: 26,
    rate: 15.5,
    dmg: 12,
    reload: 1.6,
    spread: [2, 0.7],
    loud: 80,
    sound: 'mp',
  },
  { ...RIFLE, id: 'm4', name: 'M4', kind: 'Assault rifle', text: 'Dependable. Every camp has a few.', dmg: 18, rate: 12 },
  {
    ...RIFLE,
    id: 'akm',
    name: 'AKM',
    kind: 'Assault rifle',
    text: 'Hits harder and kicks harder.',
    dmg: 24,
    rate: 9.5,
    kick: 0.72,
    spread: [2.1, 0.26],
    sound: 'akm',
  },
  {
    ...SNIPER,
    id: 'lever',
    name: 'Ranger .44',
    kind: 'Lever-action rifle',
    text: 'Somebody’s hunting rifle, well kept.',
    mag: 6,
    rate: 1.5,
    dmg: 64,
    head: 1.9,
    near: 90,
    far: 220,
    speed: 420,
    zoom: 0.52,
    scope: false,
    spread: [2.4, 0.08],
    kick: 2.4,
    loud: 130,
    sound: 'lever',
  },
  {
    ...LMG,
    id: 'flamer',
    name: 'LPO-50',
    cls: 'flame',
    kind: 'Flamethrower',
    text: 'Fourteen metres of fire. Nobody argues with it.',
    mag: 80,
    rate: 16,
    reload: 4,
    dmg: 5,
    head: 1,
    near: 14,
    far: 15,
    speed: 24,
    drop: 3,
    spread: [3, 2.4],
    kick: 0.02,
    zoom: 0.85,
    round: 'flame',
    pierce: 4,
    loud: 50,
    sound: 'flamer',
    burn: 3,
  },
  // fixed gun, for posts that are set up
  {
    ...LMG,
    id: 'mg',
    name: 'Gun post',
    cls: 'post',
    text: '',
    mag: 999,
    rate: 9,
    dmg: 13,
    spread: [1.2, 1.2],
  },
];
export const WEAPONS: Record<string, WeaponInfo> = Object.fromEntries(LIST.map((w) => [w.id, w]));
/** Weapons that can lie in a case, and how often. */
export const FOUND: [string, number][] = [
  ['pistol', 1.2],
  ['machine_pistol', 2],
  ['m4', 2.6],
  ['akm', 2.4],
  ['shotgun', 1.8],
  ['lever', 1.3],
  ['smg', 1],
  ['sniper', 0.7],
  ['lmg', 0.7],
  ['launcher', 0.4],
  ['flamer', 0.35],
];
/** Weapons whose model is somebody else's signature, found without the owner's fittings. */
export const weapon = (id: string): WeaponInfo => WEAPONS[id] ?? WEAPONS.pistol;
/** The most damage a round can do at this distance. */
export function falloff(w: WeaponInfo, d: number) {
  if (d <= w.near) return 1;
  return 1 - Math.min(1, (d - w.near) / Math.max(1, w.far - w.near)) * 0.6;
}
