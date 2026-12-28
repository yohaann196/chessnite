// Finished gear for the game: three levels of detail, small numbers, WebP pictures.
//   node tools/gear/pack.mjs <dir written by build.py> [name…]
import { Document, NodeIO } from '@gltf-transform/core';
import { KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import path from 'node:path';
import { mkdirSync, readdirSync, statSync } from 'node:fs';

const [dir, ...only] = process.argv.slice(2),
  ROOT = path.join(import.meta.dirname, '../../public/assets/gear');
mkdirSync(ROOT, { recursive: true });
const io = new NodeIO().registerExtensions([KHRMeshQuantization]);
/** drawn with their right side towards +x, which is the left of somebody who looks along +z */
const TURNED = /^(rifle|sniper|lmg|launcher|seeker|bow)(_|$)/;
await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;
async function pack(name) {
  const p = (await io.read(path.join(dir, `${name}.glb`))).getRoot().listMeshes()[0].listPrimitives()[0],
    P = p.getAttribute('POSITION').getArray(),
    N = p.getAttribute('NORMAL').getArray(),
    T = p.getAttribute('TEXCOORD_0').getArray(),
    n = P.length / 3,
    full = new Uint32Array(p.getIndices().getArray());
  if (TURNED.test(name)) {
    for (let i = 0; i < n; i++) {
      P[i * 3] *= -1;
      N[i * 3] *= -1;
    }
    for (let i = 0; i < full.length; i += 3) [full[i + 1], full[i + 2]] = [full[i + 2], full[i + 1]];
  }
  const attr = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) attr.set([N[i * 3], N[i * 3 + 1], N[i * 3 + 2], T[i * 2], T[i * 2 + 1]], i * 5);
  const xyz = new Float32Array(P);
  // near: seams of the pictures stay whole; far: they may give way, small loose parts go
  const cut = (from, tris, err, flags = []) =>
    MeshoptSimplifier.simplifyWithAttributes(from, xyz, 3, attr, 5, [0.3, 0.3, 0.3, 0.6, 0.6], null, Math.floor(tris) * 3, err, flags)[0];
  const full0 = full.length / 3,
    near = full0 > 9000 ? cut(full, 9000, 0.02, ['Permissive']) : full,
    mid = cut(near, Math.min(3000, near.length / 9), 0.06, ['Permissive', 'Prune']),
    far = cut(mid, Math.min(700, near.length / 36), 0.25, ['Permissive', 'Prune']),
    lods = [near, mid, far];
  const [remap, unique] = MeshoptEncoder.reorderMesh(new Uint32Array(full), true, true);
  const doc = new Document(),
    buf = doc.createBuffer(),
    scene = doc.createScene(name);
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const pos = new Float32Array(unique * 3),
    nor = new Int8Array(unique * 3),
    uv = new Uint16Array(unique * 2);
  for (let i = 0; i < n; i++) {
    const t = remap[i];
    if (t === 0xffffffff) continue;
    for (let k = 0; k < 3; k++) {
      pos[t * 3 + k] = Math.round(P[i * 3 + k] * 32768) / 32768;
      nor[t * 3 + k] = Math.round(N[i * 3 + k] * 127);
    }
    uv[t * 2] = Math.round(Math.min(1, Math.max(0, T[i * 2])) * 65535);
    uv[t * 2 + 1] = Math.round(Math.min(1, Math.max(0, T[i * 2 + 1])) * 65535);
  }
  const acc = (type, a, norm = false) => doc.createAccessor().setType(type).setArray(a).setNormalized(norm).setBuffer(buf),
    at = { POSITION: acc('VEC3', pos), NORMAL: acc('VEC3', nor, true), TEXCOORD_0: acc('VEC2', uv, true) };
  lods.forEach((ix, l) => {
    const re = Uint16Array.from(ix, (i) => remap[i]),
      prim = doc.createPrimitive().setIndices(acc('SCALAR', re));
    for (const [k, v] of Object.entries(at)) prim.setAttribute(k, v);
    scene.addChild(doc.createNode(`lod${l}`).setMesh(doc.createMesh(`lod${l}`).addPrimitive(prim)));
  });
  await io.write(path.join(ROOT, `${name}.glb`), doc);
  for (const k of ['c', 'n'])
    await sharp(path.join(dir, `${name}_${k}.png`))
      .webp({ quality: 86, alphaQuality: 85, smartSubsample: true, effort: 5 })
      .toFile(path.join(ROOT, `${name}_${k}.webp`));
  const kb = (f) => Math.round(statSync(path.join(ROOT, f)).size / 1024);
  console.log(
    name.padEnd(16),
    lods.map((l) => l.length / 3).join('/'),
    'triangles,',
    kb(`${name}.glb`),
    '+',
    kb(`${name}_c.webp`),
    '+',
    kb(`${name}_n.webp`),
    'KB',
  );
}
await Promise.all(
  (only.length
    ? only
    : readdirSync(dir)
        .filter((f) => f.endsWith('.glb'))
        .map((f) => f.slice(0, -4))
  ).map(pack),
);
