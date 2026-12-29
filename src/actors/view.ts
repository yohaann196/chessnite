import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { BLOW, type Actor } from './actor';
import { Animator } from './animator';
import { BodyMaterial, bodyDepthMaterial, spottedMaterial } from './bodyMaterial';
import { arrowAt, BowString } from './bowstring';
import { inFist } from './carry';
import type { GearAsset, GearLibrary } from './gear';
import { type Hold, holdOf } from './holds';
import type { PeopleLibrary, PersonAsset } from './people';
import type { BoneName } from './rig';
import { shadeOnly } from '../world/sunshadow';

export interface ActorAssets {
  people: PeopleLibrary;
  gear: GearLibrary;
}
const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const WALK = 1.3,
  JOG = 4.6,
  SPRINT = 7.2;
const ONE = new THREE.Vector3(1, 1, 1),
  UP = new THREE.Vector3(0, 1, 0),
  qs = new THREE.Quaternion(),
  gv = new THREE.Vector3(),
  gw = new THREE.Vector3(),
  gm = new THREE.Matrix4(),
  gq = new THREE.Quaternion();

/** A weapon that somebody owns: in their hands, or slung across the back. */
class Held {
  readonly mesh: THREE.Mesh;
  private shade: THREE.Mesh;
  readonly hold: Hold;
  private string: BowString | null = null;
  readonly arrow: THREE.Mesh | null = null;
  constructor(
    readonly id: string,
    readonly gear: GearAsset,
    lib: GearLibrary,
    body: BodyMaterial,
  ) {
    const mat = new BodyMaterial(gear.tex, 'gear').follow(body);
    this.mesh = new THREE.Mesh(gear.lods[0], mat);
    this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;
    this.shade = shadeOnly(new THREE.Mesh(gear.lods[2], mat));
    this.mesh.add(this.shade);
    this.hold = holdOf(id);
    if (this.hold.style === 'bow') {
      this.string = new BowString(gear, mat);
      const a = lib.get(ARROWS[id] ?? 'arrow');
      this.arrow = new THREE.Mesh(a.lods[0], new BodyMaterial(a.tex, 'gear').follow(body));
      this.arrow.frustumCulled = false;
      this.mesh.add(this.string, this.arrow);
    }
  }
  lod(l: number) {
    this.mesh.geometry = this.gear.lods[l];
    this.shade.geometry = this.gear.lods[l ? 2 : 1];
    this.shade.visible = l < 2;
    if (this.string) this.string.visible = l < 2;
  }
  pull(z: number, nocked: boolean) {
    if (!this.string || !this.arrow) return;
    this.string.pull(nocked ? z : -0.137);
    arrowAt(z, this.arrow.position);
    this.arrow.visible = nocked;
  }
  see(through: boolean) {
    for (const o of [this.mesh, ...this.mesh.children] as THREE.Mesh[]) {
      const m = o.material as BodyMaterial;
      if (m.transparent !== through) {
        m.transparent = through;
        m.needsUpdate = true;
      }
    }
  }
  dispose() {
    this.mesh.removeFromParent();
    (this.mesh.material as THREE.Material).dispose();
    this.string?.geometry.dispose();
    (this.arrow?.material as THREE.Material | undefined)?.dispose();
  }
}
const ARROWS: Record<string, string> = { bow_2: 'arrow_2', bow_3: 'arrow_3' };
/** What keeps light from the floor: bones, and how thick somebody is there with everything that is worn. See src/fx/contact.ts. */
export const BULK: [BoneName, number][] = [
  ['foot_l', 0.085],
  ['ball_l', 0.08],
  ['foot_r', 0.085],
  ['ball_r', 0.08],
  ['calf_l', 0.1],
  ['calf_r', 0.1],
  ['pelvis', 0.24],
  ['spine_03', 0.27],
  ['Head', 0.13],
  ['thigh_l', 0.12],
  ['thigh_r', 0.12],
  ['upperarm_l', 0.085],
  ['upperarm_r', 0.085],
  ['lowerarm_l', 0.065],
  ['lowerarm_r', 0.065],
  ['hand_l', 0.055],
  ['hand_r', 0.055],
];
/** Models that must be there before somebody with these weapons can be shown. */
export const gearFor = (id: string) => (holdOf(id).style === 'bow' ? [id, ARROWS[id] ?? 'arrow'] : [id]);

