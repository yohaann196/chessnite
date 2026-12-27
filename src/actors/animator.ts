import * as THREE from 'three';
import { Carry } from './carry';
import type { PersonAsset } from './people';
import { BI, BONES, type Clip } from './rig';

const NB = BONES.length;
/** How much of the upper-body layer each bone takes. */
const UPPER = BONES.map((b) =>
  /clavicle|arm|hand/.test(b)
    ? 1
    : b === 'spine_03'
      ? 0.9
      : b === 'spine_02'
        ? 0.7
        : b === 'spine_01'
          ? 0.35
          : b === 'neck_01'
            ? 0.75
            : b === 'Head'
              ? 0.7
              : 0,
);

interface Track {
  clip: Clip;
  time: number;
  speed: number;
  weight: number;
  target: number;
  rate: number;
  hold: boolean;
}

const _a = new THREE.Quaternion(),
  _b = new THREE.Quaternion(),
  _q = new THREE.Quaternion(),
  _p = new THREE.Vector3(),
  _v = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0),
  Y = new THREE.Vector3(0, 1, 0),
  Z = new THREE.Vector3(0, 0, 1);

/**
 * Small layered animation player: a blended full-body layer, a masked upper-body layer and a few procedural
 * joints (aim, strafe twist, lean). Sampling is array lookups, so 30+ characters cost well under a millisecond.
 */
export class Animator {
  private base: Track[] = [];
  private upper: Track[] = [];
  private acc = new Float32Array(NB * 4);
  private up = new Float32Array(NB * 4);
  private bones: THREE.Object3D[];
  /** procedural inputs */
  aimPitch = 0;
  aimYaw = 0;
  aimWeight = 0;
  legYaw = 0;
  lean = 0;
  leanSide = 0;
  headYaw = 0;
  headPitch = 0;
  /** 0-1: both hands reach up to a bar overhead */ armsUp = 0;
  private curUp = 0;
  private curLeg = 0;
  private curLean = 0;
  private curSide = 0;
  private curAim = 0;
  private restRootInv = new THREE.Quaternion();
  /** the weapon and the arms that hold it */
  readonly carry: Carry;

  constructor(
    readonly asset: PersonAsset,
    root: THREE.Object3D,
  ) {
    this.bones = BONES.map((b) => root.getObjectByName(b)!);
    root.updateMatrixWorld(true);
    // axes used by the procedural joints are expressed in character space
    const pr = this.bones[0].parent!.getWorldQuaternion(new THREE.Quaternion());
    const rr = root.getWorldQuaternion(new THREE.Quaternion());
    this.restRootInv.copy(rr.invert().multiply(pr)).invert();
    this.carry = new Carry(this.bones, asset.rest);
    this.play('idle', 0);
  }

  has(name: string) {
    return this.asset.clips.has(name);
  }
  duration(name: string) {
    return this.asset.clips.get(name)?.duration ?? 0;
  }

  /** Cross-fade the full body to a clip. Calling it with the current clip only updates the speed. */
  play(name: string, fade = 0.18, speed = 1, opts: { restart?: boolean; from?: number; hold?: boolean } = {}) {
    this.to(this.base, name, fade, speed, opts);
  }
  /** Play on the arms and chest while the legs keep running. */
  playUpper(name: string, fade = 0.1, speed = 1, opts: { restart?: boolean; from?: number; hold?: boolean } = {}) {
    this.to(this.upper, name, fade, speed, opts);
  }
  stopUpper(fade = 0.2) {
    for (const t of this.upper) {
      t.target = 0;
      t.rate = 1 / Math.max(fade, 0.001);
    }
  }
  get current() {
    return this.base[this.base.length - 1]?.clip.name ?? '';
  }
  get currentUpper() {
    const t = this.upper[this.upper.length - 1];
    return t && t.target > 0 ? t.clip.name : '';
  }
  get upperTime() {
    return this.upper[this.upper.length - 1]?.time ?? 0;
  }
  get baseTime() {
    return this.base[this.base.length - 1]?.time ?? 0;
  }

  private to(layer: Track[], name: string, fade: number, speed: number, o: { restart?: boolean; from?: number; hold?: boolean }) {
    const clip = this.asset.clips.get(name);
    if (!clip) return;
    const last = layer[layer.length - 1];
    if (last && last.clip === clip && last.target > 0 && !o.restart) {
      last.speed = speed;
      return;
    }
    const rate = 1 / Math.max(fade, 0.001);
    for (const t of layer) {
      t.target = 0;
      t.rate = rate;
    }
    // keep the stride in phase when switching between gaits
    let time = o.from ?? 0;
    if (clip.loop && last?.clip.loop && o.from === undefined && GAIT.has(name) && GAIT.has(last.clip.name))
      time = (last.time / last.clip.duration) * clip.duration;
    const re = !o.restart && layer.find((t) => t.clip === clip);
    if (re) {
      layer.splice(layer.indexOf(re), 1);
      re.target = 1;
      re.rate = rate;
      re.speed = speed;
      layer.push(re);
      return;
    }
    layer.push({
      clip,
      time,
      speed,
      weight: fade <= 0 || !layer.length ? (layer === this.upper && fade > 0 ? 0 : 1) : 0,
      target: 1,
      rate,
      hold: o.hold ?? false,
    });
    if (fade <= 0) layer.splice(0, layer.length - 1);
    if (layer.length > 4) layer.shift();
  }

