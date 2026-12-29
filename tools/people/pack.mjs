// Second half of the people pipeline: standard bone names, a rest pose that matches the animation library, lighter
// versions for distance, and web textures.
//   node tools/people/pack.mjs <dir written by assemble.py> [look...]
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import * as THREE from 'three';
import sharp from 'sharp';
import path from 'node:path';
import { mkdirSync, readdirSync, statSync } from 'node:fs';

const [dir, ...only] = process.argv.slice(2);
const ROOT = path.join(import.meta.dirname, '../../public/assets/people');
mkdirSync(ROOT, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;

// ---------------------------------------------------------------- bones
const PARENT = { pelvis: null, spine_01: 'pelvis', spine_02: 'spine_01', spine_03: 'spine_02', neck_01: 'spine_03', Head: 'neck_01' };
const FROM = {
  'Bip01 Pelvis': 'pelvis',
  'Bip01 Spine': 'spine_01',
  'Bip01 Spine1': 'spine_02',
  'Bip01 Spine2': 'spine_03',
  'Bip01 Neck': 'neck_01',
  'Bip01 Head': 'Head',
  'Bip01 MJaw': 'jaw',
  'Bip01 REye': 'eye_r',
  'Bip01 LEye': 'eye_l',
  'Bip01 REyeBlinkTop': 'lid_r',
  'Bip01 LEyeBlinkTop': 'lid_l',
};
for (const f of ['jaw', 'eye_r', 'eye_l', 'lid_r', 'lid_l']) PARENT[f] = 'Head';
for (const [S, s] of [
  ['L', '_l'],
  ['R', '_r'],
]) {
  const add = (from, to, parent) => {
    FROM[`Bip01 ${S} ${from}`] = to + s;
    PARENT[to + s] = parent === 'spine_03' || parent === 'pelvis' ? parent : parent + s;
  };
  add('Clavicle', 'clavicle', 'spine_03');
  add('UpperArm', 'upperarm', 'clavicle');
  add('Forearm', 'lowerarm', 'upperarm');
  add('Hand', 'hand', 'lowerarm');
  add('Thigh', 'thigh', 'pelvis');
  add('Calf', 'calf', 'thigh');
  add('Foot', 'foot', 'calf');
  add('Toe0', 'ball', 'foot');
  ['thumb', 'index', 'middle', 'ring', 'pinky'].forEach((n, i) => {
    add(`Finger${i}`, `${n}_01`, 'hand');
    add(`Finger${i}1`, `${n}_02`, `${n}_01`);
    add(`Finger${i}2`, `${n}_03`, `${n}_02`);
  });
}
const NAMES = Object.keys(PARENT);
const depth = (n) => (PARENT[n] ? depth(PARENT[n]) + 1 : 0);
NAMES.sort((a, b) => depth(a) - depth(b));

const norm = (n) => n.replace(/[_.]/g, ' ').replace(/\s+/g, ' ').trim();
const FROMN = Object.fromEntries(Object.entries(FROM).map(([k, v]) => [norm(k), v]));

// rest pose of the animation library, in world space
const animDoc = await io.read(path.join(ROOT, 'anims.glb'));
const A = {};
for (const n of animDoc.getRoot().listNodes()) A[n.getName()] = new THREE.Vector3(...n.getWorldTranslation());

const swing = (from, to) => new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
const AIM = {}; // bone -> child that shows its direction
for (const s of ['_l', '_r']) {
  AIM[`upperarm${s}`] = `lowerarm${s}`;
  AIM[`lowerarm${s}`] = `hand${s}`;
  AIM[`thigh${s}`] = `calf${s}`;
  AIM[`calf${s}`] = `foot${s}`;
  for (const f of ['thumb', 'index', 'middle', 'ring', 'pinky']) {
    AIM[`${f}_01${s}`] = `${f}_02${s}`;
    AIM[`${f}_02${s}`] = `${f}_03${s}`;
  }
}
/** Orientation of a hand from its knuckles: fingers forward, back of the hand up. */
function palm(P, s) {
  const f = P[`middle_01${s}`].clone().sub(P[`hand${s}`]).normalize();
  const across = P[`index_01${s}`].clone().sub(P[`pinky_01${s}`]);
  const up = new THREE.Vector3().crossVectors(f, across).normalize();
  const side = new THREE.Vector3().crossVectors(up, f);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, f));
}

