import { LAYOUT } from '../../src/data/layout.ts';

const placed = new Set(LAYOUT.filter((l) => l.tag !== 'blades').map((l) => l.p)),
  /** also drawn on their own, away from the rest of the world */ own = new Set(['airlifter', 'heli']);
/** Whether the finest shape of a model may come while the game already runs: large, and only ever drawn with the world. */
export const later = (name: string, corners: number) => corners >= 2500 && placed.has(name) && !own.has(name);
