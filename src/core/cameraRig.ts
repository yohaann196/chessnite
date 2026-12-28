import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { newHit, type Physics } from '../world/physics';

const v = new THREE.Vector3(),
  d = new THREE.Vector3(),
  hit = newHit(),
  o = new THREE.Vector3();
/**
 * Camera over the right shoulder, with collision, recoil, sway and shake. Aiming with a telescopic sight moves it to
 * the eye.
 */
export class CameraRig {
  readonly cam: THREE.PerspectiveCamera;
  yaw = 0;
  pitch = -0.08;
  private dist = 4;
  private side = 0.7;
  private up = 1.55;
  private fov = 70;
  baseFov = 72;
  private focus = new THREE.Vector3();
  private trauma = 0;
  /** recoil on its way up, what it has already done, and seconds since the last shot */
  private rise = 0;
  private drift = 0;
  private climb = 0;
  private calm = 1;
  private jolt = 0;
  /** 0 over the shoulder, 1 looking through the sight */ scope = 0;
  /** holding one's breath */ steady = false;
  private breath = 1;
  private time = 0;
  private roll = 0;
  private stepY = 0;
  private lastY = 0;
  private squeeze = 1;
  ready = false;
  shakeScale = 1;
  /** scripted view, e.g. for a film */ shot: { pos: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  private shotK = 0;
  private sp = new THREE.Vector3();
  private sl = new THREE.Vector3();
  private sf = 50;
  private seen = false;
  constructor(aspect: number) {
    this.cam = new THREE.PerspectiveCamera(72, aspect, 0.12, 4200);
  }
  shake(p: number) {
    this.trauma = Math.min(1, this.trauma + p);
  }
  /** A shot of `deg` degrees. */
  recoil(deg: number) {
    const z = this.scope > 0.5 ? 0.6 : 1;
    this.rise += deg * RAD * z;
    this.drift += (Math.random() - 0.5) * deg * 0.75 * RAD * z;
    this.jolt = Math.min(1.6, this.jolt + deg * 0.22);
    this.calm = 0;
  }
  /** How well the sight is held still: 1 fresh, 0 out of breath. */
  get air() {
    return this.breath;
  }
  snap(a: Actor) {
    this.focus.copy(a.pos);
    this.lastY = a.pos.y;
    this.stepY = 0;
    if (!this.shot) this.shotK = 0;
    this.rise = this.drift = this.climb = this.jolt = 0;
    this.ready = true;
  }
  /** Unit vector the camera looks along. */
  forward(out = new THREE.Vector3()) {
    const c = Math.cos(this.pitch);
    return out.set(Math.sin(this.yaw) * c, Math.sin(this.pitch), Math.cos(this.yaw) * c);
  }
  turn(dx: number, dy: number, zoom = 1) {
    this.yaw -= dx * zoom;
    this.pitch = Math.max(-1.35, Math.min(1.25, this.pitch - dy * zoom));
    // pulling down against the recoil counts: it does not come back twice
    if (dy > 0) this.climb = Math.max(0, this.climb - dy * zoom);
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
  }
  update(dt: number, a: Actor, ph: Physics, ads: boolean) {
    this.time += dt;
    const k = (r: number) => 1 - Math.exp(-dt * r),
      air = a.moveMode === 'dive' || a.moveMode === 'glide',
      big = a.scale,
      gun = a.gun.w,
      eye = ads && !!gun.scope && !air,
      sprint = a.moveMode === 'ground' && Math.hypot(a.vel.x, a.vel.z) > a.info.run + 0.9;
    // recoil goes up fast and comes back most of the way once the trigger is let go
    this.calm += dt;
    const up = this.rise * k(26),
      side = this.drift * k(26);
    this.rise -= up;
    this.drift -= side;
    this.climb += up * 0.8;
    this.turn(-side, -up);
    if (this.calm > 0.14 && this.climb > 1e-4) {
      const b = this.climb * k(5.5);
      this.climb -= b;
      this.pitch -= b;
    }
    this.jolt *= Math.exp(-dt * 13);
    const td = air
        ? a.moveMode === 'dive'
          ? 4.4
          : 5.2
        : ads
          ? a.crouched
            ? 1.5
            : 1.6
          : sprint
            ? 3.55
            : a.motion?.kind === 'lift'
              ? 4.4
              : a.crouched
                ? 2.75
                : 3.05,
      ts = air ? 0 : ads ? 0.54 : 0.66,
      tu = air ? 2 : ads ? 1.58 : 1.6;
    this.dist += (td * big - this.dist) * k(ads ? 11 : 6);
    this.side += (ts * big - this.side) * k(9);
    this.up += (tu * big - (a.low ? 0.5 : 0) - this.up) * k(9);
    this.scope = Math.max(0, Math.min(1, this.scope + dt * (eye ? 6.5 : -8)));
    const through = this.scope > 0.55,
      tf = ads
        ? this.baseFov * (gun.scope && !through ? 0.72 : gun.zoom)
        : this.baseFov + (sprint ? 5 : 0) + (a.moveMode === 'dive' ? 12 : air ? 4 : 0) + (a.motion?.kind === 'dash' ? 6 : 0);
    if (through !== this.seen) {
      // the picture in the sight does not zoom, it is there at once
      this.seen = through;
      if (through) this.fov = tf;
    }
    this.fov += (tf - this.fov) * k(ads ? 13 : 8);
    const dy = a.pos.y - this.lastY;
    this.lastY = a.pos.y;
    if (a.body.grounded && Math.abs(dy) > 0.04 && Math.abs(dy) < 0.7) this.stepY -= dy;
    this.stepY *= Math.exp(-dt * 12);
    this.focus.set(a.pos.x, a.pos.y + this.stepY, a.pos.z);
    const f = this.forward(d),
      rx = -Math.cos(this.yaw),
      rz = Math.sin(this.yaw);
    // pivot beside the head, then back along the view until something is in the way
    o.set(this.focus.x, this.focus.y + this.up, this.focus.z);
    v.set(rx, 0, rz);
    let s = this.side;
    const w = ph.raycast(o, v, Math.abs(s) + 0.25, hit);
    if (w) s = Math.max(0, w.dist - 0.25);
    o.addScaledVector(v, s);
    v.copy(f).negate();
    let m = this.dist;
    for (const [ox, oy] of [
      [0, 0],
      [0.22, 0.12],
      [-0.22, 0.12],
      [0, -0.16],
    ]) {
      const p = tmp.set(o.x + rx * ox, o.y + oy, o.z + rz * ox);
      const h = ph.raycast(p, v, this.dist + 0.25, hit);
      if (h) m = Math.min(m, Math.max(0.35, h.dist - 0.25));
    }
    const q = m / this.dist;
    this.squeeze += (q - this.squeeze) * (q < this.squeeze ? k(40) : k(5));
    m = this.dist * Math.min(this.squeeze, Math.max(q, this.squeeze));
    if (m > this.dist * q) m = this.dist * q;
    const at = this.cam.position,
      above = () => at.y - Math.max(0, ph.field.at(at.x, at.z)) - 0.22;
    at.copy(o).addScaledVector(v, m);
    // against a cliff, come closer instead of popping up its face
    for (let i = 0; i < 7 && above() < -0.7; i++) at.copy(o).addScaledVector(v, (m *= 0.7));
    if (above() < -0.7) at.set(this.focus.x, this.focus.y + this.up + 0.25, this.focus.z);
    const low = above();
    if (low < 0) at.y -= low;
    // through the sight: from the eye, with a hand that is never quite still
    this.breath = Math.max(0, Math.min(1, this.breath + (this.steady && through ? -dt / 3.4 : dt / 2.6)));
    let swayX = 0,
      swayY = 0;
    if (through) {
      a.eye(at);
      at.addScaledVector(f, 0.12);
      const q =
        (this.steady && this.breath > 0 ? 0.12 : 1) *
        (a.low ? 0.6 : 1) *
        (1 + Math.min(1, Math.hypot(a.vel.x, a.vel.z) / 4) * 1.6) *
        0.0042;
      swayX = (Math.sin(this.time * 0.83) + Math.sin(this.time * 1.9 + 1) * 0.35) * q;
      swayY = (Math.sin(this.time * 1.31 + 2) * 0.8 + Math.sin(this.time * 2.7) * 0.25) * q;
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    const t = this.trauma * this.trauma * this.shakeScale,
      n = (s: number) => Math.sin(this.time * 31 + s * 7.1) * 0.6 + Math.sin(this.time * 47 + s * 3.3) * 0.4;
    const lean = (a.vel.x * rx + a.vel.z * rz) * -0.0016;
    this.roll += (lean - this.roll) * k(6);
    this.cam.rotation.set(0, 0, 0);
    v.copy(this.cam.position).add(f);
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(v);
    this.cam.rotateX(this.jolt * 0.011 + n(1) * t * 0.05 + swayY);
    this.cam.rotateY(n(2) * t * 0.05 + swayX);
    this.cam.rotateZ(this.roll + n(3) * t * 0.05 + Math.sin(this.time * 53) * this.jolt * 0.004);
    if (!through) at.addScaledVector(f, -this.jolt * 0.035);
    this.cam.position.x += n(4) * t * 0.14;
    this.cam.position.y += n(5) * t * 0.14;
    // blend to and from scripted shots
    if (this.shot) {
      if (this.shotK === 0) {
        this.sp.copy(this.shot.pos);
        this.sl.copy(this.shot.look);
        this.sf = this.shot.fov;
      } else {
        this.sp.lerp(this.shot.pos, k(5));
        this.sl.lerp(this.shot.look, k(5));
        this.sf += (this.shot.fov - this.sf) * k(5);
      }
      this.shotK = Math.min(1, this.shotK + dt * 1.7);
    } else this.shotK = Math.max(0, this.shotK - dt * 2.2);
    let fov = this.fov;
    if (this.shotK > 0) {
      const e = this.shotK * this.shotK * (3 - 2 * this.shotK);
      qa.copy(this.cam.quaternion);
      m4.lookAt(this.sp, this.sl, UP);
      qb.setFromRotationMatrix(m4);
      this.cam.position.lerp(this.sp, e);
      this.cam.quaternion.copy(qa.slerp(qb, e));
      fov += (this.sf - fov) * e;
    }
    if (Math.abs(this.cam.fov - fov) > 0.02) {
      this.cam.fov = fov;
      this.cam.updateProjectionMatrix();
    }
    this.cam.updateMatrixWorld();
    return m;
  }
  /** Looking through a telescopic sight right now. */
  get through() {
    return this.seen && this.shotK < 0.5;
  }
  get cinematic() {
    return this.shotK > 0.02;
  }
}
const tmp = new THREE.Vector3(),
  qa = new THREE.Quaternion(),
  qb = new THREE.Quaternion(),
  m4 = new THREE.Matrix4(),
  UP = new THREE.Vector3(0, 1, 0),
  RAD = Math.PI / 180;
