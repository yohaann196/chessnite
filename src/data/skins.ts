import type { EyeStyle, PieceId, PieceLook, Rarity, SlotName, SlotStyle } from './types.ts';

/** How a skin's projectile is drawn. The behaviour itself lives in `src/combat/shots.ts`, keyed by skin id. */
export type ShotStyle =
  | 'bolt'
  | 'pellet'
  | 'shuriken'
  | 'coin'
  | 'lance'
  | 'ice'
  | 'spark'
  | 'fire'
  | 'light'
  | 'toxin'
  | 'glass'
  | 'void'
  | 'ball'
  | 'sand'
  | 'magma'
  | 'laser'
  | 'royal'
  | 'bee'
  | 'icicle'
  | 'star'
  | 'shock'
  | 'bone'
  | 'sun'
  | 'note';

export interface Skin {
  id: string;
  piece: PieceId;
  name: string;
  rarity: Rarity;
  price: number;
  /** shown in the locker when the skin is earned instead of bought */
  unlock?: { kind: 'level' | 'boss' | 'puzzles' | 'win'; value: number | string; text: string };
  tagline: string;
  shot: { name: string; text: string; style: ShotStyle; color: string; color2: string };
  look: PieceLook;
}

type Slots = Partial<Record<SlotName, SlotStyle>>;
const IVORY: SlotStyle = { color: '#f1e6cd', color2: '#cdb88f', pattern: 'marble', rough: 0.26 };
export const EBONY: SlotStyle = { color: '#26222b', color2: '#5a5068', pattern: 'marble', rough: 0.2 };
const BASE: Record<SlotName, SlotStyle> = {
  skin: { color: '#cdb795', rough: 0.7 },
  head: IVORY,
  clothA: { color: '#ece4d2', rough: 0.9 },
  clothB: { color: '#2f57b5', rough: 0.85 },
  leather: { color: '#5f3d24', rough: 0.65 },
  metal: { color: '#e0a63f', metal: 1, rough: 0.3 },
  cape: { color: '#2b4fa6', rough: 0.85 },
  accent: { color: '#58d2ff', glow: 1.6 },
};
export const look = (slots: Slots, eye: string, eyeStyle: EyeStyle = 'round', rim?: string): PieceLook => ({
  slots: { ...BASE, ...slots },
  eye,
  eyeStyle,
  rim,
});

