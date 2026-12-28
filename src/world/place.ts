import * as THREE from 'three';
import type { Placed } from '../data/layout.ts';

const q1 = new THREE.Quaternion(),
  q2 = new THREE.Quaternion(),
  v = new THREE.Vector3(),
  s = new THREE.Vector3(),
  ax = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const RAD = Math.PI / 180;
/** Prefabs marked `abs` or tagged water, flat or bridge sit at an absolute height instead of on the ground. */
export const isAbsolute = (p: Placed) => !!p.abs || p.tag === 'water' || p.tag === 'flat' || p.tag === 'bridge';
/** World matrix of a placed prefab; the baker and the game share it. */
export function placeMatrix(p: Placed, ground: (x: number, z: number) => number, out = new THREE.Matrix4()) {
  v.set(p.x, (isAbsolute(p) ? 0 : ground(p.x, p.z)) + (p.y ?? 0), p.z);
  q1.setFromAxisAngle(UP, p.ry * RAD);
  if (p.tilt) {
    const a = (p.tiltDir ?? 0) * RAD;
    ax.set(Math.cos(a), 0, -Math.sin(a));
    q1.premultiply(q2.setFromAxisAngle(ax, p.tilt * RAD));
  }
  if (p.lie) {
    const g = 1.4;
    ax.set(ground(p.x - g, p.z) - ground(p.x + g, p.z), 2 * g, ground(p.x, p.z - g) - ground(p.x, p.z + g)).normalize();
    q1.premultiply(q2.setFromUnitVectors(UP, ax));
  }
  if (Array.isArray(p.s)) s.set(p.s[0], p.s[1], p.s[2]);
  else s.setScalar(p.s ?? 1);
  if (!p.rake) return out.compose(v, q1, s);
  // both ends on the ground, so that the next piece carries on where this one stops
  const h = 2 * s.x,
    c = Math.cos(p.ry * RAD) * h,
    n = Math.sin(p.ry * RAD) * h,
    a = ground(p.x + c, p.z - n),
    b = ground(p.x - c, p.z + n);
  v.y = (a + b) / 2 + (p.y ?? 0);
  out.compose(v, q1, s);
  out.elements[1] += ((a - b) / (2 * h)) * s.x;
  return out;
}
