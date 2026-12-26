import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { basis } from '../combat/patterns';
import { isStructure, type Sim } from '../combat/sim';
import type { PieceId } from '../data/types';
import { newHit } from '../world/physics';
import type { Nav, P2 } from './nav';

const wallHit = newHit(),
  c0 = new THREE.Vector3(),
  e0 = new THREE.Vector3(),
  v0 = new THREE.Vector3();
/** Distance each piece likes to fight at. */
export const RANGE: Record<PieceId, [number, number]> = {
  pawn: [9, 20],
  knight: [8, 18],
  bishop: [13, 28],
  rook: [16, 40],
  queen: [11, 24],
  king: [2.5, 6.5],
};
const R = Math.random;

/** Shared senses and motor skills for everything that is not the player. */
export class Brain {
  target: Actor | null = null;
  lost = 99;
  sight = 44;
  fov = -0.2;
  acc = 0.5;
  cadence = 0.5;
  react = 0.55;
  bold = 0.5;
  protected think = R() * 0.3;
  protected seeT = R() * 0.25;
  protected path: P2[] = [];
  protected goal: P2 | null = null;
  protected repath = 0;
  private stuck = 0;
  private lastX = 0;
  private lastZ = 0;
  private detour = 0;
  private detourS = 1;
  protected strafe = R() < 0.5 ? 1 : -1;
  protected strafeT = 0;
  protected holdFire = 0;
  protected burst = 0;
  protected errX = 0;
  protected errY = 0;
  private errT = 0;
  protected seesNow = false;
  protected known = new THREE.Vector3();
  protected abilityT = 2 + R() * 3;
  protected dodge = 0;
  protected aimLine = 0;
  speed = 1;
  protected smashT = 0;
  private smashAt = new THREE.Vector3();
  private coverT = 0;
  constructor(
    protected sim: Sim,
    protected nav: Nav,
    protected a: Actor,
  ) {}
  canSee(t: Actor, far = this.sight): boolean {
    const a = this.a,
      d = a.dist(t.pos);
    if (!t.alive || d > (t.has('invis') ? 4 : far) || Math.abs(t.pos.y - a.pos.y) > 26) return false;
    if (d > 7 && this.lost > 4) {
      const f = a.facing(v0),
        k = ((t.pos.x - a.pos.x) * f.x + (t.pos.z - a.pos.z) * f.z) / d;
      if (k < this.fov) return false;
    }
    return this.sim.world.physics.clear(a.eye(e0), t.centre(c0));
  }
  /** Pick and remember the most interesting enemy a few times per second. */
  protected perceive(dt: number, scan = true) {
    this.lost += dt;
    this.seeT -= dt;
    if (this.target && (!this.target.alive || this.target.removed)) {
      this.target = null;
      this.lost = 99;
      this.seesNow = false;
    }
    if (this.seeT > 0) return;
    this.seeT = 0.18 + R() * 0.1;
    if (this.target && this.canSee(this.target, this.sight * 1.5)) {
      this.lost = 0;
      this.seesNow = true;
      this.known.copy(this.target.pos);
    } else this.seesNow = false;
    if (!scan) return;
    let best: Actor | null = null,
      bs = 1e9;
    for (const t of this.sim.actors) {
      if (!this.sim.hostileTo(this.a, t) || t.kind === 'npc') continue;
      const d = this.a.dist(t.pos);
      if (d > this.sight) continue;
      const s = d * (t === this.target ? 0.7 : 1) * (t === this.a.lastHurtBy ? 0.6 : 1);
      if (s < bs && (t === this.target ? this.seesNow : this.canSee(t))) {
        bs = s;
        best = t;
      }
    }
    if (best && best !== this.target) {
      const fresh = !this.target || this.lost > 3;
      this.target = best;
      this.lost = 0;
      this.seesNow = true;
      this.known.copy(best.pos);
      if (fresh) {
        this.holdFire = this.react * (0.7 + R() * 0.6);
        this.spotted(best);
      }
    }
  }
  protected spotted(_t: Actor) {}
  /** Go after someone straight away, wherever they are. */
  hunt(t: Actor) {
    this.target = t;
    this.lost = 0.4;
    this.known.copy(t.pos);
    this.holdFire = 0.6;
  }
  onHurt(by: Actor | null, _n: number) {
    if (by && this.a.hostile(by) && (!this.target || this.lost > 1.5)) {
      this.target = by;
      this.lost = 0;
      this.known.copy(by.pos);
      this.holdFire = Math.min(this.holdFire, 0.3);
      this.spotted(by);
    }
    this.dodge += 0.35;
  }

