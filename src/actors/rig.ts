import * as THREE from 'three';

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
  'sit',
  'sittalk',
  'talk',
  'kneel',
  'formal',
  'foldarms',
  'rail',
  'no',
  'call',
  'guard',
  'phone',
  'slide',
  'chop',
  'dazed',
]);

export type RestPose = Map<string, { q: THREE.Quaternion; p: THREE.Vector3; parent: string | null }>;
export function worldRest(root: THREE.Object3D): RestPose {
  root.updateMatrixWorld(true);
  const out: RestPose = new Map();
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

/** Fit every clip to a skeleton. `scene` stands in its rest pose. */
export function* bakeClips(scene: THREE.Object3D, anims: THREE.AnimationClip[], restA: RestPose) {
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
    yield;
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

  for (const n of ['throw', 'swing']) clips.set(`${n}_l`, mirrored(clips.get(n)!, restB));
  clips.set('stand', atEase(clips.get('foldarms')!, clips.get('formal')!));
  return { clips, fingers, restPelvis: pelvisLocalB, rest: restB };
}

/** Simply standing there: the arms hang as they do in the middle of a calm step. */
function atEase(body: Clip, step: Clip): Clip {
  const rot = body.rot.slice(),
    mean = [0, 0, 0, 0];
  for (const b of ['clavicle', 'upperarm', 'lowerarm', 'hand'].flatMap((x) => [`${x}_l`, `${x}_r`])) {
    const i = BI[b as BoneName];
    mean.fill(0);
    for (let f = 0; f < step.frames; f++) for (let k = 0; k < 4; k++) mean[k] += step.rot[(f * NB + i) * 4 + k];
    const l = Math.hypot(...mean);
    for (let f = 0; f < body.frames; f++) for (let k = 0; k < 4; k++) rot[(f * NB + i) * 4 + k] = mean[k] / l;
  }
  return { ...body, name: 'stand', rot };
}
/** The same move with left and right exchanged. */
function mirrored(c: Clip, rest: RestPose): Clip {
  const n = c.frames,
    rot = new Float32Array(c.rot.length),
    pel = c.pel.slice(),
    up = BONES.map((b) => BONES.indexOf(rest.get(b)!.parent as BoneName)),
    other = BONES.map((b) => BI[(b.endsWith('_l') ? b.slice(0, -1) + 'r' : b.endsWith('_r') ? b.slice(0, -1) + 'l' : b) as BoneName]),
    top = rest.get(rest.get('pelvis')!.parent!)?.q ?? new THREE.Quaternion(),
    w = BONES.map(() => new THREE.Quaternion()),
    m = BONES.map(() => new THREE.Quaternion()),
    q = new THREE.Quaternion();
  for (let f = 0; f < n; f++) {
    for (let i = 0; i < NB; i++) w[i].fromArray(c.rot, (f * NB + i) * 4).premultiply(up[i] < 0 ? top : w[up[i]]);
    for (let i = 0; i < NB; i++) {
      const o = other[i];
      // how far the opposite bone has turned from rest, seen in the mirror
      q.copy(rest.get(BONES[o])!.q).invert().premultiply(w[o]);
      m[i].set(q.x, -q.y, -q.z, q.w).multiply(rest.get(BONES[i])!.q);
    }
    for (let i = 0; i < NB; i++) {
      q.copy(up[i] < 0 ? top : m[up[i]])
        .invert()
        .multiply(m[i]);
      q.toArray(rot, (f * NB + i) * 4);
    }
    pel[f * 3] = 2 * rest.get('pelvis')!.p.x - pel[f * 3];
  }
  for (let i = 0; i < NB; i++)
    for (let f = 1; f < n; f++) {
      const a = ((f - 1) * NB + i) * 4,
        b = (f * NB + i) * 4;
      if (rot[a] * rot[b] + rot[a + 1] * rot[b + 1] + rot[a + 2] * rot[b + 2] + rot[a + 3] * rot[b + 3] < 0)
        for (let k = 0; k < 4; k++) rot[b + k] *= -1;
    }
  return { name: `${c.name}_l`, frames: n, duration: c.duration, loop: c.loop, rot, pel };
}
