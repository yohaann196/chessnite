import * as THREE from 'three';
import { LAYOUT } from '../data/layout';
import { NATURE, NATURE_IDS, PROPS, type Mat } from '../data/props';
import { biomeAt, biomeWeights, mulberry, POI, type Biome } from '../data/world';
import type { Island } from './island';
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
  hp: number;
  maxHp: number;
  mat: Mat;
  gain: number;
  shape: Shape | null;
  dead: boolean;
  tint: THREE.Color;
  layout: number;
}

const LEAF: Record<string, Partial<Record<Biome, string[]>> & { any: string[] }> = {
  oak: {
    any: ['#5e9a34', '#72ab3c', '#86b944', '#4f8c34'],
    gold: ['#e3a42c', '#d98a26', '#c8a733', '#e8bd48'],
    crimson: ['#d9762c', '#c95427', '#b5962f', '#dd9a35'],
  },
  great: { any: ['#c04a34', '#cf6236', '#a93d33', '#d98344'], gold: ['#e6b437', '#dd9430', '#cf7a2a'], swamp: ['#5f6a35', '#73743a'] },
  pine: { any: ['#2f6b46', '#3a7a4b', '#4a8a52', '#2c5f4a'] },
  bush: {
    any: ['#5f9c36', '#74ad40', '#4e8a34'],
    crimson: ['#a98f35', '#c06a30', '#7f8f38'],
    gold: ['#cfa23a', '#a9a03c'],
    pine: ['#4d8a55', '#3f7a4c'],
    swamp: ['#66733a', '#585f30'],
    desert: ['#a9a052', '#b39a50'],
    ebony: ['#6a5a92', '#7a5aa6'],
  },
  plant: { any: ['#ffffff'], ebony: ['#c4a0ff'], swamp: ['#c9d2a0'], crimson: ['#ffe2b0'], gold: ['#fff0b8'] },
};
const family = (n: string) =>
  n.startsWith('oak') ? 'oak' : n.startsWith('great') ? 'great' : n.startsWith('pine') ? 'pine' : n.startsWith('bush') ? 'bush' : 'plant';

