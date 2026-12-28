import { CAMPS, POI } from './world.ts';

/** Meridian soldiers who hold a place. Where they stand follows from what is built there. */
export interface Garrison {
  id: string;
  name: string;
  x: number;
  z: number;
  /** metres within which they have their posts */ r: number;
  tier: number;
  /** who, most important first */ units: string[];
}
const N = 'rifleman',
  S = 'scout',
  M = 'marksman',
  H = 'heavy',
  G = 'bomber',
  O = 'officer';
const at = (id: string, units: string[], o: Partial<Garrison> = {}): Garrison => {
  const p = POI[o.id && POI[o.id] ? o.id : id];
  return { id, name: p.name, x: p.x, z: p.z, r: p.r, tier: p.tier, units, ...o };
};
const CAMP_UNITS: Record<number, string[]> = {
  1: [N, N, S, N],
  2: [H, N, N, S, M],
  3: [H, O, N, N, S, M],
  4: [H, O, N, N, G, S, M],
};
export const GARRISONS: Garrison[] = [
  at('sidings', [O, N, N, S, N, S, N], { r: 40 }),
  at('farm', [N, S, N, N, S, H], { r: 46 }),
  at('brannoc', [O, M, N, N, H, S, N, N], { r: 38 }),
  // the town has three of them, so that one street does not wake the next
  { id: 'harrow', name: 'Harrow, the square', x: 2, z: 4, r: 30, tier: 2, units: [O, H, N, N, M, S, N, N] },
  { id: 'harrow_w', name: 'Harrow, West Street', x: -38, z: -2, r: 24, tier: 2, units: [N, H, N, S, M] },
  { id: 'harrow_n', name: 'Harrow, Bridge Street', x: 2, z: -44, r: 24, tier: 2, units: [H, N, S, N, G] },
  at('intake', [N, S, N], { r: 16 }),
  at('abbey', [O, H, N, M, N, S, G, N, N], { r: 40 }),
  at('quarry', [O, H, M, N, G, N, S, N, N, H], { r: 38 }),
  at('moss', [O, N, S, N, M, N, N], { r: 36 }),
  at('sawmill', [H, O, N, N, S, N, G], { r: 28 }),
  at('dam', [O, H, M, N, S, N, G, M], { r: 44 }),
  at('gair', [O, H, H, M, M, N, N, G, S, N, N, N], { r: 46 }),
  at('ardlair', [O, O, H, H, M, N, N, G, S, S, N, N], { r: 50 }),
  at('falls', [N, M, S, N], { r: 18 }),
  at('station', [O, H, M, N, N, G, S, M], { r: 26 }),
  { id: 'airfield', name: 'Kestrel Airfield, hangars', x: 110, z: -312, r: 52, tier: 5, units: [O, H, H, M, N, N, G, S, N, N, S] },
  { id: 'bunker', name: 'Kestrel Airfield, bunker', x: 120, z: -360, r: 34, tier: 5, units: [O, H, H, G, N, N, M, S, N] },
  ...CAMPS.map((c, i): Garrison => ({
    id: c.id,
    name: `Outpost ${i + 1}`,
    x: c.x,
    z: c.z,
    r: 14,
    tier: c.tier,
    units: CAMP_UNITS[c.tier],
  })),
];
export const GARRISON: Record<string, Garrison> = Object.fromEntries(GARRISONS.map((g) => [g.id, g]));

/** Health and damage of the other side, by level: 1 at the start, 10 for the last mission or a veteran operation. */
export const foeHp = (level: number) => 0.72 + 0.055 * level;
export const foeDmg = (level: number) => 0.3 + 0.04 * level;
