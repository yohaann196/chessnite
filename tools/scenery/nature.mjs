/**
 * Trees, rocks and plants.
 *   node tools/scenery/nature.mjs <ez-tree package folder> <folder with the Yughues plant packs>
 * Branches grow with ez-tree by Daniel Greenheck (MIT), whose photographed twigs are used as well; ferns, grasses and
 * weeds use photographs by Yughues / Nobiax (CC0; the fern CC-BY). Writes public/assets/world/nature.bin, leaves.webp
 * and src/data/leafmeans.json.
 */
import { registerHooks } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { farther } from './far.mjs';
import { writePack } from './meshpack.mjs';
import { bough, spruce } from './boughs.mjs';
import { garnish } from './garnish.mjs';
import { drape, NETS } from './netting.ts';

const [EZ, PLANTS] = process.argv.slice(2),
  ROOT = path.join(import.meta.dirname, '../..'),
  LIB = pathToFileURL(path.join(EZ, 'src/lib/')).href,
  SURF = JSON.parse(readFileSync(path.join(ROOT, 'src/data/surfaces.json'), 'utf8')),
  LAYER = Object.fromEntries(SURF.map((s, i) => [s.id, i])),
  SIZE = Object.fromEntries(SURF.map((s) => [s.id, s.m]));
await MeshoptSimplifier.ready;
const THREE_URL = import.meta.resolve('three');
registerHooks({
  resolve(s, c, next) {
    if (c.parentURL?.startsWith(LIB) && s.startsWith('.')) {
      const u = new URL(s, c.parentURL).href;
      if (s.includes('textures'))
        return { url: 'data:text/javascript,export const getBarkTexture=()=>null,getLeafTexture=()=>null', shortCircuit: true };
      return { url: /\.(js|json)$/.test(u) ? u : `${u}.js`, shortCircuit: true };
    }
    if (s === 'three') return { url: THREE_URL, shortCircuit: true };
    return next(s, c);
  },
  load(u, c, next) {
    if (u.startsWith(LIB) && u.endsWith('.json'))
      return { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true };
    return next(u, c);
  },
});
const { Tree } = await import(`${LIB}tree.js`);
const TreeOptions = (await import(`${LIB}options.js`)).default;

const hash = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  },
  rng = (seed) => {
    let i = 0;
    return () => hash(seed * 17.3 + i++ * 1.713);
  },
  clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)),
  mix = (a, b, t) => a + (b - a) * t,
  V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ leaf pictures
