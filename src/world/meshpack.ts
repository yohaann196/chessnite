import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { inTurns } from '../core/turns.ts';
import type { Later } from './near.ts';

type Make = () => THREE.BufferGeometry;
/**
 * One model. Its shapes are unpacked when they are first asked for; `rest()` lets go of them again, so that only the
 * packed form stays in memory while the graphics card has its own copy.
 */
export class PackEntry {
  private made: {
    meshes?: THREE.BufferGeometry[];
    leaves?: THREE.BufferGeometry[];
    col?: THREE.BufferGeometry | null;
    net?: THREE.BufferGeometry | null;
  } = {};
  /** its finest shape is still on its way; until then the next one stands in for it */ later: Later | null = null;
  readonly name: string;
  readonly from: { meshes: Make[]; leaves: Make[]; col: Make | null; net: Make | null };
  constructor(name: string, from: PackEntry['from'] = { meshes: [], leaves: [], col: null, net: null }) {
    this.name = name;
    this.from = from;
  }
  get meshes() {
    return (this.made.meshes ??= this.from.meshes.map((f) => f()));
  }
  get leaves() {
    return (this.made.leaves ??= this.from.leaves.map((f) => f()));
  }
  /** what is solid */
  get col() {
    return this.made.col === undefined ? (this.made.col = this.from.col?.() ?? null) : this.made.col;
  }
  /** what stops people, but neither shots nor eyes: fences and railings */
  get net() {
    return this.made.net === undefined ? (this.made.net = this.from.net?.() ?? null) : this.made.net;
  }
  rest() {
    this.made = {};
  }
}
interface Head {
  step: number;
  uv: number;
  total: number;
  full: number;
  /** corners with a colour: more than `full`, as shapes in several colours are stored once */ shades?: number;
  list: {
    n: string;
    l: number;
    k: 'mesh' | 'leaf' | 'col' | 'net';
    v: number;
    i: number;
    b: number;
    /** same shape as this entry */ s?: number;
  }[];
  secs: number[];
  /** finest shapes in the other file, see near.ts */ later?: Record<string, Later>;
  spots?: Record<string, number[][]>;
}
export interface Pack {
  entries: Map<string, PackEntry>;
  /** chest places of each building: x, y, z and turn in degrees */ spots: Record<string, number[][]>;
}

/** The numbers of a whole pack, still in the compact form in which they are stored. */
function* unpack(buf: ArrayBuffer) {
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
  const parts: Uint8Array[] = [];
  for (const [n, size] of [
    [head.total, 8],
    [head.full, 4],
    [head.full, 4],
    [head.full, 4],
    [head.shades ?? head.full, 4],
  ]) {
    parts.push(dec(parts.length, n, size));
    yield;
  }
  const [pos, nor, uv, data, col] = parts;
  return {
    head,
    pos: new Int16Array(pos.buffer),
    nor: new Int8Array(nor.buffer),
    uv: new Int16Array(uv.buffer),
    data,
    col,
    index: sec[5].slice(),
  };
}
/** Reader for tools/scenery/meshpack.mjs. Also used by the offline tools. */
export async function parsePack(buf: ArrayBuffer): Promise<Pack> {
  await MeshoptDecoder.ready;
  return sort(await inTurns(unpack(buf)));
}
type Unpacked = ReturnType<typeof unpack> extends Generator<void, infer T> ? T : never;
/** Corners and nothing else: only there to be bumped into. */
const plain = (e: Head['list'][number]) => e.k === 'col' || e.k === 'net';
function sort({ head, pos, nor, uv, data, col, index }: Unpacked): Pack {
  const all: Make[] = [],
    out = new Map<string, PackEntry>();
  /** Shapes that share their corners with another keep them shared for as long as both are unpacked. */
  const shape = (e: Head['list'][number], v: number, a: number, at: number): Make => {
    let kept: WeakRef<THREE.BufferGeometry> | null = null;
    return () => {
      const had = kept?.deref();
      if (had) return had;
      const g = new THREE.BufferGeometry(),
        p = new Float32Array(e.v * 3),
        wide = e.v > 65535,
        ix = wide ? new Uint32Array(e.i) : new Uint16Array(e.i);
      for (let q = 0; q < e.v; q++) for (let c = 0; c < 3; c++) p[q * 3 + c] = pos[(v + q) * 4 + c] * head.step;
      MeshoptDecoder.decodeIndexBuffer(new Uint8Array(ix.buffer), e.i, wide ? 4 : 2, index.subarray(at, at + e.b));
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      g.setIndex(new THREE.BufferAttribute(ix, 1));
      if (!plain(e)) {
        const u = new Float32Array(e.v * 2);
        for (let q = 0; q < e.v * 2; q++) u[q] = uv[a * 2 + q] / head.uv;
        g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(a * 4, (a + e.v) * 4), 4, true));
        g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
        g.setAttribute('_data', new THREE.BufferAttribute(data.slice(a * 4, (a + e.v) * 4), 4));
      }
      g.computeBoundingSphere();
      g.computeBoundingBox();
      kept = new WeakRef(g);
      return g;
    };
  };
  let v = 0,
    a = 0,
    h = 0,
    at = 0;
  for (const e of head.list) {
    const own = h,
      same = e.s === undefined ? shape(e, v, a, at) : all[e.s],
      make: Make = plain(e)
        ? same
        : () => {
            const o = same(),
              g = new THREE.BufferGeometry();
            for (const k of ['position', 'normal', 'uv', '_data']) g.setAttribute(k, o.getAttribute(k));
            g.setIndex(o.index);
            g.setAttribute('color', new THREE.BufferAttribute(col.slice(own * 4, (own + e.v) * 4), 4, true));
            g.boundingBox = o.boundingBox!.clone();
            g.boundingSphere = o.boundingSphere!.clone();
            return g;
          };
    all.push(same);
    if (!plain(e)) h += e.v;
    if (e.s === undefined) {
      v += e.v;
      at += e.b;
      if (!plain(e)) a += e.v;
    }
    let t = out.get(e.n);
    if (!t) out.set(e.n, (t = new PackEntry(e.n)));
    if (e.k === 'col' || e.k === 'net') t.from[e.k] = make;
    else if (e.k === 'leaf') t.from.leaves[e.l] = make;
    else t.from.meshes[e.l] = make;
  }
  for (const [n, l] of Object.entries(head.later ?? {})) {
    const t = out.get(n)!;
    t.later = l;
    t.from.meshes[0] = t.from.meshes[1];
  }
  return { entries: out, spots: head.spots ?? {} };
}
