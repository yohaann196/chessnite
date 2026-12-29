import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadModel, picture } from '../core/assets';
import { inTurns } from '../core/turns';
import type { SkinTextures } from './bodyMaterial';
import { bakeClips, type Clip, type RestPose, worldRest } from './rig';
import { tangents } from './tangents';

/** Everything one body needs: skeleton, three levels of detail, its pictures and the moves fitted to its proportions. */
export interface PersonAsset {
  id: string;
  template: THREE.Object3D;
  lods: THREE.BufferGeometry[];
  tex: SkinTextures;
  clips: Map<string, Clip>;
  fingers: { grip: Map<string, THREE.Quaternion>; relaxed: Map<string, THREE.Quaternion> };
  restPelvis: THREE.Vector3;
  rest: RestPose;
  /** how far the back and what is worn on it reach, metres (negative) */ back: number;
}
type Moves = Pick<PersonAsset, 'clips' | 'fingers' | 'restPelvis' | 'rest'>;

/** Loads people when they are first needed and keeps them. */
export class PeopleLibrary {
  readonly assets = new Map<string, PersonAsset>();
  private wait = new Map<string, Promise<PersonAsset>>();
  private anims!: THREE.AnimationClip[];
  private rest!: RestPose;
  /** two skeletons serve everyone, so the fitted clips are shared */
  private moves = new Map<string, Promise<Moves>>();
  private loader!: GLTFLoader;
  /** 1 full size, 0.5 half */
  detail = 1;
  /** what to do with pictures and shapes that have arrived */
  take: (t: THREE.Texture[], shapes: THREE.BufferGeometry[]) => Promise<void> = async () => {};

  async init(loader: GLTFLoader) {
    this.loader = loader;
    const g = await loadModel(loader, 'people/anims.glb');
    this.anims = g.animations;
    this.rest = worldRest(g.scene);
  }
  get(id: string): PersonAsset {
    const a = this.assets.get(id);
    if (!a) throw new Error(`${id} is not loaded`);
    return a;
  }
  need(ids: Iterable<string>) {
    return Promise.all([...new Set(ids)].map((id) => this.load(id)));
  }
  load(id: string): Promise<PersonAsset> {
    let p = this.wait.get(id);
    if (!p) {
      p = this.fetch(id);
      this.wait.set(id, p);
      p.catch(() => this.wait.delete(id));
    }
    return p;
  }
  private async fetch(id: string): Promise<PersonAsset> {
    const [g, color, surface] = await Promise.all([
      loadModel(this.loader, `people/${id}.glb`),
      picture(`people/${id}_c.webp`, true, this.detail),
      picture(`people/${id}_n.webp`, false, this.detail),
    ]);
    const scene = g.scene.getObjectByName('person') ?? g.scene,
      lods: THREE.BufferGeometry[] = [],
      drop: THREE.Object3D[] = [];
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      const l = Number(m.name.slice(3));
      lods[l] = m.geometry;
      if (l) drop.push(m);
      else m.name = 'body';
    });
    for (const d of drop) d.removeFromParent();
    const key = skeletonKey(scene);
    let moves = this.moves.get(key);
    if (!moves) this.moves.set(key, (moves = inTurns(bakeClips(scene, this.anims, this.rest))));
    const p = lods[lods.length - 1].attributes.position;
    let back = -0.1;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.15 && Math.abs(p.getY(i) - 1.26) < 0.14) back = Math.min(back, p.getZ(i));
    const a: PersonAsset = { id, template: scene, lods, tex: { color, surface }, back: Math.max(back, -0.3), ...(await moves) };
    await inTurns(tangents(lods));
    await this.take([color, surface], lods);
    this.assets.set(id, a);
    return a;
  }
}
/** Same bones in the same places give the same key. */
function skeletonKey(o: THREE.Object3D) {
  let k = '';
  for (const n of ['pelvis', 'spine_03', 'upperarm_l', 'lowerarm_l', 'hand_l', 'thigh_l', 'calf_l', 'foot_l']) {
    const b = o.getObjectByName(n)!;
    k += `${b.position.toArray().map((v) => v.toFixed(3))}|`;
  }
  return k;
}
