import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { isStructure, type Sim } from '../combat/sim';
import { newHit } from '../world/physics';
import type { CoverMap } from './cover';
import type { Nav, P2 } from './nav';

const wallHit = newHit(),
  c0 = new THREE.Vector3(),
  e0 = new THREE.Vector3(),
  v0 = new THREE.Vector3(),
  r0 = new THREE.Vector3(),
  u0 = new THREE.Vector3();
const R = Math.random;
/** roughly normal, mostly within one */
const bell = () => (R() + R() + R() - 1.5) * 1.15;

/** What everybody shares: the fight, the way through the valley and the places to hide. */
export interface Mind {
  sim: Sim;
  nav: Nav;
  cover: CoverMap;
  /** 0 by day, 1 in the middle of the night */ dark: number;
}

/** Senses, feet and hands of everybody who is not the player. */
export class Brain {
  target: Actor | null = null;
  /** seconds since the target was last seen */ lost = 99;
  sees = false;
  /** where the target was seen or heard last */ readonly known = new THREE.Vector3();
  /** somebody they are not sure about, and how sure they are, 0–1 */ suspect: Actor | null = null;
  notice = 0;
  /** whoever suspects nothing overlooks them: it is up to the leader whether they are found */ discreet = false;
  /** metres they see by day */ sight = 62;
  /** how quickly they notice */ keen = 1;
  /** 0–1 */ acc = 0.5;
  /** seconds from seeing somebody to the first shot */ react = 0.5;
  bold = 0.5;
  pace = 1;
  protected readonly sim: Sim;
  protected readonly nav: Nav;
  private seeT = R() * 0.25;
  protected readonly heard = new THREE.Vector3();
  protected heardT = 0;
  protected path: P2[] = [];
  protected goal: P2 | null = null;
  protected repath = 0;
  private stuck = 0;
  private slowT = 0;
  private slowX = 0;
  private slowZ = 0;
  private slow = 0;
  /** times in a row that nothing came of walking */ protected jams = 0;
  private lastX = 0;
  private lastZ = 0;
  private detour = 0;
  private detourS = 1;
  protected holdFire = 0;
  /** seconds with the sights on the target */ private on = 0;
  private errT = 0;
  private wantX = 0;
  private wantY = 0;
  private errX = 0;
  private errY = 0;
  private lead = 1;
  /** Somebody else has the turn to hit: rounds go past instead. */ protected wild = false;
  private scare = -1;
  private falling = false;
  private smashT = 0;
  private smashAt = new THREE.Vector3();
  constructor(
    protected readonly m: Mind,
    readonly a: Actor,
  ) {
    this.sim = m.sim;
    this.nav = m.nav;
  }

