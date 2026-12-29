import * as THREE from 'three';
import { LAYOUT } from '../data/layout';
import LEVELS from '../data/levels.json';
import { NATURE, NATURE_IDS, PROPS, type Mat } from '../data/props';
import LEAFMEAN from '../data/leafmeans.json';
import { biomeAt, mulberry, PEAK, type Biome } from '../data/world';
import { BASE } from '../core/assets';
import { fetchPacked } from '../core/bin';
import { unpackNear, type Later, type NearShapes } from './near';
import type { NearAnswer, NearOrder } from './near.worker';
import { Batch } from './batch';
import type { Valley } from './valley';
import type { PackEntry } from './meshpack';
import { placeMatrix } from './place';
import type { Physics, Shape } from './physics';
import { addPropShape } from './propshape';

/** One placed thing: a building, prop, tree, rock or plant. */
export interface Item {
  id: number;
  name: string;
  kind: 'building' | 'prop' | 'tree' | 'bush' | 'rock' | 'plant';
  x: number;
  y: number;
  z: number;
  s: number;
  size: number;
  far: number;
  matrix: THREE.Matrix4;
  solid: number;
  leaf: number;
  geoS: number[];
  geoL: number[];
  lod: number;
  /** the same for its leaves */ lodL: number;
  /** from how far away the second level will do, the third and the fourth, for a `lodScale` of 1 */ from: number[];
  fromL: number[];
  hp: number;
  maxHp: number;
  mat: Mat;
  gain: number;
  shape: Shape | null;
  dead: boolean;
  tint: THREE.Color;
  /** its leaves as one sees them, photograph and tint together */ look?: THREE.Color;
  layout: number;
}

/** Colours of leaves by region, as they should look in daylight. Flowers keep the colours they were photographed in. */
const LEAF: Record<string, Partial<Record<Biome, string[]>> & { any: string[] }> = {
  oak: {
    any: ['#5f6e30', '#6c7a37', '#58682e', '#75803b'],
    dry: ['#8a7c38', '#7d7a36', '#99823e', '#6f7434'],
    beech: ['#7e6a38', '#6f6b38', '#86703a'],
    mire: ['#5e6436', '#6a6a38'],
  },
  beech: { any: ['#86683a', '#94783c', '#7a5c37', '#766c38', '#8a703c'], meadow: ['#7c7a3a', '#6d7238'] },
  pine: { any: ['#44562f', '#4b5d33', '#3d4f2c', '#546338'], quarry: ['#5e6838'], moor: ['#566238', '#4f5c36'] },
  bush: { any: ['#59662d', '#667233', '#505e2b'], beech: ['#7f7432', '#8f7031'], mire: ['#5d6436', '#666a38'] },
  gorse: { any: ['#66692f', '#757232', '#5b6330'], moor: ['#66602f', '#6a6936', '#6b5b33'] },
  fern: { any: ['#66782f', '#728239'], beech: ['#94783a', '#7f7f38', '#a06f34'], mire: ['#6a7038'], moor: ['#8c7440', '#7a7038'] },
  tuft: { any: ['#7d8746', '#8a8b4a'], dry: ['#a39558', '#94894c'], moor: ['#8a7f50', '#7b774a'], mire: ['#757a42'] },
  reeds: { any: ['#8b8449', '#9c8c50', '#7b7d42'] },
  straw: { any: ['#b79d62', '#a89059', '#c0a86c'] },
  herb: { any: ['#5c6a2b', '#667030'], beech: ['#64592f', '#6c5c33'], dry: ['#7d7740', '#857a45'], moor: ['#6f6b3c', '#77703f'] },
  hedge: { any: ['#4a5a2c', '#53632f', '#434f28'] },
  ivy: { any: ['#48582c', '#516231', '#5a6433'] },
};
const family = (n: string) =>
  /^(oak|beech|pine)/.exec(n)?.[0] ??
  (n.startsWith('bush')
    ? 'bush'
    : /^(gorse|fern|tuft|reeds|straw|hedge|ivy)$/.test(n)
      ? n
      : /^(weeds|yarrow|horsetail|chervil)$/.test(n)
        ? 'herb'
        : null);
