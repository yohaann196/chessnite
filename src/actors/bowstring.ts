import * as THREE from 'three';
import type { GearAsset } from './gear';

const RINGS = 4,
  SIDES = 5,
  R = 0.0016,
  TOP = 0.372,
  BACK = -0.137;
/** The string of a bow, which follows the fingers. It wears the bow's own pictures. */
export class BowString extends THREE.Mesh {
  private p: Float32Array;
  constructor(bow: GearAsset, mat: THREE.Material) {
    const g = new THREE.BufferGeometry(),
      n = RINGS * SIDES,
      p = new Float32Array(n * 3),
      nn = new Float32Array(n * 3),
      uv = new Float32Array(n * 2),
      ix: number[] = [];
    // the cables are the thinnest things at the back of the bow: borrow their spot in the picture
    const src = bow.lods[0].attributes,
      at = { d: 9, u: 0, v: 0 };
    for (let i = 0; i < src.position.count; i++) {
      const d = Math.abs(src.position.getZ(i) + 0.11) + Math.abs(src.position.getY(i) - 0.1);
      if (d < at.d) Object.assign(at, { d, u: src.uv.getX(i), v: src.uv.getY(i) });
    }
    for (let i = 0; i < n; i++) {
      const a = ((i % SIDES) / SIDES) * Math.PI * 2;
      nn[i * 3] = Math.cos(a);
      nn[i * 3 + 2] = Math.sin(a);
      uv[i * 2] = at.u;
      uv[i * 2 + 1] = at.v;
    }
    for (let r = 0; r < RINGS - 1; r++)
      for (let s = 0; s < SIDES; s++) {
        const a = r * SIDES + s,
          b = r * SIDES + ((s + 1) % SIDES);
        ix.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
      }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    // along the string. Without this it would need a shader of its own, made at the moment somebody with a bow comes into sight
    g.setAttribute(
      'tangent',
      new THREE.BufferAttribute(
        new Int8Array(n * 4).map((_, i) => (i % 2 ? 127 : 0)),
        4,
        true,
      ),
    );
    g.setIndex(ix);
    super(g, mat);
    this.p = p;
    this.frustumCulled = false;
    this.pull(BACK);
  }
  /** `z`: where the fingers hold it */
  pull(z: number) {
    const y = [TOP, 0.0675, 0.0575, -TOP],
      d = [BACK, z, z, BACK];
    for (let r = 0; r < RINGS; r++)
      for (let s = 0; s < SIDES; s++) {
        const i = (r * SIDES + s) * 3,
          a = (s / SIDES) * Math.PI * 2;
        this.p[i] = Math.cos(a) * R;
        this.p[i + 1] = y[r];
        this.p[i + 2] = d[r] + Math.sin(a) * R;
      }
    this.geometry.attributes.position.needsUpdate = true;
  }
}
/** Middle of an arrow whose nock is at `z`. */
export const arrowAt = (z: number, out: THREE.Vector3) => out.set(0.002, 0.0665, z + 0.384);
