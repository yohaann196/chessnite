import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { Game } from '../core/game';
import { withFog } from '../world/fog';

/** People sit in the open doors: to the side, above the wheels, forward. */
const SEATS: [number, number, number][] = [
  [1.02, 0.36, 0.62],
  [-1.02, 0.36, 0.62],
  [1.02, 0.36, -0.55],
  [-1.02, 0.36, -0.55],
  [0.5, 0.74, -0.95],
  [-0.5, 0.74, -0.95],
];
let blur: THREE.MeshBasicMaterial | null = null;
/** Four blades at three hundred turns a minute, the way a camera sees them that opens for a two-hundredth of a second. */
export function disc() {
  if (!blur) {
    const N = 512,
      px = new Uint8Array(N * N * 4),
      /** metres */ R = 8.15,
      CHORD = 0.56,
      /** how far a blade turns while the shutter is open, radians */ SWEEP = 0.157;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = ((x + 0.5) / N) * 2 - 1,
          w = ((y + 0.5) / N) * 2 - 1,
          r = Math.hypot(u, w),
          i = (y * N + x) * 4,
          tip = r > 0.955 && r < 0.985;
        px[i] = tip ? 108 : 30;
        px[i + 1] = tip ? 93 : 31;
        px[i + 2] = tip ? 38 : 28;
        if (r < 0.05 || r > 1) continue;
        const f = ((Math.atan2(u, w) + Math.PI) % (Math.PI / 2)) - 0.2,
          wide = CHORD / (r * R),
          // for how much of that time a blade was here
          on = Math.max(0, Math.min(wide, SWEEP, f, wide + SWEEP - f)) / SWEEP;
        px[i + 3] = 255 * (0.05 + 0.92 * on) * Math.min(1, (r - 0.05) * 20) * Math.min(1, (1 - r) * 60);
      }
    const t = new THREE.DataTexture(px, N, N);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    blur = new THREE.MeshBasicMaterial({
      map: t,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      name: 'rotor',
    });
    blur.onBeforeCompile = withFog;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(16.3, 16.3).rotateX(-Math.PI / 2), blur);
  m.renderOrder = 3;
  return m;
}
const v = new THREE.Vector3(),
  d = new THREE.Vector3(),
  turn = (y: number) => Math.atan2(Math.sin(y), Math.cos(y));

