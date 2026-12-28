// Takes the moves the game uses out of the two Universal Animation Library files, bones only.
//   node tools/people/anims.mjs <ual1.glb> <ual2.glb>
// 22 bones and the way of the pelvis are kept. Fingers are read once, for two poses of the hand.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMeshQuantization } from '@gltf-transform/extensions';
import { resample } from '@gltf-transform/functions';
import { statSync } from 'node:fs';
import path from 'node:path';

const files = process.argv.slice(2);
if (files.length !== 2) throw new Error('usage: anims.mjs <ual1.glb> <ual2.glb>');
const OUT = path.join(import.meta.dirname, '../../public/assets/people/anims.glb'),
  io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

/** clip of the library: name in the game (see LOOPS in src/actors/rig.ts) */
const CLIPS = {
  Idle_Loop: 'idle',
  Walk_Loop: 'walk',
  Walk_Formal_Loop: 'formal',
  Jog_Fwd_Loop: 'jog',
  Sprint_Loop: 'sprint',
  Crouch_Idle_Loop: 'crouch',
  Crouch_Fwd_Loop: 'crouchwalk',
  Jump_Start: 'jumpstart',
  Jump_Loop: 'fall',
  Jump_Land: 'land',
  Roll: 'roll',
  Slide_Loop: 'slide',
  Swim_Fwd_Loop: 'swim',
  Swim_Idle_Loop: 'swimidle',
  Pistol_Aim_Neutral: 'aim',
  Pistol_Idle_Loop: 'gunidle',
  Hit_Chest: 'hit',
  Hit_Head: 'hithead',
  Zombie_Idle_Loop: 'dazed',
  Death01: 'death',
  Sword_Regular_A: 'swing',
  TreeChopping_Loop: 'chop',
  Shield_OneShot: 'bash',
  Melee_Hook: 'hook',
  OverhandThrow: 'throw',
  Interact: 'interact',
  Chest_Open: 'open',
  Consume: 'drink',
  Sitting_Idle_Loop: 'sit',
  Sitting_Talking_Loop: 'sittalk',
  Fixing_Kneeling: 'kneel',
  Idle_Talking_Loop: 'talk',
  Idle_TalkingPhone_Loop: 'phone',
  Idle_FoldArms_Loop: 'foldarms',
  Idle_Shield_Loop: 'guard',
  Idle_Rail_Call: 'call',
  Idle_Rail_Loop: 'rail',
  Idle_No_Loop: 'no',
  Yes: 'thumbsup',
};
const FINGERS = { Pistol_Aim_Neutral: 'fingers_grip', Idle_Loop: 'fingers_relaxed' };

const SPINE = {
  'DEF-hips': 'pelvis',
  'DEF-spine.001': 'spine_01',
  'DEF-spine.002': 'spine_02',
  'DEF-spine.003': 'spine_03',
  'DEF-neck': 'neck_01',
  'DEF-head': 'Head',
};
const LIMB = {
  shoulder: 'clavicle',
  upper_arm: 'upperarm',
  forearm: 'lowerarm',
  hand: 'hand',
  thigh: 'thigh',
  shin: 'calf',
  foot: 'foot',
  toe: 'ball',
};
/** Our name for a bone; one of the two files already uses it. */
const named = (n) => {
  if (SPINE[n]) return SPINE[n];
  const limb = n.match(/^DEF-([a-z_]+)[._](L|R)$/);
  if (limb && LIMB[limb[1]]) return `${LIMB[limb[1]]}_${limb[2].toLowerCase()}`;
  const finger = n.match(/^DEF-(?:f_)?(thumb|index|middle|ring|pinky)\.0(\d)[._](L|R)$/);
  return finger ? `${finger[1]}_0${finger[2]}_${finger[3].toLowerCase()}` : n;
};
const BODY = new Set([...Object.values(SPINE), ...Object.values(LIMB).flatMap((b) => [`${b}_l`, `${b}_r`])]),
  isFinger = (n) => /^(thumb|index|middle|ring|pinky)_0[123]_[lr]$/.test(n);

const doc = new Document(),
  buf = doc.createBuffer(),
  scene = doc.createScene('anims'),
  bones = new Map();

/** Writes one clip, or just its first frame. */
function add(clip, name, wanted, single) {
  const anim = doc.createAnimation(name);
  for (const ch of clip.listChannels()) {
    const bone = named(ch.getTargetNode()?.getName() ?? ''),
      p = ch.getTargetPath();
    if (!bones.has(bone) || !wanted(bone, p)) continue;
    const s = ch.getSampler(),
      n = p === 'rotation' ? 4 : 3;
    let input = s.getInput().getArray(),
      output = s.getOutput().getArray();
    if (s.getInterpolation() === 'CUBICSPLINE') {
      const o = new Float32Array(input.length * n);
      for (let i = 0; i < input.length; i++) for (let k = 0; k < n; k++) o[i * n + k] = output[(i * 3 + 1) * n + k];
      output = o;
    }
    if (single) {
      input = new Float32Array([0]);
      output = output.slice(0, n);
    }
    const at = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(input)).setBuffer(buf),
      to = doc.createAccessor().setBuffer(buf);
    if (p === 'rotation')
      to.setType('VEC4')
        .setArray(Int16Array.from(output, (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)))
        .setNormalized(true);
    else to.setType('VEC3').setArray(new Float32Array(output));
    const sampler = doc.createAnimationSampler().setInput(at).setOutput(to).setInterpolation('LINEAR');
    anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(bones.get(bone)).setTargetPath(p).setSampler(sampler));
  }
}

for (const file of files) {
  const root = (await io.read(file)).getRoot(),
    first = !bones.size;
  if (first) {
    // the skeleton at rest, with everything between its bones, so that the clips can be moved to other people
    const keep = (n) => BODY.has(named(n.getName())) || isFinger(named(n.getName())) || n.listChildren().some(keep);
    const copy = (n, parent) => {
      if (!keep(n)) return;
      const name = named(n.getName()),
        m = doc.createNode(name).setTranslation(n.getTranslation()).setRotation(n.getRotation()).setScale(n.getScale());
      bones.set(name, m);
      parent.addChild(m);
      for (const c of n.listChildren()) copy(c, m);
    };
    for (const s of root.listScenes()) for (const n of s.listChildren()) copy(n, scene);
  }
  for (const clip of root.listAnimations()) {
    const n = clip.getName();
    if (CLIPS[n]) add(clip, CLIPS[n], (b, p) => BODY.has(b) && (p === 'rotation' || (p === 'translation' && b === 'pelvis')));
    if (FINGERS[n] && first) add(clip, FINGERS[n], (b, p) => isFinger(b) && p === 'rotation', true);
  }
}
await doc.transform(resample({ tolerance: 0.0006 }));
doc.createExtension(KHRMeshQuantization).setRequired(true);
const names = doc
    .getRoot()
    .listAnimations()
    .map((a) => a.getName()),
  missing = [...Object.values(CLIPS), ...Object.values(FINGERS)].filter((c) => !names.includes(c));
if (missing.length) throw new Error(`not in these files: ${missing.join(' ')}`);
await io.write(OUT, doc);
console.log(names.length, 'clips', bones.size, 'bones', statSync(OUT).size, 'bytes');
