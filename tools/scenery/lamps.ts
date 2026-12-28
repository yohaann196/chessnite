/** Where the lamps of a building or prop are, how strongly they shine and how far: for the light the valley's bake lays round them. */
import { Kit, type Glim } from './kit.ts';
import { BUILDINGS } from './buildings.ts';

const known = new Map<string, Glim[]>();
export function lampsOf(name: string): Glim[] {
  let l = known.get(name);
  if (l) return l;
  const d = BUILDINGS[name];
  if (!d) known.set(name, (l = []));
  else {
    const k = new Kit(0, d.seed ?? 1);
    d.plan(k);
    // lamps in rooms also reach out through open doors
    const inside = k.lamps
      .filter((q) => !k.glims.some((g) => g.at.distanceTo(q.at) < 0.8))
      .map((q): Glim => ({ at: q.at, p: q.r * 9, r: Math.min(14, q.r * 2.4), c: '#ffd0a0', d: null, in: true }));
    known.set(name, (l = [...k.glims, ...inside]));
  }
  return l;
}
