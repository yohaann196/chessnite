/** Divides structures.bin for the build: the finest shapes of what is large come later, see src/world/near.ts. */
import { gunzipSync, gzipSync } from 'node:zlib';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const SIZE = [8, 4, 4, 4, 4];
const join = (head, secs) => {
  const h = Buffer.from(JSON.stringify({ ...head, secs: secs.map((s) => s.length) })),
    len = Buffer.alloc(4);
  len.writeUInt32LE(h.length);
  return gzipSync(Buffer.concat([len, h, ...secs]), { level: 9 });
};
/** @param {Buffer} file @param {(name: string, corners: number) => boolean} later */
export async function split(file, later) {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const raw = gunzipSync(file),
    len = raw.readUInt32LE(0),
    { list, secs, total, full, shades, ...head } = JSON.parse(raw.toString('utf8', 4, 4 + len));
  let off = 4 + len;
  const sec = secs.map((n) => raw.subarray(off, (off += n))),
    from = [total, full, full, full, shades].map((n, k) => {
      const t = new Uint8Array(n * SIZE[k]);
      MeshoptDecoder.decodeVertexBuffer(t, n, SIZE[k], sec[k]);
      return t;
    });
  // where the numbers of each shape lie: positions, the rest, colours, index
  let v = 0,
    a = 0,
    c = 0,
    at = 0;
  const where = [];
  for (const e of list) {
    const plain = e.k === 'col' || e.k === 'net',
      own = e.s === undefined ? { v, a, at, i: e.i, b: e.b } : where[e.s];
    where.push({ ...own, c });
    if (!plain) c += e.v;
    if (e.s !== undefined) continue;
    v += e.v;
    at += e.b;
    if (!plain) a += e.v;
  }
  const goes = list.map((e) => e.k === 'mesh' && e.l === 0 && later(e.n, e.v)),
    make = () => ({ list: [], parts: SIZE.map(() => []), index: [], n: SIZE.map(() => 0) }),
    main = make(),
    near = make(),
    known = {},
    moved = new Map(),
    put = (to, e, w, ks) => {
      for (const k of ks) {
        const o = [w.v, w.a, w.a, w.a, w.c][k] * SIZE[k];
        to.parts[k].push(from[k].subarray(o, o + e.v * SIZE[k]));
        to.n[k] += e.v;
      }
    };
  list.forEach((e, q) => {
    const w = where[q];
    if (goes[q]) {
      put(near, e, w, [0, 1, 2, 3, 4]);
      near.index.push(sec[5].subarray(w.at, w.at + w.b));
      near.list.push({ n: e.n, v: e.v, i: w.i, b: w.b });
      const p = new Int16Array(from[0].buffer, w.v * 8, e.v * 4),
        lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < e.v; i++)
        for (let d = 0; d < 3; d++) {
          lo[d] = Math.min(lo[d], p[i * 4 + d]);
          hi[d] = Math.max(hi[d], p[i * 4 + d]);
        }
      const mid = lo.map((l, d) => (l + hi[d]) / 2);
      let r = 0;
      for (let i = 0; i < e.v; i++) r = Math.max(r, Math.hypot(...mid.map((m, d) => p[i * 4 + d] - m)));
      known[e.n] = [e.v, w.i, ...[...mid, r].map((x) => +(x * head.step).toFixed(3))];
      return;
    }
    const plain = e.k === 'col' || e.k === 'net';
    if (e.s !== undefined && !moved.has(e.s)) throw new Error(`${e.n} shares its shape with one that comes later`);
    moved.set(q, main.list.length);
    main.list.push(e.s === undefined ? e : { ...e, s: moved.get(e.s) });
    put(main, e, w, e.s !== undefined ? [4] : plain ? [0] : [0, 1, 2, 3, 4]);
    if (e.s === undefined) main.index.push(sec[5].subarray(w.at, w.at + w.b));
  });
  const pack = (t) => [
      ...t.parts.map((p, k) => Buffer.from(MeshoptEncoder.encodeVertexBuffer(new Uint8Array(Buffer.concat(p)), t.n[k], SIZE[k]))),
      Buffer.concat(t.index),
    ],
    [total2, full2, , , shades2] = main.n;
  return {
    main: join({ ...head, total: total2, full: full2, shades: shades2, list: main.list, later: known }, pack(main)),
    near: join({ step: head.step, uv: head.uv, corners: near.n[0], list: near.list }, pack(near)),
  };
}
