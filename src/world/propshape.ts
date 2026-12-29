import * as THREE from 'three';
import { PROPS } from '../data/props.ts';
import type { PackEntry } from './meshpack.ts';
import type { Physics, Shape } from './physics.ts';

const c = new THREE.Vector3(),
  h = new THREE.Vector3(),
  p = new THREE.Vector3(),
  q = new THREE.Quaternion(),
  s = new THREE.Vector3();
/** Register the simple collider of a breakable prop. */
export function addPropShape(ph: Physics, name: string, e: PackEntry, m: THREE.Matrix4, ref: unknown): Shape | null {
  const info = PROPS[name];
  if (!info || info.shape === 'none') return null;
  const bb = (e.col ?? e.meshes[0]).boundingBox!;
  m.decompose(p, q, s);
  const top = info.top ?? bb.max.y;
  h.set((bb.max.x - bb.min.x) / 2, (top - Math.max(bb.min.y, -0.4)) / 2, (bb.max.z - bb.min.z) / 2);
  c.set((bb.max.x + bb.min.x) / 2, (top + Math.max(bb.min.y, -0.4)) / 2, (bb.max.z + bb.min.z) / 2);
  h.multiply(s).multiplyScalar(info.shrink ?? 1);
  c.applyMatrix4(m);
  if (info.shape === 'cyl') return ph.addCylinder(c.x, c.y - h.y, c.z, Math.max(0.12, Math.min(h.x, h.z)), h.y * 2, info.mat, ref);
  h.x = Math.max(h.x, 0.08);
  h.z = Math.max(h.z, 0.08);
  const shape = ph.addBox(c, h, q, info.mat, ref);
  shape.open = info.open;
  return shape;
}
