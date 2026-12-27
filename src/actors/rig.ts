import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BASE, loadModel } from '../core/assets';
import { PIECES, type PieceId } from '../data/types';
import type { FaceInfo, PieceTextures } from './pieceMaterial';

/** Bones driven by animation, parents first. Fingers are posed once. */
export const BONES = [
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'neck_01',
  'Head',
  'clavicle_l',
  'upperarm_l',
  'lowerarm_l',
  'hand_l',
  'clavicle_r',
  'upperarm_r',
  'lowerarm_r',
  'hand_r',
  'thigh_l',
  'calf_l',
  'foot_l',
  'ball_l',
  'thigh_r',
  'calf_r',
  'foot_r',
  'ball_r',
] as const;
export type BoneName = (typeof BONES)[number];
export const BI = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<BoneName, number>;
const NB = BONES.length;
const FPS = 30;

/** Clip baked to a fixed frame rate so sampling is a plain array lookup. */
export interface Clip {
  name: string;
  frames: number;
  duration: number;
  loop: boolean;
  rot: Float32Array; // frames * NB * 4
  pel: Float32Array; // frames * 3
}

export interface PieceAsset {
  id: PieceId;
  template: THREE.Object3D;
  lods: THREE.BufferGeometry[];
  clips: Map<string, Clip>;
  face: FaceInfo;
  fingers: { grip: Map<string, THREE.Quaternion>; relaxed: Map<string, THREE.Quaternion> };
  restPelvis: THREE.Vector3;
  /** hand_r orientation in character space for a pose, used to point weapons forward */
  handPose(clip: string, time?: number): { q: THREE.Quaternion; p: THREE.Vector3 };
}

const LOOPS = new Set([
  'idle',
  'walk',
  'jog',
  'sprint',
  'crouch',
  'crouchwalk',
  'fall',
  'swim',
  'swimidle',
  'aim',
  'gunidle',
  'castidle',
  'dance',
  'sit',
  'sittalk',
  'talk',
  'kneel',
  'formal',
  'push',
  'torch',
  'ride',
  'harvest',
  'foldarms',
  'lantern',
  'no',
  'rail',
  'call',
  'guard',
  'phone',
  'flip',
  'slide',
  'chop',
  'carry',
  'zombieidle',
  'zombiewalk',
]);

export function worldRest(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const out = new Map<string, { q: THREE.Quaternion; p: THREE.Vector3; parent: string | null }>();
  root.traverse((o) => {
    if (!o.name) return;
    out.set(o.name, {
      q: o.getWorldQuaternion(new THREE.Quaternion()),
      p: o.getWorldPosition(new THREE.Vector3()),
      parent: o.parent?.name || null,
    });
  });
  return out;
}

export class PieceLibrary {
  assets = {} as Record<PieceId, PieceAsset>;
  textures!: PieceTextures;

  async load(loader: GLTFLoader, tex: THREE.TextureLoader, onStep?: () => void) {
    const dir = `${BASE}characters/`;
    const [anims, faces, mask, detail, normal, ...models] = await Promise.all([
      loadModel(loader, 'characters/anims.glb'),
      fetch(`${dir}faces.json`).then((r) => r.json()) as Promise<Record<PieceId, FaceInfo>>,
      tex.loadAsync(`${dir}outfit_mask.webp`),
      tex.loadAsync(`${dir}outfit_detail.webp`),
      tex.loadAsync(`${dir}outfit_normal.webp`),
      ...PIECES.map((p) =>
        loadModel(loader, `characters/${p}.glb`).then((g) => {
          onStep?.();
          return g;
        }),
      ),
    ]);
    for (const t of [mask, detail, normal]) {
      t.flipY = false;
      t.anisotropy = 4;
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
    }
    this.textures = { mask, detail, normal };
    const restA = worldRest(anims.scene);
    PIECES.forEach((id, i) => {
      this.assets[id] = buildAsset(id, models[i].scene, anims.animations, restA, faces[id]);
    });
  }
}

