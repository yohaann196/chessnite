import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { WeaponClass } from '../data/weapons';
import { Brain, type Mind } from './brain';
import type { Cover } from './cover';

const R = Math.random,
  v = new THREE.Vector3(),
  e = new THREE.Vector3();
const between = ([a, b]: [number, number]) => a + R() * (b - a);

/** line: from cover. rush: close in. gun: walk and hold the trigger. scope: far away. lob: over the top. */
export type Role = 'line' | 'rush' | 'gun' | 'scope' | 'lob';
interface Hand {
  role: Role;
  /** distance it is good at */ range: [number, number];
  /** seconds on the trigger, and off it */ on: [number, number];
  off: [number, number];
}
export const HAND: Record<WeaponClass, Hand> = {
  bow: { role: 'line', range: [14, 44], on: [0.1, 0.1], off: [0.3, 1] },
  rifle: { role: 'line', range: [12, 42], on: [0.24, 0.65], off: [0.45, 1.1] },
  pistol: { role: 'line', range: [6, 20], on: [0.3, 0.8], off: [0.5, 0.9] },
  smg: { role: 'rush', range: [4, 17], on: [0.35, 0.9], off: [0.35, 0.75] },
  shotgun: { role: 'rush', range: [2.5, 10], on: [0.1, 1], off: [0.35, 0.7] },
  flame: { role: 'rush', range: [2, 9], on: [0.8, 1.9], off: [0.4, 0.8] },
  lmg: { role: 'gun', range: [11, 36], on: [1.1, 2.6], off: [0.7, 1.4] },
  post: { role: 'gun', range: [11, 36], on: [1.1, 2.6], off: [0.7, 1.4] },
  heavy: { role: 'scope', range: [24, 80], on: [0.1, 0.1], off: [1.3, 2.4] },
  sniper: { role: 'scope', range: [34, 110], on: [0.1, 0.1], off: [1.5, 2.8] },
  launcher: { role: 'lob', range: [14, 38], on: [0.05, 0.7], off: [1.5, 2.6] },
  seeker: { role: 'lob', range: [16, 48], on: [0.05, 0.5], off: [1.6, 2.8] },
};

/** Fights the way its weapon wants: behind cover, up close, from far away, around the side. */
export class Fighter extends Brain {
  tactic: 'cover' | 'open' | 'flank' | 'push' | 'walk' = 'cover';
  /** Never leaves the place: somebody on a tower. */ post = false;
  /** Runs out of cover less and goes around more. */ sly = 0.35;
  spot: Cover | null = null;
  private stage: 'run' | 'hide' | 'peek' = 'run';
  private stageT = 0;
  private peeks = 0;
  private findT = 0;
  private checkT = 0;
  protected planT = 0;
  private side = R() < 0.5 ? 1 : -1;
  private sideT = 0;
  private wayX = 0;
  private wayZ = 0;
  private wayT = 0;
  /** Nothing in the way of the barrel by choice. */ private free = false;
  /** above 0 the finger is on the trigger */ private trig = 0;
  private glint = 0;
  protected abilityT = 2 + R() * 3;
  private swapT = 0;
  private dodge = 0;
  constructor(m: Mind, a: Actor) {
    super(m, a);
  }
  protected get role(): Role {
    return HAND[this.a.gun.w.cls].role;
  }
  get range(): [number, number] {
    return this.a.unit && this.a.slot === 0 ? this.a.unit.range : HAND[this.a.gun.w.cls].range;
  }
  override onHurt(by: Actor | null, n: number) {
    super.onHurt(by, n);
    this.dodge += 0.3;
  }
  protected leaveCover() {
    this.spot = null;
    this.stage = 'run';
    this.m.cover.leave(this.a.id);
  }
  protected override forget() {
    super.forget();
    this.leaveCover();
    this.trig = this.glint = 0;
  }
  /** Eyes of whoever one hides from. */
  private threat(out = e) {
    return this.sees && this.target ? this.target.eye(out) : out.copy(this.known).setY(this.known.y + 1.6);
  }