export const SKINS: Skin[] = [
  // ---- pawns
  {
    id: 'recruit',
    piece: 'pawn',
    name: 'Recruit',
    rarity: 'common',
    price: 0,
    tagline: 'Every grandmaster started here.',
    shot: {
      name: 'Capture Bolt',
      text: 'Flies straight, then captures diagonally on the last step.',
      style: 'bolt',
      color: '#7fd8ff',
      color2: '#ffffff',
    },
    look: look({}, '#fff6dc'),
  },
  {
    id: 'toysoldier',
    piece: 'pawn',
    name: 'Toy Soldier',
    rarity: 'rare',
    price: 800,
    tagline: 'Some assembly required.',
    shot: {
      name: 'Ricochet Pellets',
      text: 'Three pellets that bounce off walls and ground twice, hitting harder after each bounce.',
      style: 'pellet',
      color: '#8dff5a',
      color2: '#eaffb0',
    },
    look: look(
      {
        skin: { color: '#3c8f3a', pattern: 'plastic' },
        head: { color: '#43a340', pattern: 'plastic' },
        clothA: { color: '#3b923a', pattern: 'plastic' },
        clothB: { color: '#2c7a30', pattern: 'plastic' },
        leather: { color: '#256a2a', pattern: 'plastic' },
        metal: { color: '#54b84e', pattern: 'plastic' },
        cape: { color: '#2c7a30', pattern: 'plastic' },
        accent: { color: '#b6ff7a', glow: 1 },
      },
      '#f4ffe6',
    ),
  },
  {
    id: 'shadowpawn',
    piece: 'pawn',
    name: 'Shadow Pawn',
    rarity: 'epic',
    price: 1500,
    tagline: 'You never saw the capture.',
    shot: {
      name: 'Shuriken Fan',
      text: 'A fan of three shuriken. Hits from behind are criticals, and every capture turns you invisible for three seconds.',
      style: 'shuriken',
      color: '#c77dff',
      color2: '#2b1147',
    },
    look: look(
      {
        skin: { color: '#1b1820' },
        head: { color: '#17131f', color2: '#8a3df0', pattern: 'smoke', glow: 0.35, rough: 0.4, speed: 1 },
        clothA: { color: '#231f2e' },
        clothB: { color: '#a3183f' },
        leather: { color: '#15121a' },
        metal: { color: '#8b8fa3', metal: 1, rough: 0.35 },
        cape: { color: '#a3183f' },
        accent: { color: '#c77dff', glow: 2 },
      },
      '#ff5f8a',
      'angry',
      '#9a5cff',
    ),
  },
  {
    id: 'goldengambit',
    piece: 'pawn',
    name: 'Golden Gambit',
    rarity: 'legendary',
    price: 2400,
    tagline: 'Sacrifice everything. Look good doing it.',
    shot: {
      name: 'Coin Toss',
      text: 'Coins burst on impact. Every eighth shot is a jackpot: eight coins in eight directions.',
      style: 'coin',
      color: '#ffd23f',
      color2: '#fff3b0',
    },
    look: look(
      {
        skin: { color: '#caa24a', metal: 1, rough: 0.3 },
        head: { color: '#ffc53d', color2: '#fff0a8', pattern: 'leaf', metal: 1, rough: 0.16 },
        clothA: { color: '#15131b', color2: '#d9a02e', pattern: 'damask' },
        clothB: { color: '#8f1026' },
        leather: { color: '#2a1a12' },
        metal: { color: '#ffcf4a', metal: 1, rough: 0.18 },
        cape: { color: '#8f1026' },
        accent: { color: '#ffe27a', glow: 2 },
      },
      '#fffbe0',
      'star',
      '#ffd766',
    ),
  },
  // ---- knights
  {
    id: 'cavalier',
    piece: 'knight',
    name: 'Cavalier',
    rarity: 'common',
    price: 0,
    tagline: 'Two forward, one to the side.',
    shot: {
      name: 'Hook Shot',
      text: 'Flies in an L. Aim down sights to send it up and over cover instead.',
      style: 'lance',
      color: '#7fd8ff',
      color2: '#ffffff',
    },
    look: look(
      { clothB: { color: '#3a4664' }, clothA: { color: '#2f57b5' }, metal: { color: '#d3d9e2', metal: 1, rough: 0.28 } },
      '#fff6dc',
    ),
  },
  {
    id: 'frostcharger',
    piece: 'knight',
    name: 'Frost Charger',
    rarity: 'rare',
    price: 800,
    tagline: 'Check, mate, frostbite.',
    shot: {
      name: 'Black Ice',
      text: 'Leaves a sheet of ice at the corner of the L and chills whoever it hits. Three chills freeze.',
      style: 'ice',
      color: '#8fe9ff',
      color2: '#e8fbff',
    },
    look: look(
      {
        skin: { color: '#9fc6da' },
        head: { color: '#6fb7de', color2: '#f2fcff', pattern: 'frost', glow: 0.8, rough: 0.22 },
        clothA: { color: '#2b6f9e' },
        clothB: { color: '#dcebf2' },
        leather: { color: '#31485a' },
        metal: { color: '#dff3ff', metal: 1, rough: 0.16 },
        cape: { color: '#c6e8f7', color2: '#ffffff', pattern: 'frost', glow: 0.3 },
        accent: { color: '#8fe9ff', glow: 2 },
      },
      '#d8fbff',
      'round',
      '#a6f0ff',
    ),
  },
  {
    id: 'stormstallion',
    piece: 'knight',
    name: 'Storm Stallion',
    rarity: 'epic',
    price: 1500,
    tagline: 'Thunder on every square.',
    shot: {
      name: 'Chain Lightning',
      text: 'Lightning strikes at the corner of the L and jumps between up to three enemies.',
      style: 'spark',
      color: '#ffe45c',
      color2: '#7a9bff',
    },
    look: look(
      {
        skin: { color: '#26304f' },
        head: { color: '#1d2645', color2: '#8fb0ff', pattern: 'smoke', glow: 0.5, rough: 0.25 },
        clothA: { color: '#26336b' },
        clothB: { color: '#141a33' },
        leather: { color: '#1a1f33' },
        metal: { color: '#ffd84a', metal: 1, rough: 0.25 },
        cape: { color: '#1b2350', color2: '#ffe45c', pattern: 'stripes', scale: 0.7 },
        accent: { color: '#ffe45c', glow: 2.6 },
      },
      '#ffee7a',
      'angry',
      '#ffe45c',
    ),
  },
  {
    id: 'nightmare',
    piece: 'knight',
    name: 'Nightmare',
    rarity: 'legendary',
    price: 2400,
    unlock: { kind: 'boss', value: 'knight', text: 'Defeat Sir Lopez of Knight’s Hollow' },
    tagline: 'It turned the corner after you did.',
    shot: {
      name: 'Double Hook',
      text: 'Turns a second time to hunt the nearest enemy and leaves a burning trail along the whole path.',
      style: 'fire',
      color: '#ff6a1f',
      color2: '#ffd08a',
    },
    look: look(
      {
        skin: { color: '#1c1315' },
        head: { color: '#1a1012', color2: '#ff5a14', pattern: 'lava', glow: 2.2, rough: 0.5 },
        clothA: { color: '#2a1216' },
        clothB: { color: '#140c10' },
        leather: { color: '#0f0a0c' },
        metal: { color: '#5d4a4e', metal: 1, rough: 0.4 },
        cape: { color: '#1c0c0e', color2: '#ff4a12', pattern: 'lava', glow: 1.1, scale: 0.7 },
        accent: { color: '#ff6a1f', glow: 3 },
      },
      '#ffb35c',
      'angry',
      '#ff5a1f',
    ),
  },
  // ---- bishops
  {
    id: 'cleric',
    piece: 'bishop',
    name: 'Cleric',
    rarity: 'common',
    price: 0,
    tagline: 'Blessed are the diagonals.',
    shot: {
      name: 'Twin Diagonals',
      text: 'Two mirrored bolts weave along the diagonals and meet on the target. They ricochet off walls.',
      style: 'light',
      color: '#ffd98a',
      color2: '#ffffff',
    },
    look: look(
      {
        clothA: { color: '#f3ecdc' },
        clothB: { color: '#5b3a9e' },
        metal: { color: '#e8b24a', metal: 1, rough: 0.28 },
        leather: { color: '#4a3323' },
      },
      '#fff6dc',
    ),
  },
  {
    id: 'plaguedoctor',
    piece: 'bishop',
    name: 'Plague Doctor',
    rarity: 'rare',
    price: 800,
    tagline: 'Take two and call me in the endgame.',
    shot: {
      name: 'Miasma',
      text: 'Every turn of the zig-zag leaves a toxic cloud that eats through shields.',
      style: 'toxin',
      color: '#9dff3c',
      color2: '#2f5d1a',
    },
    look: look(
      {
        skin: { color: '#2b2a28' },
        head: { color: '#2a2622', color2: '#a7ff45', pattern: 'slime', glow: 0.7, rough: 0.3 },
        clothA: { color: '#23241f' },
        clothB: { color: '#3c3a2c' },
        leather: { color: '#17130f' },
        metal: { color: '#8f8a5a', metal: 1, rough: 0.45 },
        accent: { color: '#9dff3c', glow: 2.4 },
      },
      '#c8ff6a',
      'hollow',
      '#9dff3c',
    ),
  },
  {
    id: 'stainedglass',
    piece: 'bishop',
    name: 'Stained Glass',
    rarity: 'epic',
    price: 1500,
    tagline: 'Let there be light. In four directions.',
    shot: {
      name: 'Prism',
      text: 'Splits into four coloured bolts: two weave side to side and two weave up and down.',
      style: 'glass',
      color: '#ff7ad9',
      color2: '#7ae0ff',
    },
    look: look(
      {
        skin: { color: '#3b2b52' },
        head: { color: '#ff5fa8', color2: '#4fc3ff', pattern: 'glass', glow: 1, rough: 0.12 },
        clothA: { color: '#2a2450', color2: '#f2b84b', pattern: 'damask' },
        clothB: { color: '#ff5fa8', color2: '#4fc3ff', pattern: 'glass', glow: 0.5, scale: 1.3 },
        metal: { color: '#ffd36b', metal: 1, rough: 0.2 },
        accent: { color: '#7ae0ff', glow: 2 },
      },
      '#ffffff',
      'round',
      '#ff9be0',
    ),
  },
  {
    id: 'voidcaller',
    piece: 'bishop',
    name: 'Voidcaller',
    rarity: 'legendary',
    price: 2400,
    unlock: { kind: 'boss', value: 'bishop', text: 'Defeat Archbishop Zwisch in the Basilica' },
    tagline: 'All diagonals lead to nothing.',
    shot: {
      name: 'Singularity',
      text: 'Where the two bolts meet, a black hole opens and drags everything toward it before it collapses.',
      style: 'void',
      color: '#a34bff',
      color2: '#120520',
    },
    look: look(
      {
        skin: { color: '#120a1c' },
        head: { color: '#2a0a52', color2: '#b44bff', pattern: 'stars', glow: 1.1, rough: 0.2 },
        clothA: { color: '#120a22', color2: '#5a1f9e', pattern: 'stars', glow: 0.5, scale: 0.6 },
        clothB: { color: '#0a0612' },
        leather: { color: '#0c0814' },
        metal: { color: '#8f6bff', metal: 1, rough: 0.2 },
        accent: { color: '#c27bff', glow: 3 },
      },
      '#e3b8ff',
      'hollow',
      '#a34bff',
    ),
  },
  // ---- rooks
  {
    id: 'bulwark',
    piece: 'rook',
    name: 'Bulwark',
    rarity: 'common',
    price: 0,
    tagline: 'The shortest path between two points is through you.',
    shot: {
      name: 'Open File',
      text: 'A dead-straight heavy shot that pierces everything on the file.',
      style: 'ball',
      color: '#8fdcff',
      color2: '#ffffff',
    },
    look: look(
      {
        clothA: { color: '#33446e' },
        clothB: { color: '#27304a' },
        metal: { color: '#aeb7c6', metal: 1, rough: 0.35 },
        leather: { color: '#54381f' },
      },
      '#fff6dc',
    ),
  },
  {
    id: 'sandcastle',
    piece: 'rook',
    name: 'Sandcastle',
    rarity: 'rare',
    price: 800,
    tagline: 'Do not defend at high tide.',
    shot: {
      name: 'Sandburst',
      text: 'Shatters on impact into a plus sign: four more straight shots along the ranks and files.',
      style: 'sand',
      color: '#ffd27a',
      color2: '#fff0c9',
    },
    look: look(
      {
        skin: { color: '#d8b06c' },
        head: { color: '#e9c585', color2: '#c99a55', pattern: 'sand' },
        clothA: { color: '#22a3a0' },
        clothB: { color: '#ff7a59' },
        leather: { color: '#b98548' },
        metal: { color: '#fbe7bd', metal: 0, rough: 0.6 },
        accent: { color: '#ff7a59', glow: 0.6 },
      },
      '#ffffff',
      'happy',
    ),
  },
  {
    id: 'magmatower',
    piece: 'rook',
    name: 'Magma Tower',
    rarity: 'epic',
    price: 1500,
    tagline: 'The floor is castling.',
    shot: {
      name: 'Fault Line',
      text: 'Sets the whole line on fire for four seconds. Enemies that cross it burn.',
      style: 'magma',
      color: '#ff5a1a',
      color2: '#ffc05a',
    },
    look: look(
      {
        skin: { color: '#241a18' },
        head: { color: '#2b2220', color2: '#ff5a14', pattern: 'lava', glow: 2.4, rough: 0.7, scale: 0.8 },
        clothA: { color: '#3a2420' },
        clothB: { color: '#1d1412' },
        leather: { color: '#170f0d' },
        metal: { color: '#6b5751', metal: 1, rough: 0.5 },
        accent: { color: '#ff7a1f', glow: 3 },
      },
      '#ffc46b',
      'angry',
      '#ff6a2a',
    ),
  },
  {
    id: 'neoncitadel',
    piece: 'rook',
    name: 'Neon Citadel',
    rarity: 'legendary',
    price: 2400,
    unlock: { kind: 'boss', value: 'rook', text: 'Defeat Warden Roque of the Rampart' },
    tagline: 'Rank eight, file under “future”.',
    shot: {
      name: 'Rail File',
      text: 'Hold to charge, release a piercing rail beam that hits instantly across the whole board.',
      style: 'laser',
      color: '#ff3df0',
      color2: '#3df5ff',
    },
    look: look(
      {
        skin: { color: '#14121f' },
        head: { color: '#171329', color2: '#ff3df0', pattern: 'circuit', glow: 1.7, rough: 0.35 },
        clothA: { color: '#1b1733', color2: '#3df5ff', pattern: 'circuit', glow: 0.8, scale: 1.2 },
        clothB: { color: '#0e0c18' },
        leather: { color: '#0d0b14' },
        metal: { color: '#5b5f86', metal: 1, rough: 0.22 },
        accent: { color: '#3df5ff', glow: 3 },
      },
      '#3df5ff',
      'visor',
      '#ff3df0',
    ),
  },
  // ---- queens
  {
    id: 'sovereign',
    piece: 'queen',
    name: 'Sovereign',
    rarity: 'common',
    price: 0,
    tagline: 'Moves how she pleases.',
    shot: {
      name: 'Royal Trident',
      text: 'A rook line down the middle with two bishop diagonals weaving around it.',
      style: 'royal',
      color: '#ff9df5',
      color2: '#ffffff',
    },
    look: look(
      {
        clothA: { color: '#8e2f86' },
        clothB: { color: '#f4ecdd' },
        cape: { color: '#6f2272' },
        metal: { color: '#f0bf55', metal: 1, rough: 0.22 },
        leather: { color: '#4a2a3e' },
      },
      '#fff6dc',
    ),
  },
  {
    id: 'queenbee',
    piece: 'queen',
    name: 'Queen Bee',
    rarity: 'rare',
    price: 800,
    tagline: 'The hive has you in check.',
    shot: {
      name: 'Swarm',
      text: 'Fires five bees that home in on enemies. Hits leave a sting that slows.',
      style: 'bee',
      color: '#ffc21a',
      color2: '#2b1d00',
    },
    look: look(
      {
        skin: { color: '#d99a2a' },
        head: { color: '#ffb81f', color2: '#7a4300', pattern: 'honeycomb', glow: 0.35, rough: 0.35 },
        clothA: { color: '#ffc021', color2: '#1d1508', pattern: 'stripes', scale: 0.8 },
        clothB: { color: '#1d1508' },
        cape: { color: '#ffe9a6', color2: '#e6a81a', pattern: 'honeycomb', scale: 0.8 },
        leather: { color: '#1d1508' },
        metal: { color: '#ffcf4a', metal: 1, rough: 0.25 },
        accent: { color: '#ffd84a', glow: 1.6 },
      },
      '#fff3c4',
      'round',
      '#ffd24a',
    ),
  },
  {
    id: 'icequeen',
    piece: 'queen',
    name: 'Ice Queen',
    rarity: 'epic',
    price: 1500,
    tagline: 'Cold openings only.',
    shot: {
      name: 'Winter Crown',
      text: 'Bolts chill and freeze. Frozen enemies burst into a ring of icicles when they break.',
      style: 'icicle',
      color: '#a6ecff',
      color2: '#ffffff',
    },
    look: look(
      {
        skin: { color: '#cfe9f5' },
        head: { color: '#a8dcf2', color2: '#ffffff', pattern: 'frost', glow: 1, rough: 0.14 },
        clothA: { color: '#7cc4ea', color2: '#f4fdff', pattern: 'frost', glow: 0.3 },
        clothB: { color: '#eefaff' },
        cape: { color: '#5aa6dc', color2: '#e8fbff', pattern: 'frost', glow: 0.5 },
        leather: { color: '#4f7f9e' },
        metal: { color: '#eaf8ff', metal: 1, rough: 0.1 },
        accent: { color: '#9be8ff', glow: 2.4 },
      },
      '#ffffff',
      'round',
      '#b6f1ff',
    ),
  },
  {
    id: 'galaxyqueen',
    piece: 'queen',
    name: 'Galaxy Queen',
    rarity: 'legendary',
    price: 2400,
    unlock: { kind: 'boss', value: 'queen', text: 'Defeat Queen Desperado at the Gambit Palace' },
    tagline: 'Sixty-four squares. Infinite space.',
    shot: {
      name: 'Constellation',
      text: 'Fires shooting stars that split into all eight directions wherever they land.',
      style: 'star',
      color: '#b48bff',
      color2: '#7af0ff',
    },
    look: look(
      {
        skin: { color: '#2a1c55' },
        head: { color: '#2b1170', color2: '#ff5fd2', pattern: 'stars', glow: 1.2, rough: 0.14 },
        clothA: { color: '#140b3d', color2: '#7a2fd6', pattern: 'stars', glow: 0.8, scale: 0.7 },
        clothB: { color: '#0d0828', color2: '#ff5fd2', pattern: 'stars', glow: 0.7, scale: 0.9 },
        cape: { color: '#0f0a3a', color2: '#c03bd6', pattern: 'stars', glow: 1, scale: 0.6 },
        leather: { color: '#120a2c' },
        metal: { color: '#d8c4ff', metal: 1, rough: 0.12 },
        accent: { color: '#7af0ff', glow: 3 },
      },
      '#d9fbff',
      'star',
      '#b48bff',
    ),
  },
  // ---- kings
  {
    id: 'monarch',
    piece: 'king',
    name: 'Monarch',
    rarity: 'common',
    price: 0,
    tagline: 'One square at a time.',
    shot: {
      name: 'Royal Decree',
      text: 'A heavy shockwave with one square of reach in every direction, strongest in front.',
      style: 'shock',
      color: '#ffd76a',
      color2: '#ffffff',
    },
    look: look(
      {
        clothA: { color: '#a01d2c' },
        clothB: { color: '#f7f1e3' },
        cape: { color: '#8c1626' },
        metal: { color: '#f0bf55', metal: 1, rough: 0.22 },
        accent: { color: '#ff5d5d', glow: 1.2 },
      },
      '#fff6dc',
    ),
  },
  {
    id: 'boneking',
    piece: 'king',
    name: 'Bone King',
    rarity: 'rare',
    price: 800,
    tagline: 'Long dead. Still not mated.',
    shot: {
      name: 'Life Tax',
      text: 'Shockwave drains health from everyone it hits. Eliminations raise a skeleton pawn that fights for you.',
      style: 'bone',
      color: '#7dffb0',
      color2: '#eafff2',
    },
    look: look(
      {
        skin: { color: '#d8d0b4' },
        head: { color: '#e6dec2', color2: '#8d8262', pattern: 'marble', rough: 0.7 },
        clothA: { color: '#1f3430' },
        clothB: { color: '#5a5346' },
        cape: { color: '#1a2b2a' },
        leather: { color: '#2b241a' },
        metal: { color: '#8f9a78', metal: 1, rough: 0.5 },
        accent: { color: '#7dffb0', glow: 2.6 },
      },
      '#8dffbb',
      'hollow',
      '#6fffb0',
    ),
  },
  {
    id: 'sunking',
    piece: 'king',
    name: 'Sun King',
    rarity: 'epic',
    price: 1500,
    tagline: 'L’état, c’est mat.',
    shot: {
      name: 'Solar Flare',
      text: 'A wider ring that sets enemies alight. Every fourth shockwave erupts as a solar nova.',
      style: 'sun',
      color: '#ffb21f',
      color2: '#fff1b0',
    },
    look: look(
      {
        skin: { color: '#d99a3a' },
        head: { color: '#ffb020', color2: '#fff2a8', pattern: 'lava', glow: 1.1, rough: 0.25, metal: 0.4 },
        clothA: { color: '#f6f0e0', color2: '#f0a81f', pattern: 'damask' },
        clothB: { color: '#ff8a1f' },
        cape: { color: '#e8541a', color2: '#ffd24a', pattern: 'stripes', scale: 0.8 },
        leather: { color: '#8a4a1a' },
        metal: { color: '#ffcf4a', metal: 1, rough: 0.14 },
        accent: { color: '#ffd24a', glow: 3 },
      },
      '#fffbe0',
      'happy',
      '#ffcf5a',
    ),
  },
  {
    id: 'discoking',
    piece: 'king',
    name: 'Disco King',
    rarity: 'legendary',
    price: 2400,
    unlock: { kind: 'win', value: 1, text: 'Win a Checkmate Royale' },
    tagline: 'Stayin’ alive is the whole point.',
    shot: {
      name: 'Drop the Beat',
      text: 'Anyone caught in the shockwave has to dance. Dancing pieces cannot shoot.',
      style: 'note',
      color: '#ff5fd2',
      color2: '#5ff0ff',
    },
    look: look(
      {
        skin: { color: '#cfd6e6', metal: 1, rough: 0.2 },
        head: { color: '#dfe8ff', color2: '#ff8be6', pattern: 'mirror', glow: 1, metal: 1, rough: 0.08 },
        clothA: { color: '#fbf7ff' },
        clothB: { color: '#ff5fc4' },
        cape: { color: '#7a2bd6', color2: '#ff5fc4', pattern: 'stripes', scale: 0.8 },
        leather: { color: '#f2f2f8', rough: 0.25 },
        metal: { color: '#ffd86b', metal: 1, rough: 0.12 },
        accent: { color: '#5ff0ff', glow: 2.6 },
      },
      '#ffffff',
      'visor',
      '#ff9be8',
    ),
  },
];

export const SKIN = Object.fromEntries(SKINS.map((s) => [s.id, s])) as Record<string, Skin>;
export const DEFAULT_SKIN: Record<PieceId, string> = {
  pawn: 'recruit',
  knight: 'cavalier',
  bishop: 'cleric',
  rook: 'bulwark',
  queen: 'sovereign',
  king: 'monarch',
};
export const skinsFor = (p: PieceId) => SKINS.filter((s) => s.piece === p);