/** Fit every clip to a skeleton. `scene` stands in its rest pose. */
export function bakeClips(scene: THREE.Object3D, anims: THREE.AnimationClip[], restA: ReturnType<typeof worldRest>) {
  const restB = worldRest(scene);
  // Rest poses of the two rigs differ by a few degrees, so clips are moved across exactly:
  // Q_B = (WBp^-1 WAp) Q_A (WA^-1 WB)
  const pre = new Map<string, THREE.Quaternion>(),
    post = new Map<string, THREE.Quaternion>();
  for (const [name, b] of restB) {
    const a = restA.get(name);
    if (!a) continue;
    const ap = a.parent ? restA.get(a.parent)?.q : null,
      bp = b.parent ? restB.get(b.parent)?.q : null;
    pre.set(name, (bp ? bp.clone().invert() : new THREE.Quaternion()).multiply(ap ?? new THREE.Quaternion()));
    post.set(name, a.q.clone().invert().multiply(b.q));
  }
  const pelA = restA.get('pelvis')!,
    pelB = restB.get('pelvis')!;
  const ratio = pelB.p.y / pelA.p.y;
  const aParentQ = restA.get(pelA.parent!)?.q ?? new THREE.Quaternion();
  const bParentInv = (restB.get(pelB.parent!)?.q ?? new THREE.Quaternion()).clone().invert();
  const pelvisNodeB = scene.getObjectByName('pelvis')!;
  const pelvisLocalB = pelvisNodeB.position.clone();
  const pelvisLocalA = new THREE.Vector3();
  const q = new THREE.Quaternion(),
    v = new THREE.Vector3();

  const clips = new Map<string, Clip>();
  const fingers = { grip: new Map<string, THREE.Quaternion>(), relaxed: new Map<string, THREE.Quaternion>() };
  // the reference pelvis height comes from the idle clip's rig rest
  {
    const p = restA.get('pelvis')!;
    const parent = p.parent ? restA.get(p.parent)! : null;
    pelvisLocalA
      .copy(p.p)
      .sub(parent?.p ?? new THREE.Vector3())
      .applyQuaternion(aParentQ.clone().invert());
  }
  for (const c of anims) {
    if (c.name.startsWith('fingers_')) {
      const map = c.name === 'fingers_grip' ? fingers.grip : fingers.relaxed;
      for (const t of c.tracks) {
        const bone = t.name.split('.')[0];
        if (!pre.has(bone)) continue;
        q.fromArray(t.values as unknown as number[], 0);
        map.set(bone, pre.get(bone)!.clone().multiply(q).multiply(post.get(bone)!));
      }
      continue;
    }
    const frames = Math.max(2, Math.round(c.duration * FPS) + 1);
    const rot = new Float32Array(frames * NB * 4),
      pel = new Float32Array(frames * 3);
    BONES.forEach((bone, bi) => {
      const track = c.tracks.find((t) => t.name === `${bone}.quaternion`);
      const a = pre.get(bone)!,
        z = post.get(bone)!;
      const interp = track ? new THREE.QuaternionLinearInterpolant(track.times, track.values, 4, new Float32Array(4)) : null;
      const restLocal = restA.get(bone)!;
      const rp = restLocal.parent ? restA.get(restLocal.parent)!.q : new THREE.Quaternion();
      const restQ = rp.clone().invert().multiply(restLocal.q);
      let px = 0,
        py = 0,
        pz = 0,
        pw = 1;
      for (let f = 0; f < frames; f++) {
        if (interp) {
          const r = interp.evaluate((f / (frames - 1)) * c.duration) as unknown as number[];
          q.set(r[0], r[1], r[2], r[3]).normalize();
        } else q.copy(restQ);
        q.premultiply(a).multiply(z);
        if (f && q.x * px + q.y * py + q.z * pz + q.w * pw < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        px = q.x;
        py = q.y;
        pz = q.z;
        pw = q.w;
        q.toArray(rot, (f * NB + bi) * 4);
      }
    });
    const pt = c.tracks.find((t) => t.name === 'pelvis.position');
    const pi = pt ? new THREE.LinearInterpolant(pt.times, pt.values, 3, new Float32Array(3)) : null;
    for (let f = 0; f < frames; f++) {
      if (pi) {
        const r = pi.evaluate((f / (frames - 1)) * c.duration) as unknown as number[];
        v.set(r[0], r[1], r[2]);
      } else v.copy(pelvisLocalA);
      v.sub(pelvisLocalA).applyQuaternion(aParentQ).multiplyScalar(ratio).applyQuaternion(bParentInv).add(pelvisLocalB);
      v.toArray(pel, f * 3);
    }
    clips.set(c.name, { name: c.name, frames, duration: c.duration, loop: LOOPS.has(c.name), rot, pel });
  }

  return { clips, fingers, restPelvis: pelvisLocalB };
}

function buildAsset(
  id: PieceId,
  scene: THREE.Object3D,
  anims: THREE.AnimationClip[],
  restA: ReturnType<typeof worldRest>,
  face: FaceInfo,
): PieceAsset {
  const lods: THREE.BufferGeometry[] = [];
  let main: THREE.SkinnedMesh | null = null;
  const drop: THREE.Object3D[] = [];
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const lod = Number(m.name.match(/lod(\d)/)?.[1] ?? 0);
    lods[lod] = m.geometry;
    if (lod === 0) main = m;
    else drop.push(m);
  });
  for (const d of drop) d.removeFromParent();
  main!.name = 'body';

  const { clips, fingers, restPelvis: pelvisLocalB } = bakeClips(scene, anims, restA);
  const nodes = BONES.map((b) => scene.getObjectByName(b)!);
  const handPose = (clip: string, time = 0) => {
    const c = clips.get(clip)!;
    const f = Math.min(c.frames - 1, Math.round(time * FPS));
    const saved = nodes.map((n) => n.quaternion.clone());
    const sp = nodes[0].position.clone();
    nodes.forEach((n, i) => n.quaternion.fromArray(c.rot, (f * NB + i) * 4));
    nodes[0].position.fromArray(c.pel, f * 3);
    scene.updateMatrixWorld(true);
    const h = nodes[BI.hand_r];
    const out = { q: h.getWorldQuaternion(new THREE.Quaternion()), p: h.getWorldPosition(new THREE.Vector3()) };
    nodes.forEach((n, i) => n.quaternion.copy(saved[i]));
    nodes[0].position.copy(sp);
    scene.updateMatrixWorld(true);
    return out;
  };
  return { id, template: scene, lods, clips, face, fingers, restPelvis: pelvisLocalB, handPose };
}
