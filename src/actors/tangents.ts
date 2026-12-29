import * as THREE from 'three';

/**
 * Which way the pictures lie on a model, corner by corner, for the relief of cloth and skin. Without it a shader has to
 * work that out from neighbouring pixels. Then it jumps from one triangle to the next, and a cheek shows its edges.
 * All levels of detail share their corners, so the finest one speaks for all.
 */
export function* tangents(lods: THREE.BufferGeometry[]): Generator<void, void, void> {
  const { attributes: at, index } = lods[0],
    { position: P, normal: N, uv: U } = at,
    ix = index!.array,
    sum = new Float32Array(P.count * 6),
    p = [0, 1, 2].map(() => new THREE.Vector3()),
    q = [0, 1, 2].map(() => new THREE.Vector2()),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    t = new THREE.Vector3(),
    s = new THREE.Vector3(),
    n = new THREE.Vector3();
  for (let i = 0; i < ix.length; i += 3) {
    if (i % 6000 === 0) yield;
    for (let k = 0; k < 3; k++) {
      p[k].fromBufferAttribute(P, ix[i + k]);
      q[k].fromBufferAttribute(U as THREE.BufferAttribute, ix[i + k]);
    }
    a.subVectors(p[1], p[0]);
    b.subVectors(p[2], p[0]);
    const u1 = q[1].x - q[0].x,
      v1 = q[1].y - q[0].y,
      u2 = q[2].x - q[0].x,
      v2 = q[2].y - q[0].y,
      turn = Math.sign(u1 * v2 - u2 * v1);
    if (!turn) continue;
    t.set(a.x * v2 - b.x * v1, a.y * v2 - b.y * v1, a.z * v2 - b.z * v1)
      .multiplyScalar(turn)
      .normalize();
    s.set(b.x * u1 - a.x * u2, b.y * u1 - a.y * u2, b.z * u1 - a.z * u2)
      .multiplyScalar(turn)
      .normalize();
    for (let k = 0; k < 3; k++) {
      // a corner counts by its angle, however a face happens to be cut into triangles
      a.subVectors(p[(k + 1) % 3], p[k]);
      b.subVectors(p[(k + 2) % 3], p[k]);
      const w = a.angleTo(b),
        o = ix[i + k] * 6;
      sum[o] += t.x * w;
      sum[o + 1] += t.y * w;
      sum[o + 2] += t.z * w;
      sum[o + 3] += s.x * w;
      sum[o + 4] += s.y * w;
      sum[o + 5] += s.z * w;
    }
  }
  const out = new Int8Array(P.count * 4);
  for (let i = 0; i < P.count; i++) {
    if (i % 4000 === 0) yield;
    n.fromBufferAttribute(N, i).normalize();
    t.fromArray(sum, i * 6);
    t.addScaledVector(n, -t.dot(n));
    if (t.lengthSq() < 1e-8) t.set(n.y, n.z, n.x).cross(n);
    t.normalize();
    const side = b.crossVectors(n, t).dot(s.fromArray(sum, i * 6 + 3)) < 0 ? -127 : 127;
    out.set([Math.round(t.x * 127), Math.round(t.y * 127), Math.round(t.z * 127), side], i * 4);
  }
  const done = new THREE.BufferAttribute(out, 4, true);
  for (const g of lods) g.setAttribute('tangent', done);
}