  // ---------------------------------------------------------------- moving
  protected stop() {
    this.goal = null;
    this.path.length = 0;
    const i = this.a.intent;
    i.mx = i.mz = 0;
    i.sprint = false;
  }
  /** Walk to a point along the nav grid. Returns true on arrival. */
  protected go(x: number, z: number, dt: number, o: { sprint?: boolean; near?: number; pace?: number } = {}): boolean {
    const a = this.a,
      i = a.intent,
      near = o.near ?? 1.4,
      d = Math.hypot(x - a.pos.x, z - a.pos.z);
    if (d < near) {
      this.stop();
      return true;
    }
    this.repath -= dt;
    const moved = !this.goal || Math.hypot(this.goal.x - x, this.goal.z - z) > Math.max(2.5, d * 0.12);
    if ((moved || this.repath <= 0) && this.nav.budget > 0) {
      this.nav.budget--;
      this.goal = { x, z };
      this.path = this.nav.path(a.pos.x, a.pos.z, x, z);
      this.repath = 3 + R() * 2;
    }
    while (this.path.length > 1 && Math.hypot(this.path[0].x - a.pos.x, this.path[0].z - a.pos.z) < 1.5) this.path.shift();
    const p = this.path[0] ?? { x, z };
    this.steer(p.x - a.pos.x, p.z - a.pos.z, dt, o.pace ?? 1);
    i.sprint = !!o.sprint;
    return false;
  }
  /** Head in a direction, stepping around whatever blocks the way. */
  protected steer(dx: number, dz: number, dt: number, pace = 1) {
    const a = this.a,
      i = a.intent,
      l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    this.stuck += dt;
    if (this.stuck > 0.45) {
      const m = Math.hypot(a.pos.x - this.lastX, a.pos.z - this.lastZ);
      this.lastX = a.pos.x;
      this.lastZ = a.pos.z;
      this.stuck = 0;
      if (m < 0.35 * pace && !a.helpless && !a.motion) {
        this.detour = 0.7 + R() * 0.5;
        this.detourS = R() < 0.5 ? 1 : -1;
        if (a.body.grounded) i.jump = true;
        this.repath = Math.min(this.repath, 0.4);
        this.blocked();
      }
    }
    if (this.detour > 0) {
      this.detour -= dt;
      const s = this.detourS * 1.05,
        c = Math.cos(s),
        n = Math.sin(s),
        x = dx * c + dz * n;
      dz = -dx * n + dz * c;
      dx = x;
    }
    i.mx = dx * pace;
    i.mz = dz * pace;
    if (!this.a.alert) this.face(Math.atan2(dx, dz), dt, 7);
  }
  /** Stuck: if somebody built the thing in the way, shoot it down. */
  protected blocked() {
    const a = this.a,
      p = this.path[0] ?? this.goal,
      yaw = p ? Math.atan2(p.x - a.pos.x, p.z - a.pos.z) : a.yaw;
    this.breach(v0.set(Math.sin(yaw), 0, Math.cos(yaw)), 3.6, 1.5);
  }
  private breach(dir: THREE.Vector3, far: number, t: number) {
    const h = this.sim.world.physics.raycast(this.a.eye(e0), dir, far, wallHit);
    if (h?.shape && isStructure(h.shape.ref) && h.shape.ref.team !== this.a.team) {
      this.smashT = t;
      this.smashAt.copy(h.point);
      return true;
    }
    return false;
  }
  /** Called by the simulation: decide, then deal with player-built obstacles. */
  tick(dt: number) {
    this.update(dt);
    if (this.smashT > 0) {
      this.smashT -= dt;
      const a = this.a,
        i = a.intent;
      if (!a.alive || a.helpless || a.moveMode === 'dive' || a.moveMode === 'glide') return;
      a.alert = true;
      this.face(Math.atan2(this.smashAt.x - a.pos.x, this.smashAt.z - a.pos.z), dt, 11);
      i.aim.copy(this.smashAt);
      i.target = null;
      i.fire = true;
      if (this.smashT <= 0) i.fire = false;
    }
  }
  protected face(yaw: number, dt: number, rate = 9) {
    const a = this.a;
    let d = yaw - a.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    a.yaw += Math.max(-rate * dt, Math.min(rate * dt, d * Math.min(1, dt * 12) + Math.sign(d) * dt * 0.4));
    if (Math.abs(d) < 0.02) a.yaw = yaw;
  }

