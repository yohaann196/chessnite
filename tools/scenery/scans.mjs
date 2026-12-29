/**
 * Photo-scanned props (Poly Haven, CC0) for the building kit: joined, thinned to three levels of detail, and their
 * pictures laid out four to a page.
 *   node tools/scenery/scans.mjs <folder with .glb files> <folder for the pages>
 * Writes tools/scenery/scans.json (geometry) and scan<n>_{c,n}.png (colour; normal and roughness).
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [SRC, OUT] = process.argv.slice(2),
  S = 1024,
  H = S / 2;
/** [file, triangles up close, scale]; one line is one page. Props with two materials take two places. */
const PAGES = [
  [
    ['wine_barrel_01', 5000],
    ['Barrel_01', 1100],
    ['barrel_03', 1000],
    ['wooden_crate_02', 1100],
  ],
  [
    ['wooden_crate_01', 1300],
    ['old_military_crate', 1500],
    ['cardboard_box_01', 700],
    ['wicker_basket_01', 2200],
  ],
  [
    ['planter_box_01', 1200],
    ['planter_pot_clay', 500],
    ['painted_wooden_bench', 400],
    ['trashbag', 800],
  ],
  [
    ['wooden_picnic_table', 2400, 1, 2],
    ['outdoor_table_chair_set_01', 2600, 1, 2],
  ],
  [
    ['concrete_road_barrier', 900],
    ['covered_car', 3200],
    ['metal_trash_can', 1900, 1, 2],
  ],
  [
    ['portable_generator', 4400],
    ['metal_tool_chest', 1800],
    ['hand_truck', 1900],
    ['tool_cart', 3000],
  ],
  [
    ['metal_office_desk', 1500],
    ['classic_laptop', 2400],
    ['sofa_02', 1090],
    ['painted_wooden_cabinet', 1134],
  ],
  [
    ['lifebuoy', 900],
    ['ocean_buoy', 1500],
    ['wooden_ladder', 1200],
    ['metal_jerrycan', 1200],
  ],
  [
    ['marble_bust_01', 2600],
    ['horse_statue_01', 3800, 9],
    ['gothic_statue', 4200],
    ['stone_fire_pit', 900],
  ],
  [
    ['tree_stump_01', 1500],
    ['utility_box_02', 800],
    ['hanging_industrial_lamp', 900],
    ['small_lpg_tank', 900],
  ],
  [
    ['garden_gnome', 1600],
    ['watering_can_metal_01', 1000],
    ['jug_01', 500],
    ['antique_ceramic_vase_01', 700],
  ],
  [
    ['old_tyre', 1172],
    ['security_camera_01', 900],
    ['electric_stove', 2000],
    ['Lantern_01', 1500],
  ],
];
await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]);
MeshoptSimplifier.useExperimentalFeatures = true;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
mkdirSync(OUT, { recursive: true });
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64'),
  raw = async (t, n) => (t ? await sharp(t.getImage()).resize(n, n, { kernel: 'lanczos3' }).removeAlpha().flip().raw().toBuffer() : null),
  toLin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  toS = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);