  /** true once a one-shot clip on the given layer has finished */
  done(layer: 'base' | 'upper') {
    const l = layer === 'base' ? this.base : this.upper;
    const t = l[l.length - 1];
    return !t || (!t.clip.loop && t.time >= t.clip.duration);
  }

  update(dt: number) {
    this.advance(this.base, dt);
    this.advance(this.upper, dt);
    const k = 1 - Math.exp(-dt * 14);
    this.curLeg += (this.legYaw - this.curLeg) * k;
    this.curLean += (this.lean - this.curLean) * (1 - Math.exp(-dt * 8));
    this.curSide += (this.leanSide - this.curSide) * (1 - Math.exp(-dt * 8));
    this.curAim += (this.aimWeight - this.curAim) * k;
    this.curUp += (this.armsUp - this.curUp) * k;
    const acc = this.acc,
      up = this.up;
    acc.fill(0);
    up.fill(0);
    _p.set(0, 0, 0);
    let bw = 0;
    for (const t of this.base) bw += t.weight;
    if (bw <= 0) bw = 1;
    for (const t of this.base) if (t.weight > 0) sample(t, t.weight / bw, acc, _p);
    let uw = 0;
    for (const t of this.upper) uw += t.weight;
    const uNorm = uw > 1 ? 1 / uw : 1;
    for (const t of this.upper) if (t.weight > 0) sample(t, t.weight * uNorm, up, null);
    uw = Math.min(1, uw);
    for (let i = 0; i < NB; i++) {
      const o = i * 4;
      _a.set(acc[o], acc[o + 1], acc[o + 2], acc[o + 3]).normalize();
      const m = UPPER[i] * uw;
      if (m > 0.001) {
        _b.set(up[o], up[o + 1], up[o + 2], up[o + 3]).normalize();
        _a.slerp(_b, m);
      }
      this.bones[i].quaternion.copy(_a);
    }
    const pel = this.bones[0];
    pel.position.copy(_p);
    const c = this.carry;
    c.aimPitch = this.aimPitch;
    c.aimYaw = this.aimYaw;
    c.stride = this.phase;
    c.advance(dt);
    this.procedural();
    c.solve();
  }
  /** where the feet are in their stride, 0–1 */
  private get phase() {
    const t = this.base[this.base.length - 1];
    return t && GAIT.has(t.clip.name) ? t.time / t.clip.duration : 0;
  }

  /** swing a bone so that its child lies along a direction given in character space */
  private point(bone: number, child: number, dir: THREE.Vector3, w: number) {
    const b = this.bones[bone];
    _b.identity();
    let p = b.parent!;
    const top = this.bones[0].parent!;
    while (p !== top) {
      _b.premultiply(p.quaternion);
      p = p.parent!;
    }
    _b.premultiply(_q.copy(this.restRootInv).invert());
    _v.copy(this.bones[child].position).normalize().applyQuaternion(b.quaternion).applyQuaternion(_b);
    _q.setFromUnitVectors(_v, dir);
    if (w < 1) _q.slerp(_a.identity(), 1 - w);
    _a.copy(_b).invert().multiply(_q).multiply(_b);
    b.quaternion.premultiply(_a);
  }

  /** rotate a bone about an axis given in character space */
  private turn(bone: number, axis: THREE.Vector3, angle: number) {
    if (Math.abs(angle) < 1e-4) return;
    // parentWorld (relative to the character root) = product of ancestors
    const b = this.bones[bone];
    _b.identity();
    let p = b.parent!;
    const top = this.bones[0].parent!;
    while (p !== top) {
      _b.premultiply(p.quaternion);
      p = p.parent!;
    }
    _b.premultiply(_q.copy(this.restRootInv).invert());
    _q.setFromAxisAngle(axis, angle);
    _a.copy(_b).invert().multiply(_q).multiply(_b);
    b.quaternion.premultiply(_a);
  }

