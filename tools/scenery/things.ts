/** Pavements, a wooden bridge, and what the player builds. */
import { P, type Plan } from './kit.ts';
import { beam, shadeOf } from './parts.ts';
import { OAKEN } from './village.ts';

const oak = P('planks', OAKEN);

/** Ten metres of pavement with its kerb towards +z. */
export const pave: Plan = (k) => {
  k.box([10, 0.35, 2.3], [0, -0.045, -0.1], P('slab', '#d2ccbf'), { fix: true, skip: 'yZxX' });
  for (let i = 0; i < 10; i++)
    k.box([k.lod ? 1 : 0.991, 0.36, 0.2], [-4.5 + i, -0.05, 1.15], P('granite', shadeOf('#c9c4b8', 0.94 + k.rnd() * 0.1)), { skip: 'yz' });
  // mortar between the kerbstones
  if (!k.lod) k.box([10, 0.35, 0.19], [0, -0.053, 1.147], P('slab', '#8d877a'), { fix: true, skip: 'yzxX' });
  if (k.solid) k.cbox([10, 0.35, 2.5], [0, -0.045, 0]);
};
const timber = P('planks', '#b99a70'),
  timber2 = P('planks', '#a58660');
/** Small wooden bridge, 9 m along z. */
export const footbridge: Plan = (k) => {
  const y = (z: number) => 0.55 * (1 - (z / 4.5) ** 2) + 0.12;
  for (let i = 0; i < 30; i++) {
    const z = -4.35 + i * 0.3;
    k.box([1.9, 0.06, 0.27], [0, y(z), z], i % 4 ? timber : timber2, { rx: ((-1.1 * z) / 20.25) * -57.3, fix: true });
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 6; i++) {
      const a = -4.5 + i * 1.5,
        b = a + 1.5;
      beam(k, [s * 0.8, y(a) - 0.17, a], [s * 0.8, y(b) - 0.17, b], 0.16, 0.24, oak);
      k.box([0.1, 1.2, 0.1], [s * 0.98, y(a) + 0.4, a], oak);
      beam(k, [s * 0.98, y(a) + 0.95, a], [s * 0.98, y(b) + 0.95, b], 0.09, 0.06, oak);
      if (k.lod < 2) beam(k, [s * 0.98, y(a) + 0.5, a], [s * 0.98, y(b) + 0.5, b], 0.06, 0.05, oak);
      if (i === 5) k.box([0.1, 1.2, 0.1], [s * 0.98, y(b) + 0.4, b], oak);
      if (k.solid) k.cbox([0.12, 1.3, 1.5], [s * 0.98, (y(a) + y(b)) / 2 + 0.45, (a + b) / 2], true);
    }
  if (k.solid)
    for (let i = 0; i < 6; i++) {
      const a = -4.5 + i * 1.5;
      k.cpoly([
        [-1, y(a), a],
        [-1, y(a + 1.5), a + 1.5],
        [1, y(a + 1.5), a + 1.5],
        [1, y(a), a],
      ]);
    }
};
