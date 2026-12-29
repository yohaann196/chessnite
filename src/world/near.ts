import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/*
 * The finest shapes of buildings and vehicles are more than half of the world's data, and are only seen from close by.
 * The build puts them into a file of their own (tools/scenery/split.mjs), which comes in while the game already runs.
 */
/** What the main file says about a shape in the other one: how large it is, and the middle and radius of a ball round it. */
export type Later = [corners: number, index: number, x: number, y: number, z: number, r: number];
export interface NearHead {
  step: number;
  uv: number;
  corners: number;
  list: { n: string; v: number; i: number; b: number }[];
  secs: number[];
}
/** All of them one after the other, the way the graphics card gets them. */
export interface NearShapes {
  attributes: Record<'position' | 'normal' | 'uv' | '_data' | 'color', Uint8Array<ArrayBuffer>>;
  index: Uint32Array<ArrayBuffer>;
  /** name, where its index begins, and how long it is */ shapes: [string, number, number][];
}
/** @param base how many corners lie in front of these */
export async function unpackNear(buf: ArrayBuffer, base: number): Promise<NearShapes> {
  await MeshoptDecoder.ready;
  const len = new DataView(buf).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as NearHead,
    n = head.corners;
  let off = 4 + len;
  const sec = head.secs.map((s) => new Uint8Array(buf, (off += s) - s, s)),
    dec = (k: number, size: number) => {
      const t = new Uint8Array(n * size);
      MeshoptDecoder.decodeVertexBuffer(t, n, size, sec[k]);
      return t;
    },
    grid = new Int16Array(dec(0, 8).buffer),
    position = new Float32Array(n * 3),
    turns = new Int16Array(dec(2, 4).buffer),
    uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) position[i * 3 + c] = grid[i * 4 + c] * head.step;
  for (let i = 0; i < n * 2; i++) uv[i] = turns[i] / head.uv;
  const index = new Uint32Array(head.list.reduce((s, e) => s + e.i, 0)),
    shapes: NearShapes['shapes'] = [];
  let v = base,
    i = 0,
    at = 0;
  for (const e of head.list) {
    const part = index.subarray(i, i + e.i);
    MeshoptDecoder.decodeIndexBuffer(new Uint8Array(index.buffer, i * 4, e.i * 4), e.i, 4, sec[5].subarray(at, at + e.b));
    for (let k = 0; k < part.length; k++) part[k] += v;
    shapes.push([e.n, i, e.i]);
    v += e.v;
    i += e.i;
    at += e.b;
  }
  return {
    attributes: {
      position: new Uint8Array(position.buffer),
      normal: dec(1, 4),
      uv: new Uint8Array(uv.buffer),
      _data: dec(3, 4),
      color: dec(4, 4),
    },
    index,
    shapes,
  };
}
