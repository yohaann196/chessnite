// Prefab GLB -> meshpack with LODs.  node tools/assets/pack_structures.mjs <structures.glb>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import path from 'node:path';
import { compact, writePack } from './meshpack.mjs';
await MeshoptSimplifier.ready;
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(process.argv[2]);
const geoms = [],
  rows = [];
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const prim = mesh.listPrimitives()[0];
  const name = node.getName();
  const pos = new Float32Array(prim.getAttribute('POSITION').getArray()),
    I = new Uint32Array(prim.getIndices().getArray());
  if (name.endsWith('_col')) {
    geoms.push(compact({ name: name.slice(0, -4), kind: 'col', pos }, I));
    continue;
  }
  const nor = prim.getAttribute('NORMAL').getArray(),
    uv = prim.getAttribute('TEXCOORD_0').getArray(),
    d = prim.getAttribute('_DATA').getArray(),
    color = prim.getAttribute('_TINT').getArray();
  const V = pos.length / 3;
  const data = new Float32Array(V * 2);
  for (let i = 0; i < V; i++) {
    data[i * 2] = d[i * 3];
    data[i * 2 + 1] = d[i * 3 + 1] * 255;
  }
  const base = { name, kind: 'mesh', pos, nor, uv, data, color };
  const T = I.length / 3;
  const lods = [I];
  if (T > 260) {
    const A = new Float32Array(V * 5);
    for (let i = 0; i < V; i++) A.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]], i * 5);
    for (const [ratio, err, flags] of [
      [0.28, 0.012, ['Prune']],
      [0.055, 0.045, ['Prune', 'Permissive']],
    ]) {
      const target = Math.max(120, Math.floor(T * ratio)) * 3;
      const [ix] = MeshoptSimplifier.simplifyWithAttributes(I, pos, 3, A, 5, [0.35, 0.35, 0.35, 0.12, 0.12], null, target, err, flags);
      lods.push(ix.length < lods.at(-1).length ? ix : lods.at(-1));
    }
  }
  lods.forEach((ix, l) => geoms.push({ ...compact(base, ix), lod: l }));
  rows.push(`${name} ${lods.map((x) => x.length / 3).join('/')}`);
}
writePack(path.join(import.meta.dirname, '../../public/assets/world/structures.bin'), geoms);
