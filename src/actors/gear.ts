import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadModel, picture } from '../core/assets';
import { inTurns } from '../core/turns';
import type { SkinTextures } from './bodyMaterial';
import { tangents } from './tangents';

/** A weapon, tool or charge: three levels of detail and its pictures. */
export interface GearAsset {
  id: string;
  lods: THREE.BufferGeometry[];
  tex: SkinTextures;
  box: THREE.Box3;
  /** where a shot leaves it */ muzzle: THREE.Vector3;
}

/** Loads weapons and tools when they are first needed and keeps them. */
export class GearLibrary {
  private assets = new Map<string, GearAsset>();
  private wait = new Map<string, Promise<GearAsset>>();
  private loader!: GLTFLoader;
  /** 1 full size, 0.5 half */
  detail = 1;
  /** what to do with pictures and shapes that have arrived */
  take: (t: THREE.Texture[], shapes: THREE.BufferGeometry[]) => Promise<void> = async () => {};
  init(loader: GLTFLoader) {
    this.loader = loader;
  }
  has(id: string) {
    return this.assets.has(id);
  }
  get(id: string): GearAsset {
    const a = this.assets.get(id);
    if (!a) throw new Error(`${id} is not loaded`);
    return a;
  }
  need(ids: Iterable<string>) {
    return Promise.all([...new Set(ids)].map((id) => this.load(id)));
  }
  load(id: string): Promise<GearAsset> {
    let p = this.wait.get(id);
    if (!p) {
      p = this.fetch(id);
      this.wait.set(id, p);
      p.catch(() => this.wait.delete(id));
    }
    return p;
  }
  private async fetch(id: string): Promise<GearAsset> {
    const [g, color, surface] = await Promise.all([
      loadModel(this.loader, `gear/${id}.glb`),
      picture(`gear/${id}_c.webp`, true, this.detail),
      picture(`gear/${id}_n.webp`, false, this.detail),
    ]);
    const lods = [0, 1, 2].map((l) => (g.scene.getObjectByName(`lod${l}`) as THREE.Mesh).geometry),
      p = lods[0].attributes.position,
      box = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute),
      v = new THREE.Vector3(),
      m = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      if (v.z < box.max.z - 0.012) continue;
      m.add(v);
      n++;
    }
    m.multiplyScalar(1 / Math.max(1, n));
    const a: GearAsset = { id, lods, tex: { color, surface }, box, muzzle: m };
    await inTurns(tangents(lods));
    await this.take([color, surface], lods);
    this.assets.set(id, a);
    return a;
  }
}
