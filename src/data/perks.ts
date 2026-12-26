/** Openings: the skill tree. Every level gives one point. */
export type PerkId =
  'sicilian' | 'carokann' | 'ruylopez' | 'kingsindian' | 'queensgambit' | 'london' | 'italian' | 'friedliver' | 'vienna' | 'english';
export interface Perk {
  id: PerkId;
  name: string;
  text: string;
  per: string;
  glyph: string;
  color: string;
}
export const PERK_MAX = 3;
export const PERKS: Perk[] = [
  { id: 'sicilian', name: 'Sicilian Defence', text: 'Fight fire with fire.', per: '+7% damage', glyph: '♞', color: '#ff6a4a' },
  {
    id: 'friedliver',
    name: 'Fried Liver Attack',
    text: 'Sacrifice first, think later.',
    per: '+7% critical chance',
    glyph: '♝',
    color: '#ffb02e',
  },
  { id: 'carokann', name: 'Caro-Kann', text: 'Solid. Annoyingly solid.', per: '-6% damage taken', glyph: '♜', color: '#8fa3b8' },
  { id: 'london', name: 'London System', text: 'The same setup every single time.', per: '+20 max health', glyph: '♟', color: '#5ec46b' },
  {
    id: 'kingsindian',
    name: 'King’s Indian',
    text: 'Castle early, castle often.',
    per: '+20 max shield, shield regenerates',
    glyph: '♚',
    color: '#4fb3ff',
  },
  {
    id: 'ruylopez',
    name: 'Ruy Lopez',
    text: 'Quick development of the reload hand.',
    per: '+14% reload speed',
    glyph: '♗',
    color: '#c9a0ff',
  },
  {
    id: 'english',
    name: 'English Opening',
    text: 'Tea first. Then abilities.',
    per: '+12% ability recharge',
    glyph: '♛',
    color: '#ff8fd0',
  },
  {
    id: 'italian',
    name: 'Italian Game',
    text: 'Fast, open and slightly reckless.',
    per: '+5% movement speed',
    glyph: '♘',
    color: '#7de0b0',
  },
  {
    id: 'vienna',
    name: 'Vienna Gambit',
    text: 'Take, and take back.',
    per: '3% of damage returns as health',
    glyph: '♕',
    color: '#ff5a7a',
  },
  {
    id: 'queensgambit',
    name: 'Queen’s Gambit',
    text: 'Accept every pawn on offer.',
    per: '+25% coins, better chest loot',
    glyph: '♙',
    color: '#ffd23f',
  },
];
export const levelOf = (elo: number) => Math.max(1, Math.floor((elo - 800) / 100) + 1);
const TITLES: [number, string][] = [
  [2600, 'Super Grandmaster'],
  [2400, 'Grandmaster'],
  [2200, 'International Master'],
  [2000, 'Candidate Master'],
  [1800, 'Expert'],
  [1600, 'Tournament Player'],
  [1400, 'Club Champion'],
  [1200, 'Club Player'],
  [1000, 'Coffeehouse Regular'],
  [0, 'Beginner'],
];
export const titleOf = (elo: number) => TITLES.find(([e]) => elo >= e)![1];
