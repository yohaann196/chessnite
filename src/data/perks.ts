/** Training: every level gives one point. */
export type PerkId = 'aim' | 'head' | 'plates' | 'fitness' | 'armour' | 'drills' | 'signals' | 'legs' | 'medic' | 'scrounger';
export interface Perk {
  id: PerkId;
  name: string;
  text: string;
  per: string;
  icon: string;
}
export const PERK_MAX = 3;
export const PERKS: Perk[] = [
  { id: 'aim', name: 'Marksmanship', text: 'Hours on the range.', per: '7% more damage', icon: 'aim' },
  { id: 'head', name: 'Anatomy', text: 'Know where to aim.', per: '15% more damage on heads', icon: 'skull' },
  { id: 'drills', name: 'Drills', text: 'Reload in the dark, reload in the rain.', per: '14% faster reload', icon: 'reload' },
  { id: 'signals', name: 'Signals', text: 'Your equipment is ready again sooner.', per: '12% faster equipment', icon: 'radio' },
  { id: 'plates', name: 'Better plates', text: 'Ceramic instead of steel.', per: '6% less damage taken', icon: 'plate' },
  { id: 'fitness', name: 'Fitness', text: 'Up at five. Every day.', per: '20 more health', icon: 'heart' },
  {
    id: 'armour',
    name: 'Armourer',
    text: 'Plates get mended between fights.',
    per: '20 more armour, slowly repairs itself',
    icon: 'shield',
  },
  { id: 'legs', name: 'Long marches', text: 'You stop noticing the pack.', per: '5% faster on foot', icon: 'boot' },
  { id: 'medic', name: 'Field dressing', text: 'Patch up on the move.', per: '8 health back for each takedown', icon: 'cross' },
  { id: 'scrounger', name: 'Scrounger', text: 'There is always something in the back.', per: '25% more cash, better finds', icon: 'crate' },
];
/** Experience needed for a level, and the level somebody has. */
export const xpFor = (level: number) => Math.round(120 * (level - 1) + 30 * (level - 1) * (level - 2));
export function levelOf(xp: number) {
  let l = 1;
  while (l < 60 && xp >= xpFor(l + 1)) l++;
  return l;
}
const RANKS: [number, string][] = [
  [45, 'Colonel'],
  [38, 'Major'],
  [31, 'Captain'],
  [25, 'Lieutenant'],
  [20, 'Warrant officer'],
  [15, 'Staff sergeant'],
  [10, 'Sergeant'],
  [6, 'Corporal'],
  [3, 'Private first class'],
  [1, 'Private'],
];
export const rankOf = (level: number) => RANKS.find(([l]) => level >= l)![1];
