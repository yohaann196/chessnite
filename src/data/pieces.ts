import type { PieceId } from './types.ts';

export interface AbilityInfo {
  name: string;
  text: string;
  cd: number;
  charges?: number;
}
export interface PieceInfo {
  id: PieceId;
  name: string;
  role: string;
  value: number;
  blurb: string;
  hp: number;
  run: number;
  sprint: number;
  jump: number;
  armor: number;
  mag: number;
  reload: number;
  rate: number;
  dmg: number;
  range: number;
  speed: number;
  spread: number;
  pierce: number;
  shot: { name: string; text: string };
  q: AbilityInfo;
  f: AbilityInfo;
  x: AbilityInfo;
  passive: { name: string; text: string };
  /** 1-5 bars for the locker */
  bars: { power: number; reach: number; speed: number; health: number; tricky: number };
}

export const PIECE: Record<PieceId, PieceInfo> = {
  pawn: {
    id: 'pawn',
    name: 'Pawn',
    role: 'Skirmisher',
    value: 1,
    blurb: 'Small, cheap, and one good run away from being a Queen.',
    hp: 110,
    run: 5.3,
    sprint: 7.6,
    jump: 7.6,
    armor: 0,
    mag: 14,
    reload: 1.3,
    rate: 5.2,
    dmg: 18,
    range: 62,
    speed: 74,
    spread: 0.35,
    pierce: 0,
    shot: { name: 'Captures diagonally', text: 'Bolts fly straight, then cut in diagonally on the last step.' },
    q: { name: 'Double Step', text: 'Dash two steps in the direction you are moving. Two charges.', cd: 5, charges: 2 },
    f: { name: 'En Passant', text: 'Slip through whoever is in front of you, striking everyone you pass.', cd: 9 },
    x: { name: 'Pawn Storm', text: 'A full rank of spectral pawns marches forward and tramples the enemy.', cd: 0 },
    passive: {
      name: 'Promotion',
      text: 'Every capture moves you up a rank. Six in one life take you to the eighth, and you become a Queen.',
    },
    bars: { power: 2, reach: 3, speed: 3, health: 3, tricky: 1 },
  },
  knight: {
    id: 'knight',
    name: 'Knight',
    role: 'Flanker',
    value: 3,
    blurb: 'Shoots around the corner you are hiding behind.',
    hp: 110,
    run: 5.9,
    sprint: 8.6,
    jump: 8.6,
    armor: 0,
    mag: 6,
    reload: 1.6,
    rate: 1.75,
    dmg: 47,
    range: 48,
    speed: 58,
    spread: 0,
    pierce: 0,
    shot: { name: 'Shoots in an L', text: 'Two parts out, one part across. Aim to send the L up and over cover instead.' },
    q: { name: 'Leap', text: 'Jump over everything and stomp where you land.', cd: 7 },
    f: { name: 'Fork', text: 'Attack up to three enemies at once.', cd: 11 },
    x: { name: 'Cavalry Charge', text: 'Gallop for six seconds, trampling everyone in your way.', cd: 0 },
    passive: { name: 'Hop', text: 'Jump a second time in mid-air. The fastest piece on the board.' },
    bars: { power: 4, reach: 2, speed: 5, health: 3, tricky: 5 },
  },
  bishop: {
    id: 'bishop',
    name: 'Bishop',
    role: 'Marksman',
    value: 3,
    blurb: 'Never goes straight at a problem.',
    hp: 100,
    run: 5.4,
    sprint: 7.7,
    jump: 7.6,
    armor: 0,
    mag: 10,
    reload: 1.5,
    rate: 2.7,
    dmg: 17,
    range: 78,
    speed: 62,
    spread: 0,
    pierce: 0,
    shot: { name: 'Shoots on diagonals', text: 'Two mirrored bolts zig-zag at 45 degrees, meet on the target and ricochet off walls.' },
    q: { name: 'Fianchetto', text: 'Blink along a diagonal. Hold left or right to choose which.', cd: 6 },
    f: { name: 'Consecrate', text: 'Bless a square. Allies heal in it and enemies burn.', cd: 15 },
    x: { name: 'Long Diagonal', text: 'Four beams of light cut across the board in an X.', cd: 0 },
    passive: { name: 'Colour-bound', text: 'Deals 20% more damage to targets standing on your colour of square.' },
    bars: { power: 3, reach: 4, speed: 3, health: 3, tricky: 4 },
  },
  rook: {
    id: 'rook',
    name: 'Rook',
    role: 'Tank',
    value: 5,
    blurb: 'A castle that walks at you in a straight line.',
    hp: 140,
    run: 4.8,
    sprint: 6.7,
    jump: 6.9,
    armor: 0.15,
    mag: 4,
    reload: 1.9,
    rate: 1.15,
    dmg: 64,
    range: 150,
    speed: 170,
    spread: 0,
    pierce: 99,
    shot: { name: 'Shoots in straight lines', text: 'Dead straight, very hard, and through everyone standing on the file.' },
    q: { name: 'Castle', text: 'Charge along a rank or file and leave a stone tower where you stood.', cd: 9 },
    f: { name: 'Rampart', text: 'Raise a battlement in front of you.', cd: 13 },
    x: { name: 'Open Files', text: 'Cannonade in all four straight directions, three times over.', cd: 0 },
    passive: { name: 'Stonework', text: 'Takes 15% less damage and cannot be knocked back.' },
    bars: { power: 5, reach: 5, speed: 1, health: 5, tricky: 1 },
  },
  queen: {
    id: 'queen',
    name: 'Queen',
    role: 'Carry',
    value: 9,
    blurb: 'Rook plus Bishop, minus the armour.',
    hp: 90,
    run: 5.7,
    sprint: 8.1,
    jump: 7.8,
    armor: 0,
    mag: 9,
    reload: 1.6,
    rate: 2.3,
    dmg: 21,
    range: 80,
    speed: 78,
    spread: 0,
    pierce: 0,
    shot: { name: 'Shoots like Rook and Bishop', text: 'One bolt straight down the middle and two weaving on the diagonals around it.' },
    q: { name: 'Royal Dash', text: 'Dash in any of eight directions, untouchable on the way. Two charges.', cd: 6, charges: 2 },
    f: { name: 'Starburst', text: 'Fire in all eight directions at once.', cd: 9 },
    x: { name: 'Her Majesty', text: 'Rise into the air and rain starbursts for four seconds.', cd: 0 },
    passive: { name: 'Every Direction', text: 'Your third hit in a row on the same target is always critical.' },
    bars: { power: 5, reach: 4, speed: 4, health: 1, tricky: 3 },
  },
  king: {
    id: 'king',
    name: 'King',
    role: 'Commander',
    value: 100,
    blurb: 'Reaches exactly one square. Make it count.',
    hp: 150,
    run: 5.0,
    sprint: 7.0,
    jump: 7.2,
    armor: 0.12,
    mag: 5,
    reload: 1.5,
    rate: 1.35,
    dmg: 64,
    range: 11,
    speed: 40,
    spread: 0,
    pierce: 99,
    shot: { name: 'Hits one square around', text: 'A heavy shockwave that reaches one square in every direction, strongest in front.' },
    q: { name: 'Rally', text: 'Call two pawns to fight beside you.', cd: 17 },
    f: { name: 'Check!', text: 'Mark an enemy: slowed, revealed, and taking 25% more damage.', cd: 9 },
    x: { name: 'Royal Edict', text: 'A huge shockwave that stuns everyone nearby.', cd: 0 },
    passive: { name: 'Castling', text: 'A killing blow teleports you to safety instead. Once every two minutes.' },
    bars: { power: 4, reach: 1, speed: 2, health: 5, tricky: 3 },
  },
};
/** Ultimate charge needed, in damage dealt. */
export const ULT_COST = 520;
/** Captures in one life that take a pawn from the second rank to the eighth. */
export const PROMOTE_AT = 6;
