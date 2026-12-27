/** Shared data types. Nothing in `src/data` may import the renderer. */

export type HeroId = 'hood' | 'mulan' | 'red' | 'nemo' | 'drac' | 'frost' | 'henry' | 'bunyan' | 'icarus';
export const HEROES: HeroId[] = ['mulan', 'hood', 'red', 'nemo', 'drac', 'frost', 'henry', 'bunyan', 'icarus'];

/** How well a weapon has been looked after and what has been fitted to it. */
export type Grade = 0 | 1 | 2 | 3 | 4;
export const GRADES: { name: string; color: string }[] = [
  { name: 'Worn', color: '#9b9d98' },
  { name: 'Service', color: '#d6d5cf' },
  { name: 'Refitted', color: '#a9bd9b' },
  { name: 'Match', color: '#8fb0c9' },
  { name: 'Custom', color: '#e0a13c' },
];
/** damage with a better weapon */
export const gradeMul = (g: number) => 1 + g * 0.09;
