/**
 * Wires, ropes, aerials, bars: half their thickness in millimetres, in steps, as the corners of a model carry it. Step 0 is
 * everything thicker. Steps 1 to 3 are the wires of a mesh.
 */
export const THIN = [0, 2, 2, 2, 4, 8, 12.5, 20];
/**
 * A wire is never drawn narrower than a pixel. It vanishes once it covers less than this share of the pixel; of a mesh every
 * second wire goes first, then every fourth, or the mesh would turn into a solid sheet far away.
 */
export const GONE = [0, 0.1, 0.2, 0.38, 0.1, 0.1, 0.1, 0.1];