  /** One moment of a fight with `target`. */
  protected fight(dt: number) {
    const a = this.a,
      i = a.intent,
      t = this.target!;
    a.alert = true;
    i.fire = i.ads = false;
    this.planT -= dt;
    this.abilityT -= dt;
    this.swapT -= dt;
    this.dodge = Math.max(0, this.dodge - dt * 0.4);
    if (this.flee(dt)) {
      this.leaveCover();
      return;
    }
    if (a.has('blind')) {
      // hands over the eyes; some fire anyway
      this.stop();
      i.crouch = true;
      this.aim(dt);
      i.fire = this.bold > 0.6 && R() < 0.5;
      return;
    }
    const lob = this.role === 'lob',
      d = this.aim(dt, lob ? { height: this.sees && !t.body.grounded ? 0.9 : 0.15 } : {});
    this.hands(d);
    if (this.planT <= 0) this.plan(t, d);
    this.free = true;
    switch (this.post ? 'post' : this.tactic) {
      case 'post':
        i.mx = i.mz = 0;
        i.crouch = a.reloadT > 0 || a.lastHurt < 0.8;
        this.free = !i.crouch;
        break;
      case 'cover':
        this.fromCover(dt, t, d);
        break;
      case 'open':
        this.open(dt, t, d);
        break;
      case 'walk':
        this.walk(dt, d);
        break;
      case 'push':
        this.push(dt, d);
        break;
      case 'flank':
        this.flank(dt, d);
        break;
    }
    this.shoot(t, d, dt);
    if (this.dodge > 0.9 && a.rollCd <= 0 && a.body.grounded && !this.post && this.stage !== 'hide' && R() < dt * 4 * this.bold) {
      const f = a.facing(v);
      this.dodge = 0;
      i.crouch = false;
      i.mx = f.z * this.side;
      i.mz = -f.x * this.side;
      i.roll = true;
    }
    if (this.abilityT <= 0 && a.hero && this.lost < 8) {
      this.abilityT = 1 + R() * 1.8;
      if (R() < 0.35 + this.bold * 0.5) this.useAbility(t, d);
    }
  }
  /** What to do for the next few seconds. */
  protected plan(_t: Actor, d: number) {
    const a = this.a,
      [, hi] = this.range,
      role = this.role;
    this.planT = 2.2 + R() * 2.4;
    if (role === 'gun') {
      this.tactic = 'walk';
      return;
    }
    if (this.lost > 3.2) {
      this.tactic = R() < this.sly && this.mayFlank() ? 'flank' : R() < this.bold ? 'push' : 'cover';
      if (this.tactic !== 'cover') this.leaveCover();
      if (this.tactic === 'flank') this.around();
      return;
    }
    if (role === 'rush') {
      this.tactic = d > hi ? (R() < this.sly + 0.2 && this.mayFlank() ? 'flank' : R() < 0.75 ? 'push' : 'cover') : 'open';
      if (a.hp < a.maxHp * 0.35 && R() < 0.6) this.tactic = 'cover';
      if (this.tactic === 'flank') this.around();
      return;
    }
    if (this.tactic === 'flank' && this.wayT > 0) return;
    this.tactic = 'cover';
  }
  protected mayFlank() {
    return true;
  }
  /** Somewhere off to the side of whoever is being fought. */
  private around() {
    const a = this.a,
      [lo, hi] = this.range,
      yaw = Math.atan2(a.pos.x - this.known.x, a.pos.z - this.known.z);
    this.wayT = 0;
    for (let k = 0; k < 6; k++) {
      const q = yaw + this.side * (k % 2 ? -1 : 1) * (0.9 + R() * 0.9),
        r = Math.max(6, lo + R() * (Math.min(hi, 30) - lo) * 0.6),
        p = this.nav.nearest(this.known.x + Math.sin(q) * r, this.known.z + Math.cos(q) * r, 4);
      if (!p) continue;
      this.wayX = p.x;
      this.wayZ = p.z;
      this.wayT = 12;
      return;
    }
    this.tactic = 'push';
  }

