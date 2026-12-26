// Pack weapons.glb / chessmen.glb the same way as the characters.  node tools/assets/pack_gear.mjs <in-dir>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, weld } from '@gltf-transform/functions';
import path from 'node:path';
import { statSync } from 'node:fs';
const dir = process.argv[2];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const name of ['weapons', 'chessmen']) {
  const doc = await io.read(path.join(dir, `${name}.glb`));
  const root = doc.getRoot();
  for (const mesh of root.listMeshes())
    for (const prim of mesh.listPrimitives()) {
      for (const s of prim.listSemantics()) if (/^(COLOR|TEXCOORD_[1-9]|TANGENT)/.test(s)) prim.setAttribute(s, null);
      const src = prim.getAttribute('_DATA');
      const a = src.getArray(),
        n = src.getCount(),
        d = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) d[i * 4] = Math.round(a[i * 3]);
      prim.setAttribute('_DATA', doc.createAccessor().setType('VEC4').setArray(d).setBuffer(root.listBuffers()[0]));
      prim.setMaterial(null);
    }
  for (const m of root.listMaterials()) m.dispose();
  await doc.transform(weld(), quantize({ pattern: /^(NORMAL|TEXCOORD_0)$/, quantizeNormal: 10 }), dedup(), prune());
  const out = path.join(import.meta.dirname, '../../public/assets/characters', `${name}.glb`);
  await io.write(out, doc);
  console.log(
    name,
    statSync(out).size,
    root
      .listNodes()
      .map((n) => n.getName())
      .join(' '),
  );
}
