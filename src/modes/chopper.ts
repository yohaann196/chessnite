import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { Game } from '../core/game';
import { Airway } from '../world/airway';
import { bladeless, dim, Whirl } from '../world/whirl';

/** People sit in the open doors: to the side, above the wheels, forward. */
const SEATS: [number, number, number][] = [
  [1.02, 0.36, 0.62],
  [-1.02, 0.36, 0.62],
  [1.02, 0.36, -0.55],
  [-1.02, 0.36, -0.55],
  [0.5, 0.74, -0.95],
  [-0.5, 0.74, -0.95],
];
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
  private rotor = new Whirl('rotor', [0, 3.78, -0.1]);
  private tail = new Whirl('tail', [-0.42, 3.62, -10.5]);
  private to = new THREE.Vector3();
  private speed = 46;
  private dustT = 0;
  private spin = 0;
  private tilt = 0;
  private bank = 0;
  private ground = 0;
  private sky: Airway;
  private out: number | null = null;
  constructor(
    private g: Game,
    readonly lz: { x: number; z: number; yaw?: number },
    /** direction it comes from, in radians */ from: number,
    dist = 330,
  ) {
    const s = g.world.scenery,
      body = new THREE.Mesh(bladeless('heli', s.geometry('heli').meshes[0]), g.world.solidMat);
    this.sky = new Airway(g.world);
    body.castShadow = true;
    this.mesh.add(body, this.rotor, this.tail);
    this.ground = g.world.physics.floor(lz.x, g.world.valley.field.at(lz.x, lz.z) + 2, lz.z, 0, 6);
    this.at.set(lz.x + Math.sin(from) * dist, 0, lz.z + Math.cos(from) * dist);
    this.at.y = this.over(this.at.x, this.at.z, 46);
    this.yaw = from + Math.PI;
    this.vel.set(Math.sin(this.yaw) * 40, 0, Math.cos(this.yaw) * 40);
    g.sim.root.add(this.mesh);
    this.pose();
  }
  /** Height that clears the ground there and a little ahead, and every roof on the way. */
  private over(x: number, z: number, h: number) {
    const f = this.g.world.valley.field,
      { vel } = this;
    return Math.max(
      Math.max(0, f.at(x, z), f.at(x + vel.x * 0.9, z + vel.z * 0.9), f.at(x + vel.x * 1.8, z + vel.z * 1.8)) + h,
      this.sky.roof + 7,
    );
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
  /** Off again, over the lowest ground there is around. Returns the direction. */
  leave() {
    if (this.state !== 'gone') this.state = 'leave';
    return (this.out ??= this.sky.way(this.at, this.yaw, 3));
  }
  remove() {
    this.mesh.removeFromParent();
    this.state = 'gone';
  }
  private pose() {
    this.mesh.position.copy(this.at);
    this.mesh.rotation.set(this.tilt, this.yaw, this.bank, 'YXZ');
    this.rotor.spin = this.spin;
    this.tail.spin = this.spin * 1.5;
  }
  update(dt: number) {
    if (this.state === 'gone') return;
    const { g, at, vel, lz } = this;
    this.spin -= dt * 20;
    dim(g.world.sky.sun.intensity);
    let face = this.yaw;
    if (this.state === 'fly' || this.state === 'leave')
      this.sky.look((s, side, o) => {
        // not beyond the place where it comes down
        const t = this.state === 'fly' ? Math.min(s, Math.hypot(lz.x - at.x, lz.z - at.z) / (Math.hypot(vel.x, vel.z) || 1)) : s;
        o.set(at.x + vel.x * t + Math.cos(this.yaw) * side, 0, at.z + vel.z * t - Math.sin(this.yaw) * side);
      });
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
      // straight up, around to the open side, nose down and off; as long as it is low it climbs rather than hurries
      const { clamp } = THREE.MathUtils,
        up = this.high < 14,
        more = this.over(at.x, at.z, 42) - at.y;
      if (this.high > 2) face = this.leave();
      const s = (up ? 3 : 48 * clamp(1.4 - more / 30, 0.2, 1)) * clamp(1.3 - Math.abs(turn(face - this.yaw)), 0, 1);
      v.set(Math.sin(this.yaw) * s, up ? 7 : Math.max(4, Math.min(20, more * 0.8)), Math.cos(this.yaw) * s);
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