  // ---------------------------------------------------------------- ways to fight
  private fromCover(dt: number, t: Actor, d: number) {
    const a = this.a,
      i = a.intent,
      map = this.m.cover;
    this.checkT -= dt;
    if (this.spot && this.checkT <= 0) {
      this.checkT = 0.4 + R() * 0.2;
      if (d < 3.6 || (this.stage !== 'peek' && !map.hides(this.spot, this.threat()))) this.leaveCover();
    }
    if (!this.spot) {
      this.findT -= dt;
      if (this.findT <= 0 && d > 3.6) {
        this.findT = 0.8 + R() * 0.6;
        const [lo, hi] = this.range,
          hurt = a.hp < a.maxHp * 0.4;
        this.spot = map.find(a.id, a.pos, this.threat(), { r: hurt ? 18 : 13, lo: hurt ? lo * 1.3 : lo, hi, view: true });
        this.stage = 'run';
        this.stageT = 0;
        this.peeks = 2 + Math.floor(R() * 3);
        i.crouch = false;
      }
      if (!this.spot) {
        this.open(dt, t, d);
        return;
      }
    }
    const c = this.spot,
      off = Math.hypot(c.x - a.pos.x, c.z - a.pos.z);
    if (this.stage === 'run') {
      this.stageT += dt;
      const far = off > 4.5;
      i.crouch = false;
      this.free = !far;
      if (this.go(c.x, c.z, dt, { near: 0.5, sprint: far })) {
        this.stage = 'hide';
        this.stageT = 0.25 + R() * 0.8;
      } else if (this.stageT > 7) this.leaveCover();
    } else if (this.stage === 'hide') {
      this.free = false;
      i.sprint = false;
      if (off > 0.6) this.steer(c.x - a.pos.x, c.z - a.pos.z, dt, 0.9);
      else i.mx = i.mz = 0;
      i.crouch = c.low || a.reloadT > 0;
      if (a.gun.mag < a.gun.w.mag * 0.6) i.reload = true;
      this.stageT -= dt;
      if (this.stageT <= 0 && a.reloadT <= 0) {
        this.stage = 'peek';
        this.stageT = this.role === 'scope' ? 3.4 : 1.3 + R() * 1.7;
      }
    } else {
      i.crouch = i.sprint = false;
      const px = c.px - a.pos.x,
        pz = c.pz - a.pos.z;
      if (Math.hypot(px, pz) > 0.35) this.steer(px, pz, dt, 0.75);
      else i.mx = i.mz = 0;
      this.stageT -= dt;
      if (a.gun.mag <= 0 || (a.lastHurt < 0.2 && R() < dt * 5 * (1.2 - this.bold))) this.stageT = 0;
      if (this.stageT <= 0) {
        this.stage = 'hide';
        this.stageT = 0.6 + R() * 1.6 * (1.5 - this.bold);
        this.trig = this.glint = 0;
        // time to move, before somebody throws something
        if (--this.peeks <= 0) {
          this.leaveCover();
          this.planT = 0;
        }
      }
    }
  }
  /** Nothing to hide behind: keep moving sideways at the right distance. */
  private open(dt: number, t: Actor, d: number) {
    const a = this.a,
      i = a.intent,
      [lo, hi] = this.range;
    this.sideT -= dt;
    if (this.sideT <= 0) {
      this.sideT = 0.8 + R() * 1.6;
      if (R() < 0.6) this.side *= -1;
      i.crouch = d > 16 && R() < 0.4;
    }
    if (!this.sees || d > hi) {
      i.crouch = false;
      this.push(dt, d);
      return;
    }
    const dx = (t.pos.x - a.pos.x) / Math.max(d, 0.1),
      dz = (t.pos.z - a.pos.z) / Math.max(d, 0.1),
      back = d < lo ? -0.9 : d > hi * 0.8 ? 0.6 : this.role === 'rush' ? 0.3 : 0.06,
      s = this.side * (i.crouch ? 0 : 0.72);
    let mx = dx * back - dz * s,
      mz = dz * back + dx * s;
    if (!this.nav.walkable(a.pos.x + mx * 2.4, a.pos.z + mz * 2.4)) {
      this.side *= -1;
      mx = dx * 0.4;
      mz = dz * 0.4;
    }
    this.goal = null;
    if (Math.hypot(mx, mz) < 0.1) i.mx = i.mz = 0;
    else this.steer(mx, mz, dt, Math.min(1, Math.hypot(mx, mz)));
    i.sprint = false;
  }
  /** Straight there. */
  private push(dt: number, d: number) {
    const a = this.a,
      [lo, hi] = this.range;
    a.intent.crouch = false;
    // somebody has put up a wall between us
    if (!this.sees && this.lost > 0.9 && this.lost < 7 && !this.breaching && R() < dt * 2) {
      v.copy(this.known)
        .setY(this.known.y + 1.1)
        .sub(a.eye(e));
      const l = v.length();
      if (l < 26) this.breach(v.multiplyScalar(1 / l), l, 0.7);
    }
    const fast = d > hi * 1.2 || (!this.sees && d > 12 && this.lost > 1.5);
    this.free = !fast;
    if (this.sees && d < Math.max(lo, hi * 0.65)) {
      this.tactic = this.role === 'rush' ? 'open' : 'cover';
      this.planT = 1.5 + R();
    }
    if (this.go(this.known.x, this.known.z, dt, { near: this.sees ? lo : 1.6, sprint: fast })) this.look(dt);
  }
  private flank(dt: number, d: number) {
    this.wayT -= dt;
    const seen = this.sees && d < this.range[1];
    this.a.intent.crouch = false;
    this.free = seen;
    if (this.wayT <= 0 || this.go(this.wayX, this.wayZ, dt, { near: 2, sprint: !seen })) {
      this.tactic = this.role === 'rush' ? 'push' : 'cover';
      this.planT = 2 + R() * 2;
    }
  }
  /** Slow steps with the finger on the trigger. */
  private walk(dt: number, d: number) {
    const a = this.a,
      [lo, hi] = this.range;
    a.intent.crouch = false;
    if (!this.sees && this.lost > 1.4) {
      if (this.go(this.known.x, this.known.z, dt, { near: 2 })) this.look(dt);
      return;
    }
    if (d > hi) this.go(this.known.x, this.known.z, dt, { near: lo });
    else if (d > lo * 1.4) this.go(this.known.x, this.known.z, dt, { near: lo, pace: 0.45 });
    else a.intent.mx = a.intent.mz = 0;
  }
  /** Nobody here: turn around and see. */
  protected look(dt: number) {
    const a = this.a;
    a.intent.mx = a.intent.mz = 0;
    this.face(a.yaw + this.side * 1.4, dt, 2);
  }

