// Shrink the Blender exports: quantised normals/uvs/weights and an 8-bit `_DATA` (slot, cape, atlas).
//   node tools/assets/pack_characters.mjs <in-dir> [piece...]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, weld } from '@gltf-transform/functions';
import path from 'node:path';
import { statSync } from 'node:fs';

const [dir, ...only] = process.argv.slice(2);
const OUT = path.join(import.meta.dirname, '../../public/assets/characters');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const piece of only.length ? only : ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king']) {
  const doc = await io.read(path.join(dir, `${piece}.glb`));
  const root = doc.getRoot();
  const tris = [];
  for (const mesh of root.listMeshes())
    for (const prim of mesh.listPrimitives()) {
      for (const s of prim.listSemantics()) if (/^(COLOR|TEXCOORD_[1-9]|TANGENT|JOINTS_1|WEIGHTS_1)/.test(s)) prim.setAttribute(s, null);
      const src = prim.getAttribute('_DATA');
      const a = src.getArray();
      const n = src.getCount();
      const d = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) {
        d[i * 4] = Math.round(a[i * 3]);
        d[i * 4 + 1] = Math.round(a[i * 3 + 1] * 255);
        d[i * 4 + 2] = Math.round(a[i * 3 + 2] * 255);
      }
      prim.setAttribute('_DATA', doc.createAccessor().setType('VEC4').setArray(d).setBuffer(root.listBuffers()[0]));
      prim.setMaterial(null);
      tris.push(prim.getIndices().getCount() / 3);
    }
  for (const m of root.listMaterials()) m.dispose();
  for (const t of root.listTextures()) t.dispose();
  await doc.transform(
    weld(),
    quantize({ pattern: /^(NORMAL|TEXCOORD_0|WEIGHTS_0)$/, quantizeNormal: 10, quantizeTexcoord: 14 }),
    dedup(),
    prune(),
  );
  const out = path.join(OUT, `${piece}.glb`);
  await io.write(out, doc);
  console.log(
    piece,
    tris.join('/'),
    'tris',
    statSync(out).size,
    'bytes',
    'bones',
    root.listSkins()[0].listJoints().length,
    'skins',
    root.listSkins().length,
  );
}
