// Tiny mesh container: JSON header + shared typed arrays, gzipped. About a quarter the size of the same GLB.
import { gzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
const POS = 1 / 500; // 2 mm steps, +-65 m
/** geoms: [{ name, lod, kind: 'mesh'|'leaf'|'col', pos, nor?, uv?, data?, color?, index }] */
export function writePack(path, geoms, extra = {}) {
  let v = 0,
    i = 0,
    a = 0;
  const list = [];
  for (const g of geoms) {
    const n = g.pos.length / 3;
    const full = g.kind !== 'col';
    list.push({ n: g.name, l: g.lod ?? 0, k: g.kind, v, vn: n, a: full ? a : -1, i, in: g.index.length });
    v += n;
    i += g.index.length;
    if (full) a += n;
  }
  const pos = new Int16Array(v * 3),
    nor = new Int8Array(a * 3),
    uv = new Int16Array(a * 2),
    data = new Uint8Array(a * 2),
    col = new Uint8Array(a * 3),
    ind = new Uint16Array(i);
  geoms.forEach((g, k) => {
    const e = list[k];
    for (let q = 0; q < g.pos.length; q++) {
      const p = Math.round(g.pos[q] / POS);
      if (Math.abs(p) > 32767) throw new Error(`${g.name} too large`);
      pos[e.v * 3 + q] = p;
    }
    if (g.pos.length / 3 > 65535) throw new Error(`${g.name} has too many vertices`);
    // delta-coded indices compress far better
    let last = 0;
    for (let q = 0; q < g.index.length; q++) {
      ind[e.i + q] = (g.index[q] - last) & 0xffff;
      last = g.index[q];
    }
    if (e.a < 0) return;
    for (let q = 0; q < e.vn; q++) {
      for (let c = 0; c < 3; c++) {
        nor[(e.a + q) * 3 + c] = Math.round(Math.max(-1, Math.min(1, g.nor[q * 3 + c])) * 127);
        col[(e.a + q) * 3 + c] = Math.round(Math.max(0, Math.min(1, g.color[q * 3 + c])) * 255);
      }
      for (let c = 0; c < 2; c++) {
        uv[(e.a + q) * 2 + c] = Math.max(-32768, Math.min(32767, Math.round(g.uv[q * 2 + c] * 2048)));
        data[(e.a + q) * 2 + c] = Math.round(Math.max(0, Math.min(255, g.data[q * 2 + c])));
      }
    }
  });
  const sections = { pos, uv, ind, nor, data, col };
  const head = Buffer.from(JSON.stringify({ step: POS, list, order: Object.keys(sections).map((k) => [k, sections[k].length]), ...extra }));
  const pad = (4 - (head.length % 4)) % 4;
  const h = Buffer.concat([head, Buffer.alloc(pad, 32)]);
  const len = Buffer.alloc(4);
  len.writeUInt32LE(h.length);
  const bufs = [len, h];
  for (const s of Object.values(sections)) {
    bufs.push(Buffer.from(s.buffer, s.byteOffset, s.byteLength));
    const p = (4 - (s.byteLength % 4)) % 4;
    if (p) bufs.push(Buffer.alloc(p));
  }
  const raw = Buffer.concat(bufs),
    gz = gzipSync(raw, { level: 9 });
  writeFileSync(path, gz);
  console.log(path.split('/').pop(), 'geoms', geoms.length, 'verts', v, 'tris', i / 3, 'raw', raw.length, 'gz', gz.length);
}
/** Keep only the vertices an index list uses. */
export function compact(g, index) {
  const map = new Map(),
    order = [],
    out = new Uint32Array(index.length);
  for (let i = 0; i < index.length; i++) {
    let k = map.get(index[i]);
    if (k === undefined) {
      k = order.length;
      order.push(index[i]);
      map.set(index[i], k);
    }
    out[i] = k;
  }
  const pick = (a, n) => {
    if (!a) return undefined;
    const r = new Float32Array(order.length * n);
    order.forEach((v, i) => {
      for (let c = 0; c < n; c++) r[i * n + c] = a[v * n + c];
    });
    return r;
  };
  return { ...g, pos: pick(g.pos, 3), nor: pick(g.nor, 3), uv: pick(g.uv, 2), data: pick(g.data, 2), color: pick(g.color, 3), index: out };
}
