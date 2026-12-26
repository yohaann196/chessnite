// Trees, rocks and plants from the CC0 Stylized Nature MegaKit, with card-dropping foliage LODs.
//   node tools/assets/build_nature.mjs <pack>/glTF
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import path from 'node:path';
import fs from 'node:fs';
import { compact, writePack } from './meshpack.mjs';
await MeshoptSimplifier.ready;
const dir = process.argv[2];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const LAYERS = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../../src/data/layers.json')));
const LEAF = ['Leaves_NormalTree', 'Leaves_TwistedTree', 'Leaves_Pine', 'Leaves', 'Flowers'];
const SOLID = {
  Bark_NormalTree: 'bark',
  Bark_TwistedTree: 'bark',
  Bark_DeadTree: 'barkdark',
  Rocks: 'rock',
  PathRocks: 'pathrock',
  Mushrooms: 'mushroom',
};
const rng = (s) => () => (
  (s = Math.imul(s ^ (s >>> 15), 2246822519) ^ Math.imul(s ^ (s >>> 13), 3266489917)),
  ((s ^= s >>> 16) >>> 0) / 4294967296
);
const geoms = [],
  info = {};
const MODELS = {
  oak1: 'CommonTree_1',
  oak2: 'CommonTree_2',
  oak3: 'CommonTree_3',
  oak4: 'CommonTree_4',
  oak5: 'CommonTree_5',
  pine1: 'Pine_1',
  pine2: 'Pine_2',
  pine3: 'Pine_3',
  pine4: 'Pine_4',
  pine5: 'Pine_5',
  great1: 'TwistedTree_1',
  great2: 'TwistedTree_2',
  great3: 'TwistedTree_3',
  great4: 'TwistedTree_4',
  dead1: 'DeadTree_1',
  dead2: 'DeadTree_2',
  dead3: 'DeadTree_3',
  dead4: 'DeadTree_4',
  bush: 'Bush_Common',
  bushflower: 'Bush_Common_Flowers',
  fern: 'Fern_1',
  plant: 'Plant_1_Big',
  clover: 'Clover_2',
  flower1: 'Flower_3_Group',
  flower2: 'Flower_4_Single',
  shroom: 'Mushroom_Common',
  shelfshroom: 'Mushroom_Laetiporus',
  rock1: 'Rock_Medium_1',
  rock2: 'Rock_Medium_2',
  rock3: 'Rock_Medium_3',
  path1: 'RockPath_Round_Wide',
  path2: 'RockPath_Square_Wide',
  path3: 'RockPath_Round_Small_1',
  path4: 'RockPath_Square_Small_2',
  pebble1: 'Pebble_Round_2',
  pebble2: 'Pebble_Square_3',
};
const simp = (g, I, ratio, err, min = 30) => {
  const target = Math.max(min, Math.floor((I.length / 3) * ratio)) * 3;
  if (I.length <= target) return I;
  let [ix] = MeshoptSimplifier.simplify(I, g.pos, 3, target, err, []);
  if (ix.length > target * 1.6) [ix] = MeshoptSimplifier.simplifySloppy(I, g.pos, 3, null, target, err * 2);
  return ix;
};
for (const [name, file] of Object.entries(MODELS)) {
  const doc = await io.read(path.join(dir, file + '.gltf'));
  const root = doc.getRoot();
  const tree = /oak|pine|great|dead/.test(name);
  let trunkTop = 0;
  let bb = [1e9, -1e9];
  const lods = [];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const M = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial().getName().replace(/^MI_/, '');
      const P = prim.getAttribute('POSITION').getArray(),
        N = prim.getAttribute('NORMAL').getArray(),
        U = prim.getAttribute('TEXCOORD_0').getArray();
      const I = new Uint32Array(prim.getIndices().getArray());
      const V = P.length / 3;
      const pos = new Float32Array(V * 3),
        nor = new Float32Array(V * 3),
        uv = new Float32Array(U),
        data = new Float32Array(V * 2),
        color = new Float32Array(V * 3).fill(1);
      for (let i = 0; i < V; i++) {
        const [x, y, z] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
        for (let c = 0; c < 3; c++) {
          pos[i * 3 + c] = M[c] * x + M[4 + c] * y + M[8 + c] * z + M[12 + c];
          nor[i * 3 + c] = M[c] * N[i * 3] + M[4 + c] * N[i * 3 + 1] + M[8 + c] * N[i * 3 + 2];
        }
        bb = [Math.min(bb[0], pos[i * 3 + 1]), Math.max(bb[1], pos[i * 3 + 1])];
      }
      const leafLayer = LEAF.indexOf(mat);
      if (leafLayer < 0) {
        const layer = LAYERS.indexOf(SOLID[mat]);
        if (layer < 0) throw new Error(`${name}: ${mat}`);
        for (let i = 0; i < V; i++) {
          data[i * 2] = layer;
          const k = tree
            ? 0.62 + 0.38 * Math.min(1, Math.max(0, pos[i * 3 + 1] / 2.2))
            : 0.8 + 0.2 * Math.min(1, Math.max(0, pos[i * 3 + 1] / 0.6));
          color.fill(k ** 0.62, i * 3, i * 3 + 3);
          trunkTop = Math.max(trunkTop, pos[i * 3 + 1]);
        }
        const g = { name, kind: 'mesh', pos, nor, uv, data, color };
        const levels = tree
          ? [
              [0.42, 0.01],
              [0.11, 0.05],
              [0.022, 0.2],
            ]
          : /rock/.test(name)
            ? [
                [1, 0],
                [0.4, 0.05],
                [0.14, 0.2],
              ]
            : /path/.test(name)
              ? [
                  [0.4, 0.02],
                  [0.12, 0.1],
                  [0.04, 0.3],
                ]
              : [
                  [1, 0],
                  [0.35, 0.05],
                  [0.12, 0.2],
                ];
        levels.forEach(([r, e], l) => {
          geoms.push({ ...compact(g, simp(g, I, r, e, tree ? 24 : 16)), lod: l });
          lods[l] = (lods[l] ?? 0) + geoms.at(-1).index.length / 3;
        });
        continue;
      }
      // ---- foliage: group triangles into cards
      const parent = Array.from({ length: V }, (_, i) => i);
      const find = (a) => {
        while (parent[a] !== a) a = parent[a] = parent[parent[a]];
        return a;
      };
      const key = new Map();
      for (let i = 0; i < V; i++) {
        /* cards never share positions with neighbours in this kit */ key.set(i, i);
      }
      for (let i = 0; i < I.length; i += 3) {
        parent[find(I[i])] = find(I[i + 1]);
        parent[find(I[i + 1])] = find(I[i + 2]);
      }
      const cards = new Map();
      for (let i = 0; i < I.length; i += 3) {
        const r = find(I[i]);
        if (!cards.has(r)) cards.set(r, []);
        cards.get(r).push(i);
      }
      let mn = [1e9, 1e9, 1e9],
        mx = [-1e9, -1e9, -1e9];
      for (let i = 0; i < V; i++)
        for (let c = 0; c < 3; c++) {
          mn[c] = Math.min(mn[c], pos[i * 3 + c]);
          mx[c] = Math.max(mx[c], pos[i * 3 + c]);
        }
      const crown = tree || /bush/.test(name);
      const c0 = [(mn[0] + mx[0]) / 2, mn[1] + (mx[1] - mn[1]) * 0.42, (mn[2] + mx[2]) / 2],
        ext = [(mx[0] - mn[0]) / 2, (mx[1] - mn[1]) / 2, (mx[2] - mn[2]) / 2];
      for (let i = 0; i < V; i++) {
        const d = [0, 1, 2].map((c) => (pos[i * 3 + c] - c0[c]) / ext[c]);
        const r = Math.hypot(...d);
        data[i * 2] = leafLayer;
        const hy = Math.max(0, (pos[i * 3 + 1] - bb[0]) / Math.max(0.5, bb[1] - bb[0]));
        if (crown) {
          // round, soft shading and darker insides
          const n = [d[0] * 0.9, d[1] * 0.9 + 0.35, d[2] * 0.9],
            l = Math.hypot(...n) || 1;
          for (let c = 0; c < 3; c++) nor[i * 3 + c] = nor[i * 3 + c] * 0.12 + (n[c] / l) * 0.88;
          const L = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
          for (let c = 0; c < 3; c++) nor[i * 3 + c] /= L;
          const ao = Math.min(1, 0.42 + 0.58 * Math.min(1, r * 0.95)) * (0.82 + 0.18 * Math.min(1, (d[1] + 1) / 1.4));
          color.fill(ao, i * 3, i * 3 + 3);
          data[i * 2 + 1] = 255 * Math.min(1, 0.25 + 0.55 * r) * (tree ? 0.5 + 0.5 * hy : 0.6);
        } else {
          nor[i * 3] = nor[i * 3] * 0.3;
          nor[i * 3 + 1] = 0.9;
          nor[i * 3 + 2] = nor[i * 3 + 2] * 0.3;
          color.fill(0.55 + 0.45 * hy, i * 3, i * 3 + 3);
          data[i * 2 + 1] = 255 * hy * hy * 0.9;
        }
      }
      const list = [...cards.values()];
      const rand = rng(name.length * 7919 + V);
      list.forEach((c) => (c.r = rand()));
      list.sort((a, b) => a.r - b.r);
      const steps = crown
        ? [
            [1, 1],
            [0.32, 1.72],
            [0.1, 2.9],
          ]
        : [
            [1, 1],
            [0.6, 1.2],
            [0.3, 1.5],
          ];
      steps.forEach(([keep, grow], l) => {
        const ix = [];
        const p2 = new Float32Array(pos);
        const n = Math.max(3, Math.round(list.length * keep));
        for (const card of list.slice(0, n)) {
          const vs = new Set(card.flatMap((t) => [I[t], I[t + 1], I[t + 2]]));
          const c = [0, 0, 0];
          for (const v of vs) for (let k = 0; k < 3; k++) c[k] += pos[v * 3 + k] / vs.size;
          if (grow !== 1) for (const v of vs) for (let k = 0; k < 3; k++) p2[v * 3 + k] = c[k] + (pos[v * 3 + k] - c[k]) * grow;
          for (const t of card) ix.push(I[t], I[t + 1], I[t + 2]);
        }
        geoms.push({ ...compact({ name, kind: 'leaf', pos: p2, nor, uv, data, color }, new Uint32Array(ix)), lod: l });
        lods[l] = (lods[l] ?? 0) + ix.length / 3;
      });
    }
  }
  info[name] = { h: +bb[1].toFixed(2), lods };
  console.log(name, bb[1].toFixed(1), lods.join('/'));
}
const merged = new Map();
for (const g of geoms) {
  const k = `${g.name}|${g.kind}|${g.lod}`,
    m = merged.get(k);
  if (!m) {
    merged.set(k, g);
    continue;
  }
  const cat = (a, b) => {
    const r = new Float32Array(a.length + b.length);
    r.set(a);
    r.set(b, a.length);
    return r;
  };
  const off = m.pos.length / 3;
  const ix = new Uint32Array(m.index.length + g.index.length);
  ix.set(m.index);
  g.index.forEach((v, i) => (ix[m.index.length + i] = v + off));
  merged.set(k, {
    ...m,
    pos: cat(m.pos, g.pos),
    nor: cat(m.nor, g.nor),
    uv: cat(m.uv, g.uv),
    data: cat(m.data, g.data),
    color: cat(m.color, g.color),
    index: ix,
  });
}
writePack(path.join(import.meta.dirname, '../../public/assets/world/nature.bin'), [...merged.values()], { info });