  // ---------------------------------------------------------------- the weapon
  /** Reload in time, and take the other gun when it is the better one. */
  private hands(d: number) {
    const a = this.a,
      g = a.gun;
    if (!this.sees && g.mag < g.w.mag * 0.4 && a.reloadT <= 0) a.intent.reload = true;
    if (this.swapT > 0 || a.slots.length < 2 || a.reloadT > 0) return;
    this.swapT = 0.8 + R() * 0.6;
    const good = (k: number) => {
      const s = a.slots[k],
        [lo, hi] = HAND[s.w.cls].range;
      return (d < lo ? (lo - d) * 1.6 : d > hi ? d - hi : 0) + (s.mag <= 0 ? 14 : 0);
    };
    const o = 1 - a.slot;
    if (good(o) + 5 < good(a.slot)) a.swap(o);
  }
  /** May this one shoot at them right now, and is it meant to hit? */
  protected turn(_t: Actor): boolean {
    this.wild = false;
    return true;
  }
  private shoot(t: Actor, d: number, dt: number) {
    const a = this.a,
      i = a.intent,
      w = a.gun.w,
      h = HAND[w.cls];
    this.holdFire -= dt;
    const blindly = !this.sees && this.lost < 2.6 && (w.fire === 'auto' || h.role === 'lob') && this.bold > 0.3;
    if (
      !this.free ||
      i.sprint ||
      a.reloadT > 0 ||
      this.holdFire > 0 ||
      this.breaching ||
      !(this.sees || blindly) ||
      d > Math.max(w.far * 0.8, this.range[1] * 1.3) ||
      t.untouchable ||
      !this.turn(t)
    ) {
      this.trig = Math.min(this.trig, 0);
      this.glint = Math.max(0, this.glint - dt);
      return;
    }
    i.ads = d > 8 && h.role !== 'rush';
    if (w.fire === 'draw') {
      i.fire = a.drawT < 1 || !this.steady;
      return;
    }
    if (h.role === 'scope') {
      if (a.fireT > 0) return;
      this.trig -= dt;
      if (this.trig > 0) return;
      // light on the glass before the shot
      this.glint += dt;
      this.flashGlass(t);
      if (this.glint > 0.75 + (1 - this.acc) * 0.9 && this.steady) {
        i.fire = true;
        this.glint = 0;
        this.trig = between(h.off);
      }
      return;
    }
    this.trig -= dt;
    if (this.trig < -this.rest) {
      this.trig = between(h.on) * (0.7 + this.bold * 0.6);
      this.rest = between(h.off) * (1.45 - this.bold * 0.8);
    }
    i.fire = this.trig > 0;
  }
  private rest = 0.3;
  private glassT = 0;
  private flashGlass(t: Actor) {
    const sim = this.sim;
    if (t !== sim.player || !this.sees) return;
    this.glassT -= 1;
    if (this.glassT > 0) return;
    this.glassT = 3;
    const at = sim.muzzle(this.a, new THREE.Vector3());
    at.lerp(this.a.eye(e), 0.55);
    at.y += 0.06;
    sim.fx.particles.emit({
      sprite: 'glow',
      at,
      life: 0.09,
      size: 0.55 + this.glint * 0.9,
      glow: 2.6 + this.glint * 3,
      color: '#eaf3ff',
      vary: 0.2,
      rot: 0,
    });
  }

