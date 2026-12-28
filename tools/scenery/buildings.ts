/** Everything that stands in the valley, by name. */
import type { Plan } from './kit.ts';
import * as grand from './grand.ts';
import * as hardware from './hardware.ts';
import * as military from './military.ts';
import * as street from './street.ts';
import * as finds from './finds.ts';
import * as support from './support.ts';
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
/** Big plain faces need fewer corners for their light. */
const CELL: Record<string, number> = {
  dam: 7,
  hangar: 3.2,
  hq: 2.8,
  apron: 9,
  runway: 12,
  runway_09: 12,
  runway_27: 12,
  taxiway: 9,
  airlifter: 3,
};
export const BUILDINGS: Record<string, Prefab> = Object.fromEntries(
  Object.entries({
    ...village,
    ...town,
    ...grand,
    ...works,
    ...street,
    ...things,
    ...support,
    ...finds,
    ...military,
    ...hardware,
  } as Record<string, unknown>)
    .filter(([n, f]) => typeof f === 'function' && !HELPERS().includes(n))
    .map(([n, f]) => [n, { plan: f as Plan, cell: CELL[n] }]),
);
function HELPERS() {
  return [
    'ammoCrate',
    'packingCase',
    'gables',
    'dormer',
    'awning',
    'mansard',
    'railing',
    'column',
    'balustrade',
    'spiral',
    'ruined',
    'bag',
    'crateOf',
    'cotAt',
    'mapAt',
    'screens',
    'radioAt',
    'bags',
    'line',
    'loft',
    'round',
    'wheel',
  ];
}