export class Scenery {
  readonly items: Item[] = [];
  readonly solid: THREE.BatchedMesh;
  readonly leaf: THREE.BatchedMesh;
  readonly blades = new THREE.Group();
  private cursor = 0;
  private geoSolid = new Map<string, number[]>();
  private geoLeaf = new Map<string, number[]>();
  private v4 = new THREE.Vector4();
  private c = new THREE.Color();
  lodScale = 1;
  readonly breakable: Item[] = [];
  constructor(
    isl: Island,
    private packs: Map<string, PackEntry>,
    solidMat: THREE.Material,
    leafMat: THREE.Material,
    leafDepth: THREE.Material,
    physics: Physics,
  ) {
    const used = new Set([
      ...LAYOUT.map((l) => l.p),
      ...NATURE_IDS,
      'chestbase',
      'potion_mini',
      'potion_big',
      'potion_red',
      'coin',
      'coinpile',
      'airship',
      'airdrop',
      'key',
      'scroll',
    ]);
    let vs = 0,
      is = 0,
      vl = 0,
      il = 0;
    const e = [...used].map((n) => packs.get(n)!).filter(Boolean);
    for (const p of e) {
      for (const g of p.meshes) {
        vs += g.attributes.position.count;
        is += g.index!.count;
      }
      for (const g of p.leaves) {
        vl += g.attributes.position.count;
        il += g.index!.count;
      }
    }
    const nP = isl.plants.length,
      nB = LAYOUT.length;
    this.solid = new THREE.BatchedMesh(nP + nB + 32, vs, is, solidMat);
    this.leaf = new THREE.BatchedMesh(nP + 16, vl, il, leafMat);
    this.leaf.customDepthMaterial = leafDepth;
    for (const b of [this.solid, this.leaf]) {
      b.castShadow = b.receiveShadow = true;
      b.frustumCulled = false;
      b.sortObjects = false;
    }
    for (const p of e) {
      if (p.meshes.length)
        this.geoSolid.set(
          p.name,
          p.meshes.map((g) => this.solid.addGeometry(g)),
        );
      if (p.leaves.length)
        this.geoLeaf.set(
          p.name,
          p.leaves.map((g) => this.leaf.addGeometry(g)),
        );
    }
    const statics: { geo: THREE.BufferGeometry; m: THREE.Matrix4; owner: number }[] = [];
    const at = (x: number, z: number) => isl.field.at(x, z);
    LAYOUT.forEach((l, i) => {
      const p = packs.get(l.p)!;
      if (l.tag === 'bridge') l.y = isl.head.bridgeY;
      const m = placeMatrix(l, at);
      if (l.tag === 'blades') {
        const g = new THREE.Mesh(p.meshes[0], solidMat);
        g.castShadow = true;
        const h = new THREE.Vector3(0, 8.3, 3.3).applyMatrix4(m);
        g.position.copy(h);
        g.rotation.y = (l.ry * Math.PI) / 180;
        this.blades.add(g);
        return;
      }
      const info = PROPS[l.p];
      const it = this.make(l.p, info ? 'prop' : 'building', m, l.x, l.z, 0, info?.hp ?? 0, info?.mat ?? 'stone', info?.gain ?? 0, i);
      this.c.set(l.tint ?? '#ffffff');
      const near = Math.hypot(l.x - POI.peak.x, l.z - POI.peak.z) < 70 && it.y > 46 ? 0.85 : 0;
      this.solid.setColorAt(it.solid, this.v4.set(...srgb(this.c), 1 - Math.max(l.snow ?? 0, near)) as unknown as THREE.Color);
      it.tint.copy(this.c);
      if (info) {
        it.shape = addPropShape(physics, l.p, p, m, it);
        if (info.hp < 1e6) this.breakable.push(it);
      } else if (p.col) statics.push({ geo: p.col, m, owner: it.id });
    });
    physics.setStatic(statics);
    const w = new Float32Array(7),
      q = new THREE.Quaternion(),
      pos = new THREE.Vector3(),
      scl = new THREE.Vector3(),
      up = new THREE.Vector3(0, 1, 0),
      rnd = mulberry(5),
      nrm = new THREE.Vector3();
    for (const p of isl.plants) {
      const name = NATURE_IDS[p.type],
        n = NATURE[name],
        y = at(p.x, p.z);
      isl.field.normal(p.x, p.z, nrm);
      q.setFromAxisAngle(up, p.ry);
      if (n.kind !== 'tree')
        q.premultiply(new THREE.Quaternion().setFromUnitVectors(up, nrm.lerp(up, n.kind === 'plant' ? 0.1 : 0.45).normalize()));
      else q.premultiply(new THREE.Quaternion().setFromAxisAngle(pos.set(Math.cos(p.v * 40), 0, Math.sin(p.v * 40)), 0.05 * p.v));
      pos.set(p.x, y - (n.kind === 'tree' ? 0.12 : n.kind === 'rock' ? 0.12 * p.s : 0.02), p.z);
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
        const f = LEAF[family(name)],
          l = f[b] ?? f.any;
        this.c.set(l[Math.floor(p.v * l.length * 0.999)]).multiplyScalar(0.92 + rnd() * 0.2);
        it.tint.copy(this.c);
        this.leaf.setColorAt(it.leaf, this.v4.set(this.c.r, this.c.g, this.c.b, 1) as unknown as THREE.Color);
      }
      if (it.solid >= 0) {
        biomeWeights(p.x, p.z, w);
        const snow = Math.min(1, Math.max(0, (y - 40) / 16)) * (w[3] > 0.2 ? 1 : 0);
        let t = '#ffffff';
        if (n.kind === 'rock')
          t = b === 'desert' ? '#e8a06a' : b === 'ebony' ? '#8a7ca6' : b === 'swamp' ? '#a3a88c' : b === 'pine' ? '#c2cbd6' : '#d8d2c6';
        else if (b === 'ebony' && n.kind === 'tree') t = '#9a88b8';
        this.c.set(t);
        if (it.leaf < 0) it.tint.copy(this.c);
        this.solid.setColorAt(it.solid, this.v4.set(...srgb(this.c), 1 - snow * 0.9) as unknown as THREE.Color);
      }
      if (n.r && n.kind !== 'bush') it.shape = physics.addCylinder(p.x, y - 0.5, p.z, n.r * p.s, n.h * sy + 0.5, n.mat, it);
      if (n.kind !== 'plant') this.breakable.push(it);
    }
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
    for (const g of [p.meshes[0], p.leaves[0]]) if (g) r = Math.max(r, g.boundingSphere!.radius);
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
    const k = this.lodScale;
    let l: number;
    const big =
      it.kind === 'building'
        ? 34 + it.size * 0.8
        : it.kind === 'tree'
          ? 34 + it.size
          : it.kind === 'prop'
            ? 7 + it.size * 4
            : it.kind === 'rock'
              ? 16 + it.size * 4
              : it.kind === 'bush'
                ? 22
                : 13;
    if (it.dead || d > it.far * Math.min(1.2, 0.5 + k * 0.5)) l = 9;
    else l = d < big * k ? 0 : d < big * 3 * k ? 1 : 2;
    if (l === it.lod) return;
    it.lod = l;
    const on = l < 9;
    if (it.solid >= 0) {
      this.solid.setVisibleAt(it.solid, on);
      if (on) this.solid.setGeometryIdAt(it.solid, it.geoS[Math.min(l, it.geoS.length - 1)]);
    }
    if (it.leaf >= 0) {
      this.leaf.setVisibleAt(it.leaf, on);
      if (on) this.leaf.setGeometryIdAt(it.leaf, it.geoL[Math.min(l, it.geoL.length - 1)]);
    }
  }
  /** Re-pick detail levels for part of the list each frame, or for everything at once. */
  update(eye: THREE.Vector3, all = false) {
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
    it.lod = -1;
    this.apply(it, 0);
    if (it.shape) {
      physics.remove(it.shape);
      it.shape = null;
    }
  }
  restore(it: Item, physics: Physics) {
    if (!it.dead) return;
    it.dead = false;
    it.hp = it.maxHp;
    it.lod = -1;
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
}
/** Stored colours are multiplied as sRGB in the shader, like the baked vertex tints. */
function srgb(c: THREE.Color): [number, number, number] {
  const k = c.clone().convertLinearToSRGB();
  return [k.r, k.g, k.b];
}