/** The unit's helicopter: comes over the ridge, sets down, waits, and leaves again. */
export class Chopper {
  readonly mesh = new THREE.Group();
  readonly at = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  /** what it is doing */ state: 'fly' | 'land' | 'down' | 'leave' | 'gone' = 'fly';
  private rotor: THREE.Object3D;
  private to = new THREE.Vector3();
  private speed = 46;
  private dustT = 0;
  private spin = 0;
  private tilt = 0;
  private bank = 0;
  private ground = 0;
  constructor(
    private g: Game,
    readonly lz: { x: number; z: number; yaw?: number },
    /** direction it comes from, in radians */ from: number,
    dist = 330,
  ) {
    const s = g.world.scenery,
      body = new THREE.Mesh(s.geometry('heli').meshes[0], g.world.solidMat);
    this.rotor = disc();
    this.rotor.position.set(0, 3.78, -0.1);
    body.castShadow = true;
    this.mesh.add(body, this.rotor);
    this.ground = g.world.physics.floor(lz.x, g.world.valley.field.at(lz.x, lz.z) + 2, lz.z, 0, 6);
    this.at.set(lz.x + Math.sin(from) * dist, 0, lz.z + Math.cos(from) * dist);
    this.at.y = this.over(this.at.x, this.at.z, 46);
    this.yaw = from + Math.PI;
    this.vel.set(Math.sin(this.yaw) * 40, 0, Math.cos(this.yaw) * 40);
    g.sim.root.add(this.mesh);
    this.pose();
  }
  /** Height that clears the ground there, and a little ahead. */
  private over(x: number, z: number, h: number) {
    const f = this.g.world.valley.field;
    return Math.max(0, f.at(x, z), f.at(x + this.vel.x * 0.9, z + this.vel.z * 0.9), f.at(x + this.vel.x * 1.8, z + this.vel.z * 1.8)) + h;
  }
  /** Metres between the wheels and the ground at the landing zone. */
  get high() {
    return this.at.y - this.ground;
  }
  get landed() {
    return this.state === 'down';
  }
  /** Beside the open door: where people get in and out. */
  door(out = new THREE.Vector3(), side = 1) {
    return out.set(this.at.x + Math.cos(this.yaw) * 2.6 * side, this.ground, this.at.z - Math.sin(this.yaw) * 2.6 * side);
  }
  /** Somebody takes a place in the door. */
  board(a: Actor, i: number) {
    const [x, y, z] = SEATS[i % SEATS.length];
    a.seat = { on: this.mesh, at: new THREE.Vector3(x, y, z), yaw: x > 0 ? Math.PI / 2 : -Math.PI / 2 };
    a.hidden = false;
    a.motion = null;
    a.moveMode = 'ground';
    a.tool = 'weapon';
    if (a.view) a.view.yaw = this.yaw + a.seat.yaw;
  }
  /** Sit on the ground at once. */
  put(yaw: number) {
    this.at.set(this.lz.x, this.ground, this.lz.z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.tilt = this.bank = 0;
    this.state = 'down';
    this.pose();
  }
  leave() {
    if (this.state === 'gone') return;
    this.state = 'leave';
  }
  remove() {
    this.mesh.removeFromParent();
    this.state = 'gone';
  }
  private pose() {
    this.mesh.position.copy(this.at);
    this.mesh.rotation.set(this.tilt, this.yaw, this.bank, 'YXZ');
    this.rotor.rotation.y = this.spin;
  }
  update(dt: number) {
    if (this.state === 'gone') return;
    const { g, at, vel, lz } = this;
    this.spin -= dt * 9.5;
    // it has no light of its own
    blur!.color.setScalar(Math.min(1, 0.06 + g.world.sky.sun.intensity * 0.24));
    let face = this.yaw;
    if (this.state === 'fly' || this.state === 'land') {
      const far = Math.hypot(lz.x - at.x, lz.z - at.z);
      if (this.state === 'fly' && far < 7) this.state = 'land';
      // low over the ground, then down in a long curve
      this.to.set(lz.x, this.state === 'land' ? this.ground : far < 60 ? this.ground + 9 + far * 0.32 : this.over(at.x, at.z, 24), lz.z);
      d.subVectors(this.to, at);
      const flat = Math.hypot(d.x, d.z),
        s = Math.min(this.speed, 1.2 + flat * 0.52);
      v.set((d.x / (flat || 1)) * s, Math.max(-9, Math.min(12, d.y * 1.1)), (d.z / (flat || 1)) * s);
      if (this.state === 'land') {
        v.x = d.x * 0.9;
        v.z = d.z * 0.9;
        v.y = -Math.min(3.4, 0.55 + this.high * 0.42);
      }
      vel.lerp(v, 1 - Math.exp(-dt * (this.state === 'land' ? 2.6 : 1.5)));
      if (flat > 26) face = Math.atan2(vel.x, vel.z);
      else face = lz.yaw ?? this.yaw;
      if (this.state === 'land' && this.high < 0.05) {
        at.y = this.ground;
        vel.set(0, 0, 0);
        this.state = 'down';
        g.audio.play('land', at, 0.8, 0.6);
      }
    } else if (this.state === 'leave') {
      // straight up, nose down, and off between the hills
      const up = this.high < 14;
      v.set(
        Math.sin(this.yaw) * (up ? 3 : 48),
        up ? 7 : Math.max(4, (this.over(at.x, at.z, 42) - at.y) * 0.8),
        Math.cos(this.yaw) * (up ? 3 : 48),
      );
      vel.lerp(v, 1 - Math.exp(-dt * 0.8));
      if (Math.hypot(at.x - lz.x, at.z - lz.z) > 420) {
        this.remove();
        return;
      }
    }
    at.addScaledVector(vel, dt);
    this.yaw += turn(face - this.yaw) * Math.min(1, dt * 1.5);
    const f = vel.x * Math.sin(this.yaw) + vel.z * Math.cos(this.yaw),
      side = vel.x * Math.cos(this.yaw) - vel.z * Math.sin(this.yaw),
      // nose up while it slows down
      slows = this.state === 'fly' && Math.hypot(lz.x - at.x, lz.z - at.z) < 80 ? -0.2 * Math.min(1, f / 22) : f * 0.0052;
    this.tilt += (Math.max(-0.2, Math.min(0.24, slows)) - this.tilt) * Math.min(1, dt * 1.6);
    this.bank += (-side * 0.012 - this.bank) * Math.min(1, dt * 2);
    this.pose();
    const cam = g.rig.cam.position.distanceTo(at);
    g.audio.loop('chopper', cam < 26 ? 'heli_in' : 'heli', at, cam < 26 ? 0.7 : 1, 1);
    // the ground blows away underneath
    const h = at.y - g.world.valley.field.at(at.x, at.z);
    this.dustT -= dt;
    if (h < 15 && this.dustT <= 0) {
      this.dustT = 0.09;
      const k = 1 - h / 15;
      for (let i = 0; i < 2; i++) {
        const q = Math.random() * 6.283,
          r = 4 + Math.random() * 7;
        v.set(at.x + Math.sin(q) * r, 0, at.z + Math.cos(q) * r);
        v.y = Math.max(0, g.world.valley.field.at(v.x, v.z)) + 0.15;
        g.fx.dust(v, g.world.valley.surface(v.x, v.z), 1 + Math.round(k * 2), 0.6 + k * 1.1);
      }
      if (cam < 40) g.rig.shake(0.02 * k);
    }
  }
}