/** The visible body of an actor: model, weapons, choice of movement, and what happens to it. */
export class ActorView {
  readonly root = new THREE.Group();
  readonly model: THREE.Object3D;
  private body: THREE.SkinnedMesh;
  private shape: THREE.SkinnedMesh | null = null;
  /** a simpler body that throws the shadow */ private shade: THREE.SkinnedMesh;
  readonly mat: BodyMaterial;
  readonly anim: Animator;
  private head: THREE.Object3D;
  private parts: THREE.Object3D[];
  /** metres from the feet to just above the head, crouched or lying too: where a name goes */ top = 1.95;
  private held: Held[] = [];
  private tools = new Map<string, THREE.Mesh>();
  private asset: PersonAsset;
  private lod = -1;
  private acc = 0;
  yaw = 0;
  private stepY = 0;
  private lastY = 0;
  private landT = 0;
  private airT = 0;
  private wasMode = 'ground';
  private emote: string | null = null;
  private dead = false;
  private fall: { t: number; p0: THREE.Vector3; q0: THREE.Quaternion; p1: THREE.Vector3; q1: THREE.Quaternion } | null = null;
  private fresh = 0;
  private swayX = 0;
  private swayZ = 0;
  private actT = 0;
  private leftT = 0;
  private lastShots = 0;
  private drawnGun = '';
  /** right hand, left hand */
  private fingers: { bone: THREE.Object3D; open: THREE.Quaternion; shut: THREE.Quaternion }[][] = [[], []];
  private closed = [1, 1];
  /** menus: always in full detail */ preview = false;
  /** which of seven directions show the sky, one bit each, and which is looked at next */ sky = 127;
  probe = -1;
  /** how much a scope brings things closer */ static zoom = 1;
  /** quality: 1 is far, smaller is nearer */ static reach = 1;
  constructor(
    readonly a: Actor,
    private lib: ActorAssets,
  ) {
    const as = (this.asset = lib.people.get(a.look));
    this.model = clone(as.template);
    this.body = this.model.getObjectByName('body') as THREE.SkinnedMesh;
    // once a picture is enough, see send()
    const bones = this.body.skeleton,
      update = bones.update.bind(bones);
    bones.update = () => {
      if (!this.sent) update();
    };
    this.mat = new BodyMaterial(as.tex);
    this.body.material = this.mat;
    this.body.receiveShadow = true;
    this.body.frustumCulled = false;
    // Without one, three.js poses every single point to work it out, in the middle of a picture. Arms and legs reach
    // farther than in the pose it was made in.
    this.body.boundingSphere = as.lods[2].boundingSphere!.clone();
    this.body.boundingSphere.radius *= 1.5;
    this.shade = shadeOnly(this.twin(as.lods[2], this.mat));
    this.shade.customDepthMaterial = bodyDepthMaterial(this.mat);
    for (const [n, shut] of as.fingers.grip) {
      const bone = this.model.getObjectByName(n),
        open = as.fingers.relaxed.get(n);
      bone?.quaternion.copy(shut);
      if (bone && open) this.fingers[n.endsWith('_l') ? 1 : 0].push({ bone, open, shut });
    }
    this.anim = new Animator(as, this.model);
    this.head = this.model.getObjectByName('Head')!;
    this.parts = BULK.map(([n]) => this.model.getObjectByName(n)!);
    this.root.add(this.model);
    this.root.scale.setScalar(a.scale);
    this.yaw = a.yaw;
    this.root.rotation.y = a.yaw;
    this.lastY = a.pos.y;
    this.setLod(0);
    this.anim.play(a.unarmed ? (a.talk ?? 'foldarms') : 'gunidle', 0);
    this.lastShots = a.shots;
  }
  private setLod(l: number) {
    if (l === this.lod) return;
    this.lod = l;
    this.body.geometry = this.asset.lods[l];
    this.shade.geometry = this.asset.lods[l ? 2 : 1];
    if (this.shape) this.shape.geometry = this.body.geometry;
    for (const h of this.held) h.lod(l);
  }
  /** Weapons that are carried now; made when they are first seen. */
  private arm() {
    const a = this.a;
    for (let i = this.held.length - 1; i >= 0; i--)
      if (!a.slots.some((s) => s.w.id === this.held[i].id)) this.held.splice(i, 1)[0].dispose();
    for (const s of a.slots) {
      if (this.held.some((h) => h.id === s.w.id) || !gearFor(s.w.id).every((g) => this.lib.gear.has(g))) continue;
      const h = new Held(s.w.id, this.lib.gear.get(s.w.id), this.lib.gear, this.mat);
      h.lod(this.lod);
      this.model.add(h.mesh);
      this.held.push(h);
    }
  }
  get inHand(): Held | undefined {
    return this.held.find((h) => h.id === this.a.gun.w.id);
  }
  /** Slung across the back, barrel down to the left. */
  private sling(h: Held, n: number) {
    const b = h.gear.box,
      l = (b.min.z + b.max.z) / 2,
      z = this.asset.back + 0.026 - n * 0.05,
      long = b.max.z - b.min.z > 0.7;
    SLING_Z.set(0.42, -0.905, 0.05).normalize();
    SLING_X.set(0, 0.055, -1).normalize();
    SLING_Y.crossVectors(SLING_Z, SLING_X).normalize();
    SLING_X.crossVectors(SLING_Y, SLING_Z);
    gm.makeBasis(SLING_X, SLING_Y, SLING_Z);
    gv.set(0, long ? 1.2 : 1.24, z)
      .addScaledVector(SLING_Z, -l)
      .addScaledVector(SLING_Y, -0.03);
    gm.setPosition(gv);
    const r = this.asset.rest.get('spine_03')!;
    gn.compose(r.p, r.q, ONE).invert().multiply(gm);
    const s = this.model.getObjectByName('spine_03')!;
    h.mesh.matrix.multiplyMatrices(gm.copy(this.inv).multiply(s.matrixWorld), gn);
  }
  private inv = new THREE.Matrix4();
  private tool(id: string, lean: number): THREE.Mesh | null {
    let m = this.tools.get(id);
    if (!m) {
      if (!this.lib.gear.has(id)) {
        void this.lib.gear.load(id);
        return null;
      }
      const g = this.lib.gear.get(id);
      m = new THREE.Mesh(g.lods[0], new BodyMaterial(g.tex, 'gear').follow(this.mat));
      m.castShadow = true;
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      if (id === 'parachute') this.model.add(m);
      else {
        m.matrix.copy(inFist(this.asset.rest, lean));
        this.model.getObjectByName('hand_r')!.add(m);
      }
      this.tools.set(id, m);
    }
    return m;
  }
  /** World position the shot leaves from. */
  muzzle(out: THREE.Vector3) {
    const h = this.inHand;
    if (h && this.fresh > 0 && this.lod < 2 && this.anim.carry.aimed > 0.5) {
      out.copy(h.gear.muzzle);
      if (h.arrow) arrowAt(this.anim.carry.nock, out).setZ(out.z + 0.4);
      return out.applyMatrix4(h.mesh.matrix).applyMatrix4(this.model.matrixWorld);
    }
    return chestMuzzle(this.a, out);
  }
  /** Where empty cases come out, and which way. */
  port(at: THREE.Vector3, dir: THREE.Vector3) {
    const h = this.inHand;
    if (!h?.hold.port || this.fresh <= 0 || this.lod > 0) return false;
    at.set(...h.hold.port)
      .applyMatrix4(h.mesh.matrix)
      .applyMatrix4(this.model.matrixWorld);
    dir.set(-1, 0.55, -0.15).transformDirection(h.mesh.matrix).transformDirection(this.model.matrixWorld);
    return true;
  }
  /** Hands the pose to the graphics card before a picture is begun, instead of when it is drawn. */
  send(gl: THREE.WebGLRenderer) {
    if (!this.seen) return;
    const { skeleton: s } = this.body;
    this.sent = false;
    s.update();
    this.sent = true;
    if (!s.boneTexture) s.computeBoneTexture();
    gl.initTexture(s.boneTexture!);
  }
  private sent = false;
  /** On the screen right now. */
  get seen() {
    return this.root.visible;
  }
  /** Where the parts of BULK are, each as x, y, z and radius. Says how solid they are: ghosts keep little light away. */
  bulk(out: Float32Array, at: number) {
    this.parts.forEach((p, i) => {
      const e = p.matrixWorld.elements;
      for (let k = 0; k < 3; k++) out[at++] = e[12 + k];
      out[at++] = BULK[i][1] * this.a.scale;
    });
    const { uGhost, uFade } = this.mat.u;
    return (1 - uGhost.value) * (1 - uFade.value);
  }
  /** A shot: the weapon jumps. */
  shoot(power: number) {
    this.anim.carry.kick(power);
  }
  gesture(clip: string, speed = 1, fade = 0.08) {
    this.anim.playUpper(clip, fade, speed, { restart: true });
  }
  /** Something done with the left hand while the right keeps the weapon. */
  left(clip: string, speed = 1) {
    this.anim.playUpper(clip, 0.06, speed, { restart: true });
    this.leftT = this.anim.duration(clip) / speed;
  }
  /** Full-body one-shot that overrides movement clips until it ends. */
  act(clip: string, speed = 1, fade = 0.1, from = 0) {
    this.anim.play(clip, fade, speed, { restart: true, from });
    this.actT = (this.anim.duration(clip) - from) / speed;
  }
  update(dt: number, cam: THREE.Vector3, visible: boolean) {
    const a = this.a,
      b = a.body,
      an = this.anim;
    const d = cam.distanceTo(a.pos) / (ActorView.zoom * ActorView.reach * a.scale);
    this.root.visible = visible && !a.hidden;
    this.fresh -= dt;
    if (!this.root.visible) {
      this.lastY = b.pos.y;
      return;
    }
    this.arm();
    this.setLod(this.preview ? 0 : d < 16 ? 0 : d < 46 ? 1 : 2);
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
    if (this.acc >= every) {
      this.pose(this.acc);
      an.update(this.acc);
      this.grasp();
      this.top += (this.head.getWorldPosition(gv).y - this.root.position.y + 0.27 * a.scale - this.top) * Math.min(1, this.acc * 6);
      this.acc = 0;
      this.fresh = 0.2;
      this.place(dt);
    }
    if (this.fall) this.drop(dt);
    // what is going on with them
    const st = u.uStatus.value;
    if (a.has('cold')) st.set(0.62, 0.7, 0.78, Math.min(0.1, st.w + dt * 0.3));
    else if (a.has('burn')) st.set(0.05, 0.04, 0.035, Math.min(0.4, st.w + dt * 0.4));
    else st.w *= Math.exp(-dt * 1.2);
    const ghost = a.has('ghost') ? (a.kind === 'player' || a.kind === 'ally' ? 0.55 : 0.93) : 0;
    u.uGhost.value += (ghost - u.uGhost.value) * Math.min(1, dt * 7);
    if (u.uGhost.value < 0.01) u.uGhost.value = 0;
    const tr = u.uGhost.value > 0.01;
    if (this.mat.transparent !== tr) {
      this.mat.transparent = tr;
      this.mat.needsUpdate = true;
      for (const h of this.held) h.see(tr);
    }
    this.shade.visible = this.lod < 2 && u.uGhost.value < 0.5;
    u.uFade.value = a.alive ? 0 : clamp((a.deadT - (a.data.keep ? 1e9 : FADE_AFTER)) / 1.2, 0, 1);
    // seen through walls
    const seen = a.alive && a.has('mark') && !this.preview;
    if (seen) this.outline();
    if (this.shape) this.shape.visible = seen;
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw),
      lx = b.vel.x * c - b.vel.z * s,
      lz = b.vel.x * s + b.vel.z * c,
      k = 1 - Math.exp(-dt * 6);
    this.swayX += (-lx * 0.035 - this.swayX) * k;
    this.swayZ += (-lz * 0.06 - this.swayZ) * k;
    u.uCape.value.set(this.swayX, clamp(-b.vel.y * 0.035, -0.2, 0.55), Math.max(-0.75, this.swayZ));
  }
  /** Fingers close round what a hand holds, and rest when there is nothing to hold. */
  private grasp() {
    const { a, anim, closed } = this,
      hold = anim.carry.grasp,
      busy = a.moveMode === 'glide' || a.tool === 'spade' || !!a.emote;
    for (const s of [0, 1]) {
      const w = busy ? 1 : hold[s] < 0.02 ? 0 : hold[s] > 0.98 ? 1 : hold[s];
      if (w === closed[s] || (w > 0 && w < 1 && Math.abs(w - closed[s]) < 0.03)) continue;
      closed[s] = w;
      for (const f of this.fingers[s]) f.bone.quaternion.slerpQuaternions(f.open, f.shut, w);
    }
  }
  /** What shows through the walls of somebody who has been spotted. */
  outline() {
    if (this.shape) return;
    const s = (this.shape = this.twin(this.body.geometry, spottedMaterial));
    s.frustumCulled = s.visible = false;
    s.renderOrder = 5;
  }
  /** This body as it looks when hardly to be seen, whose shaders have to be there before that happens. */
  ghost() {
    const m = new BodyMaterial({ color: this.mat.map!, surface: this.mat.normalMap! });
    m.transparent = true;
    return this.twin(this.body.geometry, m);
  }
  /** Another body on the same bones. */
  private twin(shape: THREE.BufferGeometry, m: THREE.Material) {
    const { body } = this,
      s = new THREE.SkinnedMesh(shape, m);
    s.bind(body.skeleton, body.bindMatrix);
    s.boundingSphere = body.boundingSphere;
    s.position.copy(body.position);
    s.quaternion.copy(body.quaternion);
    s.scale.copy(body.scale);
    body.parent!.add(s);
    return s;
  }
  /** Weapons and tools go where the body has put them. */
  private place(dt: number) {
    const a = this.a,
      c = this.anim.carry;
    this.root.updateMatrixWorld(true);
    this.inv.copy(this.model.matrixWorld).invert();
    const cur = this.inHand;
    let n = 0;
    for (const h of this.held) {
      if (this.fall && h === cur) continue;
      const hand = h === cur && c.hold && c.stance !== 'none';
      if (hand) {
        h.mesh.matrix.compose(c.pos, c.rot, ONE);
        h.pull(c.nock, c.nocked);
      } else {
        this.sling(h, n++);
        h.pull(-0.137, false);
      }
      h.mesh.visible = !a.unarmed && !(a.seat && !hand);
      h.mesh.matrixWorldNeedsUpdate = true;
    }
    const chute = a.moveMode === 'glide' ? this.tool('parachute', 0) : this.tools.get('parachute');
    if (chute) {
      const on = a.moveMode === 'glide';
      this.open += ((on ? 1 : 0) - this.open) * (1 - Math.exp(-dt * (on ? 3.5 : 9)));
      chute.visible = this.open > 0.03;
      if (chute.visible) {
        this.model.getObjectByName('spine_03')!.getWorldPosition(gv).applyMatrix4(this.inv);
        const w = 0.25 + this.open * 1.15;
        gq.setFromAxisAngle(SLING_X.set(1, 0, 0), -this.model.rotation.x * 0.6 - 0.05);
        chute.matrix.compose(gv.setY(gv.y + 0.25), gq, gw.set(w, 0.7 + this.open * 0.75, w));
        chute.matrixWorldNeedsUpdate = true;
      }
    }
  }
  private open = 0;
  /** The weapon of somebody who falls lands beside them. */
  private drop(dt: number) {
    const f = this.fall!,
      h = this.inHand;
    if (!h) return;
    f.t = Math.min(1, f.t + dt / 0.42);
    gv.lerpVectors(f.p0, f.p1, f.t);
    gv.y = f.p0.y + (f.p1.y - f.p0.y) * f.t * f.t;
    gq.slerpQuaternions(f.q0, f.q1, Math.min(1, f.t * 1.3));
    h.mesh.matrix.compose(gv, gq, ONE);
    h.mesh.matrixWorldNeedsUpdate = true;
  }
  private pose(dt: number) {
    const a = this.a,
      b = a.body,
      an = this.anim,
      c = an.carry,
      gun = a.gun,
      H = holdOf(gun.w.id);
    const hs = Math.hypot(b.vel.x, b.vel.z),
      i = a.intent;
    this.actT -= dt;
    this.landT -= dt;
    this.leftT -= dt;
    if (!a.alive) {
      if (!this.dead) {
        this.dead = true;
        an.stopUpper(0.1);
        an.play('death', 0.12, 1.35, { restart: true });
        an.aimWeight = an.legYaw = an.lean = an.leanSide = 0;
        c.stance = 'none';
        if (this.inHand && !a.unarmed) {
          const h = this.inHand;
          h.mesh.matrix.decompose(gv, gq, gw);
          const flat = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(0, 0.7 + Math.random(), (Math.PI / 2) * (Math.random() < 0.5 ? 1 : -1), 'YXZ'),
          );
          this.fall = { t: 0, p0: gv.clone(), q0: gq.clone(), p1: new THREE.Vector3(gv.x + 0.25, 0.04, gv.z + 0.35), q1: flat };
        }
      }
      return;
    }
    if (this.dead) {
      this.dead = false;
      this.fall = null;
      an.play('gunidle', 0);
    }
    const gl = a.moveMode === 'glide',
      free = a.moveMode === 'dive' || gl || b.swim,
      armed = a.tool === 'weapon' && !free && !a.emote && !a.unarmed && !a.seat && !a.stow && !a.has('open') && !!this.inHand,
      stunned = a.has('stun');
    c.hold = H;
    if (this.drawnGun !== gun.w.id) {
      // the other weapon comes up from below
      if (this.drawnGun) c.kick(1.5);
      this.drawnGun = gun.w.id;
    }
    const spade = a.tool === 'spade' && a.moveMode === 'ground' && !a.emote ? this.tool('spade', 0.35) : this.tools.get('spade');
    if (spade) spade.visible = a.tool === 'spade' && a.moveMode === 'ground' && !a.emote;
    an.armsUp = gl ? 1 : 0;
    // facing: the upper body follows the aim, the legs follow the feet
    const sprint = i.sprint && hs > 5.6 && !i.ads && a.lastFire > 0.4,
      aimed =
        armed &&
        !sprint &&
        !stunned &&
        (i.ads || a.alert || i.fire || a.lastFire < (a.kind === 'player' ? 2.2 : 1.4) || a.drawT > 0 || a.reloadT > 0);
    let target = a.yaw;
    const move = Math.atan2(b.vel.x, b.vel.z);
    const loose = !aimed && hs > 0.6 && a.moveMode === 'ground' && !a.motion;
    if (a.motion && a.motion.kind !== 'lift') target = Math.atan2(a.motion.vel.x, a.motion.vel.z);
    else if (loose || (a.moveMode === 'swim' && hs > 0.4) || gl || (a.moveMode === 'dive' && hs > 1)) target = move;
    else if (hs < 0.4 && !aimed && a.kind === 'player')
      target = Math.abs(wrap(a.yaw - this.yaw)) > 1.05 ? a.yaw - Math.sign(wrap(a.yaw - this.yaw)) * 0.9 : this.yaw;
    this.yaw += wrap(target - this.yaw) * (1 - Math.exp(-dt * (a.motion ? 30 : 13)));
    this.root.rotation.set(0, this.yaw, 0);
    if (a.seat) {
      this.yaw = a.yaw;
      a.seat.on.getWorldQuaternion(this.root.quaternion).multiply(qs.setFromAxisAngle(UP, a.seat.yaw));
    }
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
    an.legYaw = clamp(leg, -1.35, 1.35);
    an.aimYaw = clamp(wrap(a.yaw - this.yaw), -0.9, 0.9);
    an.aimPitch = -a.pitch;
    an.aimWeight = aimed ? 1 : 0;
    an.lean = b.grounded && hs > 5.6 && !aimed ? 0.1 : 0;
    an.leanSide = a.kind === 'player' || hs > 3 ? clamp(-wrap(target - this.yaw) * 0.5, -0.16, 0.16) : 0;
    if (!aimed && hs < 0.5) {
      an.headYaw = clamp(wrap(a.yaw - this.yaw), -0.9, 0.9);
      an.headPitch = -a.pitch * 0.5;
    } else {
      an.headYaw *= 0.8;
      an.headPitch *= 0.8;
    }
    const tilt = this.model.rotation;
    const tiltX = a.moveMode === 'dive' ? 0.22 : gl ? 0.2 : 0;
    tilt.x += (tiltX - tilt.x) * Math.min(1, dt * 6);
    // the weapon
    c.stance =
      !armed || (this.actT > 0 && an.current !== 'land')
        ? 'none'
        : a.motion?.kind === 'roll'
          ? 'run'
          : aimed
            ? 'aim'
            : sprint || a.motion
              ? 'run'
              : hs > 2.4
                ? 'walk'
                : 'ready';
    c.sighting = i.ads || a.kind !== 'player' ? 1 : 0;
    c.speed = b.grounded ? hs : 0;
    c.reload = a.reloadT > 0 ? 1 - a.reloadT / a.reloadDur : -1;
    c.draw = a.drawT;
    c.blow = a.meleeT > 0 ? 1 - a.meleeT / BLOW : -1;
    c.cycle = H.style === 'bow' ? Math.min(0.62, 1 / gun.w.rate) : Math.min(1.1, 1 / gun.w.rate) * 0.95;
    c.wantL = this.leftT > 0 || stunned || (H.style === 'pistol' && c.stance === 'run') ? 0 : 1;
    c.wantR = H.style === 'bow' && (c.stance === 'run' || c.stance === 'walk') ? 0 : 1;
    if (a.shots !== this.lastShots) this.lastShots = a.shots;
    // full body
    const mode = a.seat ? 'ride' : (a.motion?.kind ?? a.moveMode);
    if (stunned || a.has('open')) an.play('dazed', 0.15, 1.4);
    else if (mode === 'roll') an.play('roll', 0.05, (an.duration('roll') / a.motion!.dur) * 0.92, {});
    else if (mode === 'slide') an.play('slide', 0.1, 1);
    else if (mode === 'dash') an.play('sprint', 0.06, 1.9);
    else if (mode === 'leap' || mode === 'lift' || mode === 'pull') {
      if (b.vel.y > 1) an.play('jumpstart', 0.05, 1.8, {});
      else an.play('fall', 0.2);
    } else if (mode === 'dive') an.play('swim', 0.25, 0.3);
    else if (gl) an.play('fall', 0.2, 0.6);
    else if (mode === 'swim') an.play(hs > 0.6 ? 'swim' : 'swimidle', 0.25, hs > 0.6 ? 0.8 + hs * 0.12 : 1);
    else if (a.moveMode === 'air' && !b.grounded) {
      this.airT += dt;
      if (b.vel.y > 1.5) {
        if (this.wasMode !== 'air') an.play('jumpstart', 0.06, 1.9, { restart: true, from: 0.32 });
      } else if (this.airT > 0.12) an.play('fall', 0.22);
    } else if (this.actT > 0) {
      if (hs > 1.2) this.actT = 0;
    } else if (a.seat) an.play(a.talk === 'sittalk' ? 'sittalk' : 'sit', 0.2);
    else if (a.emote) {
      if (hs > 0.8 && a.kind === 'player') a.emote = null;
      else {
        an.play(a.emote, 0.2);
        if (this.emote !== a.emote) an.stopUpper(0.15);
      }
    } else if (hs < 0.35) {
      if (this.landT > 0 && this.wasMode === 'air') an.play('land', 0.08, 1.7, {});
      else if (this.landT <= 0 || an.done('base')) an.play(a.talk ?? (i.crouch ? 'crouch' : a.unarmed ? 'foldarms' : 'gunidle'), 0.22);
    } else {
      const dir = back ? -1 : 1;
      if (i.crouch) an.play('crouchwalk', 0.2, (hs / 1.4) * dir);
      else if (hs < 2.4) an.play(a.unarmed ? 'formal' : 'walk', 0.2, (hs / WALK) * 0.72 * dir);
      else if (hs < 5.7 || aimed) an.play('jog', 0.16, Math.max(0.6, hs / JOG) * dir);
      else an.play('sprint', 0.18, (hs / SPRINT) * 1.02);
    }
    if (a.moveMode !== 'air') this.airT = 0;
    if (this.wasMode === 'air' && b.grounded) this.landT = 0.35;
    this.wasMode = a.moveMode;
    this.emote = a.emote;
    // the clip of a soldier with a rifle keeps chest and shoulders right underneath the solved arms
    const up = an.currentUpper;
    if (up && up !== 'aim' && up !== 'gunidle' && !an.done('upper')) return;
    if (!armed) {
      if (up) an.stopUpper(0.15);
      return;
    }
    if (aimed && !a.motion) an.playUpper('aim', 0.12, 1, { hold: true });
    // an arm that carries nothing swings with the stride
    else if (!a.motion && a.moveMode === 'ground' && hs < 5.7 && c.wantR) an.playUpper('gunidle', 0.25, 1, { hold: true });
    else if (up) an.stopUpper(0.22);
  }
  dispose() {
    this.root.removeFromParent();
    this.mat.dispose();
    for (const h of this.held) h.dispose();
    for (const m of this.tools.values()) (m.material as THREE.Material).dispose();
    (this.shade.customDepthMaterial as THREE.Material).dispose();
    this.body.skeleton.dispose();
  }
}
/** seconds a body stays */
export const FADE_AFTER = 7;
const SLING_X = new THREE.Vector3(),
  SLING_Y = new THREE.Vector3(),
  SLING_Z = new THREE.Vector3(),
  gn = new THREE.Matrix4();
/** Where shots start when nothing is drawn: in front of the right shoulder. */
export function chestMuzzle(a: Actor, out: THREE.Vector3) {
  const s = Math.sin(a.yaw),
    c = Math.cos(a.yaw),
    h = a.tall;
  return out.set(a.pos.x + s * 0.7 - c * 0.12, a.pos.y + h * 0.8, a.pos.z + c * 0.7 + s * 0.12);
}