/** Turn the bind pose into the pose the clips were made for. Returns world rotations and the hip height. */
function reference(B) {
  const D = {},
    q = {},
    P = Object.fromEntries(NAMES.map((n) => [n, B[n].p]));
  for (const n of NAMES) {
    const up = PARENT[n] ? D[PARENT[n]] : new THREE.Quaternion();
    let d = up.clone();
    const s = n.slice(-2);
    if (AIM[n]) {
      const dir = P[AIM[n]].clone().sub(P[n]).applyQuaternion(up);
      d = swing(dir, A[AIM[n]].clone().sub(A[n])).multiply(up);
    } else if (/^hand_/.test(n)) d = palm(A, s).multiply(palm(P, s).invert());
    else if (/^foot_/.test(n)) {
      // soles stay flat, only the heading changes
      const h = (Q) => Math.atan2(Q[`ball${s}`].x - Q[`foot${s}`].x, Q[`ball${s}`].z - Q[`foot${s}`].z);
      d = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h(A) - h(P));
    }
    D[n] = d;
    q[n] = d.clone().multiply(B[n].q);
  }
  // how high the hips are once the legs are straight
  let y = P.pelvis.y;
  const at = { pelvis: P.pelvis.clone() };
  for (const n of ['thigh_l', 'calf_l', 'foot_l']) at[n] = P[n].clone().sub(P[PARENT[n]]).applyQuaternion(D[PARENT[n]]).add(at[PARENT[n]]);
  y += P.foot_l.y - at.foot_l.y;
  return { q, y };
}