  // ---------------------------------------------------------------- senses
  /** Is somebody in plain view? */
  canSee(t: Actor, far = this.sight): boolean {
    const { a, sim } = this,
      d = a.dist(t.pos);
    if (!t.alive || t.hidden || a.has('blind')) return false;
    if (a.has('lost')) far = Math.min(far, 7);
    if (t.has('ghost')) far = Math.min(far, t === this.target ? 10 : 5);
    // only a head above the water
    if (t.body.swim && t.lastFire > 2) far = Math.min(far, t === this.target ? 24 : 12);
    if (d > far || Math.abs(t.pos.y - a.pos.y) > 45) return false;
    if (d > 2.6 && (t !== this.target || this.lost > 2.5)) {
      const f = a.facing(v0),
        k = ((t.pos.x - a.pos.x) * f.x + (t.pos.z - a.pos.z) * f.z) / d;
      if (k < (a.alert ? -0.1 : 0.22)) return false;
    }
    const e = a.eye(e0),
      c = t.centre(c0),
      ph = sim.world.physics;
    if (sim.zones.list.length && sim.zones.veiled(e, c)) return false;
    return ph.clear(e, c) || ph.clear(e, t.eye(c0));
  }
  /** How much surer they get in a second of looking at somebody. */
  private rate(t: Actor, d: number) {
    const near = Math.max(0, 1 - d / this.sight);
    let k = 0.3 + near * near * 5;
    if (t.low) k *= 0.45;
    if (t.still > 0.8) k *= 0.7;
    else if (t.intent.sprint) k *= 1.5;
    if (t.lastFire < 1.2) k *= t.gun.w.loud > 40 ? 5 : 1.6;
    if (t.hero?.id === 'hood') k *= 0.55;
    if (this.a.alert) k *= 3;
    return k * this.keen * (1 - this.m.dark * 0.45);
  }
  /** Look around a few times a second. */
  protected perceive(dt: number, scan = true) {
    this.lost += dt;
    this.heardT -= dt;
    this.seeT -= dt;
    if (this.target && (!this.target.alive || this.target.removed)) this.forget();
    if (this.seeT > 0) return;
    const step = 0.17 + R() * 0.1;
    this.seeT = step;
    const { a, sim } = this,
      t = this.target;
    this.sees = !!t && this.canSee(t, this.sight * 1.4);
    if (t && this.sees) {
      this.lost = 0;
      this.known.copy(t.pos);
    }
    if (!scan) return;
    let best: Actor | null = null,
      bs = this.sees ? a.dist(t!.pos) * 0.6 : 1e9,
      tries = 0;
    const l: { o: Actor; s: number }[] = [];
    for (const o of sim.actors) {
      if (o === t || o.kind === 'npc' || !sim.hostileTo(a, o)) continue;
      const d = a.dist(o.pos);
      if (o.brain?.discreet && !t && d > 4 && o.lastFire > 2) continue;
      if (d < this.sight) l.push({ o, s: d * (o === a.lastHurtBy ? 0.6 : 1) });
    }
    l.sort((p, q) => p.s - q.s);
    for (const { o, s } of l) {
      if (s >= bs || tries++ > 2) break;
      if (this.canSee(o)) {
        best = o;
        bs = s;
        break;
      }
    }
    if (!best) {
      this.notice = Math.max(0, this.notice - step * (this.notice > 0.5 ? 0.12 : 0.35));
      if (this.notice <= 0) this.suspect = null;
      return;
    }
    if (this.suspect !== best) {
      this.suspect = best;
      this.notice = Math.min(this.notice, 0.6);
    }
    this.notice += step * this.rate(best, a.dist(best.pos));
    if (this.notice > 0.4) {
      this.heard.copy(best.pos);
      this.heardT = Math.max(this.heardT, 4);
    }
    if (this.notice >= 1) this.acquire(best);
  }
  protected forget() {
    this.target = null;
    this.lost = 99;
    this.sees = false;
    this.on = 0;
  }
  /** Now they are sure. */
  protected acquire(t: Actor) {
    const fresh = !this.target || this.lost > 4;
    this.target = t;
    this.suspect = null;
    this.notice = 0;
    this.lost = 0;
    this.sees = true;
    this.on = 0;
    this.known.copy(t.pos);
    if (fresh) {
      this.holdFire = this.react * (0.75 + R() * 0.6);
      this.spotted(t);
    }
  }
  protected spotted(_t: Actor) {}
  /** Go after somebody straight away, wherever they are. */
  hunt(t: Actor) {
    this.target = t;
    this.lost = 0.6;
    this.known.copy(t.pos);
    this.holdFire = Math.max(this.holdFire, 0.5 + R() * 0.4);
  }
  /** Told by somebody else where to look. */
  tell(t: Actor, at: THREE.Vector3) {
    if (this.target && this.lost < 1.5) return;
    this.target = t;
    this.lost = Math.min(this.lost, 1);
    this.known.copy(at);
    this.holdFire = Math.max(this.holdFire, 0.4 + R() * 0.7);
  }
  onHurt(by: Actor | null, _n: number) {
    if (!by || !this.a.hostile(by) || by.kind === 'npc') return;
    if (!this.target || this.lost > 1.2) {
      const fresh = !this.target,
        far = this.a.dist(by.pos) * 0.06;
      this.target = by;
      this.lost = Math.min(this.lost, 0.5);
      this.known.copy(by.pos);
      this.known.x += bell() * far;
      this.known.z += bell() * far;
      this.holdFire = Math.min(this.holdFire, 0.35);
      if (fresh) this.spotted(by);
    }
  }
  onNoise(at: THREE.Vector3, by: Actor | null) {
    if (!this.a.alive || (this.target && this.lost < 2)) return;
    // nobody knows exactly where it came from
    const off = 1.5 + this.a.dist(at) * 0.1;
    this.heard.set(at.x + bell() * off, at.y, at.z + bell() * off);
    this.heardT = 8 + R() * 4;
    if (this.target) this.known.copy(this.heard);
    this.alarmed(this.heard, by);
  }
  protected alarmed(_at: THREE.Vector3, _by: Actor | null) {}