  // ---------------------------------------------------------------- equipment
  /** Agents know what theirs is good for. */
  protected useAbility(t: Actor, d: number) {
    const { a, sim } = this,
      i = a.intent,
      ab = sim.abilities,
      seen = this.sees,
      hidden = !seen && this.lost > 1 && this.lost < 7,
      hurt = a.hp + a.shield < a.maxHp * 0.6,
      hit = a.lastHurt < 1.4,
      bare = this.tactic !== 'cover' || this.stage === 'run',
      q = a.charges > 0 && ab.ready(a, 'q'),
      f = ab.ready(a, 'f'),
      slow = Math.hypot(t.vel.x, t.vel.z) < 3.4,
      toward = (k = 1) => {
        i.mx = ((t.pos.x - a.pos.x) / (d || 1)) * k;
        i.mz = ((t.pos.z - a.pos.z) / (d || 1)) * k;
      },
      aside = () => {
        const g = a.facing(v);
        i.mx = g.z * this.side;
        i.mz = -g.x * this.side;
      };
    if (ab.ready(a, 'x')) {
      const far: Record<string, [number, number]> = {
          mulan: [0, 60],
          hood: [16, 95],
          red: [16, 95],
          nemo: [20, 120],
          drac: [4, 38],
          frost: [20, 110],
          henry: [12, 60],
          bunyan: [8, 36],
          icarus: [0, 60],
        },
        [lo, hi] = far[a.hero!.id];
      if (d > lo && d < hi && (hidden || slow || !['hood', 'red', 'nemo'].includes(a.hero!.id))) {
        i.x = true;
        return;
      }
    }
    switch (a.hero!.id) {
      case 'mulan':
        if (f && d > 8 && d < 26 && (hidden || slow)) i.f = true;
        else if (q && bare && hit) {
          aside();
          i.q = true;
        }
        break;
      case 'hood':
        if (f && hit && hurt && d > 7) i.f = true;
        else if (q && hidden && d < 60) i.q = true;
        break;
      case 'red':
        if (f && d > 6 && d < 17) i.f = true;
        else if (q && d > 5 && d < 18) i.q = true;
        break;
      case 'nemo':
        if (f && hit) i.f = true;
        break;
      case 'drac':
        if (f && a.hp < a.maxHp * 0.6) i.f = true;
        else if (q && (hit || this.tactic === 'flank')) i.q = true;
        break;
      case 'frost':
        if (f && d < 17 && d > 4) i.f = true;
        else if (q && !bare && d < 40) i.q = true;
        break;
      case 'henry':
        if (f && hit && bare && d > 6) i.f = true;
        else if (q && d < 8 && seen) {
          toward();
          i.q = true;
        }
        break;
      case 'bunyan':
        if (f && d < 45 && d > 6) i.f = true;
        else if (q && hit && bare && d > 7) i.q = true;
        break;
      case 'icarus':
        if (f && d < 46) i.f = true;
        else if (q && hurt && d < 12) {
          toward(-1);
          i.q = true;
        }
        break;
    }
  }
}
