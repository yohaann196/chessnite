import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { PieceId } from '../data/types';
import type { Actor } from './actor';
import { Animator } from './animator';
import { GearLibrary, gripMatrix, HOLDS } from './gear';
import { pieceDepthMaterial, PieceMaterial } from './pieceMaterial';
import type { PieceAsset, PieceLibrary } from './rig';

export interface ActorAssets {
  pieces: PieceLibrary;
  gear: GearLibrary;
}
const grips = new Map<string, THREE.Matrix4>();
const grip = (a: PieceAsset, key: PieceId | 'pickaxe') => {
  const k = `${a.id}|${key}`;
  let m = grips.get(k);
  if (!m) {
    const h = HOLDS[key === 'pickaxe' ? 'king' : key];
    m = gripMatrix(a, h.pose, key === 'pickaxe' ? [0.45, 0, 0] : h.tilt, h.offset, key === 'pickaxe' ? 1.05 : h.scale);
    grips.set(k, m);
  }
  return m;
};
const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const WALK = 1.3,
  JOG = 5.2,
  SPRINT = 7.6;

/** The visible body of an actor: model, weapon, animation choice and material effects. */
export class ActorView {
  readonly root = new THREE.Group();
  private model: THREE.Object3D;
  private body: THREE.SkinnedMesh;
  readonly mat: PieceMaterial;
  private wmat: PieceMaterial;
  readonly anim: Animator;
  readonly weapon: THREE.Mesh;
  private pick: THREE.Mesh | null = null;
  private glider: THREE.Mesh | null = null;
  private asset: PieceAsset;
  private lod = -1;
  private acc = 0;
  private yaw = 0;
  private stepY = 0;
  private lastY = 0;
  private blink = 2 + Math.random() * 3;
  private landT = 0;
  private airT = 0;
  private swingN = 0;
  private reloading = false;
  private dead = false;
  flash = 0;
  private fresh = 0;
  seen = true;
  private swayX = 0;
  private swayZ = 0;
  private wasMode = 'ground';
  private emote: string | null = null;
  preview = false;
  dissolve = 0;
  constructor(
    readonly a: Actor,
    private lib: ActorAssets,
  ) {
    const as = (this.asset = lib.pieces.assets[a.piece]);
    this.model = clone(as.template);
    this.body = this.model.getObjectByName('body') as THREE.SkinnedMesh;
    this.mat = new PieceMaterial(lib.pieces.textures);
    this.mat.applyLook(a.look);
    this.mat.setFace(as.face);
    this.body.material = this.mat;
    this.body.customDepthMaterial = pieceDepthMaterial(this.mat);
    this.body.castShadow = this.body.receiveShadow = true;
    this.body.frustumCulled = false;
    const h = HOLDS[a.piece];
    this.wmat = new PieceMaterial(lib.pieces.textures, false);
    this.wmat.applyLook(a.look);
    this.weapon = new THREE.Mesh(lib.gear.weapons[a.piece], this.wmat);
    this.weapon.matrixAutoUpdate = false;
    this.weapon.matrix.copy(grip(as, a.piece));
    this.weapon.castShadow = true;
    this.weapon.frustumCulled = false;
    this.hand.add(this.weapon);
    void h;
    for (const [n, q] of as.fingers.grip) if (n.endsWith('_r')) this.model.getObjectByName(n)?.quaternion.copy(q);
    for (const [n, q] of as.fingers.relaxed) if (n.endsWith('_l')) this.model.getObjectByName(n)?.quaternion.copy(q);
    this.anim = new Animator(as, this.model);
    this.root.add(this.model);
    this.root.scale.setScalar(a.scale);
    this.yaw = a.yaw;
    this.lastY = a.pos.y;
    this.setLod(0);
  }
  private get hand() {
    return this.model.getObjectByName('hand_r')!;
  }
  private setLod(l: number) {
    if (l === this.lod) return;
    this.lod = l;
    this.body.geometry = this.asset.lods[l];
    this.body.castShadow = l < 2;
    this.weapon.castShadow = l < 1;
  }
  /** Restyle in place (locker, disguises). */
  restyle() {
    this.mat.applyLook(this.a.look);
    this.wmat.applyLook(this.a.look);
  }
  /** World position the shot leaves from. */
  muzzle(out: THREE.Vector3) {
    if (this.fresh > 0 && this.lod < 2) {
      const z = HOLDS[this.a.piece].muzzle;
      return this.weapon.localToWorld(out.set(z[0], z[1], z[2]));
    }
    return chestMuzzle(this.a, out);
  }
  /** Put the glider's bar in the character's hands. */
  private hang() {
    this.root.updateMatrixWorld(true);
    this.bone('hand_l', gv).add(this.bone('hand_r', gw)).multiplyScalar(0.5);
    const g = this.glider!;
    g.position.copy(this.root.worldToLocal(gv));
    g.position.y += 0.05;
    g.rotation.set(-0.1, 0, 0);
    g.updateMatrixWorld(true);
  }
  bone(name: string, out: THREE.Vector3) {
    return this.model.getObjectByName(name)!.getWorldPosition(out);
  }
  shoot() {
    const h = HOLDS[this.a.piece];
    if (h.kind === 'mace') {
      this.swingN++;
      this.anim.playUpper(this.swingN % 2 ? 'swinga' : 'swingb', 0.05, 1.5, { restart: true });
    } else this.anim.playUpper(h.fire, 0.04, h.fireSpeed, { restart: true });
  }
  gesture(clip: string, speed = 1, fade = 0.08) {
    this.anim.playUpper(clip, fade, speed, { restart: true });
  }
  /** Full-body one-shot that overrides movement clips until it ends. */
  act(clip: string, speed = 1, fade = 0.1, from = 0) {
    this.anim.play(clip, fade, speed, { restart: true, from });
    this.actT = this.anim.duration(clip) / speed - from / speed;
  }
  private actT = 0;
  update(dt: number, cam: THREE.Vector3, visible: boolean) {
    const a = this.a,
      b = a.body,
      an = this.anim;
    const d = cam.distanceTo(a.pos);
    this.root.visible = visible && !a.hidden;
    this.fresh -= dt;
    this.flash = Math.max(0, this.flash - dt * 7);
    if (!this.root.visible) {
      this.lastY = b.pos.y;
      return;
    }
    this.setLod(this.preview ? 0 : d < 20 * Math.max(1, a.scale) ? 0 : d < 52 * Math.max(1, a.scale) ? 1 : 2);
    // smooth out stair steps
    const dy = b.pos.y - this.lastY;
    this.lastY = b.pos.y;
    if (
      b.grounded &&
      Math.abs(dy) > 0.04 &&
      Math.abs(dy) < 0.6 &&
      Math.abs(dy) > Math.abs(b.vel.y * dt) + Math.hypot(b.vel.x, b.vel.z) * dt * 0.8
    )
      this.stepY -= dy;
    this.stepY *= Math.exp(-dt * 14);
    this.root.position.set(b.pos.x, b.pos.y + this.stepY, b.pos.z);
    this.acc += dt;
    const every = this.preview || d < 30 ? 0 : d < 70 ? 1 / 30 : 1 / 14;
    const u = this.mat.u;
    u.uTime.value += dt;
    this.wmat.u.uTime.value = u.uTime.value;
    if (this.acc >= every) {
      this.pose(this.acc);
      an.update(this.acc);
      this.acc = 0;
      this.fresh = 0.2;
      if (this.glider?.visible) this.hang();
    }
    // material state
    this.blink -= dt;
    if (this.blink < 0) this.blink = 2 + Math.random() * 3.5;
    const f = a.has('freeze'),
      dn = a.has('dance');
    u.uFaceOpt.value.y = !a.alive
      ? 1
      : f || a.has('stun') || a.has('open')
        ? 0.6
        : this.blink < 0.12
          ? 1 - Math.abs(this.blink - 0.06) / 0.06
          : 0;
    const fl = this.flash;
    u.uFlash.value.set(1, 1, 1, fl * 0.55);
    this.wmat.u.uFlash.value.copy(u.uFlash.value);
    const st = u.uStatus.value;
    if (f) st.set(0.62, 0.92, 1, 0.75);
    else if (a.has('burn')) st.set(1, 0.36, 0.06, 0.3 + Math.sin(u.uTime.value * 17) * 0.1);
    else if (a.has('toxin')) st.set(0.5, 1, 0.16, 0.34);
    else if (a.has('mark')) st.set(1, 0.16, 0.2, 0.3 + Math.sin(u.uTime.value * 8) * 0.12);
    else if (a.has('chill') || a.has('slow')) st.set(0.5, 0.85, 1, 0.3);
    else if (dn) st.set(1, 0.4, 0.85, 0.28);
    else st.w *= Math.exp(-dt * 6);
    const ghost = a.motion?.ghost ? 0.75 : a.has('invis') ? (a.kind === 'player' ? 0.6 : 0.97) : 0;
    u.uGhost.value += (ghost - u.uGhost.value) * Math.min(1, dt * 10);
    if (u.uGhost.value < 0.01) u.uGhost.value = 0;
    this.wmat.u.uGhost.value = u.uGhost.value;
    const tr = u.uGhost.value > 0.01;
    if (this.mat.transparent !== tr) {
      this.mat.transparent = this.wmat.transparent = tr;
      this.mat.needsUpdate = this.wmat.needsUpdate = true;
    }
    this.body.castShadow = this.lod < 2 && u.uGhost.value < 0.5;
    if (!a.alive) this.dissolve = Math.min(1, Math.max(0, (a.deadT - 1.1) / 0.9));
    u.uDissolve.value.w = this.dissolve;
    this.wmat.u.uDissolve.value.w = this.dissolve;
    const ch = a.chargeT > 0 ? Math.min(1, a.chargeT) : 0;
    this.wmat.emissiveIntensity = 1 + ch * 4;
    const spd = Math.hypot(b.vel.x, b.vel.z),
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw),
      lx = b.vel.x * c - b.vel.z * s,
      lz = b.vel.x * s + b.vel.z * c,
      k = 1 - Math.exp(-dt * 6);
    this.swayX += (-lx * 0.035 - this.swayX) * k;
    this.swayZ += (-(lz * 0.06) - (b.vel.y < -3 ? 0 : 0) - this.swayZ) * k;
    u.uCape.value.set(this.swayX, Math.max(-0.2, Math.min(0.55, -b.vel.y * 0.035)), Math.max(-0.75, this.swayZ));
    void spd;
  }
  private pose(dt: number) {
    const a = this.a,
      b = a.body,
      an = this.anim,
      H = HOLDS[a.piece];
    const hs = Math.hypot(b.vel.x, b.vel.z),
      i = a.intent;
    this.actT -= dt;
    this.landT -= dt;
    if (!a.alive) {
      if (!this.dead) {
        this.dead = true;
        an.stopUpper(0.1);
        an.play('death', 0.1, 1.5, { restart: true });
      }
      return;
    }
    if (this.dead) {
      this.dead = false;
      an.play('idle', 0);
    }
    const armed =
      a.tool === 'weapon' &&
      a.moveMode !== 'glide' &&
      a.moveMode !== 'dive' &&
      !b.swim &&
      !a.emote &&
      a.kind !== 'npc' &&
      !a.riding &&
      !a.stow;
    this.weapon.visible = armed;
    if (a.tool === 'pickaxe' && !this.pick) {
      this.pick = new THREE.Mesh(this.lib.gear.weapons.pickaxe, this.wmat);
      this.pick.matrixAutoUpdate = false;
      this.pick.matrix.copy(grip(this.asset, 'pickaxe'));
      this.pick.castShadow = true;
      this.pick.frustumCulled = false;
      this.hand.add(this.pick);
    }
    if (this.pick) this.pick.visible = a.tool === 'pickaxe' && a.moveMode === 'ground' && !a.emote;
    const gl = a.moveMode === 'glide';
    if (gl && !this.glider) {
      this.glider = new THREE.Mesh(this.lib.gear.weapons.glider, this.wmat);
      this.glider.castShadow = true;
      this.glider.frustumCulled = false;
      this.root.add(this.glider);
    }
    if (this.glider) this.glider.visible = gl;
    an.armsUp = gl ? 1 : 0;
    // facing: the upper body follows the aim, the legs follow the feet
    const aimed =
      (a.kind !== 'npc' && armed && (i.ads || a.alert || a.lastFire < 1.1 || a.chargeT > 0)) ||
      (a.kind === 'player' && armed && hs < 0.4 && a.lastFire < 4);
    let target = a.yaw;
    const move = Math.atan2(b.vel.x, b.vel.z);
    const free = !aimed && hs > 0.6 && a.moveMode === 'ground' && !a.motion;
    if (a.motion && a.motion.kind !== 'hover') target = Math.atan2(a.motion.vel.x, a.motion.vel.z);
    else if (free || (a.moveMode === 'swim' && hs > 0.4) || gl || (a.moveMode === 'dive' && hs > 1)) target = move;
    else if (hs < 0.4 && !aimed && a.kind === 'player')
      target = Math.abs(wrap(a.yaw - this.yaw)) > 1.05 ? a.yaw - Math.sign(wrap(a.yaw - this.yaw)) * 0.9 : this.yaw;
    this.yaw += wrap(target - this.yaw) * (1 - Math.exp(-dt * (a.motion ? 30 : 13)));
    this.root.rotation.y = this.yaw;
    const rel = wrap(move - this.yaw);
    let back = false,
      leg = 0;
    if (aimed && hs > 0.5 && a.moveMode === 'ground') {
      leg = rel;
      if (Math.abs(leg) > 1.9) {
        back = true;
        leg = wrap(leg + Math.PI);
      }
    }
    an.legYaw = Math.max(-1.35, Math.min(1.35, leg));
    an.aimYaw = Math.max(-0.9, Math.min(0.9, wrap(a.yaw - this.yaw)));
    an.aimPitch = -a.pitch * (H.kind === 'gun' ? 1 : 0.6);
    an.aimWeight = aimed ? 1 : 0;
    an.lean = b.grounded && hs > 6 && !aimed ? 0.1 : 0;
    an.leanSide = a.kind === 'player' || hs > 3 ? Math.max(-0.16, Math.min(0.16, -wrap(target - this.yaw) * 0.5)) : 0;
    if (!aimed && hs < 0.5) {
      an.headYaw = Math.max(-0.9, Math.min(0.9, wrap(a.yaw - this.yaw)));
      an.headPitch = -a.pitch * 0.5;
    } else {
      an.headYaw *= 0.8;
      an.headPitch *= 0.8;
    }
    const tilt = this.model.rotation;
    const tiltX = a.moveMode === 'dive' ? 1.15 : gl ? 0.28 : 0;
    tilt.x += (tiltX - tilt.x) * Math.min(1, dt * 6);
    // full body
    const mode = a.riding ? 'ride' : (a.motion?.kind ?? a.moveMode);
    if (a.has('dance')) {
      an.stopUpper(0.1);
      an.play('dance', 0.15, 1.2);
      this.actT = 0;
    } else if (a.has('freeze')) {
      an.play(an.current, 0.1, 0);
      return;
    } else if (a.has('stun') || a.has('open')) an.play('zombieidle', 0.15, 1.6);
    else if (mode === 'roll') an.play('roll', 0.05, (this.asset.clips.get('roll')!.duration / a.motion!.dur) * 0.92, {});
    else if (mode === 'dash') an.play('slide', 0.06, 1);
    else if (mode === 'leap') {
      if (b.vel.y > 1) an.play('jumpstart', 0.05, 1.8, {});
      else an.play('fall', 0.2);
    } else if (mode === 'hover') an.play('swimidle', 0.2, 0.8);
    else if (mode === 'dive') an.play('swim', 0.25, 0.45);
    else if (gl) an.play('fall', 0.2, 0.8);
    else if (mode === 'swim') an.play(hs > 0.6 ? 'swim' : 'swimidle', 0.25, hs > 0.6 ? 0.8 + hs * 0.12 : 1);
    else if (a.moveMode === 'air' && !b.grounded) {
      this.airT += dt;
      if (b.vel.y > 1.5) {
        if (this.wasMode !== 'air') an.play('jumpstart', 0.06, 1.9, { restart: true, from: 0.32 });
      } else if (this.airT > 0.12) an.play('fall', 0.22);
    } else if (this.actT > 0) {
      if (hs > 1.2) this.actT = 0;
    } else if (a.emote) {
      if (hs > 0.8 && a.kind === 'player') a.emote = null;
      else {
        an.play(a.emote, 0.2);
        if (this.emote !== a.emote) an.stopUpper(0.15);
      }
    } else if (hs < 0.35) {
      if (this.landT > 0 && this.wasMode === 'air') an.play('land', 0.08, 1.7, {});
      else if (this.landT <= 0 || an.done('base')) an.play(a.talk ?? (i.crouch ? 'crouch' : a.riding ? 'ride' : 'idle'), 0.22);
    } else {
      const dir = back ? -1 : 1;
      if (i.crouch) an.play('crouchwalk', 0.2, (hs / 1.4) * dir);
      else if (hs < 2.6) an.play(a.kind === 'npc' ? 'formal' : 'walk', 0.2, (hs / WALK) * 0.72 * dir);
      else if (hs < 6.5 || aimed) an.play('jog', 0.16, Math.max(0.6, hs / JOG) * dir);
      else an.play('sprint', 0.18, (hs / SPRINT) * 1.02);
    }
    if (a.moveMode !== 'air') this.airT = 0;
    if (this.wasMode === 'air' && b.grounded) this.landT = 0.35;
    this.wasMode = a.moveMode;
    this.emote = a.emote;
    // arms
    if (!armed) {
      if (H && (an.currentUpper === H.aim || an.currentUpper === 'gunidle')) an.stopUpper(0.15);
      if (a.tool === 'pickaxe' && a.swing > 0 && an.currentUpper !== 'chop') an.playUpper('swinga', 0.06, 1.15, { restart: true });
      return;
    }
    if (a.reloadT > 0) {
      if (!this.reloading) {
        this.reloading = true;
        an.playUpper(H.reload, 0.12, (an.duration(H.reload) / Math.max(0.3, a.reloadT)) * 0.95, { restart: true });
      }
      return;
    }
    this.reloading = false;
    const u = an.currentUpper;
    const oneShot = u && u !== H.aim && u !== 'gunidle' && !an.done('upper');
    if (oneShot) return;
    if (aimed && !a.motion) an.playUpper(H.aim, 0.12, 1, { hold: true });
    else if (H.kind === 'gun' && !a.motion && a.moveMode === 'ground' && hs < 6.6) an.playUpper('gunidle', 0.25, 1, { hold: true });
    else if (u) an.stopUpper(0.22);
  }
  dispose() {
    this.root.removeFromParent();
    this.mat.dispose();
    this.wmat.dispose();
    (this.body.customDepthMaterial as THREE.Material).dispose();
    this.body.skeleton.dispose();
  }
}
const gv = new THREE.Vector3(),
  gw = new THREE.Vector3();
/** Muzzle guess from the capsule alone, for characters that are not being drawn. */
export function chestMuzzle(a: Actor, out: THREE.Vector3) {
  const s = Math.sin(a.yaw),
    c = Math.cos(a.yaw);
  return out.set(
    a.pos.x + s * 0.55 * a.scale - c * 0.22 * a.scale,
    a.pos.y + 1.32 * a.scale,
    a.pos.z + c * 0.55 * a.scale + s * 0.22 * a.scale,
  );
}