const ROCK: Partial<Record<Biome, string>> = { quarry: '#efbf94', moor: '#d2ccc4', pine: '#dfe2e2', mire: '#c9ccb2' };
/** middle of the windmill's wheel, seen from its foot */
const HUB = new THREE.Vector3(0, 12.55, 3.5);

export class Scenery {
  readonly items: Item[] = [];
  /** told when something is destroyed or stands again */
  onToggle: ((it: Item, on: boolean) => void) | null = null;
  readonly blades = new THREE.Group();
  private cursor = 0;
  private geoSolid = new Map<string, number[]>();
  private geoLeaf = new Map<string, number[]>();
  private v4 = new THREE.Vector4();
  private c = new THREE.Color();
  lodScale = 1;
  /** how much closer the lens brings everything */ private zoom = 1;
  /** within this distance shadows are drawn; and whether something came or went there */ near = 64;
  changed = true;
  readonly breakable: Item[] = [];
  private constructor(
    private packs: Map<string, PackEntry>,
    readonly solid: Batch,
    readonly leaf: Batch,
    private leafFar: THREE.Material,
  ) {}
  static *make(
    valley: Valley,
    packs: Map<string, PackEntry>,
    solidMat: THREE.Material,
    leafMat: THREE.Material,
    leafDepth: THREE.Material,
    /** the same, for the picture from the sun */ leafFar: THREE.Material,
    physics: Physics,
  ) {
    const used = new Set([...LAYOUT.map((l) => l.p), ...NATURE_IDS]);
    let vs = 0,
      is = 0,
      vl = 0,
      il = 0,
      ns = 0,
      nl = 0;
    const e = [...used].map((n) => packs.get(n)!).filter(Boolean);
    for (const p of e) {
      for (const g of p.later ? p.meshes.slice(1) : p.meshes) {
        vs += g.attributes.position.count;
        is += g.index!.count;
        ns++;
      }
      for (const g of p.leaves) {
        vl += g.attributes.position.count;
        il += g.index!.count;
        nl++;
      }
      if (p.later) {
        // see Batch.standIn
        vs += Batch.SPECK;
        is += Batch.SPECK;
        ns++;
      }
      yield;
    }
    const nP = valley.plants.length,
      nB = LAYOUT.length,
      solid = new Batch(nP + nB + 32, ns, vs, is, solidMat);
    yield;
    const leaf = new Batch(nP + 16 + LAYOUT.filter((l) => packs.get(l.p)?.leaves.length).length, nl, vl, il, leafMat);
    leaf.customDepthMaterial = leafDepth;
    for (const b of [solid, leaf]) b.castShadow = b.receiveShadow = true;
    yield;
    const s = new Scenery(packs, solid, leaf, leafFar);
    yield* s.shapes(e);
    yield* s.place(valley, solidMat, physics);
    return s;
  }
  /** Hands every shape to the two batches. */
  private *shapes(e: PackEntry[]) {
    for (const p of e) {
      if (p.meshes.length) {
        const ids = (p.later ? p.meshes.slice(1) : p.meshes).map((g) => this.solid.addGeometry(g));
        if (p.later) ids.unshift(this.solid.standIn(ids[0], ballOf(p.later)));
        this.geoSolid.set(p.name, ids);
      }
      if (p.leaves.length)
        this.geoLeaf.set(
          p.name,
          p.leaves.map((g) => this.leaf.addGeometry(g)),
        );
      yield;
    }
    // Shadows are thrown by the next coarser shape, which nobody can tell on the ground, and by the coarsest where they
    // are not so sharp. Leaves need the middle one, or the crowns of trees look flat.
    for (const ids of this.geoSolid.values())
      ids.forEach((id, l) => {
        this.solid.shade[id] = ids[Math.max(l, Math.min(l + 1, 2, ids.length - 1))];
        this.solid.shadeFar[id] = ids[Math.max(l, Math.min(2, ids.length - 1))];
      });
    for (const ids of this.geoLeaf.values()) this.leaf.shade[ids[0]] = this.leaf.shadeFar[ids[0]] = ids[Math.min(1, ids.length - 1)];
    // the graphics card keeps the only copy
    const g = this.leaf.geometry;
    for (const a of [g.index!, ...Object.values(g.attributes)] as THREE.BufferAttribute[]) a.onUpload(empty);
  }
  private coming: Promise<void> | null = null;
  /** Bring in the finest shapes, which are not needed at first. `turn` says when there is time for a small piece. */
  finer(r: THREE.WebGLRenderer, turn: () => Promise<boolean>) {
    if (![...this.packs.values()].some((p) => p.later)) return Promise.resolve();
    return (this.coming ??= (async () => {
      const s = await fetchNear(new URL(`${BASE}world/near.bin`, document.baseURI).href, this.solid.corners);
      const job = this.solid.grow(r, s, new Map([...this.geoSolid].map(([n, ids]) => [n, ids[0]])));
      while (!job.next().done)
        if (!(await turn())) {
          job.return();
          throw new Error('not wanted any more');
        }
      for (const p of this.packs.values()) p.later = null;
    })().catch((e) => {
      this.coming = null;
      console.warn('finer shapes did not load', e);
    }));
  }
  /** Buildings, things and plants, each in its place and with what one can bump into. */
  private *place(valley: Valley, solidMat: THREE.Material, physics: Physics) {
    const { packs } = this,
      statics: { geo: THREE.BufferGeometry; m: THREE.Matrix4; owner: number }[] = [],
      nets: typeof statics = [],
      at = (x: number, z: number) => valley.field.at(x, z),
      rnd = mulberry(5);
    for (const [i, l] of LAYOUT.entries()) {
      yield;
      const p = packs.get(l.p)!;
      const m = placeMatrix(l, at);
      if (l.tag === 'blades') {
        const g = new THREE.Mesh(p.meshes[0], solidMat);
        g.castShadow = true;
        const h = HUB.clone().applyMatrix4(m);
        g.position.copy(h);
        g.rotation.y = (l.ry * Math.PI) / 180;
        this.blades.add(g);
        continue;
      }
      const info = PROPS[l.p];
      const it = this.make(l.p, info ? 'prop' : 'building', m, l.x, l.z, 0, info?.hp ?? 0, info?.mat ?? 'stone', info?.gain ?? 0, i);
      this.c.set(l.tint ?? '#ffffff');
      const near = snowAt(l.x, it.y, l.z) * 0.8;
      if (it.solid >= 0)
        this.solid.setColorAt(it.solid, this.v4.set(...srgb(this.c), 1 - Math.max(l.snow ?? 0, near)) as unknown as THREE.Color);
      it.tint.copy(this.c);
      if (it.leaf >= 0) this.dye(it, l.p, biomeAt(l.x, l.z), rnd(), rnd());
      if (info) {
        it.shape = addPropShape(physics, l.p, p, m, it);
        if (info.hp < 1e6) this.breakable.push(it);
      } else {
        if (p.col) statics.push({ geo: p.col, m, owner: it.id });
        if (p.net) nets.push({ geo: p.net, m, owner: it.id });
      }
    }
    yield* physics.setStatic(statics, nets);
    const q = new THREE.Quaternion(),
      pos = new THREE.Vector3(),
      scl = new THREE.Vector3(),
      up = new THREE.Vector3(0, 1, 0),
      nrm = new THREE.Vector3();
    for (const p of valley.plants) {
      if (!(this.items.length & 15)) yield;
      const name = NATURE_IDS[p.type],
        n = NATURE[name],
        y = at(p.x, p.z);
      valley.field.normal(p.x, p.z, nrm);
      q.setFromAxisAngle(up, p.ry);
      if (n.kind !== 'tree')
        q.premultiply(new THREE.Quaternion().setFromUnitVectors(up, nrm.lerp(up, n.kind === 'plant' ? 0.1 : 0.45).normalize()));
      else q.premultiply(new THREE.Quaternion().setFromAxisAngle(pos.set(Math.cos(p.v * 40), 0, Math.sin(p.v * 40)), 0.05 * p.v));
      pos.set(p.x, y - (n.kind === 'tree' ? 0.12 : n.kind === 'rock' ? 0.22 * p.s : 0.03), p.z);
      const sy = n.kind === 'rock' ? p.s * (0.7 + p.v * 0.6) : p.s * (0.92 + p.v * 0.16);
      scl.set(p.s, sy, p.s);
      const m = new THREE.Matrix4().compose(pos, q, scl);
      const it = this.make(
        name,
        n.kind,
        m,
        p.x,
        p.z,
        p.s,
        n.hp * Math.min(1.6, Math.max(0.5, p.s)),
        n.mat,
        Math.round(n.gain * Math.min(1.6, Math.max(0.6, p.s))),
        -1,
      );
      const b = biomeAt(p.x, p.z);
      if (it.leaf >= 0) {
        this.dye(it, name, b, p.v, rnd());
      }
      if (it.solid >= 0) {
        const snow = snowAt(p.x, y, p.z);
        this.c.set((n.kind === 'rock' && ROCK[b]) || '#ffffff');
        if (it.leaf < 0) it.tint.copy(this.c);
        this.solid.setColorAt(it.solid, this.v4.set(...srgb(this.c), 1 - snow * 0.9) as unknown as THREE.Color);
      }
      if (n.r && n.kind !== 'bush') it.shape = physics.addCylinder(p.x, y - 0.5, p.z, n.r * p.s, n.h * sy + 0.5, n.mat, it);
      if (n.kind !== 'plant') this.breakable.push(it);
    }
  }
  /** Colour the leaves of one plant: the photograph is brought to the colour wanted in this region. */
  private dye(it: Item, name: string, b: Biome, pick: number, bright: number) {
    const f = family(name);
    if (f) {
      const l = LEAF[f][b] ?? LEAF[f].any,
        e = this.packs.get(name)!.leaves[0].attributes._data.getX(0),
        [mr, mg, mb] = (LEAFMEAN.mean as Record<string, number[]>)[LEAFMEAN.list[e]],
        k = 0.9 + bright * 0.22;
      this.c.set(l[Math.floor(pick * l.length * 0.999)]);
      if (it.kind === 'tree') it.look = this.c.clone();
      const g = (this.c.g / mg) * k;
      // there is hardly any blue in a photographed leaf: made up for in full, the lit ones would turn to mint
      this.c.setRGB((this.c.r / mr) * k, g, Math.min((this.c.b / mb) * k, g * 1.3));
    } else this.c.setScalar(name === 'wheat' ? 0.92 + bright * 0.16 : 1);
    it.tint.copy(this.c);
    this.leaf.setColorAt(it.leaf, this.v4.set(this.c.r, this.c.g, this.c.b, 1) as unknown as THREE.Color);
  }
  private make(
    name: string,
    kind: Item['kind'],
    m: THREE.Matrix4,
    x: number,
    z: number,
    s: number,
    hp: number,
    mat: Mat,
    gain: number,
    layout: number,
  ): Item {
    const gs = this.geoSolid.get(name) ?? [],
      gl = this.geoLeaf.get(name) ?? [],
      p = this.packs.get(name)!;
    let r = 0;
    for (const b of [p.later ? ballOf(p.later) : p.meshes[0]?.boundingSphere, p.leaves[0]?.boundingSphere])
      if (b) r = Math.max(r, b.radius);
    const sc = m.getMaxScaleOnAxis();
    const size = r * sc;
    const it: Item = {
      id: this.items.length,
      name,
      kind,
      x,
      y: m.elements[13],
      z,
      s: s || sc,
      size,
      far: kind === 'plant' ? NATURE[name].far : kind === 'bush' ? 230 : kind === 'prop' ? 70 + size * 55 : 5000,
      matrix: m,
      solid: -1,
      leaf: -1,
      geoS: gs,
      geoL: gl,
      lod: -1,
      lodL: -1,
      ...levels(name, kind, size),
      hp,
      maxHp: hp,
      mat,
      gain,
      shape: null,
      dead: false,
      tint: new THREE.Color('#fff'),
      layout,
    };
    if (gs.length) {
      it.solid = this.solid.addInstance(gs[gs.length - 1]);
      this.solid.setMatrixAt(it.solid, m);
    }
    if (gl.length) {
      it.leaf = this.leaf.addInstance(gl[gl.length - 1]);
      this.leaf.setMatrixAt(it.leaf, m);
    }
    this.items.push(it);
    return it;
  }
  private apply(it: Item, d: number) {
    const k = this.lodScale * this.zoom,
      // whoever looks through a sight also sees the things further away, but no more herbs than there is grass
      reach = Math.min(1.2, 0.5 + this.lodScale * 0.5) * (it.kind === 'plant' ? 1 : Math.max(1, this.zoom)),
      on = !it.dead && d <= it.far * reach,
      pick = ([a, b, c]: number[]) => (!on ? 9 : d < a * k ? 0 : d < b * k ? 1 : d < c * k ? 2 : 3),
      l = pick(it.from),
      m = pick(it.fromL);
    if (l === it.lod && m === it.lodL) return;
    if (it.kind !== 'plant' && d < this.near && (it.lod < 0 || on !== it.lod < 9)) this.changed = true;
    if (it.solid >= 0 && l !== it.lod) {
      this.solid.setVisibleAt(it.solid, on);
      if (on) this.solid.setGeometryIdAt(it.solid, it.geoS[Math.min(l, it.geoS.length - 1)]);
    }
    if (it.leaf >= 0 && m !== it.lodL) {
      this.leaf.setVisibleAt(it.leaf, on);
      if (on) this.leaf.setGeometryIdAt(it.leaf, it.geoL[Math.min(m, it.geoL.length - 1)]);
    }
    it.lod = l;
    it.lodL = m;
  }
  /** Show a coarse shape of everything large, draw it with these plain materials, and leave the rest to update(). */
  fromAfar(plain: THREE.Material, draw: (o: THREE.Object3D) => void) {
    for (const it of this.items) {
      const on = !it.dead && it.kind !== 'plant' && it.kind !== 'bush' && it.size > 1.3;
      if (it.solid >= 0) {
        this.solid.setVisibleAt(it.solid, on);
        if (on) this.solid.setGeometryIdAt(it.solid, it.geoS[Math.min(2, it.geoS.length - 1)]);
      }
      if (it.leaf >= 0) {
        this.leaf.setVisibleAt(it.leaf, on);
        if (on) this.leaf.setGeometryIdAt(it.leaf, it.geoL[Math.min(2, it.geoL.length - 1)]);
      }
      it.lod = it.lodL = -1;
    }
    for (const [o, m] of [
      [this.solid, plain],
      [this.leaf, this.leafFar],
    ] as const) {
      const worn = o.material;
      o.material = m;
      draw(o);
      o.material = worn;
    }
  }
  /** Re-pick detail levels for part of the list each frame, or for everything at once. */
  update(eye: THREE.Vector3, all = false, zoom = this.zoom) {
    // the view widens a little while one runs, which is no reason to change anything; a sight is there at once
    if (Math.abs(zoom / this.zoom - 1) > 0.15) {
      all ||= zoom > this.zoom * 1.5;
      this.zoom = zoom;
    }
    const n = this.items.length,
      c = all ? n : Math.ceil(n / 10);
    for (let i = 0; i < c; i++) {
      const it = this.items[this.cursor];
      this.cursor = (this.cursor + 1) % n;
      this.apply(it, Math.hypot(it.x - eye.x, it.y - eye.y, it.z - eye.z));
    }
    for (const b of this.blades.children) b.rotateZ(0.006);
  }
  /** Remove an item from the world until restore(). */
  kill(it: Item, physics: Physics) {
    if (it.dead) return;
    it.dead = true;
    it.lod = it.lodL = -1;
    this.apply(it, 0);
    this.onToggle?.(it, false);
    if (it.shape) {
      physics.remove(it.shape);
      it.shape = null;
    }
  }
  restore(it: Item, physics: Physics) {
    if (!it.dead) return;
    it.dead = false;
    it.hp = it.maxHp;
    it.lod = it.lodL = -1;
    this.onToggle?.(it, true);
    const n = NATURE[it.name];
    if (n) {
      if (n.r && n.kind !== 'bush') it.shape = physics.addCylinder(it.x, it.y - 0.5, it.z, n.r * it.s, n.h * it.s + 0.5, n.mat, it);
    } else it.shape = addPropShape(physics, it.name, this.packs.get(it.name)!, it.matrix, it);
  }
  /** A stand-alone copy, for falling trees and the like. */
  ghost(it: Item, solidMat: THREE.Material, leafMat: THREE.Material) {
    const g = new THREE.Group(),
      p = this.packs.get(it.name)!;
    const s = p.meshes[Math.min(1, p.meshes.length - 1)],
      l = p.leaves[Math.min(1, p.leaves.length - 1)];
    if (s) g.add(new THREE.Mesh(s, solidMat));
    if (l) {
      const m = (leafMat as THREE.MeshStandardMaterial).clone();
      m.onBeforeCompile = leafMat.onBeforeCompile;
      m.customProgramCacheKey = leafMat.customProgramCacheKey;
      m.color.copy(it.tint);
      g.add(new THREE.Mesh(l, m));
    }
    g.applyMatrix4(it.matrix);
    g.children.forEach((c) => {
      c.castShadow = true;
    });
    return g;
  }
  geometry(name: string) {
    return this.packs.get(name)!;
  }
  /** One tree as it falls, out of sight: what draws it differs from what draws the forest. */
  spare(solidMat: THREE.Material, leafMat: THREE.Material) {
    const g = this.ghost(
      this.items.find((i) => i.kind === 'tree')!,
      solidMat,
      leafMat,
    );
    g.position.y -= 400;
    return g;
  }
}
/** From how far away each coarser shape will do, of its solid parts and of its leaves. */
function levels(name: string, kind: Item['kind'], size: number) {
  const near = { building: 34 + size * 0.8, tree: 34 + size, prop: 7 + size * 4, rock: 16 + size * 4, bush: 22, plant: 13 }[kind],
    fromL = [near, near * 3, near * 5];
  // the leaves hide most of the branches; everything else has been looked at, see tools/scenery/levels.mjs
  return { from: kind === 'tree' ? [near * 0.55, near * 2, near * 5] : ((LEVELS as Record<string, number[]>)[name] ?? fromL), fromL };
}
/** On another thread, or on this one where the page may not have any. */
async function fetchNear(url: string, base: number): Promise<NearShapes> {
  const built = import.meta.env.PROD;
  let w: Worker | null = null;
  try {
    w = new Worker(new URL('./near.worker.ts', import.meta.url), { type: 'module' });
    return await new Promise<NearShapes>((yes, no) => {
      w!.onmessage = ({ data: a }: MessageEvent<NearAnswer>) => ('error' in a ? no(new Error(a.error)) : yes(a));
      w!.onerror = (e) => no(new Error(e.message || 'no second thread'));
      w!.postMessage({ url, built, base } satisfies NearOrder);
    });
  } catch {
    return unpackNear(await fetchPacked(url, built), base);
  } finally {
    w?.terminate();
  }
}
const ballOf = ([, , x, y, z, r]: Later) => new THREE.Sphere(new THREE.Vector3(x, y, z), r);
/** Lets go of numbers that have been handed over. The kind of the array still tells how they are stored. */
function empty(this: THREE.BufferAttribute) {
  this.array = new (this.array.constructor as Uint32ArrayConstructor)(0) as unknown as THREE.TypedArray;
}
/** how much snow lies here */
const snowAt = (x: number, y: number, z: number) =>
  Math.min(1, Math.max(0, (y - 62) / 16)) * (Math.hypot(x - PEAK.x, z - PEAK.z) < 190 ? 1 : 0);
/** Stored colours are multiplied as sRGB in the shader, like the baked vertex tints. */
function srgb(c: THREE.Color): [number, number, number] {
  const k = c.clone().convertLinearToSRGB();
  return [k.r, k.g, k.b];
}
