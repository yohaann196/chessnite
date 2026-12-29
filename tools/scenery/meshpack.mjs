/** Mesh container read by src/world/meshpack.ts: a JSON head, then streams packed with meshoptimizer, then gzip. */
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { MeshoptEncoder } from 'meshoptimizer';

const POS = 1 / 500, // 2 mm steps, up to 65 m from the middle
  UV = 1024;
await MeshoptEncoder.ready;
/** What bodies bump into has corners and nothing else: 'col' is solid, 'net' can be seen and shot through. */
const plain = (g) => g.kind === 'col' || g.kind === 'net';
/** geoms: [{ name, lod, kind: 'mesh'|'leaf'|'col'|'net', pos, nor?, uv?, data?, color?, index }] */
export function writePack(file, geoms, extra = {}) {
  const list = [],
    index = [];
  let total = 0,
    full = 0,
    shades = 0;
  const known = new Map();
  const made = geoms.map((g) => {
    // the same shape in other colours: only the colours are written again
    if (!plain(g)) {
      const h = createHash('sha1');
      // plain lists of numbers have no bytes of their own
      for (const a of [g.pos, g.nor, g.uv, g.data, g.index]) h.update(new Uint8Array(Float32Array.from(a).buffer));
      const key = h.digest('hex'),
        twin = known.get(key);
      if (twin) {
        list.push({ n: g.name, l: g.lod ?? 0, k: g.kind, v: twin.used, i: 0, b: 0, s: twin.at });
        shades += twin.used;
        return { g, from: twin.from, used: twin.used, twin: true };
      }
      g.key = key;
    }
    // corners in the order the graphics card likes them
    const ix = Uint32Array.from(g.index),
      [remap, used] = MeshoptEncoder.reorderMesh(ix, true, true),
      n = g.pos.length / 3,
      from = new Uint32Array(used);
    for (let i = 0; i < n; i++) if (remap[i] !== 0xffffffff) from[remap[i]] = i;
    const e = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(ix.buffer), ix.length, 4);
    index.push(e);
    list.push({ n: g.name, l: g.lod ?? 0, k: g.kind, v: used, i: ix.length, b: e.length });
    total += used;
    if (!plain(g)) {
      full += used;
      shades += used;
      known.set(g.key, { at: list.length - 1, from, used });
    }
    return { g, from, used };
  });
  const pos = new Int16Array(total * 4),
    nor = new Int8Array(full * 4),
    uv = new Int16Array(full * 2),
    data = new Uint8Array(full * 4),
    col = new Uint8Array(shades * 4),
    clamp = (v, a, b) => Math.max(a, Math.min(b, Math.round(v)));
  let v = 0,
    a = 0,
    q = 0,
    wrapped = 0;
  for (const { g, from, used, twin } of made) {
    if (!plain(g))
      for (let i = 0; i < used; i++, q++) {
        for (let c = 0; c < 3; c++) col[q * 4 + c] = clamp(g.color[from[i] * 3 + c] * 255, 0, 255);
        col[q * 4 + 3] = 255;
      }
    if (twin) continue;
    for (let i = 0; i < used; i++, v++)
      for (let c = 0; c < 3; c++) {
        const p = Math.round(g.pos[from[i] * 3 + c] / POS);
        if (Math.abs(p) > 32767) throw new Error(`${g.name} is too large`);
        pos[v * 4 + c] = p;
      }
    if (plain(g)) continue;
    for (let i = 0; i < used; i++, a++) {
      const s = from[i];
      for (let c = 0; c < 3; c++) nor[a * 4 + c] = clamp(g.nor[s * 3 + c] * 127, -127, 127);
      for (let c = 0; c < 2; c++) {
        const u = g.uv[s * 2 + c] * UV;
        if (Math.abs(u) > 32767) wrapped++;
        uv[a * 2 + c] = clamp(u, -32768, 32767);
      }
      for (let c = 0; c < 4; c++) data[a * 4 + c] = clamp(g.data[s * 4 + c], 0, 255);
    }
  }
  if (wrapped) console.warn(`${wrapped} corners lie outside the range of the pattern`);
  const enc = (t, n, size) => Buffer.from(MeshoptEncoder.encodeVertexBuffer(new Uint8Array(t.buffer), n, size)),
    secs = [
      enc(pos, total, 8),
      enc(nor, full, 4),
      enc(uv, full, 4),
      enc(data, full, 4),
      enc(col, shades, 4),
      Buffer.concat(index.map((e) => Buffer.from(e))),
    ],
    head = Buffer.from(JSON.stringify({ step: POS, uv: UV, total, full, shades, list, secs: secs.map((s) => s.length), ...extra })),
    len = Buffer.alloc(4);
  len.writeUInt32LE(head.length);
  const raw = Buffer.concat([len, head, ...secs]),
    gz = gzipSync(raw, { level: 9 });
  writeFileSync(file, gz);
  console.log(
    file.split('/').pop(),
    geoms.length,
    'meshes,',
    total,
    'corners,',
    list.reduce((s, l) => s + l.i / 3, 0),
    'triangles,',
    (gz.length / 1e6).toFixed(2),
    'MB',
    secs.map((s) => (s.length / 1e6).toFixed(2)).join(' '),
  );
}