  // ---------------------------------------------------------------- fighting
  /** Turn toward the target and place the aim point on it, with human error. */
  protected aimAt(t: Actor, dt: number) {
    const a = this.a,
      i = a.intent;
    t.centre(c0);
    a.eye(e0);
    const d = e0.distanceTo(c0),
      sp = Math.max(30, a.info.speed);
    const lead = a.piece === 'rook' ? 0.6 : 0.75;
    c0.x += (t.vel.x * d * lead) / sp;
    c0.z += (t.vel.z * d * lead) / sp;
    this.errT -= dt;
    if (this.errT <= 0) {
      this.errT = 0.35 + R() * 0.5;
      const k = (1 - this.acc) * (0.55 + Math.min(1, Math.hypot(t.vel.x, t.vel.z) / 8) * 0.8);
      const g = () => (R() + R() + R() - 1.5) * 1.4;
      this.errX = g() * k * 0.075;
      this.errY = g() * k * 0.04;
    }
    const b = basis(e0, c0);
    c0.addScaledVector(b.r, d * this.errX).addScaledVector(b.u, d * this.errY);
    i.aim.copy(c0);
    i.target = Math.abs(this.errX) < 0.02 ? t : null;
    this.face(Math.atan2(c0.x - a.pos.x, c0.z - a.pos.z), dt, 11);
    a.pitch = Math.atan2(c0.y - e0.y, Math.hypot(c0.x - e0.x, c0.z - e0.z));
  }
  /** Standard gunfight: keep the right distance, strafe, shoot in bursts, use abilities. */
  protected fight(t: Actor, dt: number) {
    const a = this.a,
      i = a.intent,
      d = a.dist(t.pos),
      [lo, hi] = RANGE[a.piece];
    a.alert = true;
    this.aimAt(t, dt);
    this.holdFire -= dt;
    this.abilityT -= dt;
    this.strafeT -= dt;
    if (!this.seesNow && this.lost > 0.9 && this.lost < 7 && this.smashT <= 0) {
      this.coverT -= dt;
      if (this.coverT <= 0) {
        this.coverT = 0.5;
        v0.copy(this.known)
          .setY(this.known.y + 1.1)
          .sub(a.eye(e0));
        const l = v0.length();
        if (l < 26) this.breach(v0.multiplyScalar(1 / l), l, 0.7);
      }
    }
    this.dodge = Math.max(0, this.dodge - dt * 0.5);
    if (this.strafeT <= 0) {
      this.strafeT = 0.8 + R() * 1.6;
      if (R() < 0.6) this.strafe *= -1;
      if (R() < 0.12 && a.body.grounded) i.jump = true;
    }
    const dx = (t.pos.x - a.pos.x) / Math.max(d, 0.1),
      dz = (t.pos.z - a.pos.z) / Math.max(d, 0.1);
    if (!this.seesNow || d > hi) {
      if (this.lost > 0.6 && !this.seesNow) this.go(this.known.x, this.known.z, dt, { near: 1.5, sprint: d > hi * 1.4 });
      else this.go(t.pos.x, t.pos.z, dt, { near: lo, sprint: d > hi * 1.3 });
    } else {
      const back = d < lo ? -0.9 : d > hi * 0.8 ? 0.6 : 0.08,
        s = this.strafe * (a.piece === 'king' ? 0.35 : 0.72);
      let mx = dx * back - dz * s,
        mz = dz * back + dx * s;
      if (!this.nav.walkable(a.pos.x + mx * 2.4, a.pos.z + mz * 2.4)) {
        this.strafe *= -1;
        mx = dx * 0.4;
        mz = dz * 0.4;
      }
      this.steer(mx, mz, dt, Math.min(1, Math.hypot(mx, mz)) * this.speed);
      i.sprint = false;
      this.goal = null;
    }
    if (this.dodge > 0.9 && a.rollCd <= 0 && a.body.grounded && R() < dt * 5 * this.bold) {
      this.dodge = 0;
      i.mx = -dz * this.strafe;
      i.mz = dx * this.strafe;
      i.roll = true;
    }
    i.fire = this.pull(t, d, dt);
    if (this.abilityT <= 0 && this.seesNow) {
      this.abilityT = 1.2 + R() * 2.2;
      this.useAbility(t, d);
    }
  }
  /** Decide whether to hold the trigger this frame. */
  protected pull(t: Actor, d: number, dt: number): boolean {
    const a = this.a;
    const reach = a.piece === 'king' ? 8.5 : a.info.range;
    if (!this.seesNow || d > reach || this.holdFire > 0 || t.untouchable) {
      this.aimLine = 0;
      return false;
    }
    if (a.skin.id === 'neoncitadel') return true;
    if (a.piece === 'rook') {
      if (a.fireT > 0 || a.reloadT > 0 || a.mag <= 0) {
        this.aimLine = 0;
        return a.mag <= 0;
      }
      this.aimLine += dt;
      if (this.aimLine > 0.12 && this.sim.heard(a)) {
        const m = this.sim.muzzle(a, v0);
        this.sim.fx.ribbons.add(m, a.intent.aim, 0.025, 0.025, '#ff4a4a', 0.05, 1, 1.6, true);
      }
      if (this.aimLine > 0.75) {
        this.aimLine = -0.4 / Math.max(0.2, this.cadence);
        return true;
      }
      return false;
    }
    this.burst -= dt;
    if (this.burst < -this.pause()) this.burst = this.burstLen();
    return this.burst > 0;
  }
  private pause() {
    return (this.a.piece === 'pawn' ? 0.9 : 0.75) * (1.5 - this.cadence);
  }
  private burstLen() {
    return (this.a.piece === 'pawn' ? 0.75 : this.a.piece === 'queen' ? 0.7 : 0.4) * (0.6 + this.cadence);
  }
  protected useAbility(t: Actor, d: number) {
    const a = this.a,
      i = a.intent,
      ab = this.sim.abilities;
    if (R() > 0.35 + this.bold * 0.5) return;
    const many = [...this.sim.enemies(a, a.pos, 14)].length;
    if (ab.ready(a, 'x') && d < (a.piece === 'king' ? 9 : 24)) {
      i.x = true;
      return;
    }
    switch (a.piece) {
      case 'pawn':
        if (d < 6 && ab.ready(a, 'f')) i.f = true;
        else if (ab.ready(a, 'q')) i.q = true;
        break;
      case 'knight':
        if (ab.ready(a, 'f') && d < 20) i.f = true;
        else if (ab.ready(a, 'q') && d > 6 && d < 15) {
          i.mx = (t.pos.x - a.pos.x) / d;
          i.mz = (t.pos.z - a.pos.z) / d;
          i.q = true;
        }
        break;
      case 'bishop':
        if (ab.ready(a, 'f') && (a.hp < a.maxHp * 0.7 || d < 8)) i.f = true;
        else if (ab.ready(a, 'q') && this.dodge > 0.4) i.q = true;
        break;
      case 'rook':
        if (ab.ready(a, 'f') && a.lastHurt < 1.5) i.f = true;
        else if (ab.ready(a, 'q') && d < 6) i.q = true;
        break;
      case 'queen':
        if (ab.ready(a, 'f') && (d < 13 || many > 1)) i.f = true;
        else if (ab.ready(a, 'q') && this.dodge > 0.4) i.q = true;
        break;
      case 'king':
        if (ab.ready(a, 'q')) i.q = true;
        else if (ab.ready(a, 'f') && d > 6) i.f = true;
        break;
    }
  }
  update(_dt: number) {}
}
