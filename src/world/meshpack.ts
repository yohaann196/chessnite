import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export interface PackEntry {
  name: string;
  meshes: THREE.BufferGeometry[];
  leaves: THREE.BufferGeometry[];
  col: THREE.BufferGeometry | null;
}
interface Head {
  step: number;
  uv: number;
  total: number;
  full: number;
  /** corners with a colour: more than `full`, as shapes in several colours are stored once */ shades?: number;
  list: { n: string; l: number; k: 'mesh' | 'leaf' | 'col'; v: number; i: number; b: number; /** same shape as this entry */ s?: number }[];
  secs: number[];
  spots?: Record<string, number[][]>;
}
export interface Pack {
  entries: Map<string, PackEntry>;
  /** chest places of each building: x, y, z and turn in degrees */ spots: Record<string, number[][]>;
}

/** Reader for tools/scenery/meshpack.mjs. Also used by the offline tools. */
export async function parsePack(buf: ArrayBuffer): Promise<Pack> {
  await MeshoptDecoder.ready;
  const len = new DataView(buf).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as Head;
  let off = 4 + len;
  const sec = head.secs.map((n) => {
    const s = new Uint8Array(buf, off, n);
    off += n;
    return s;
  });
  const dec = (s: number, n: number, size: number) => {
    const t = new Uint8Array(n * size);
    if (n) MeshoptDecoder.decodeVertexBuffer(t, n, size, sec[s]);
    return t;
  };
  const pos = new Int16Array(dec(0, head.total, 8).buffer),
    nor = new Int8Array(dec(1, head.full, 4).buffer),
    uv = new Int16Array(dec(2, head.full, 4).buffer),
    data = dec(3, head.full, 4),
    col = dec(4, head.shades ?? head.full, 4),
    all: THREE.BufferGeometry[] = [],
    out = new Map<string, PackEntry>();
  let v = 0,
    a = 0,
    h = 0,
    at = 0;
  const file = (e: Head['list'][number], g: THREE.BufferGeometry) => {
    all.push(g);
    let t = out.get(e.n);
    if (!t) out.set(e.n, (t = { name: e.n, meshes: [], leaves: [], col: null }));
    if (e.k === 'col') t.col = g;
    else if (e.k === 'leaf') t.leaves[e.l] = g;
    else t.meshes[e.l] = g;
  };
  const shade = (n: number) => new THREE.BufferAttribute(col.slice(h * 4, (h += n) * 4), 4, true);
  for (const e of head.list) {
    const g = new THREE.BufferGeometry();
    if (e.s !== undefined) {
      const o = all[e.s];
      for (const k of ['position', 'normal', 'uv', '_data']) g.setAttribute(k, o.getAttribute(k));
      g.setIndex(o.index);
      g.setAttribute('color', shade(e.v));
      g.boundingBox = o.boundingBox!.clone();
      g.boundingSphere = o.boundingSphere!.clone();
      file(e, g);
      continue;
    }
    const p = new Float32Array(e.v * 3);
    for (let q = 0; q < e.v; q++) for (let c = 0; c < 3; c++) p[q * 3 + c] = pos[(v + q) * 4 + c] * head.step;
    const wide = e.v > 65535,
      ix = wide ? new Uint32Array(e.i) : new Uint16Array(e.i);
    MeshoptDecoder.decodeIndexBuffer(new Uint8Array(ix.buffer), e.i, wide ? 4 : 2, sec[5].subarray(at, at + e.b));
    at += e.b;
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    if (e.k !== 'col') {
      const u = new Float32Array(e.v * 2);
      for (let q = 0; q < e.v * 2; q++) u[q] = uv[a * 2 + q] / head.uv;
      g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(a * 4, (a + e.v) * 4), 4, true));
      g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
      g.setAttribute('color', shade(e.v));
      g.setAttribute('_data', new THREE.BufferAttribute(data.slice(a * 4, (a + e.v) * 4), 4));
      a += e.v;
    }
    v += e.v;
    g.computeBoundingSphere();
    g.computeBoundingBox();
    file(e, g);
  }
  return { entries: out, spots: head.spots ?? {} };
}
