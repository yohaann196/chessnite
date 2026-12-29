/** Camouflage nets: how large they are and how the cloth hangs, for the poles and ropes as well as for the cloth itself. */
export const NETS: Record<string, { half: number; up: number; middle: boolean }> = {
  // for people and guns, for a jeep, for a truck
  camonet: { half: 4.4, up: 3.1, middle: true },
  camonet2: { half: 3.3, up: 3.2, middle: false },
  camonet3: { half: 4.6, up: 4.1, middle: false },
};
/** Height of the cloth at a place: taut from pole to pole, slack in between, hanging down past the edge rope. */
export function drape({ half, up, middle }: { half: number; up: number; middle: boolean }, x: number, z: number) {
  const a = Math.min(1, Math.abs(x) / half),
    b = Math.min(1, Math.abs(z) / half),
    slack = 0.3 * (1 - a * a) + 0.3 * (1 - b * b),
    over = Math.max(0, Math.abs(x) - half, Math.abs(z) - half);
  return (
    up -
    slack +
    (middle ? 0.55 * Math.max(0, 1 - Math.hypot(x, z) / 2.2) ** 1.5 : 0) +
    // small unevenness, the same every time
    0.05 * Math.sin(x * 1.9 + z * 0.7) * Math.cos(z * 2.3 - x * 0.4) * (1 - Math.max(a, b) ** 6) -
    over * 1.25
  );
}