const r4 = (v) => Math.round(v * 16384) / 16384;
/** Glass has no relief: at the rim of a lens the baked one tears up what is mirrored in it. */
async function smoothGlass(file) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += info.channels) if (data[i + 2] < 28) data[i] = data[i + 1] = 128;
  return sharp(data, { raw: info }).png({ compressionLevel: 1 }).toBuffer();
}
async function pack(name) {
  const raw = await io.read(path.join(dir, `${name}.glb`)),
    R = raw.getRoot(),
    skin = R.listSkins()[0],
    joints = skin.listJoints(),
    ibm = skin.getInverseBindMatrices();
  const B = {},
    slot = {};
  joints.forEach((j, i) => {
    const m = new THREE.Matrix4().fromArray(ibm.getElement(i, [])).invert(),
      p = new THREE.Vector3(),
      q = new THREE.Quaternion(),
      s = new THREE.Vector3();
    m.decompose(p, q, s);
    const to = FROMN[norm(j.getName())];
    if (to) B[to] = { p, q };
    // everything else follows its nearest kept parent
    let k = j,
      t = to;
    while (!t && k) {
      k = k.getParentNode();
      t = k ? FROMN[norm(k.getName())] : 'pelvis';
    }
    slot[i] = NAMES.indexOf(t);
  });
  for (const n of NAMES) if (!B[n]) throw new Error(`${name}: no bone ${n}`);
  const ref = reference(B);

  const doc = new Document(),
    buf = doc.createBuffer();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const scene = doc.createScene('person'),
    top = doc.createNode('person');
  scene.addChild(top);
  const node = {};
  for (const n of NAMES) {
    const par = PARENT[n],
      o = doc.createNode(n);
    const t = par ? B[n].p.clone().sub(B[par].p).applyQuaternion(B[par].q.clone().invert()) : B[n].p.clone().setY(ref.y);
    const q = par ? ref.q[par].clone().invert().multiply(ref.q[n]) : ref.q[n];
    o.setTranslation(t.toArray()).setRotation(q.normalize().toArray());
    (par ? node[par] : top).addChild(o);
    node[n] = o;
  }
  const inv = new Float32Array(NAMES.length * 16);
  NAMES.forEach((n, i) =>
    new THREE.Matrix4()
      .compose(B[n].p, B[n].q, new THREE.Vector3(1, 1, 1))
      .invert()
      .toArray(inv, i * 16),
  );
  const sk = doc.createSkin('person').setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(inv).setBuffer(buf));
  for (const n of NAMES) sk.addJoint(node[n]);
  sk.setSkeleton(node.pelvis);

  // ---- mesh
  const prims = R.listMeshes().flatMap((m) => m.listPrimitives());
  const N = prims.reduce((s, p) => s + p.getAttribute('POSITION').getCount(), 0);
  const pos = new Float32Array(N * 3),
    nrm = new Int8Array(N * 4),
    uv = new Uint16Array(N * 2),
    jn = new Uint8Array(N * 4),
    wt = new Uint8Array(N * 4),
    data = new Uint8Array(N * 4),
    nf = new Float32Array(N * 3);
  const index = [],
    seen = [];
  let o = 0;
  for (const p of prims) {
    const g = (k) => p.getAttribute(k),
      P = g('POSITION'),
      Q = g('NORMAL'),
      T = g('TEXCOORD_0'),
      J = g('JOINTS_0'),
      W = g('WEIGHTS_0'),
      part = g('_PART'),
      sway = g('_SWAY'),
      spare = g('_SPARE');
    const e = [];
    for (let i = 0; i < P.getCount(); i++) {
      const v = o + i;
      P.getElement(i, e);
      for (let k = 0; k < 3; k++) pos[v * 3 + k] = r4(e[k]);
      Q.getElement(i, e);
      for (let k = 0; k < 3; k++) {
        nrm[v * 4 + k] = Math.round(e[k] * 127);
        nf[v * 3 + k] = e[k];
      }
      T.getElement(i, e);
      uv[v * 2] = Math.round(Math.max(0, Math.min(1, e[0])) * 65535);
      uv[v * 2 + 1] = Math.round(Math.max(0, Math.min(1, e[1])) * 65535);
      const w = [],
        jj = J.getElement(i, []),
        ww = W.getElement(i, []);
      for (let k = 0; k < 4; k++) {
        if (ww[k] <= 0) continue;
        const s = slot[jj[k]],
          h = w.find((x) => x[0] === s);
        if (h) h[1] += ww[k];
        else w.push([s, ww[k]]);
      }
      w.sort((a, b) => b[1] - a[1]);
      const sum = w.reduce((a, b) => a + b[1], 0) || 1;
      let left = 255;
      w.forEach(([s, x], k) => {
        const b = k === w.length - 1 ? left : Math.min(left, Math.round((x / sum) * 255));
        jn[v * 4 + k] = s;
        wt[v * 4 + k] = b;
        left -= b;
      });
      if (!w.length) wt[v * 4] = 255;
      data[v * 4] = part ? Math.round(part.getElement(i, [])[0]) : 1;
      data[v * 4 + 1] = sway ? Math.round(Math.max(0, Math.min(1, sway.getElement(i, [])[0])) * 255) : 0;
    }
    const I = p.getIndices().getArray();
    for (let i = 0; i < I.length; i++) index.push(I[i] + o);
    // linings and what is covered anyway only count from close by
    for (let i = 0; i < I.length; i += 3)
      if (!spare || spare.getScalar(I[i]) + spare.getScalar(I[i + 1]) + spare.getScalar(I[i + 2]) < 2.5)
        seen.push(I[i] + o, I[i + 1] + o, I[i + 2] + o);
    o += P.getCount();
  }
  // simplify with normals and uvs in the error, so faces keep their features
  const attr = new Float32Array(N * 5);
  for (let i = 0; i < N; i++) {
    attr.set([nf[i * 3], nf[i * 3 + 1], nf[i * 3 + 2], (uv[i * 2] / 65535) * 1, (uv[i * 2 + 1] / 65535) * 1], i * 5);
  }
  // corners where three pieces of the picture meet may go too, otherwise the coarse levels stay full of straps and buckles
  const full = new Uint32Array(index),
    outer = new Uint32Array(seen);
  const cut = (share, err) => {
    const want = Math.floor((full.length * share) / 3) * 3;
    const [ix] = MeshoptSimplifier.simplifyWithAttributes(outer, pos, 3, attr, 5, [0.35, 0.35, 0.35, 1.5, 1.5], null, want, err, [
      'Permissive',
    ]);
    return ix;
  };
  const lods = [full, cut(0.4, 0.02), cut(0.12, 0.08)];
  // reorder for the GPU
  const [remap, unique] = MeshoptEncoder.reorderMesh(new Uint32Array(full), true, true);
  const move = (a, n) => {
    const out = new a.constructor(unique * n);
    for (let i = 0; i < N; i++) if (remap[i] !== 0xffffffff) for (let k = 0; k < n; k++) out[remap[i] * n + k] = a[i * n + k];
    return out;
  };
  const acc = (type, a, nor = false) => doc.createAccessor().setType(type).setArray(a).setNormalized(nor).setBuffer(buf);
  const at = {
    POSITION: acc('VEC3', move(pos, 3)),
    NORMAL: acc(
      'VEC3',
      (() => {
        const m = move(nrm, 4),
          x = new Int8Array(unique * 3);
        for (let i = 0; i < unique; i++) for (let k = 0; k < 3; k++) x[i * 3 + k] = m[i * 4 + k];
        return x;
      })(),
      true,
    ),
    TEXCOORD_0: acc('VEC2', move(uv, 2), true),
    JOINTS_0: acc('VEC4', move(jn, 4)),
    WEIGHTS_0: acc('VEC4', move(wt, 4), true),
    _DATA: acc('VEC4', move(data, 4)),
  };
  const tris = [];
  lods.forEach((ix, l) => {
    const re = new Uint32Array(ix.length);
    for (let i = 0; i < ix.length; i++) re[i] = remap[ix[i]];
    const [rm] = MeshoptEncoder.reorderMesh(new Uint32Array(re), true, false);
    void rm;
    const small = unique < 65536 ? new Uint16Array(re) : re;
    const prim = doc.createPrimitive().setIndices(acc('SCALAR', small));
    for (const [k, v] of Object.entries(at)) prim.setAttribute(k, v);
    const mesh = doc.createMesh(`lod${l}`).addPrimitive(prim);
    top.addChild(doc.createNode(`lod${l}`).setMesh(mesh).setSkin(sk));
    tris.push(re.length / 3);
  });
  const out = path.join(ROOT, `${name}.glb`);
  await io.write(out, doc);
  // ---- textures
  await Promise.all([
    sharp(path.join(dir, `${name}_c.png`))
      .webp({ quality: 84, alphaQuality: 80, smartSubsample: true, effort: 5 })
      .toFile(path.join(ROOT, `${name}_c.webp`)),
    sharp(await smoothGlass(path.join(dir, `${name}_n.png`)))
      .webp({ quality: 86, smartSubsample: true, effort: 5 })
      .toFile(path.join(ROOT, `${name}_n.webp`)),
  ]);
  const kb = (f) => Math.round(statSync(path.join(ROOT, f)).size / 1024);
  console.log(
    name.padEnd(12),
    tris.join('/'),
    'tris',
    unique,
    'verts',
    kb(`${name}.glb`),
    'KB +',
    kb(`${name}_c.webp`),
    '+',
    kb(`${name}_n.webp`),
    'KB pictures',
    'hips',
    ref.y.toFixed(3),
  );
}
const names = only.length
  ? only
  : readdirSync(dir)
      .filter((f) => f.endsWith('.glb'))
      .map((f) => f.slice(0, -4));
await Promise.all(names.map(pack));
