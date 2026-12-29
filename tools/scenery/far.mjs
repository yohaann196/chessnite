/**
 * What a pack needs for the far distance, where a house is no larger than a stamp: one more level for everything that
 * still has many faces there. For a pack that is there already: node tools/scenery/far.mjs <pack>
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { parsePack } from '../../src/world/meshpack.ts';
import { writePack } from './meshpack.mjs';

await MeshoptSimplifier.ready;
const V = (a, i) => new THREE.Vector3(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]),
  random = () => {
    let s = 7;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  };
/** Somewhere on a face. */
function on({ pos, index: ix }, t, rnd) {
  const a = V(pos, ix[t * 3]);
  let r = rnd(),
    q = rnd();
  if (r + q > 1) [r, q] = [1 - r, 1 - q];
  return a
    .clone()
    .addScaledVector(V(pos, ix[t * 3 + 1]).sub(a), r)
    .addScaledVector(V(pos, ix[t * 3 + 2]).sub(a), q);
}
function tree(m) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(m.pos), 3));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(m.index), 1));
  return new MeshBVH(g, { indirect: true }); // leaves the faces in their order
}
/** A shape of few faces, each with the surface and the colour that most of what it stands for has. */
function rough(m) {
  const want = Math.max(40, Math.min(340, Math.round((m.index.length / 3) * 0.15)));
  if (m.index.length / 3 < want * 1.7) return null;
  const pos = Float32Array.from(m.pos),
    all = Uint32Array.from(m.index),
    box = (ix) => new THREE.Box3().setFromPoints(Array.from(ix, (i) => V(pos, i))),
    full = box(all),
    size = full.getSize(new THREE.Vector3()).length(),
    // masts, barrels and ropes are the first to go, but they are what one knows a thing by
    whole = (ix) => {
      const b = box(ix);
      return Math.max(b.min.distanceTo(full.min), b.max.distanceTo(full.max)) < size * 0.1;
    },
    most = Math.floor(m.index.length / 5) * 3;
  let ix = null;
  for (const [how, faces] of [
    ['simplifySloppy', want],
    ['simplifySloppy', want * 1.7],
    ['simplify', want],
  ]) {
    const args = [all, pos, 3, ...(how === 'simplify' ? [] : [null]), Math.min(most, Math.round(faces) * 3), 1],
      [got] = MeshoptSimplifier[how](...args);
    if (got.length > most || !whole(got)) continue;
    ix = got;
    break;
  }
  if (!ix) return null;
  const bvh = tree(m),
    rnd = random(),
    out = { pos: [], nor: [], uv: [], data: [], color: [], index: [] },
    hit = {};
  for (let t = 0; t < ix.length; t += 3) {
    const c = [0, 1, 2].map((k) => V(pos, ix[t + k])),
      n = c[1].clone().sub(c[0]).cross(c[2].clone().sub(c[0]));
    if (n.length() < 1e-5) continue;
    n.normalize();
    const by = new Map();
    for (let k = 0; k < 24; k++) {
      const p = on({ pos, index: ix }, t / 3, rnd);
      bvh.closestPointToPoint(p, hit);
      const f = hit.faceIndex * 3,
        v = [m.index[f], m.index[f + 1], m.index[f + 2]],
        layer = m.data[v[2] * 4] & 127,
        own = by.get(layer) ?? { n: 0, data: [0, 0, 0], color: [0, 0, 0] };
      own.n++;
      for (const i of v)
        for (let q = 0; q < 3; q++) {
          own.data[q] += (q === 2 ? m.data[i * 4 + 3] % 32 : m.data[i * 4 + 1 + q]) / 3;
          own.color[q] += m.color[i * 3 + q] / 3;
        }
      by.set(layer, own);
    }
    const [layer, own] = [...by].sort((a, b) => b[1].n - a[1].n)[0],
      side = new THREE.Vector3(Math.abs(n.y) > 0.8 ? 1 : 0, Math.abs(n.y) > 0.8 ? 0 : 1, 0).cross(n).normalize(),
      up = n.clone().cross(side);
    for (const p of c) {
      out.index.push(out.pos.length / 3);
      out.pos.push(p.x, p.y, p.z);
      out.nor.push(n.x, n.y, n.z);
      out.uv.push(p.dot(side) / 3, p.dot(up) / 3);
      out.data.push(layer, ...own.data.map((d) => Math.round(d / own.n)));
      out.color.push(...own.color.map((d) => d / own.n));
    }
  }
  return out.index.length ? out : null;
}
const ball = ({ pos }) => new THREE.Sphere().setFromPoints(Array.from({ length: pos.length / 3 }, (_, i) => V(pos, i)));
/** A crown of fewer and larger cards that stands where the full one does: every third, as wide as three. */
function sparse(m, full) {
  if (m.index.length / 6 < 60) return null;
  const want = ball(full),
    all = [0, 1, 2].map((first) => {
      const g = thin(m, 3, first),
        b = ball(g);
      return { g, off: b.center.distanceTo(want.center) / want.radius + Math.abs(b.radius / want.radius - 1) };
    });
  return all.sort((a, b) => a.off - b.off)[0].g;
}
function thin(m, step, first) {
  const cards = m.index.length / 6,
    grow = Math.sqrt(step),
    mid = new THREE.Vector3(),
    out = { pos: [], nor: [], uv: [], data: [], color: [], index: [] };
  for (let i = 0; i < m.pos.length / 3; i++) mid.add(V(m.pos, i));
  mid.multiplyScalar(3 / m.pos.length);
  // from the foot of the crown to its top, so that none of it goes bare
  const all = Array.from({ length: cards }, (_, k) => {
    const v = [...new Set(Array.from(m.index.slice(k * 6, k * 6 + 6)))];
    return { v, at: v.reduce((s, i) => s.add(V(m.pos, i)), new THREE.Vector3()).multiplyScalar(1 / v.length), ix: k * 6 };
  }).sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x);
  all.forEach(({ v, at, ix }, k) => {
    if (k % step !== first) return;
    const base = out.pos.length / 3,
      wide = Math.max(...v.map((i) => V(m.pos, i).distanceTo(at))),
      far = at.distanceTo(mid),
      // the crown is not to grow with its cards
      to = at.clone().lerp(mid, Math.min(0.5, (wide * (grow - 1) * 0.55) / Math.max(far, 1e-3)));
    for (const i of v) {
      const p = V(m.pos, i).sub(at).multiplyScalar(grow).add(to);
      out.pos.push(p.x, p.y, p.z);
      for (const [key, n] of [
        ['nor', 3],
        ['uv', 2],
        ['data', 4],
        ['color', 3],
      ])
        for (let c = 0; c < n; c++) out[key].push(m[key][i * n + c]);
    }
    for (let c = 0; c < 6; c++) out.index.push(base + v.indexOf(m.index[ix + c]));
  });
  return out;
}
/** @returns the shapes, with one more level where that helps */
export function farther(geoms) {
  const more = [];
  for (const name of new Set(geoms.map((g) => g.name))) {
    const lods = (kind) => geoms.filter((g) => g.name === name && g.kind === kind && g.lod < 3).sort((a, b) => a.lod - b.lod),
      [solid, leaf] = [lods('mesh'), lods('leaf')],
      crown = leaf.length === 3 && solid.length ? sparse(leaf[2], leaf[0]) : null,
      far = !leaf.length && solid[2]?.index.length ? rough(solid[2]) : null;
    if (crown) {
      more.push({ ...crown, name, lod: 3, kind: 'leaf' });
      // a stem of three or four sides
      const [ix] = MeshoptSimplifier.simplify(Uint32Array.from(solid[2].index), Float32Array.from(solid[2].pos), 3, 14 * 3, 1);
      more.push({ ...solid[2], index: Array.from(ix), lod: 3 });
    }
    if (far) more.push({ ...far, name, lod: 3, kind: 'mesh' });
  }
  return [...geoms.filter((g) => !(g.lod > 2)), ...more];
}
/** The shapes of a pack as they were given to writePack. */
async function unpack(file) {
  const raw = gunzipSync(readFileSync(file)),
    { secs, list, step, uv, total, full, shades, ...extra } = JSON.parse(raw.subarray(4, 4 + raw.readUInt32LE(0)).toString()),
    { entries } = await parsePack(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)),
    geoms = [],
    three = (a, k) => Float32Array.from({ length: (a.length / 4) * 3 }, (_, i) => a[Math.floor(i / 3) * 4 + (i % 3)] / k);
  for (const e of list) {
    const p = entries.get(e.n),
      g = e.k === 'mesh' ? p.meshes[e.l] : e.k === 'leaf' ? p.leaves[e.l] : p[e.k],
      a = g.attributes,
      base = { name: e.n, lod: e.l, kind: e.k, pos: a.position.array, index: g.index.array };
    geoms.push(
      a.normal ? { ...base, nor: three(a.normal.array, 127), uv: a.uv.array, data: a._data.array, color: three(a.color.array, 255) } : base,
    );
  }
  return { geoms, extra };
}
if (import.meta.filename === process.argv[1]) {
  const file = process.argv[2],
    { geoms, extra } = await unpack(file);
  writePack(file, farther(geoms), extra);
}
