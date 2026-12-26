import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { newHit, type Physics } from '../world/physics';

const v = new THREE.Vector3(),
  d = new THREE.Vector3(),
  hit = newHit(),
  o = new THREE.Vector3();
/** Third-person camera over the right shoulder, with collision, zoom, sway and shake. */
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
  private kick = 0;
  private time = 0;
  private roll = 0;
  private stepY = 0;
  private lastY = 0;
  private squeeze = 1;
  ready = false;
  shakeScale = 1;
  /** scripted view, e.g. cutscenes and puzzle boards */ shot: { pos: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  private shotK = 0;
  private sp = new THREE.Vector3();
  private sl = new THREE.Vector3();
  private sf = 50;
  constructor(aspect: number) {
    this.cam = new THREE.PerspectiveCamera(72, aspect, 0.12, 2600);
  }
  shake(p: number) {
    this.trauma = Math.min(1, this.trauma + p);
  }
  recoil(p: number) {
    this.kick += p;
  }
  snap(a: Actor) {
    this.focus.copy(a.pos);
    this.lastY = a.pos.y;
    this.stepY = 0;
    if (!this.shot) this.shotK = 0;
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
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
  }
  update(dt: number, a: Actor, ph: Physics, ads: boolean) {
    this.time += dt;
    const k = (r: number) => 1 - Math.exp(-dt * r);
    const air = a.moveMode === 'dive' || a.moveMode === 'glide',
      big = a.scale;
    const sprint = a.moveMode === 'ground' && Math.hypot(a.vel.x, a.vel.z) > a.info.run + 0.9;
    const caster = a.piece === 'king';
    const td = air
        ? a.moveMode === 'dive'
          ? 4.6
          : 5.6
        : ads
          ? caster
            ? 3.4
            : 2.05
          : sprint
            ? 4.5
            : a.motion?.kind === 'hover'
              ? 6.5
              : caster
                ? 4.9
                : 4.05,
      ts = air ? 0 : ads ? 0.62 : 0.78,
      tu = air ? 2.1 : ads ? 1.62 : 1.66;
    this.dist += (td * big - this.dist) * k(7);
    this.side += (ts * big - this.side) * k(9);
    this.up += (tu * big - (a.intent.crouch ? 0.45 : 0) - this.up) * k(9);
    const tf = ads
      ? this.baseFov * 0.7
      : this.baseFov + (sprint ? 6 : 0) + (a.moveMode === 'dive' ? 12 : air ? 4 : 0) + (a.motion?.kind === 'dash' ? 8 : 0);
    this.fov += (tf - this.fov) * k(ads ? 14 : 8);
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
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    this.kick *= Math.exp(-dt * 11);
    const t = this.trauma * this.trauma * this.shakeScale,
      n = (s: number) => Math.sin(this.time * 31 + s * 7.1) * 0.6 + Math.sin(this.time * 47 + s * 3.3) * 0.4;
    const lean = (a.vel.x * rx + a.vel.z * rz) * -0.0016;
    this.roll += (lean - this.roll) * k(6);
    this.cam.rotation.set(0, 0, 0);
    v.copy(this.cam.position).add(f);
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(v);
    this.cam.rotateX(this.kick * 0.035 + n(1) * t * 0.05);
    this.cam.rotateY(n(2) * t * 0.05);
    this.cam.rotateZ(this.roll + n(3) * t * 0.05);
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
  get cinematic() {
    return this.shotK > 0.02;
  }
}
const tmp = new THREE.Vector3(),
  qa = new THREE.Quaternion(),
  qb = new THREE.Quaternion(),
  m4 = new THREE.Matrix4(),
  UP = new THREE.Vector3(0, 1, 0);
