// Merge the two CC0 Universal Animation Library files into one small bone-only GLB.
//   node tools/assets/build_anims.mjs <ual1.glb> <ual2.glb>
// Keeps rotations for 22 bones plus the pelvis position. Fingers are sampled once into two pose clips.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMeshQuantization } from '@gltf-transform/extensions';
import { resample } from '@gltf-transform/functions';
import path from 'node:path';

const [u1, u2] = process.argv.slice(2);
const OUT = path.join(import.meta.dirname, '../../public/assets/characters/anims.glb');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const side = (n) => n.replace(/[._]L$/, '_l').replace(/[._]R$/, '_r');
const MAP = {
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
const ue = (n) => {
  if (MAP[n]) return MAP[n];
  const m = n.match(/^DEF-([a-z_]+)[._](L|R)$/);
  if (m && LIMB[m[1]]) return `${LIMB[m[1]]}_${m[2].toLowerCase()}`;
  const f = n.match(/^DEF-(?:f_)?(thumb|index|middle|ring|pinky)\.0(\d)[._](L|R)$/);
  if (f) return `${f[1]}_0${f[2]}_${f[3].toLowerCase()}`;
  return n;
};
const BODY = new Set([
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'neck_01',
  'Head',
  ...['clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball'].flatMap((b) => [`${b}_l`, `${b}_r`]),
]);
const isFinger = (n) => /^(thumb|index|middle|ring|pinky)_0[123]_[lr]$/.test(n);

// The clips the game uses, renamed to short ids.
const CLIPS = {
  Idle_Loop: 'idle',
  Walk_Loop: 'walk',
  Jog_Fwd_Loop: 'jog',
  Sprint_Loop: 'sprint',
  Crouch_Idle_Loop: 'crouch',
  Crouch_Fwd_Loop: 'crouchwalk',
  Jump_Start: 'jumpstart',
  Jump_Loop: 'fall',
  Jump_Land: 'land',
  Roll: 'roll',
  Swim_Fwd_Loop: 'swim',
  Swim_Idle_Loop: 'swimidle',
  Pistol_Aim_Neutral: 'aim',
  Pistol_Idle_Loop: 'gunidle',
  Pistol_Reload: 'reload',
  Pistol_Shoot: 'shoot',
  Spell_Simple_Idle_Loop: 'castidle',
  Spell_Simple_Shoot: 'cast',
  Spell_Simple_Enter: 'castenter',
  Punch_Cross: 'punch',
  Punch_Jab: 'jab',
  Sword_Attack: 'slam',
  Hit_Chest: 'hit',
  Hit_Head: 'hithead',
  Death01: 'death',
  Interact: 'interact',
  Dance_Loop: 'dance',
  Sitting_Idle_Loop: 'sit',
  Sitting_Talking_Loop: 'sittalk',
  Idle_Talking_Loop: 'talk',
  Fixing_Kneeling: 'kneel',
  Walk_Formal_Loop: 'formal',
  Push_Loop: 'push',
  Idle_Torch_Loop: 'torch',
  Driving_Loop: 'ride',
  Chest_Open: 'openchest',
  Consume: 'drink',
  Farm_Harvest: 'harvest',
  Hit_Knockback: 'knockback',
  Idle_FoldArms_Loop: 'foldarms',
  Idle_Lantern_Loop: 'lantern',
  Idle_No_Loop: 'no',
  Idle_Rail_Loop: 'rail',
  Idle_Rail_Call: 'call',
  Idle_Shield_Loop: 'guard',
  Idle_TalkingPhone_Loop: 'phone',
  LayToIdle: 'getup',
  Melee_Hook: 'hook',
  NinjaJump_Start: 'flipstart',
  NinjaJump_Idle_Loop: 'flip',
  NinjaJump_Land: 'flipland',
  OverhandThrow: 'throw',
  Shield_OneShot: 'bash',
  Slide_Start: 'slidestart',
  Slide_Loop: 'slide',
  Slide_Exit: 'slideexit',
  Sword_Regular_A: 'swinga',
  Sword_Regular_B: 'swingb',
  TreeChopping_Loop: 'chop',
  Walk_Carry_Loop: 'carry',
  Yes: 'thumbsup',
  Zombie_Idle_Loop: 'zombieidle',
  Zombie_Walk_Fwd_Loop: 'zombiewalk',
  Zombie_Scratch: 'zombieattack',
};
const FINGERS = { Pistol_Aim_Neutral: 'fingers_grip', Idle_Loop: 'fingers_relaxed' };

const doc = new Document();
const buf = doc.createBuffer();
const scene = doc.createScene('anims');
const nodes = new Map();
let restDone = false;

for (const file of [u1, u2]) {
  const src = await io.read(file);
  const root = src.getRoot();
  if (!restDone) {
    // rebuild the rest skeleton (all transforms, so world rest rotations match the source rig)
    const copy = (n, parent) => {
      const name = ue(n.getName());
      const hasBone = (x) => BODY.has(ue(x.getName())) || isFinger(ue(x.getName())) || x.listChildren().some(hasBone);
      if (!hasBone(n)) return;
      const m = doc.createNode(name).setTranslation(n.getTranslation()).setRotation(n.getRotation()).setScale(n.getScale());
      nodes.set(name, m);
      parent.addChild(m);
      for (const c of n.listChildren()) copy(c, m);
    };
    for (const s of root.listScenes()) for (const n of s.listChildren()) copy(n, scene);
    restDone = true;
  }
  const add = (clip, name, filter, single) => {
    const anim = doc.createAnimation(name);
    for (const ch of clip.listChannels()) {
      const t = ch.getTargetNode();
      if (!t) continue;
      const bone = ue(t.getName());
      const p = ch.getTargetPath();
      if (!filter(bone, p) || !nodes.has(bone)) continue;
      const s = ch.getSampler();
      let input = s.getInput().getArray(),
        output = s.getOutput().getArray();
      const n = p === 'rotation' ? 4 : 3;
      if (s.getInterpolation() === 'CUBICSPLINE') {
        const o = new Float32Array(input.length * n);
        for (let i = 0; i < input.length; i++) for (let k = 0; k < n; k++) o[i * n + k] = output[(i * 3 + 1) * n + k];
        output = o;
      }
      if (single) {
        input = new Float32Array([0]);
        output = output.slice(0, n);
      }
      const I = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(input)).setBuffer(buf);
      let out;
      if (p === 'rotation') {
        const q = new Int16Array(output.length);
        for (let i = 0; i < q.length; i++) q[i] = Math.round(Math.max(-1, Math.min(1, output[i])) * 32767);
        out = doc.createAccessor().setType('VEC4').setArray(q).setNormalized(true).setBuffer(buf);
      } else out = doc.createAccessor().setType('VEC3').setArray(new Float32Array(output)).setBuffer(buf);
      const sm = doc.createAnimationSampler().setInput(I).setOutput(out).setInterpolation('LINEAR');
      anim.addSampler(sm).addChannel(doc.createAnimationChannel().setTargetNode(nodes.get(bone)).setTargetPath(p).setSampler(sm));
    }
    return anim.listChannels().length;
  };
  for (const clip of root.listAnimations()) {
    const n = clip.getName();
    if (CLIPS[n]) add(clip, CLIPS[n], (b, p) => BODY.has(b) && (p === 'rotation' || (p === 'translation' && b === 'pelvis')));
    if (FINGERS[n] && file === u1) add(clip, FINGERS[n], (b, p) => isFinger(b) && p === 'rotation', true);
  }
}
await doc.transform(resample({ tolerance: 0.0006 }));
doc.createExtension(KHRMeshQuantization).setRequired(true);
const names = doc
  .getRoot()
  .listAnimations()
  .map((a) => a.getName());
await io.write(OUT, doc);
const { statSync } = await import('node:fs');
console.log(names.length, 'clips', [...nodes.keys()].length, 'nodes', statSync(OUT).size, 'bytes');
console.log(
  'missing:',
  [...Object.values(CLIPS), ...Object.values(FINGERS)].filter((c) => !names.includes(c)),
);