  private procedural() {
    const leg = this.curLeg;
    if (Math.abs(leg) > 0.001) {
      this.turn(BI.pelvis, Y, leg);
      this.turn(BI.spine_01, Y, -leg * 0.45);
      this.turn(BI.spine_02, Y, -leg * 0.35);
      this.turn(BI.spine_03, Y, -leg * 0.2);
    }
    if (Math.abs(this.curLean) > 0.001) {
      this.turn(BI.spine_01, X, this.curLean * 0.6);
      this.turn(BI.spine_02, X, this.curLean * 0.4);
    }
    if (Math.abs(this.curSide) > 0.001) {
      this.turn(BI.pelvis, Z, this.curSide * 0.5);
      this.turn(BI.spine_01, Z, this.curSide * 0.5);
    }
    const w = this.curAim,
      side = this.carry.turn;
    if (w > 0.001 || Math.abs(side) > 0.001) {
      const p = this.aimPitch * w,
        y = this.aimYaw * w + side;
      this.turn(BI.spine_01, X, p * 0.16);
      this.turn(BI.spine_02, X, p * 0.26);
      this.turn(BI.spine_03, X, p * 0.33);
      if (Math.abs(y) > 0.001) {
        this.turn(BI.spine_01, Y, y * 0.25);
        this.turn(BI.spine_02, Y, y * 0.35);
        this.turn(BI.spine_03, Y, y * 0.4);
      }
      // the head keeps looking ahead, bent a little to the stock
      const c = this.carry,
        s = c.aimed,
        gun = c.hold?.style === 'long' || c.hold?.style === 'short' ? 1 : 0;
      this.turn(BI.neck_01, Y, -side * 0.55);
      this.turn(BI.Head, Y, -side * 0.45);
      this.turn(BI.neck_01, X, p * 0.12 + s * gun * 0.2);
      this.turn(BI.Head, X, p * 0.13 - s * gun * 0.16);
      this.turn(BI.neck_01, Z, s * gun * (0.06 + c.sighting * 0.09));
      this.turn(BI.Head, Z, s * gun * (0.05 + c.sighting * 0.08));
    }
    if (Math.abs(this.headYaw) > 0.001) {
      this.turn(BI.neck_01, Y, this.headYaw * 0.4);
      this.turn(BI.Head, Y, this.headYaw * 0.6);
    }
    if (Math.abs(this.headPitch) > 0.001) this.turn(BI.Head, X, this.headPitch);
    if (this.curUp > 0.001)
      for (const [u, l, h, sx] of [
        [BI.upperarm_l, BI.lowerarm_l, BI.hand_l, 1],
        [BI.upperarm_r, BI.lowerarm_r, BI.hand_r, -1],
      ]) {
        this.point(u, l, _p.set(sx * 0.42, 0.9, 0.12).normalize(), this.curUp);
        this.point(l, h, _p.set(sx * -0.12, 0.98, 0.16).normalize(), this.curUp);
      }
  }

  private advance(layer: Track[], dt: number) {
    for (let i = layer.length - 1; i >= 0; i--) {
      const t = layer[i];
      t.time += dt * t.speed;
      if (t.clip.loop) {
        t.time %= t.clip.duration;
        if (t.time < 0) t.time += t.clip.duration;
      } else if (t.time >= t.clip.duration) {
        t.time = t.clip.duration;
        if (layer === this.upper && !t.hold && t.target > 0) {
          t.target = 0;
          t.rate = 6;
        }
      }
      const d = t.rate * dt;
      t.weight = t.weight < t.target ? Math.min(t.target, t.weight + d) : Math.max(t.target, t.weight - d);
      if (t.weight <= 0 && t.target === 0 && (layer.length > 1 || layer === this.upper)) layer.splice(i, 1);
    }
  }
}

const GAIT = new Set(['walk', 'jog', 'sprint', 'crouchwalk', 'carry', 'zombiewalk', 'formal']);

function sample(t: Track, w: number, out: Float32Array, pel: THREE.Vector3 | null) {
  const c = t.clip,
    f = Math.max(0, Math.min(1, t.time / c.duration)) * (c.frames - 1);
  const i0 = Math.min(c.frames - 1, Math.floor(f)),
    i1 = Math.min(c.frames - 1, i0 + 1),
    k = f - i0,
    r = c.rot;
  let a = i0 * NB * 4,
    b = i1 * NB * 4;
  for (let o = 0; o < NB * 4; o += 4, a += 4, b += 4) {
    const x = r[a] + (r[b] - r[a]) * k,
      y = r[a + 1] + (r[b + 1] - r[a + 1]) * k,
      z = r[a + 2] + (r[b + 2] - r[a + 2]) * k,
      q = r[a + 3] + (r[b + 3] - r[a + 3]) * k;
    const s = out[o] * x + out[o + 1] * y + out[o + 2] * z + out[o + 3] * q < 0 ? -w : w;
    out[o] += x * s;
    out[o + 1] += y * s;
    out[o + 2] += z * s;
    out[o + 3] += q * s;
  }
  if (pel) {
    const p = c.pel,
      u = i0 * 3,
      v = i1 * 3;
    pel.x += (p[u] + (p[v] - p[u]) * k) * w;
    pel.y += (p[u + 1] + (p[v + 1] - p[u + 1]) * k) * w;
    pel.z += (p[u + 2] + (p[v + 2] - p[u + 2]) * k) * w;
  }
}