  // ---------------------------------------------------------------- moving
  protected stop() {
    this.goal = null;
    this.path.length = 0;
    const i = this.a.intent;
    i.mx = i.mz = 0;
    i.sprint = false;
  }
  /** Walk to a point. Returns true on arrival. */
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
    const moved = !this.goal || Math.hypot(this.goal.x - x, this.goal.z - z) > Math.max(1.6, d * 0.12);
    if ((moved || this.repath <= 0) && this.nav.budget > 0) {
      this.nav.budget--;
      this.goal = { x, z };
      const s = this.footing();
      this.path = this.nav.path(s.x, s.z, x, z);
      if (s.x !== a.pos.x || s.z !== a.pos.z) this.path.unshift(s);
      this.repath = 3 + R() * 2;
    }
    while (this.path.length > 1 && Math.hypot(this.path[0].x - a.pos.x, this.path[0].z - a.pos.z) < 1.5) this.path.shift();
    const p = this.path[0] ?? { x, z };
    this.steer(p.x - a.pos.x, p.z - a.pos.z, dt, o.pace ?? 1);
    i.sprint = !!o.sprint;
    return false;
  }
  /** seconds spent in front of whoever leads; below 0: seconds until that counts again */ private front = 0;
  /** Close by in the middle of what the leader looks at: a step to the side after a moment. True while that takes. */
  protected giveWay(o: Actor, dt: number) {
    const a = this.a,
      f = o.facing(v0),
      x = a.pos.x - o.pos.x,
      z = a.pos.z - o.pos.z,
      ahead = x * f.x + z * f.z,
      left = x * f.z - z * f.x,
      walks = this.front > 1.2;
    if (ahead < 0.4 || ahead > 5 || Math.abs(left) > (walks ? 2 : 1.3)) this.front = Math.min(0, this.front + dt);
    else this.front = this.front > 4 ? -8 : this.front + dt;
    if (this.front < 1.2) return false;
    const s = left < 0 ? -2.6 : 2.6;
    this.go(o.pos.x + f.x * ahead + f.z * s, o.pos.z + f.z * ahead - f.x * s, dt, { near: 0.4, pace: 0.6 });
    return true;
  }
  /** Head in a direction, stepping around whatever blocks the way. */
  protected steer(dx: number, dz: number, dt: number, pace = 1) {
    const a = this.a,
      i = a.intent,
      l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    // to and fro for seconds without getting anywhere
    this.slowT += dt;
    if (this.slowT > 4) {
      if (Math.hypot(a.pos.x - this.slowX, a.pos.z - this.slowZ) > 2) this.slow = 0;
      else if (++this.slow > (a.view?.root.visible ? 3 : 1)) {
        this.slow = 0;
        this.release();
      }
      this.slowT = 0;
      this.slowX = a.pos.x;
      this.slowZ = a.pos.z;
    }
    this.stuck += dt;
    if (this.stuck > 0.45) {
      const m = Math.hypot(a.pos.x - this.lastX, a.pos.z - this.lastZ);
      this.lastX = a.pos.x;
      this.lastZ = a.pos.z;
      this.stuck = 0;
      if (m >= 0.35 * pace) this.jams = 0;
      else if (!a.helpless && !a.motion) {
        this.detour = 0.6 + R() * 0.5;
        this.detourS = R() < 0.5 ? 1 : -1;
        if (a.body.grounded && !a.low && this.jams % 2) i.jump = true;
        this.repath = Math.min(this.repath, 0.4);
        // caught between rocks for good: helped out when nobody is looking
        if (++this.jams > (a.view?.root.visible ? 16 : 7)) this.release();
        else {
          if (this.jams > 2 && this.path[0]) {
            this.nav.jammed(a.pos.x, a.pos.z, this.path[0]);
            this.repath = 0;
          }
          this.blocked();
        }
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
    pace *= this.pace;
    i.mx = dx * pace;
    i.mz = dz * pace;
    if (!a.alert || i.sprint) this.face(Math.atan2(dx, dz), dt, 7);
  }
  /** Where the way starts: the middle of the cell one stands in may lie behind a wall. */
  private footing(): P2 {
    const p = this.a.pos,
      ph = this.sim.world.physics;
    e0.set(p.x, p.y + 0.8, p.z);
    let n = 0;
    for (const c of this.nav.around(p.x, p.z)) {
      if (ph.clear(e0, v0.set(c.x, p.y + 0.8, c.z), null, true)) return n || !this.nav.walkable(p.x, p.z) ? c : { x: p.x, z: p.z };
      if (++n > 8) break;
    }
    return { x: p.x, z: p.z };
  }
  private release() {
    const a = this.a,
      p = this.nav.nearest(a.pos.x + (R() - 0.5) * 3, a.pos.z + (R() - 0.5) * 3, 8);
    this.jams = 0;
    if (!p) return;
    // out of the water, up onto the bank or the bridge
    const f = this.sim.world.physics.floor(p.x, a.pos.y + (a.body.swim ? 6 : 1), p.z, 1.5, 60);
    if (Math.abs(f - a.pos.y) > 9) return;
    a.pos.set(p.x, f + 0.05, p.z);
    a.vel.set(0, 0, 0);
    this.path.length = 0;
    this.repath = 0;
  }
  /** Stuck: if somebody built the thing in the way, shoot it down. */
  private blocked() {
    const a = this.a,
      p = this.path[0] ?? this.goal,
      yaw = p ? Math.atan2(p.x - a.pos.x, p.z - a.pos.z) : a.yaw;
    this.breach(v0.set(Math.sin(yaw), 0, Math.cos(yaw)), 3.6, 1.5);
  }
  protected breach(dir: THREE.Vector3, far: number, t: number) {
    const h = this.sim.world.physics.raycast(this.a.eye(e0), dir, far, wallHit);
    if (h?.shape && isStructure(h.shape.ref) && h.shape.ref.team !== this.a.team) {
      this.smashT = t;
      this.smashAt.copy(h.point);
      return true;
    }
    return false;
  }
  protected get breaching() {
    return this.smashT > 0;
  }
  /** Away from whatever is about to go off. True while running. */
  protected flee(dt: number): boolean {
    const { a, sim } = this,
      i = a.intent;
    let near: (typeof sim.dangers)[number] | null = null,
      by = 1.2;
    for (const d of sim.dangers) {
      if (d.by && d.by !== a && !d.by.hostile(a)) continue;
      const k = d.r - a.dist(d);
      if (k > -by && Math.abs(d.y - a.pos.y) < 6 && (!near || k > near.r - a.dist(near))) near = d;
    }
    if (!near) {
      this.scare = -1;
      return false;
    }
    if (this.scare < 0) this.scare = this.react * (0.5 + R() * 0.8);
    this.scare = Math.max(0, this.scare - dt);
    if (this.scare > 0) return false;
    const x = a.pos.x - near.x,
      z = a.pos.z - near.z,
      yaw = Math.hypot(x, z) > 0.3 ? Math.atan2(x, z) : a.yaw + Math.PI;
    by = yaw;
    for (const o of [0, 0.7, -0.7, 1.4, -1.4]) {
      const q = yaw + o;
      if (this.nav.straight(a.pos.x, a.pos.z, a.pos.x + Math.sin(q) * 5, a.pos.z + Math.cos(q) * 5)) {
        by = q;
        break;
      }
    }
    i.fire = i.ads = i.crouch = false;
    i.sprint = true;
    this.goal = null;
    this.steer(Math.sin(by), Math.cos(by), dt);
    if (near.until - sim.time < 0.5 && a.dist(near) < near.r && a.rollCd <= 0 && a.body.grounded) i.roll = true;
    return true;
  }
  /** Called by the simulation: decide, then deal with obstacles that people built. */
  tick(dt: number) {
    this.a.intent.jump = false; // a press, not a held key
    this.update(dt);
    this.chute();
    if (this.smashT > 0) {
      this.smashT -= dt;
      const a = this.a,
        i = a.intent;
      if (!a.alive || a.helpless || a.moveMode === 'dive' || a.moveMode === 'glide') return;
      a.alert = true;
      this.face(Math.atan2(this.smashAt.x - a.pos.x, this.smashAt.z - a.pos.z), dt, 11);
      i.aim.copy(this.smashAt);
      i.target = null;
      i.fire = this.smashT > 0;
    }
  }
  /** Stepped off something high: everybody who came by parachute has another one. */
  private chute() {
    const { a, sim } = this,
      air = a.moveMode === 'air' && a.vel.y < -5;
    if (!air) this.falling = false;
    else if (!this.falling) {
      this.falling = true;
      const p = a.pos;
      if (p.y - sim.world.physics.floor(p.x, p.y, p.z, 0.4, 60) > 16.5) a.intent.jump = true;
    }
  }
  protected face(yaw: number, dt: number, rate = 9) {
    const a = this.a;
    let d = yaw - a.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    a.yaw += Math.max(-rate * dt, Math.min(rate * dt, d * Math.min(1, dt * 12) + Math.sign(d) * dt * 0.4));
    if (Math.abs(d) < 0.02) a.yaw = yaw;
  }
  protected lookAt(p: { x: number; z: number }, dt: number, rate = 6) {
    this.face(Math.atan2(p.x - this.a.pos.x, p.z - this.a.pos.z), dt, rate);
  }

  // ---------------------------------------------------------------- aiming
  /** Point at the target, or at where it was last, the way people do: badly at first, then better. */
  protected aim(dt: number, o: { height?: number; at?: THREE.Vector3 } = {}) {
    const { a, target: t } = this,
      i = a.intent,
      w = a.gun.w,
      seen = !!t && this.sees && !o.at;
    if (o.at) c0.copy(o.at);
    else if (seen) t!.centre(c0);
    else c0.copy(this.known).setY(this.known.y + 1.05);
    if (o.height !== undefined) c0.y = (seen ? t!.pos.y : this.known.y) + o.height;
    a.eye(e0);
    const d = Math.max(1, e0.distanceTo(c0));
    this.on = seen ? this.on + dt : Math.max(0, this.on - dt * 0.7);
    if (seen && w.speed > 0) {
      const T = (d / w.speed) * this.lead;
      c0.x += t!.vel.x * T;
      c0.z += t!.vel.z * T;
    }
    this.errT -= dt;
    const mt = t ? Math.hypot(t.vel.x, t.vel.z) / 7 : 0,
      settle = Math.min(1, this.on / (0.35 + (1 - this.acc) * 1.5));
    if (this.errT <= 0) {
      this.errT = 0.2 + R() * 0.4;
      this.lead = 0.65 + 0.35 * this.acc + bell() * 0.35 * (1 - this.acc);
      const k = (1 - this.acc) * 0.05 * (1 + 2.2 * (1 - settle)) * (1 + mt * 0.8) * (Math.hypot(a.vel.x, a.vel.z) > 2.5 ? 1.35 : 1);
      this.wantX = bell() * k;
      this.wantY = bell() * k * 0.55;
      if (this.wild) {
        // close enough to hear, not close enough to hurt
        const off = (1 + R() * 1.4) / d;
        this.wantX = (this.wantX < 0 ? -1 : 1) * off;
        this.wantY = Math.abs(this.wantY) + (R() * 0.8) / d;
      }
    }
    const f = 1 - Math.exp(-dt * 9);
    this.errX += (this.wantX - this.errX) * f;
    this.errY += (this.wantY - this.errY) * f;
    // sideways and up, seen from here
    r0.subVectors(c0, e0).setY(0).normalize();
    u0.set(0, 1, 0);
    r0.set(r0.z, 0, -r0.x);
    c0.addScaledVector(r0, d * this.errX).addScaledVector(u0, d * this.errY);
    i.aim.copy(c0);
    i.target = seen && !this.wild ? t : null;
    this.face(Math.atan2(c0.x - a.pos.x, c0.z - a.pos.z), dt, 11);
    a.pitch = Math.atan2(c0.y - e0.y, Math.hypot(c0.x - e0.x, c0.z - e0.z));
    return d;
  }
  /** Has the sights on the target long enough to mean it. */
  protected get steady() {
    return this.on > 0.12 + (1 - this.acc) * 0.5;
  }
  update(_dt: number) {}
}
