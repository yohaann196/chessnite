import * as THREE from 'three';

export interface PackEntry {
  name: string;
  meshes: THREE.BufferGeometry[];
  leaves: THREE.BufferGeometry[];
  col: THREE.BufferGeometry | null;
}
interface Head {
  step: number;
  list: { n: string; l: number; k: 'mesh' | 'leaf' | 'col'; v: number; vn: number; a: number; i: number; in: number }[];
  order: [string, number][];
  info?: Record<string, { h: number; lods: number[] }>;
}

export interface Pack {
  entries: Map<string, PackEntry>;
  info: Record<string, { h: number; lods: number[] }>;
}
/** Reader for tools/assets/meshpack.mjs. Also used by the offline tools. */
export function parsePack(buf: ArrayBuffer): Pack {
  const len = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as Head;
  let off = 4 + len;
  const S: Record<string, Int16Array | Uint16Array | Int8Array | Uint8Array> = {};
  const types = { pos: Int16Array, uv: Int16Array, ind: Uint16Array, nor: Int8Array, data: Uint8Array, col: Uint8Array } as const;
  for (const [k, n] of head.order) {
    const T = types[k as keyof typeof types];
    S[k] = new T(buf, off, n);
    off += n * T.BYTES_PER_ELEMENT;
    off += (4 - (off % 4)) % 4;
  }
  const out = new Map<string, PackEntry>();
  for (const e of head.list) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(e.vn * 3);
    for (let q = 0; q < pos.length; q++) pos[q] = S.pos[e.v * 3 + q] * head.step;
    const ix = new Uint16Array(e.in);
    let last = 0;
    for (let q = 0; q < e.in; q++) {
      last = (last + S.ind[e.i + q]) & 0xffff;
      ix[q] = last;
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    if (e.a >= 0) {
      const nor = new Int8Array(e.vn * 4),
        col = new Uint8Array(e.vn * 4),
        data = new Uint8Array(e.vn * 4),
        uv = new Float32Array(e.vn * 2);
      for (let q = 0; q < e.vn; q++) {
        const a = e.a + q;
        for (let c = 0; c < 3; c++) {
          nor[q * 4 + c] = S.nor[a * 3 + c];
          col[q * 4 + c] = S.col[a * 3 + c];
        }
        col[q * 4 + 3] = 255;
        data[q * 4] = S.data[a * 2];
        data[q * 4 + 1] = S.data[a * 2 + 1];
        uv[q * 2] = S.uv[a * 2] / 2048;
        uv[q * 2 + 1] = S.uv[a * 2 + 1] / 2048;
      }
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
      g.setAttribute('_data', new THREE.BufferAttribute(data, 4));
    }
    g.computeBoundingSphere();
    g.computeBoundingBox();
    let p = out.get(e.n);
    if (!p) out.set(e.n, (p = { name: e.n, meshes: [], leaves: [], col: null }));
    if (e.k === 'col') p.col = g;
    else if (e.k === 'leaf') p.leaves[e.l] = g;
    else p.meshes[e.l] = g;
  }
  return { entries: out, info: head.info ?? {} };
}