const S = 512,
  LEAVES = [
    ...['oak', 'ash', 'aspenBough', 'pine', 'fern', 'tuft', 'reed', 'straw', 'clover', 'yarrow', 'horsetail', 'field'],
    ...['oakBough', 'ashBough', 'pineBough', 'spruce', 'oakCrown', 'ashCrown', 'aspenCrown', 'pineCrown'],
    'net',
  ],
  L = Object.fromEntries(LEAVES.map((n, i) => [n, i])),
  // below this share of solid a pixel is a gap
  CUT = 0.5;
{
  const leaf = (n) => path.join(EZ, `src/lib/assets/leaves/${n}_color.png`),
    p = (f) => path.join(PLANTS, f),
    fit = (f, o = {}) =>
      sharp(f)
        .resize(S, S, { fit: 'contain', position: 'bottom', background: { r: 0, g: 0, b: 0, alpha: 0 }, ...o })
        .ensureAlpha()
        .raw()
        .toBuffer(),
    // two narrow pictures side by side
    pair = async (a, b) => {
      const [x, y] = await Promise.all(
        [a, b].map((f) =>
          sharp(f)
            .resize(S / 2, S, { fit: 'contain', position: 'bottom', background: { r: 0, g: 0, b: 0, alpha: 0 } })
            .ensureAlpha()
            .png()
            .toBuffer(),
        ),
      );
      return sharp({ create: { width: S, height: S, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite([
          { input: x, left: 0, top: 0 },
          { input: y, left: S / 2, top: 0 },
        ])
        .raw()
        .toBuffer();
    };
  // seed and colour of the wood, twigs on a slim bough and on a round one
  const HABIT = {
      oak: [3, [92, 80, 66], 9, 11],
      ash: [8, [70, 66, 62], 10, 13],
      aspen: [5, [128, 92, 58], 10, 13],
      pine: [12, [104, 78, 54], 8, 9],
    },
    grown = (n, round = false) => bough(leaf(n), { seed: HABIT[n][0], wood: HABIT[n][1], twigs: HABIT[n][round ? 3 : 2], round });
  const pics = await Promise.all([
    fit(leaf('oak')),
    fit(leaf('ash')),
    grown('aspen'),
    fit(leaf('pine')),
    fit(p('free_fern_pack/REDUX/Fern_Diffuse.png'), { fit: 'fill' }),
    fit(p('grass_02/grass_04/diffus.png')),
    fit(p('grass_02/grass_05/diffus.png')),
    fit(p('grass_02/grass_06/diffus.png')),
    fit(p('tiny_weeds_2/01-02-03-diffuse.png')).then(lift),
    fit(p('tiny_weeds_2/04-diffuse.png'), { fit: 'fill' }),
    pair(p('tiny_weeds_2/06-07-diffuse.png'), p('tiny_weeds_2/05-diffuse.png')),
    sharp(Buffer.from(field())).resize(S, S).ensureAlpha().raw().toBuffer(),
    grown('oak'),
    grown('ash'),
    grown('pine'),
    spruce(leaf('pine')),
    grown('oak', true),
    grown('ash', true),
    grown('aspen', true),
    grown('pine', true),
    garnish(S, rng(41)),
  ]);
  const cols = 4,
    rows = Math.ceil(pics.length / cols),
    rgb = Buffer.alloc(cols * S * rows * S * 3),
    al = Buffer.alloc(cols * S * rows * S * 3),
    means = {},
    keep = {};
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  pics.forEach((d, k) => {
    // colour bleeds out into the empty part, so that edges stay clean at a distance
    const c = new Float32Array(S * S * 3),
      w = new Float32Array(S * S);
    let m = [0, 0, 0],
      n = 0;
    for (let i = 0; i < S * S; i++) {
      const a = d[i * 4 + 3];
      if (a > 110) {
        w[i] = 1;
        n++;
        for (let q = 0; q < 3; q++) {
          c[i * 3 + q] = d[i * 4 + q];
          m[q] += lin(d[i * 4 + q]);
        }
      }
    }
    means[LEAVES[k]] = m.map((v) => +(v / n).toFixed(4));
    keep[LEAVES[k]] = open(d);
    let front = [];
    for (let i = 0; i < S * S; i++) if (w[i]) front.push(i);
    while (front.length) {
      const nx = [];
      for (const i of front) {
        const x = i % S,
          y = (i - x) / S;
        for (const [a, b] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const X = x + a,
            Y = y + b,
            o = Y * S + X;
          if (X < 0 || Y < 0 || X >= S || Y >= S || w[o]) continue;
          w[o] = 0.5;
          for (let q = 0; q < 3; q++) c[o * 3 + q] = c[i * 3 + q];
          nx.push(o);
        }
      }
      front = nx;
    }
    const ox = (k % cols) * S,
      oy = Math.floor(k / cols) * S;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const i = y * S + x,
          o = ((S - 1 - y + oy) * cols * S + x + ox) * 3;
        for (let q = 0; q < 3; q++) {
          rgb[o + q] = c[i * 3 + q];
          al[o + q] = d[i * 4 + 3];
        }
      }
  });
  const o = { raw: { width: cols * S, height: rows * S, channels: 3 } },
    a = await sharp(rgb, o).webp({ quality: 82, effort: 5 }).toFile(path.join(ROOT, 'public/assets/world/leaves_c.webp')),
    b = await sharp(al, o).greyscale().webp({ quality: 70, effort: 5 }).toFile(path.join(ROOT, 'public/assets/world/leaves_a.webp'));
  writeFileSync(path.join(ROOT, 'src/data/leafmeans.json'), JSON.stringify({ list: LEAVES, mean: means, cut: CUT, keep }) + '\n');
  console.log('leaves', a.size, b.size);
}
/** Leaves that lay in black shade when they were photographed come out as light as the others. */
function lift(pic) {
  for (let i = 0; i < pic.length; i += 4) {
    const l = Math.max(6, 0.3 * pic[i] + 0.6 * pic[i + 1] + 0.1 * pic[i + 2]),
      k = l < 92 ? (92 / l) ** 0.75 : 1;
    // black has no colour of its own: take that of the lit leaves
    const own = clamp((l - 10) / 40),
      green = [0.62, 1.16, 0.3];
    for (let c = 0; c < 3; c++) pic[i + c] = Math.min(255, k * mix(l * green[c], pic[i + c], own));
  }
  return pic;
}
/**
 * Each level of a picture seen from afar averages the leaves with the gaps between them, and all of a sudden a crown is bare or
 * one solid clump. This is by how much to raise or lower the levels 0, 2, 4 and 6, so that as much of them stays as near by.
 */
function open(pic) {
  let a = Float32Array.from({ length: S * S }, (_, i) => pic[i * 4 + 3] / 255),
    n = S;
  const share = a.reduce((s, v) => s + (v > CUT ? 1 : 0), 0) / a.length,
    out = [];
  for (let level = 0; level < 7; level++) {
    if (level % 2 === 0) {
      // between two levels the graphics card mixes them, which evens the picture out a little more
      const next = level ? half(a, n) : null,
        soft = a.map((v, i) => (next ? (v + next[((i / n) >> 1) * (n >> 1) + ((i % n) >> 1)]) / 2 : v)).sort();
      out.push(+clamp(CUT / Math.max(0.01, soft[Math.round((1 - share) * (soft.length - 1))]), 0.7, 1.7).toFixed(3));
    }
    a = half(a, n);
    n /= 2;
  }
  return out;
}
function half(a, n) {
  const h = n / 2;
  return Float32Array.from({ length: h * h }, (_, i) => {
    const q = Math.floor(i / h) * 2 * n + (i % h) * 2;
    return (a[q] + a[q + 1] + a[q + n] + a[q + n + 1]) / 4;
  });
}
/** Ears of wheat on the left; poppy, daisy, cornflower and buttercup heads on the right. */
function field() {
  const r = rng(5),
    o = [];
  const ear = (x, y, lean, h) => {
    const x1 = x + lean;
    o.push(
      `<path d="M${x} 1024 Q${x + lean * 0.2} ${(1024 + y) / 2} ${x1} ${y + h * 0.7}" stroke="#a98c4c" stroke-width="5" fill="none"/>`,
    );
    for (let i = 0; i < 13; i++) {
      const t = i / 12,
        cy = y + h * (1 - t * 0.98),
        cx = x1 + lean * 0.16 * t,
        w = 9.5 * (1 - 0.45 * t * t);
      for (const s of [-1, 1]) {
        const c = ['#c9a357', '#b98f45', '#d6b36a', '#a97f3b'][Math.floor(r() * 4)];
        o.push(
          `<ellipse cx="${cx + s * w * 0.72}" cy="${cy}" rx="${w * 0.62}" ry="${h * 0.058}" fill="${c}" transform="rotate(${s * 22} ${cx + s * w * 0.72} ${cy})"/>`,
        );
        o.push(
          `<path d="M${cx + s * w} ${cy - 6} L${cx + s * (w + 14 + r() * 12)} ${cy - 62 - r() * 40}" stroke="#d9bd7c" stroke-width="1.7"/>`,
        );
      }
    }
  };
  for (let i = 0; i < 9; i++) ear(34 + i * 55 + r() * 18, 90 + r() * 260, (r() - 0.5) * 60, 150 + r() * 40);
  for (let i = 0; i < 10; i++) {
    const x = 20 + r() * 470;
    o.push(
      `<path d="M${x} 1024 Q${x + 10} ${700 + r() * 100} ${x + (r() - 0.5) * 190} ${520 + r() * 240}" stroke="${r() < 0.5 ? '#a99552' : '#94884d'}" stroke-width="${7 + r() * 6}" fill="none" stroke-linecap="round"/>`,
    );
  }
  const petals = (cx, cy, n, r0, len, w, cs, heart, hr) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 360 + r() * 6;
      o.push(
        `<g transform="rotate(${a} ${cx} ${cy})"><ellipse cx="${cx}" cy="${cy - r0 - len / 2}" rx="${w / 2}" ry="${len / 2}" fill="${cs[k % cs.length]}"/><path d="M${cx} ${cy - r0} L${cx} ${cy - r0 - len * 0.8}" stroke="#00000022" stroke-width="3"/></g>`,
      );
    }
    o.push(`<circle cx="${cx}" cy="${cy}" r="${hr}" fill="${heart}"/>`);
    for (let k = 0; k < 26; k++)
      o.push(`<circle cx="${cx + (r() - 0.5) * hr * 1.4}" cy="${cy + (r() - 0.5) * hr * 1.4}" r="${hr * 0.12}" fill="#0000002e"/>`);
  };
  petals(640, 128, 18, 26, 86, 25, ['#f2f0e6', '#e6e3d6', '#f7f5ee'], '#d6a526', 34);
  petals(896, 128, 5, 0, 112, 118, ['#b8331f', '#c73d26', '#a82a19'], '#1d1712', 24);
  petals(640, 384, 11, 10, 100, 40, ['#4460b4', '#3a53a3', '#5470c4'], '#3b2f6a', 28);
  petals(896, 384, 5, 6, 96, 92, ['#e0b51f', '#d3a516', '#e8c33a'], '#b98a14', 26);
  o.push('<rect x="960" y="940" width="64" height="84" fill="#5d7838"/>');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${o.join('')}</svg>`;
}

// ------------------------------------------------------------------ meshes
class Geo {
  pos = [];
  nor = [];
  uv = [];
  color = [];
  data = [];
  index = [];
  get n() {
    return this.pos.length / 3;
  }
  v(p, n, u, w, c, d) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.uv.push(u, w);
    this.color.push(...(Array.isArray(c) ? c : [c, c, c]));
    this.data.push(...d);
    return this.n - 1;
  }
}
const out = [],
  info = {},
  put = (name, lod, kind, g) => g.index.length && out.push({ name, lod, kind, ...g, index: Uint32Array.from(g.index) });

/** How much sky gets through a crown: leaves counted in cells of 40 cm, summed along a few directions. */
class Thick {
  c = 0.45;
  m = new Map();
  add(p, w) {
    const k = `${Math.floor(p.x / this.c)},${Math.floor(p.y / this.c)},${Math.floor(p.z / this.c)}`;
    this.m.set(k, (this.m.get(k) ?? 0) + w);
  }
  see(p, bias) {
    let s = 0;
    for (const [d, w] of DIRS) {
      let t = 0;
      for (let k = 1; k <= 9; k++) {
        const r = bias + k * 0.5;
        t +=
          this.m.get(
            `${Math.floor((p.x + d.x * r) / this.c)},${Math.floor((p.y + d.y * r) / this.c)},${Math.floor((p.z + d.z * r) / this.c)}`,
          ) ?? 0;
      }
      s += w * Math.exp(-t * 0.42);
    }
    return s;
  }
}
const DIRS = [[V(0, 1, 0), 0.2]];
for (let i = 0; i < 6; i++) {
  const a = i * 1.047;
  DIRS.push([V(Math.cos(a) * 0.7, 0.71, Math.sin(a) * 0.7), 0.085], [V(Math.cos(a + 0.5) * 0.97, 0.22, Math.sin(a + 0.5) * 0.97), 0.05]);
}

/** Grow one tree. `o`: preset, seed, height in metres, twig picture, bark tint, changes to the preset. */
function tree(name, o) {
  const json = structuredClone(JSON.parse(readFileSync(path.join(EZ, `src/lib/presets/${o.preset}.json`), 'utf8')));
  const put2 = (a, b) => {
    for (const k in b)
      if (typeof b[k] === 'object' && !Array.isArray(b[k])) put2((a[k] ??= {}), b[k]);
      else a[k] = b[k];
  };
  put2(json, o.set ?? {});
  json.seed = o.seed;
  const T = class extends Tree {
    list = [];
    createBranchesGeometry() {}
    createLeavesGeometry() {}
    createTrellis() {}
    generateBranch(b) {
      const from = this.branches.verts.length / 3;
      super.generateBranch(b);
      this.list.push({ from, level: b.level, rings: b.sectionCount + 1, seg: b.segmentCount });
    }
  };
  const t = new T(new TreeOptions());
  t.options.copy(json);
  t.generate();
  const P = t.branches.verts,
    Q = t.leaves.verts;
  let top = 0;
  for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  for (let i = 1; i < Q.length; i += 3) top = Math.max(top, Q[i]);
  const k = o.h / top,
    r = rng(o.seed),
    leafs = [];
  for (let i = 0; i < Q.length / 24; i++) {
    const at = i * 24,
      q = (j) => V(Q[at + j * 3], Q[at + j * 3 + 1], Q[at + j * 3 + 2]).multiplyScalar(k),
      root = q(1).add(q(2)).multiplyScalar(0.5),
      tip = q(0).add(q(3)).multiplyScalar(0.5);
    leafs.push({ q: [0, 1, 2, 3, 4, 5, 6, 7].map(q), root, mid: root.clone().add(tip).multiplyScalar(0.5), z: r() });
  }
  const cen = leafs.reduce((s, l) => s.add(l.mid), V()).multiplyScalar(1 / Math.max(1, leafs.length)),
    thick = new Thick(),
    size = leafs.length ? (leafs.reduce((s, l) => s + l.root.distanceTo(l.mid), 0) / leafs.length) * 2 : 1;
  for (const l of leafs) thick.add(l.mid, (l.root.distanceToSquared(l.mid) * 4) / 0.8);
  // branches again from their rings, coarser from afar
  const bark = LAYER.bark,
    m = SIZE.bark * (o.barkU ?? 1),
    tint = new THREE.Color(o.bark).convertLinearToSRGB(),
    tint2 = new THREE.Color(o.bark2 ?? o.bark).convertLinearToSRGB();
  const cards = [];
  for (const lod of [0, 1, 2]) {
    const g = new Geo();
    for (const b of t.list) {
      const maxLevel = json.branch.levels;
      if (lod === 1 && maxLevel > 1 && b.level === maxLevel) continue;
      if (lod === 2 && b.level > 0) continue;
      const N = b.seg + 1,
        at = (i, j) => V(...P.slice((b.from + i * N + j) * 3, (b.from + i * N + j) * 3 + 3)).multiplyScalar(k),
        mid = (i) => {
          const c = V();
          for (let j = 0; j < b.seg; j++) c.add(at(i, j));
          return c.multiplyScalar(1 / b.seg);
        },
        r0 = at(0, 0).distanceTo(mid(0));
      if (r0 < [0.012, 0.03, 0.05][lod]) continue;
      if (o.evergreen && lod > 0 && b.level > 0 && (lod === 2 || r0 < 0.045)) continue;
      const seg =
          lod === 0
            ? Math.max(b.seg, b.level === 0 ? (o.h > 9 ? 12 : 8) : b.seg)
            : lod === 1
              ? Math.max(3, Math.min(b.seg, b.level === 0 ? 7 : 3))
              : 5,
        rings = [];
      for (let i = 0; i < b.rings; i += lod === 0 ? 1 : lod === 1 ? 2 : 3) rings.push(i);
      if (rings.at(-1) !== b.rings - 1) rings.push(b.rings - 1);
      let run = 0,
        last = mid(0);
      const start = g.n,
        turns = Math.max(1, Math.round((2 * Math.PI * r0) / m));
      rings.forEach((i, ri) => {
        const c = mid(i),
          next =
            i < b.rings - 1
              ? mid(i + 1)
              : c
                  .clone()
                  .multiplyScalar(2)
                  .sub(mid(i - 1)),
          up = next.sub(c).normalize(),
          rad = at(i, 0).distanceTo(c),
          x = at(i, 0).sub(c);
        x.addScaledVector(up, -x.dot(up));
        if (x.lengthSq() < 1e-9) x.set(1, 0, 0).addScaledVector(up, -up.x);
        x.normalize();
        const z = up.clone().cross(x);
        run += c.distanceTo(last);
        last = c;
        for (let j = 0; j <= seg; j++) {
          const a = (j / seg) * 2 * Math.PI,
            d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a));
          let R = rad;
          const p = c.clone();
          if (b.level === 0 && c.y < 0.09 * o.h + 0.4) {
            // the foot of the trunk spreads into roots
            const f = 1 - clamp(c.y / (0.09 * o.h + 0.4));
            R *= 1 + f * f * (0.42 + 0.34 * Math.sin(a * 3 + o.seed) + 0.16 * Math.sin(a * 5 + 1));
          } else if (b.level === 0) R *= 1 + 0.05 * Math.sin(a * 3 + o.seed + run * 0.4);
          p.addScaledVector(d, R);
          if (b.level === 0 && ri === 0) p.y -= 0.5;
          const sky = thick.see(p, 0.3),
            h = clamp(c.y / o.h);
          g.v(
            p,
            d,
            (j / seg) * turns,
            run / m,
            [mix(tint.r, tint2.r, h), mix(tint.g, tint2.g, h), mix(tint.b, tint2.b, h)],
            // how thick a branch is, in millimetres: right in front of the lens it draws in, like its leaves
            [bark, b.level && rad < 0.16 ? Math.round(rad * 1000) : 0, 255 * clamp(0.12 + sky * 0.9), 0],
          );
        }
      });
      for (let i = 0; i < rings.length - 1; i++)
        for (let j = 0; j < seg; j++) {
          const a = start + i * (seg + 1) + j,
            c = a + seg + 1;
          g.index.push(a, a + 1, c, a + 1, c + 1, c);
        }
    }
    put(name, lod, 'mesh', g);
    // twigs: fewer and larger from afar
    if (!leafs.length || o.bare) continue;
    const want = Math.round([o.n0 ?? 1300, o.n1 ?? 380, o.n2 ?? 80][lod]),
      sorted = [...leafs].sort((a, b) => a.z - b.z).slice(0, want),
      grow = Math.min([1.4, 2.4, 4.4][lod], Math.sqrt(leafs.length / sorted.length)) * [0.96, 1, 1.06][lod],
      gl = new Geo(),
      pic = L[(lod > 1 && o.far) || (lod && o.crown) || o.leaf];
    cards.push((size * grow).toFixed(1));
    for (const l of sorted) {
      const ring = lod === 2 ? 1 : 2;
      for (let f = 0; f < ring; f++) {
        const p = [0, 1, 2, 3].map((j) => l.q[f * 4 + j].clone().sub(l.root).multiplyScalar(grow).add(l.root)),
          face = p[0].clone().sub(p[1]).cross(p[2].clone().sub(p[1])).normalize(),
          base = gl.n;
        if (lod === 2) for (const q of p) q.lerp(cen, 0.1);
        const uv = [
            [0, 1],
            [0, 0],
            [1, 0],
            [1, 1],
          ],
          mir = l.z * 50 - Math.floor(l.z * 50) > 0.5;
        p.forEach((q, j) => {
          const round = q.clone().sub(cen);
          round.y = round.y * 0.8 + size;
          round.normalize();
          const n = round
              .multiplyScalar(1.5)
              // large cards further away take the light of the whole crown, or each would show
              .add(face.clone().multiplyScalar((face.dot(round) < 0 ? -1 : 1) * [0.45, 0.2, 0.1][lod]))
              .normalize(),
            ao = clamp(0.24 + 0.86 * thick.see(q, 0.35)),
            sway = clamp((q.distanceTo(l.root) / (size * grow)) * 0.5 + (q.y / o.h) * 0.5);
          gl.v(q, n, mir ? 1 - uv[j][0] : uv[j][0], uv[j][1], ao, [pic, sway * 255, 255 * ao, 0]);
        });
        gl.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    put(name, lod, 'leaf', gl);
  }
  let rad = 0;
  {
    const b = t.list[0];
    const c = V();
    for (let j = 0; j < b.seg; j++) c.add(V(...P.slice(j * 3, j * 3 + 3)));
    c.multiplyScalar(1 / b.seg);
    rad = V(...P.slice(0, 3)).distanceTo(c) * k;
  }
  let wide = 0;
  for (const l of leafs) wide = Math.max(wide, Math.hypot(l.mid.x, l.mid.z));
  info[name] = { h: +o.h.toFixed(1), r: +rad.toFixed(2), crown: +(wide || o.h * 0.25).toFixed(1) };
  const c = (kind) =>
    out
      .filter((q) => q.name === name && q.kind === kind)
      .map((q) => q.index.length / 3)
      .join('/');
  console.log(
    name.padEnd(9),
    `${o.h} m, trunk ${rad.toFixed(2)}, crown ${info[name].crown}, twigs ${leafs.length} of ${cards.join('/')} m`,
    'wood',
    c('mesh'),
    'leaves',
    c('leaf'),
  );
}
const OAK = { preset: 'oak_medium', leaf: 'oakBough', crown: 'oakCrown', bark: '#b3a797', n0: 1500, n1: 420, n2: 90 };
tree('oak1', { ...OAK, seed: 35729, h: 11.5 });
tree('oak2', { ...OAK, seed: 1206, h: 10.2, set: { branch: { angle: { 1: 60 }, start: { 1: 0.4 } } } });
tree('oak3', { ...OAK, seed: 877, h: 13.5, preset: 'oak_large' });
tree('oak4', { ...OAK, preset: 'ash_medium', leaf: 'ashBough', crown: 'ashCrown', seed: 412, h: 12.5, n0: 1500 });
tree('oak5', { ...OAK, preset: 'ash_small', leaf: 'ashBough', crown: 'ashCrown', seed: 9021, h: 8.2, n0: 1200 });
const BEECH = { preset: 'ash_large', leaf: 'aspenBough', crown: 'aspenCrown', bark: '#cfcabf', barkU: 1.6, n0: 1600, n1: 460, n2: 96 };
tree('beech1', { ...BEECH, seed: 29919, h: 17 });
tree('beech2', { ...BEECH, seed: 5521, h: 15 });
tree('beech3', { ...BEECH, preset: 'ash_medium', seed: 7177, h: 13.5 });
tree('beech4', { ...BEECH, preset: 'aspen_large', seed: 31, h: 14.5, n0: 1300 });
const PINE = {
  preset: 'pine_medium',
  leaf: 'spruce',
  far: 'pineCrown',
  evergreen: true,
  bark: '#b39c88',
  bark2: '#c98a5c',
  n0: 1500,
  n1: 420,
  n2: 90,
};
tree('pine1', { ...PINE, seed: 13977, h: 14 });
tree('pine2', { ...PINE, preset: 'pine_large', seed: 44166, h: 19, n0: 1800 });
tree('pine3', { ...PINE, preset: 'pine_small', seed: 511, h: 9.5, n0: 1000 });
tree('pine4', { ...PINE, preset: 'pine_large', seed: 1033, h: 16.5, n0: 1700 });
// Scots pine: a bare red trunk with a flat crown
tree('pine5', {
  ...PINE,
  preset: 'oak_medium',
  leaf: 'pineBough',
  crown: 'pineCrown',
  evergreen: false,
  seed: 640,
  h: 14.5,
  bark: '#a89080',
  bark2: '#d08a58',
  n0: 1300,
  n1: 400,
  n2: 80,
  set: {
    branch: { start: { 1: 0.72 }, length: { 0: 52, 1: 9, 2: 8 }, radius: { 0: 1.2 }, gnarliness: { 0: 0.03 } },
    leaves: { size: 2.6 },
  },
});
const BARE = { bare: true, bark: '#8f877c', bark2: '#a39c92' };
// without leaves one sees that the presets make their last twigs of a single straight piece
const crooked = (gnarliness) => ({ branch: { gnarliness, sections: { 2: 7, 3: 5 }, length: { 2: 10, 3: 4.4 }, children: { 2: 4 } } });
tree('dead1', { ...BARE, preset: 'oak_medium', seed: 77, h: 8.5, set: crooked({ 1: 0.22, 2: 0.2, 3: 0.16 }) });
tree('dead2', { ...BARE, preset: 'ash_medium', seed: 303, h: 9.5 });
tree('dead3', { ...BARE, preset: 'oak_small', seed: 12, h: 6.5, set: crooked({ 0: 0.12, 1: 0.3, 2: 0.2, 3: 0.16 }) });
const BUSH = { n0: 210, n1: 80, n2: 18, bark: '#9a8d7c' };
tree('bush1', { ...BUSH, preset: 'bush_1', leaf: 'oak', seed: 45590, h: 1.9 });
// this preset is all stalks with a tuft on top: let it branch from the ground
tree('bush2', {
  ...BUSH,
  preset: 'bush_2',
  leaf: 'ash',
  seed: 81,
  h: 2.3,
  set: { branch: { start: { 1: 0.12, 2: 0.15 }, angle: { 1: 40, 2: 50 }, children: { 0: 11, 1: 5 } } },
});
tree('gorse', { ...BUSH, preset: 'bush_3', leaf: 'pine', seed: 19, h: 1.4, n0: 240 });

// ------------------------------------------------------------------ rocks
function rock(name, o) {
  const r = rng(o.seed),
    g = new THREE.IcosahedronGeometry(1, 24),
    p = g.attributes.position,
    planes = Array.from({ length: o.cuts }, (_, i) => {
      const a = i * 2.4 + r() * 1.2,
        y = r() * 1.7 - 0.75;
      return [
        V(Math.cos(a) * Math.sqrt(1 - Math.min(1, y * y)), y, Math.sin(a) * Math.sqrt(1 - Math.min(1, y * y))).normalize(),
        0.62 + r() * 0.3,
      ];
    }),
    wob = [0, 1, 2].map(() => [V(r() * 6, r() * 6, r() * 6), 1.4 + r() * 1.6]);
  // it has come to rest on its flattest side
  planes.push([V(0, -1, 0), 0.5]);
  // weld first: the geometry repeats its corners per face
  const map = new Map(),
    at = [],
    ix = [];
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4)).join();
    let t = map.get(k);
    if (t === undefined) map.set(k, (t = at.push(V(p.getX(i), p.getY(i), p.getZ(i))) - 1));
    ix.push(t);
  }
  for (const v of at) {
    const d = v.clone();
    let R = 1;
    for (const [n, q] of planes) {
      const c = d.dot(n);
      if (c > 0.05) R = -0.04 * Math.log(Math.exp(-R / 0.04) + Math.exp(-(q / c) / 0.04)); // soft minimum: worn edges
    }
    for (const [f, w] of wob) R += 0.045 * Math.sin(d.x * w * 2 + f.x) * Math.sin(d.y * w * 2.3 + f.y) * Math.sin(d.z * w * 1.9 + f.z);
    R += 0.014 * Math.sin(d.x * 19 + d.y * 7) * Math.sin(d.y * 23 + d.z * 11);
    v.multiplyScalar(R);
    v.set(v.x * o.s[0], v.y * o.s[1], v.z * o.s[2]);
  }
  const lo = Math.min(...at.map((v) => v.y));
  for (const v of at) v.y -= lo + o.s[1] * 0.3;
  const pf = Float32Array.from(at.flatMap((v) => [v.x, v.y, v.z]));
  [o.t, o.t * 0.28, o.t * 0.07].forEach((n, lod) => {
    const [q] = MeshoptSimplifier.simplify(Uint32Array.from(ix), pf, 3, Math.floor(n) * 3, 0.4),
      G = new Geo(),
      seen = new Map(),
      face = [],
      round = new Map();
    for (let i = 0; i < q.length; i += 3) {
      const [a, b, c] = [at[q[i]], at[q[i + 1]], at[q[i + 2]]];
      face.push(b.clone().sub(a).cross(c.clone().sub(a)));
      for (let e = 0; e < 3; e++) round.set(q[i + e], [...(round.get(q[i + e]) ?? []), i / 3]);
    }
    for (let i = 0; i < q.length; i += 3) {
      const own = face[i / 3];
      for (const k of [q[i], q[i + 1], q[i + 2]]) {
        // light has to fall on the faces that are there, or they would throw shadows on each other: round over blunt edges only
        const n = V();
        for (const t of round.get(k)) if (face[t].angleTo(own) < 0.6) n.add(face[t]);
        n.normalize();
        const key = `${k}|${n.toArray().map((v) => Math.round(v * 20))}`;
        let v = seen.get(key);
        if (v === undefined) {
          const a = at[k],
            sky = clamp(0.4 + a.y / (o.s[1] * 0.8), 0.3, 1) * (0.72 + 0.28 * n.y);
          // the game lays the picture on, from three sides; the second number says whether moss grows on top
          v = G.v(a, n, 0, 0, 1, [LAYER[o.surf], o.moss ? 2 : 1, 255 * clamp(sky + 0.12), 0]);
          seen.set(key, v);
        }
        G.index.push(v);
      }
    }
    put(name, lod, 'mesh', G);
  });
  const hi = Math.max(...at.map((v) => v.y));
  info[name] = { h: +hi.toFixed(2), r: +((o.s[0] + o.s[2]) * 0.4).toFixed(2), crown: +Math.max(o.s[0], o.s[2]).toFixed(1) };
}
rock('rock1', { seed: 3, cuts: 13, s: [1.7, 1.25, 1.35], t: 620, surf: 'rock', moss: true });
rock('rock2', { seed: 8, cuts: 11, s: [1.35, 1.0, 1.6], t: 560, surf: 'mossrock' });
rock('rock3', { seed: 21, cuts: 15, s: [1.35, 1.35, 1.2], t: 620, surf: 'rock', moss: true });
rock('crag1', { seed: 34, cuts: 17, s: [3.2, 2.8, 2.5], t: 1500, surf: 'rock' });
rock('crag2', { seed: 55, cuts: 16, s: [3.5, 2.2, 2.6], t: 1500, surf: 'rock' });
rock('stone1', { seed: 5, cuts: 9, s: [0.3, 0.2, 0.25], t: 90, surf: 'rock' });
rock('stone2', { seed: 6, cuts: 8, s: [0.2, 0.13, 0.24], t: 70, surf: 'rock' });

// ------------------------------------------------------------------ small plants
/** An upright card; `foot`: how wide it is at the ground, compared with the top. */
function card(g, x, z, ry, w, h, layer, uv = [0, 0, 1, 1], o = {}) {
  const c = Math.cos(ry),
    s = Math.sin(ry),
    b = g.n,
    lean = o.lean ?? 0,
    foot = o.foot ?? 1,
    y = o.y ?? -0.07;
  for (const [a, t] of [
    [-0.5, 1],
    [-0.5, 0],
    [0.5, 0],
    [0.5, 1],
  ]) {
    const q = a * w * (t ? 1 : foot),
      p = V(x + c * q - s * lean * t, y + h * t, z + s * q + c * lean * t);
    g.v(
      p,
      V(-s * 0.35, 1, c * 0.35).normalize(),
      uv[0] + (uv[2] - uv[0]) * (a + 0.5),
      uv[1] + (uv[3] - uv[1]) * t,
      o.flat ? 1 : 0.5 + 0.5 * t,
      [L[layer], t * (o.sway ?? 150), 255 * (0.45 + 0.55 * t), 0],
    );
  }
  g.index.push(b, b + 1, b + 2, b, b + 2, b + 3);
}
const plant = (name, f, h = 0.6) => {
  for (const lod of [0, 1, 2]) {
    const g = new Geo();
    f(g, lod, rng(name.length * 7 + name.charCodeAt(0)));
    put(name, lod, 'leaf', g);
  }
  info[name] = { h, r: 0, crown: 0.4 };
};
plant(
  'fern',
  (g, lod, r) => {
    const n = [12, 8, 5][lod],
      seg = [6, 3, 2][lod];
    for (let i = 0; i < n; i++) {
      // the outer fronds lie low, the inner ones stand
      const inner = i % 3 === 0,
        a = (i * 2.4 + r() * 0.7) % 6.283,
        len = (inner ? 0.62 : 0.86) + r() * 0.3,
        w = len * (0.3 + r() * 0.06),
        lean = inner ? 0.12 + r() * 0.2 : 0.42 + r() * 0.35,
        bow = inner ? 1.2 + r() * 0.35 : 1.25 + r() * 0.4,
        roll = (r() - 0.5) * 0.5,
        out = V(Math.cos(a), 0, Math.sin(a)),
        side = V(-Math.sin(a), 0, Math.cos(a)),
        tone = 0.82 + r() * 0.2,
        at = out.clone().multiplyScalar(0.02 + r() * 0.05),
        b = g.n;
      at.y = -0.03;
      for (let j = 0; j <= seg; j++) {
        const t = j / seg,
          th = lean + bow * t ** 1.25,
          along = out
            .clone()
            .multiplyScalar(Math.sin(th))
            .add(V(0, Math.cos(th), 0)),
          up = out
            .clone()
            .multiplyScalar(-Math.cos(th))
            .add(V(0, Math.sin(th), 0)),
          // short leaflets near the ground, the longest in the middle; the picture itself runs to a point
          half = (w / 2) * Math.min(1, 0.16 + t * 2.1),
          wing = side.clone().multiplyScalar(Math.cos(roll)).addScaledVector(up, Math.sin(roll));
        for (const e of [-1, 0, 1]) {
          const p = at
              .clone()
              .addScaledVector(wing, e * half)
              .addScaledVector(up, e ? -half * 0.22 : 0),
            m = V(0, 0.75, 0)
              .addScaledVector(up, 0.6)
              .addScaledVector(side, e * 0.3)
              .addScaledVector(out, 0.2)
              .normalize();
          g.v(p, m, 0.485 + e * 0.455, 0.01 + t * 0.98, (0.42 + 0.58 * Math.min(1, t * 1.6)) * tone, [
            L.fern,
            t * 130,
            255 * (0.35 + 0.65 * Math.min(1, t * 1.5)),
            0,
          ]);
        }
        at.addScaledVector(along, len / seg);
      }
      for (let j = 0; j < seg; j++)
        for (const k of [0, 1]) {
          const q = b + j * 3 + k;
          g.index.push(q, q + 3, q + 1, q + 1, q + 3, q + 4);
        }
    }
  },
  0.7,
);
const cards = (g, r, n, spread, w, h, layer, uv, o) => {
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283,
      d = Math.sqrt(r()) * spread,
      k = 0.75 + r() * 0.5;
    card(g, Math.cos(a) * d, Math.sin(a) * d, (i / n) * Math.PI + r() * 0.6, w * k, h * k, layer, uv, {
      ...o,
      lean: (r() - 0.5) * 0.25 * h,
    });
  }
};
plant('tuft', (g, lod, r) => cards(g, r, [5, 3, 2][lod], 0.16, 0.95, 0.62, 'tuft'), 0.6);
plant('reeds', (g, lod, r) => cards(g, r, [8, 5, 3][lod], 0.55, 1.1, 1.75, 'reed'), 1.7);
plant('straw', (g, lod, r) => cards(g, r, [6, 4, 2][lod], 0.35, 0.9, 0.85, 'straw'), 0.8);
plant(
  'weeds',
  (g, lod, r) => {
    const n = [5, 3, 1][lod];
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283,
        w = 0.34 + r() * 0.16,
        x = (r() - 0.5) * 0.5,
        z = (r() - 0.5) * 0.5,
        b = g.n,
        y = 0.05 + r() * 0.12;
      for (const [e, f] of [
        [-1, 1],
        [-1, -1],
        [1, -1],
        [1, 1],
      ]) {
        const c = Math.cos(a),
          s = Math.sin(a);
        g.v(V(x + (c * e - s * f) * w, y + (e * f > 0 ? 0.08 : 0), z + (s * e + c * f) * w), V(0, 1, 0), (e + 1) / 2, (f + 1) / 2, 0.9, [
          L.clover,
          40,
          230,
          0,
        ]);
      }
      g.index.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
  },
  0.25,
);
plant('yarrow', (g, lod, r) => cards(g, r, [4, 3, 2][lod], 0.14, 0.34, 0.74, 'yarrow', [0.12, 0, 0.88, 1], { foot: 0.22, y: -0.1 }), 0.7);
plant('horsetail', (g, lod, r) => cards(g, r, [7, 4, 2][lod], 0.4, 0.3, 0.8, 'horsetail', [0.02, 0, 0.48, 1]), 0.8);
plant('chervil', (g, lod, r) => cards(g, r, [6, 4, 2][lod], 0.3, 0.34, 0.9, 'horsetail', [0.52, 0, 0.98, 1]), 0.9);
/** Three metres square of standing wheat. */
plant(
  'wheat',
  (g, lod, r) => {
    const n = [7, 4, 2][lod],
      w = 3.0 / n;
    for (const turn of [0, 1])
      for (let i = 0; i < n; i++)
        for (let j = 0; j < Math.max(1, Math.round(n / 1.6)); j++) {
          const m = Math.max(1, Math.round(n / 1.6)),
            along = -1.5 + ((j + 0.5) * 3) / m,
            off = -1.5 + (i + 0.3 + r() * 0.4) * w;
          card(
            g,
            turn ? off : along,
            turn ? along : off,
            turn ? 1.571 : 0,
            3.1 / m,
            0.95 + r() * 0.12,
            'field',
            [r() < 0.5 ? 0 : 0.04, 0, r() < 0.5 ? 0.5 : 0.46, 1],
            { sway: 90 },
          );
        }
  },
  1,
);
/** Twigs that stand out of a clipped hedge: 4 m long, laid over the solid box from grand.ts. */
plant(
  'hedge',
  (g, lod, r) => {
    const step = [0.27, 0.46, 0.9][lod],
      size = [0.27, 0.4, 0.72][lod],
      twig = (p, n) => {
        const nn = n
            .clone()
            .add(V((r() - 0.5) * 1.1, (r() - 0.3) * 0.9, (r() - 0.5) * 1.1))
            .normalize(),
          a = r() * 6.283,
          ux = V(Math.cos(a), Math.sin(a), 0.2).cross(nn).normalize(),
          uy = nn.clone().cross(ux),
          b = g.n,
          w = size * (0.8 + r() * 0.5),
          sky = 0.42 + 0.58 * clamp(p.y / 1.7) ** 1.4;
        for (const [e, f] of [
          [-1, 1],
          [-1, -1],
          [1, -1],
          [1, 1],
        ])
          g.v(
            p
              .clone()
              .addScaledVector(ux, e * w)
              .addScaledVector(uy, f * w)
              .addScaledVector(n, 0.01 + r() * 0.03),
            n
              .clone()
              .lerp(V(0, 1, 0), 0.25)
              .addScaledVector(ux, e * 0.25)
              .normalize(),
            (e + 1) / 2,
            (f + 1) / 2,
            0.8 + r() * 0.3,
            [L.oak, 26, 255 * sky, 0],
          );
        g.index.push(b, b + 1, b + 2, b, b + 2, b + 3);
      };
    for (let x = -2 + step / 2; x < 2; x += step) {
      for (let y = 0.12; y < 1.78; y += step)
        for (const z of [-1, 1]) twig(V(x + (r() - 0.5) * step, y + (r() - 0.5) * step * 0.6, z * 0.47), V(0, 0, z));
      for (let z = -0.42; z < 0.45; z += step) twig(V(x + (r() - 0.5) * step, 1.79, z + (r() - 0.5) * step), V(0, 1, 0));
    }
    if (lod < 2)
      for (const e of [-1, 1])
        for (let y = 0.15; y < 1.78; y += step) for (let z = -0.36; z < 0.45; z += step) twig(V(e * 2.02, y, z), V(e, 0, 0));
  },
  1.9,
);
delete info.hedge;
/** Ivy on a wall that stands at z = 0 and looks to +z: a patch about four metres wide and five high, thinning upwards. */
plant(
  'ivy',
  (g, lod, r) => {
    const n = [210, 90, 34][lod],
      size = [0.24, 0.35, 0.56][lod],
      arms = Array.from({ length: 7 }, (_, i) => [
        (i - 3) * 0.55 + (r() - 0.5) * 0.4,
        2.2 + r() * 2.9 - Math.abs(i - 3) * 0.45,
        (r() - 0.5) * 0.9,
      ]);
    for (let i = 0; i < n; i++) {
      const [x0, top, lean] = arms[i % 7],
        t = r() ** 1.25,
        y = t * top,
        spread = 0.42 * (1 - t * 0.72),
        p = V(x0 + lean * t + (r() - 0.5) * 2 * spread, y + 0.1, 0.05 + r() * 0.07),
        nn = V((r() - 0.5) * 0.8, 0.1 + r() * 0.5, 1).normalize(),
        a = r() * 6.283,
        ux = V(Math.cos(a), Math.sin(a), 0).cross(nn).normalize(),
        uy = nn.clone().cross(ux),
        b = g.n,
        w = size * (0.75 + r() * 0.5) * (1 - t * 0.3);
      for (const [e, f] of [
        [-1, 1],
        [-1, -1],
        [1, -1],
        [1, 1],
      ])
        g.v(
          p
            .clone()
            .addScaledVector(ux, e * w)
            .addScaledVector(uy, f * w),
          V(ux.x * e * 0.3, 0.35, 1).normalize(),
          (e + 1) / 2,
          (f + 1) / 2,
          0.75 + r() * 0.35,
          [L.ash, 20, 255 * (0.62 + 0.38 * t), 0],
        );
      g.index.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  },
  5,
);
delete info.ivy;
/** The cloth of camouflage nets, squares of it with their edges over one another. Poles and ropes stand in military.ts. */
for (const [name, o] of Object.entries(NETS)) {
  plant(
    name,
    (g, lod, r) => {
      const reach = o.half + 0.3,
        n = Math.round((reach * 2) / 1.75),
        cell = (reach * 2) / n,
        size = cell * 1.2,
        m = [6, 3, 1][lod];
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const cx = -reach + (i + 0.5) * cell,
            cz = -reach + (j + 0.5) * cell,
            turn = Math.floor(r() * 4),
            flip = r() < 0.5,
            tone = 0.9 + r() * 0.16,
            lift = ((i & 1) + 2 * (j & 1)) * 0.012,
            b = g.n;
          for (let q = 0; q <= m; q++)
            for (let p = 0; p <= m; p++) {
              const e = p / m - 0.5,
                f = q / m - 0.5,
                x = cx + e * size,
                z = cz + f * size,
                h = (a, c) => drape(o, a, c),
                nn = V(h(x - 0.05, z) - h(x + 0.05, z), 0.1, h(x, z - 0.05) - h(x, z + 0.05)).normalize(),
                [u, v] = [
                  [e, f],
                  [f, -e],
                  [-e, -f],
                  [-f, e],
                ][turn],
                // tied to the poles and the ropes between them, loose elsewhere
                a = Math.min(1, Math.abs(x) / o.half),
                c = Math.min(1, Math.abs(z) / o.half),
                over = Math.max(0, Math.abs(x) - o.half, Math.abs(z) - o.half);
              g.v(V(x, h(x, z) + lift, z), nn, 0.5 + (flip ? -u : u), 0.5 + v, tone, [
                L.net,
                Math.min(60, 34 * (1 - a ** 3) * (1 - c ** 3) + over * 90),
                255,
                0,
              ]);
            }
          for (let q = 0; q < m; q++)
            for (let p = 0; p < m; p++) {
              const w = b + q * (m + 1) + p;
              g.index.push(w, w + m + 1, w + 1, w + 1, w + m + 1, w + m + 2);
            }
        }
    },
    o.up,
  );
  delete info[name];
}
const FLOWERS = {
  poppy: [0.75, 0.75, 1, 1],
  daisy: [0.5, 0.75, 0.75, 1],
  cornflower: [0.5, 0.5, 0.75, 0.75],
  buttercup: [0.75, 0.5, 1, 0.75],
};
for (const [name, uv] of Object.entries(FLOWERS))
  plant(
    name,
    (g, lod, r) => {
      const n = [8, 6, 3][lod],
        big = [1, 1.2, 1.7][lod];
      for (let i = 0; i < n; i++) {
        const a = r() * 6.283,
          d = Math.sqrt(r()) * 0.6,
          x = Math.cos(a) * d,
          z = Math.sin(a) * d,
          h = (name === 'daisy' ? 0.22 : 0.34) + r() * 0.24,
          lx = (r() - 0.5) * 0.16,
          lz = (r() - 0.5) * 0.16,
          s = (name === 'poppy' ? 0.058 : 0.042) * big * (0.85 + r() * 0.3),
          nn = V((r() - 0.5) * 1.3 + lx * 3, 1, (r() - 0.5) * 1.3 + lz * 3).normalize(),
          ux = V(1, 0, 0).addScaledVector(nn, -nn.x).normalize(),
          uz = nn.clone().cross(ux),
          head = V(x + lx, h, z + lz),
          sway = [L.field, 130, 255, 0];
        let b = g.n;
        for (const [e, f] of [
          [-1, 1],
          [-1, -1],
          [1, -1],
          [1, 1],
        ])
          g.v(
            head
              .clone()
              .addScaledVector(ux, e * s)
              .addScaledVector(uz, f * s),
            nn,
            uv[0] + ((e + 1) / 2) * (uv[2] - uv[0]),
            uv[1] + ((f + 1) / 2) * (uv[3] - uv[1]),
            1,
            sway,
          );
        g.index.push(b, b + 2, b + 1, b, b + 3, b + 2);
        if (lod === 2) continue;
        b = g.n;
        const c = Math.cos(a * 3) * 0.006 * big,
          q = Math.sin(a * 3) * 0.006 * big;
        for (const [e, t] of [
          [-1, 1],
          [-1, 0],
          [1, 0],
          [1, 1],
        ])
          g.v(V(x + lx * t + c * e, (h - 0.004) * t, z + lz * t + q * e), V(0, 1, 0), 0.985 + e * 0.004, 0.02 + t * 0.03, 0.6 + 0.4 * t, [
            L.field,
            130 * t,
            255 * (0.5 + 0.5 * t),
            0,
          ]);
        g.index.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      if (lod < 2)
        for (let i = 0; i < 3; i++) {
          const a = r() * 6.283,
            x = (r() - 0.5) * 0.7,
            z = (r() - 0.5) * 0.7,
            b = g.n,
            c = Math.cos(a) * 0.17,
            q = Math.sin(a) * 0.17;
          for (const [e, f] of [
            [-1, 1],
            [-1, -1],
            [1, -1],
            [1, 1],
          ])
            g.v(V(x + c * e - q * f, 0.03 + (e * f > 0 ? 0.06 : 0), z + q * e + c * f), V(0, 1, 0), (e + 1) / 2, (f + 1) / 2, 0.8, [
              L.clover,
              20,
              210,
              0,
            ]);
          g.index.push(b, b + 2, b + 1, b, b + 3, b + 2);
        }
    },
    0.5,
  );
writePack(path.join(ROOT, 'public/assets/world/nature.bin'), farther(out), { info });
writeFileSync(path.join(ROOT, 'src/data/nature.json'), JSON.stringify(info) + '\n');