async function page(list, pi) {
  const col = Buffer.alloc(S * S * 3, 110),
    nor = Buffer.alloc(S * S * 3, 128),
    made = {};
  let slot = 0;
  for (const [file, want, scale = 1, places = 1] of list) {
    const doc = await io.read(path.join(SRC, `${file}.glb`)),
      mats = doc
        .getRoot()
        .listMaterials()
        .filter((m) => m.getAlphaMode() !== 'BLEND' && m.getBaseColorTexture()),
      parts = [];
    const picked = mats.slice(0, places);
    for (const m of picked) {
      const at = slot++,
        ox = (at % 2) * H,
        oy = Math.floor(at / 2) * H,
        [c, n, a] = await Promise.all([
          raw(m.getBaseColorTexture(), H),
          raw(m.getNormalTexture(), H),
          raw(m.getMetallicRoughnessTexture(), H),
        ]),
        f = m.getBaseColorFactor();
      for (let y = 0; y < H; y++)
        for (let x = 0; x < H; x++) {
          const i = (y * H + x) * 3,
            o = ((y + oy) * S + x + ox) * 3,
            ao = a ? 0.4 + 0.6 * (a[i] / 255) : 1;
          for (let q = 0; q < 3; q++) col[o + q] = toS(toLin(c[i + q]) * f[q] * ao);
          nor[o] = n ? n[i] : 128;
          nor[o + 1] = n ? n[i + 1] : 128;
          nor[o + 2] = a ? a[i + 1] : m.getRoughnessFactor() * 255;
        }
      parts.push({ m, at, a, metal: a ? 1 : m.getMetallicFactor() });
    }
    // everything in one mesh, in metres
    const pos = [],
      nrm = [],
      uv = [],
      met = [],
      ix = [];
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      const M = node.getWorldMatrix(),
        x3 = (v, w) => [0, 1, 2].map((r) => M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2] + M[12 + r] * w);
      for (const p of mesh.listPrimitives()) {
        const k = parts.find((q) => q.m === p.getMaterial());
        if (!k) continue;
        const P = p.getAttribute('POSITION'),
          N = p.getAttribute('NORMAL'),
          U = p.getAttribute('TEXCOORD_0'),
          base = pos.length / 3;
        for (let i = 0; i < P.getCount(); i++) {
          pos.push(...x3(P.getElement(i, []), 1).map((v) => v * scale));
          const n = x3(N.getElement(i, []), 0),
            l = Math.hypot(...n) || 1;
          nrm.push(...n.map((v) => v / l));
          const [u, v] = U.getElement(i, []).map((q) =>
            Math.min(0.9985, Math.max(0.0015, q - (q > 1.001 || q < -0.001 ? Math.floor(q) : 0))),
          );
          uv.push(((k.at % 2) + u) / 2, (Math.floor(k.at / 2) + 1 - v) / 2);
          met.push(k.a ? k.a[(Math.min(H - 1, Math.floor((1 - v) * H)) * H + Math.min(H - 1, Math.floor(u * H))) * 3 + 2] / 255 : k.metal);
        }
        const I = p.getIndices();
        if (I) for (let i = 0; i < I.getCount(); i++) ix.push(base + I.getScalar(i));
        else for (let i = 0; i < P.getCount(); i++) ix.push(base + i);
      }
    }
    // equal corners become one, then thin out
    const map = new Map(),
      keep = [],
      to = [];
    for (let i = 0; i < pos.length / 3; i++) {
      const key =
        [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]].map((v) => Math.round(v * 4000)).join() +
        '|' +
        Math.round(uv[i * 2] * 2048) +
        ',' +
        Math.round(uv[i * 2 + 1] * 2048) +
        '|' +
        [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]].map((v) => Math.round(v * 12)).join();
      let t = map.get(key);
      if (t === undefined) map.set(key, (t = keep.push(i) - 1));
      to.push(t);
    }
    const Vp = Float32Array.from(keep.flatMap((i) => pos.slice(i * 3, i * 3 + 3))),
      Va = Float32Array.from(keep.flatMap((i) => [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2], uv[i * 2] * 2, uv[i * 2 + 1] * 2])),
      I0 = Uint32Array.from(ix.map((i) => to[i]));
    // Where the picture has a seam the corners must stay on it, or the picture ends up scrambled. Edges that are only
    // sharp may go.
    const first = new Map(),
      seam = new Uint8Array(Vp.length / 3);
    for (let i = 0; i < seam.length; i++) {
      const key = [0, 1, 2].map((q) => Math.round(Vp[i * 3 + q] * 4000)).join(),
        t = first.get(key);
      if (t === undefined) first.set(key, i);
      else if (Math.hypot(Va[i * 5 + 3] - Va[t * 5 + 3], Va[i * 5 + 4] - Va[t * 5 + 4]) > 2 / H) seam[i] = seam[t] = 2;
    }
    const hows = [];
    const lods = [want, Math.max(200, want * 0.5), Math.max(80, want * 0.2)].map((n, l) => {
      const k = Math.min(I0.length, Math.floor(n) * 3);
      let r = I0,
        how = 0;
      if (k < I0.length) {
        const tries = [
          [[0.35, 0.8], [0.02, 0.03, 0.05][l], ['Prune'], null],
          [[0.35, 0.8], [0.02, 0.03, 0.05][l], ['Prune', 'Permissive'], seam],
          [[0.2, 0.8], [0.05, 0.06, 0.08][l], ['Permissive'], seam],
          [[0.1, 0.8], [0.1, 0.1, 0.13][l], ['Permissive'], null],
        ];
        for (const [[a, b], e, flags, lock] of tries) {
          const [t] = MeshoptSimplifier.simplifyWithAttributes(I0, Vp, 3, Va, 5, [a, a, a, b, b], lock, k, e, flags);
          how++;
          // from very far away it may be rough, but it must not disappear
          if (t.length < r.length && t.length >= 72) r = t;
          if (r.length <= k * 1.25) break;
        }
      }
      hows.push(how);
      const used = new Map(),
        out = [];
      const idx = Uint16Array.from(r, (i) => {
        let t = used.get(i);
        if (t === undefined) used.set(i, (t = out.push(i) - 1));
        return t;
      });
      return {
        p: b64(Int16Array.from(out.flatMap((i) => [0, 1, 2].map((q) => Math.round(Vp[i * 3 + q] * 2000))))),
        n: b64(Int8Array.from(out.flatMap((i) => [0, 1, 2].map((q) => Math.round(Va[i * 5 + q] * 127))))),
        t: b64(Uint16Array.from(out.flatMap((i) => [Va[i * 5 + 3], Va[i * 5 + 4]].map((v) => Math.round((v / 2) * 65535))))),
        m: b64(Uint8Array.from(out.map((i) => Math.round(met[keep[i]] * 255)))),
        i: b64(idx),
      };
    });
    if (Buffer.from(lods[2].i, 'base64').length < 72) lods[2] = lods[1];
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < Vp.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], Vp[i]);
      hi[i % 3] = Math.max(hi[i % 3], Vp[i]);
    }
    made[file] = { page: pi, lo: lo.map((v) => +v.toFixed(3)), hi: hi.map((v) => +v.toFixed(3)), lods };
    console.log(
      file.padEnd(28),
      hi
        .map((v, i) => (v - lo[i]).toFixed(2))
        .join(' x ')
        .padEnd(22),
      lods.map((l, i) => `${Buffer.from(l.i, 'base64').length / 6} (${hows[i]})`).join(' / '),
    );
  }
  const o = { raw: { width: S, height: S, channels: 3 } };
  await sharp(col, o)
    .png({ compressionLevel: 3 })
    .toFile(path.join(OUT, `scan${pi}_c.png`));
  await sharp(nor, o)
    .png({ compressionLevel: 3 })
    .toFile(path.join(OUT, `scan${pi}_n.png`));
  return made;
}
const all = {};
for (let i = 0; i < PAGES.length; i += 4)
  for (const m of await Promise.all(PAGES.slice(i, i + 4).map((p, k) => page(p, i + k)))) Object.assign(all, m);
writeFileSync(path.join(import.meta.dirname, 'scans.json'), JSON.stringify(all));
console.log(Object.keys(all).length, 'props', (JSON.stringify(all).length / 1e6).toFixed(2), 'MB');
