/** Everything that stands on the island, by name. */
import type { Plan } from './kit.ts';
import * as grand from './grand.ts';
import * as street from './street.ts';
import * as things from './things.ts';
import * as town from './town.ts';
import * as village from './village.ts';
import * as works from './works.ts';

export interface Prefab {
  plan: Plan;
  seed?: number;
  /** longest edge a face may have before it is divided for the baked light */
  cell?: number;
  /** drawn turning, on its own */
  loose?: boolean;
}
export const BUILDINGS: Record<string, Prefab> = Object.fromEntries(
  Object.entries({ ...village, ...town, ...grand, ...works, ...street, ...things } as Record<string, unknown>)
    .filter(([n, f]) => typeof f === 'function' && !HELPERS().includes(n))
    .map(([n, f]) => [n, { plan: f as Plan }]),
);
function HELPERS() {
  return ['gables', 'dormer', 'awning', 'mansard', 'railing', 'column', 'balustrade', 'spiral', 'ruined', 'gourd'];
}
