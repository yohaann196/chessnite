/**
 * The earth heaped against the command bunker. The model gives its walls, the bake raises the ground: both take the shape from
 * here. Measures in the building's own frame: x to its left, z out of its door.
 */
export const BERM = { x: 13, back: 21, run: 10.5, top: 7.05, shoulder: 21.5 };
/** how high the earth lies above the level ground, 0 where there is none */
export function bermAt(x: number, z: number) {
  const inside = Math.abs(x) < BERM.x - 0.01 && z > -BERM.back + 0.01;
  // the front wall holds it back
  if (inside || z > -0.99) return 0;
  const t = Math.hypot(Math.max(0, Math.abs(x) - BERM.x), Math.max(0, -BERM.back - z)) / BERM.run;
  return t < 1 ? BERM.top * (1 - t * t * (3 - 2 * t)) : 0;
}
