import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { Mind } from './brain';
import { Brain } from './brain';
import { Fighter } from './fighter';

const R = Math.random,
  v = new THREE.Vector3();
/** People who guard the same place and warn each other. */
export interface Squad {
  id: string;
  members: Actor[];
  x: number;
  z: number;
  r: number;
  /** seconds they stay on their guard */ alarm: number;
  /** Who may hit the player right now, and until when. The others shoot past. */ turns: { a: Actor; till: number }[];
  /** how many at once */ max: number;
  /** who is on the way around the side */ flanker: { a: Actor; till: number } | null;
  /** when the next grenade may fly */ nade: number;
  /** when an officer may call in mortars again; Infinity: never */ mortar: number;
  onAlarm?: (by: Actor, t: Actor) => void;
}
export const newSquad = (id: string, x: number, z: number, r: number, o: Partial<Squad> = {}): Squad => ({
  id,
  members: [],
  x,
  z,
  r,
  alarm: 0,
  turns: [],
  max: 2,
  flanker: null,
  nade: 4,
  mortar: Infinity,
  ...o,
});

/** Meridian soldier: stands guard, looks into noises, fights with the others, gives up when led too far away. */
export class Soldier extends Fighter {
  state: 'post' | 'patrol' | 'check' | 'combat' | 'return' = 'post';
  leash = 72;
  /** never leaves the spot while nothing happens */ stays = false;
  /** what they do with their time */ ease: string | null = null;
  private wait = 1 + R() * 5;
  private toX = 0;
  private toZ = 0;
  private rested = 0;
  private searchT = 0;
  private calling = 0;
  /** where the target was some seconds ago */ private was = new THREE.Vector3();
  private wasT = 0;
  constructor(
    m: Mind,
    a: Actor,
    readonly squad: Squad,
  ) {
    super(m, a);
    const l = a.level,
      s = a.unit?.skill ?? 0.45;
    this.acc = Math.min(0.88, s * 0.7 + 0.08 + l * 0.018);
    this.react = Math.max(0.28, 0.95 - s * 0.6 - l * 0.012);
    this.bold = Math.min(0.9, 0.25 + s * 0.4 + l * 0.015);
    this.sight = this.role === 'scope' ? 115 : 62;
    this.sly = this.role === 'rush' ? 0.6 : 0.3;
    // some carry the weapon on the back and pass the time
    if (this.role !== 'gun' && this.role !== 'scope' && R() < 0.4)
      this.ease = ['guard', 'foldarms', 'talk', 'phone', 'idle'][Math.floor(R() * 5)];
  }
  private wake() {
    const a = this.a;
    a.stow = false;
    a.talk = null;
  }
  protected override spotted(t: Actor) {
    const { a, sim, squad: s } = this;
    if (this.state !== 'combat' && sim.heard(a, 70)) sim.sfx('spotted', a.pos, 0.55, 0.92 + R() * 0.16);
    this.state = 'combat';
    this.wake();
    if (s.alarm <= 0) s.onAlarm?.(a, t);
    s.alarm = 20;
    const at = this.known.clone();
    for (const m of s.members) {
      const b = m.brain;
      if (m === a || !m.alive || !(b instanceof Soldier) || (b.target && b.lost < 3) || m.dist(a.pos) > 46) continue;
      sim.shots.later(0.3 + R() * 0.9, () => {
        if (m.alive && a.alive && t.alive) b.join(t, at);
      });
    }
  }
  /** Warned by the others. */
  join(t: Actor, at: THREE.Vector3) {
    this.tell(t, at);
    this.state = 'combat';
    this.wake();
  }
  override hunt(t: Actor) {
    super.hunt(t);
    this.state = 'combat';
    this.wake();
  }
  protected override alarmed(at: THREE.Vector3) {
    if (this.state === 'combat' || this.state === 'return') return;
    if (this.a.dist(at) > 90) return;
    this.state = 'check';
    this.wake();
    this.wait = 0.4 + R() * 1.2;
  }
  /** Two or three of them mean it, the rest make noise. */
  protected override turn(t: Actor): boolean {
    this.wild = false;
    if (t.kind !== 'player') return true;
    const { a, squad: s } = this,
      now = this.sim.time;
    s.turns = s.turns.filter((x) => x.till > now && x.a.alive);
    if (s.turns.some((x) => x.a === a)) return true;
    if (now >= this.rested && s.turns.length < s.max) {
      const l = this.role === 'scope' ? 4 : 1.7 + R() * 1.5;
      s.turns.push({ a, till: now + l });
      this.rested = now + l + 0.8 + R() * 1.2;
      return true;
    }
    if (this.role === 'scope' || this.role === 'lob') return false;
    this.wild = true;
    return true;
  }
  protected override mayFlank() {
    const s = this.squad,
      now = this.sim.time;
    if (s.flanker && s.flanker.a !== this.a && s.flanker.a.alive && s.flanker.till > now) return false;
    s.flanker = { a: this.a, till: now + 10 };
    return true;
  }
  /** Grenades for whoever sits still, and mortars if an officer has the time to ask for them. */
  private more(dt: number) {
    const { a, sim, squad: s } = this,
      t = this.target;
    if (!t || a.helpless) return;
    this.wasT -= dt;
    if (this.wasT <= 0) {
      this.wasT = 5;
      this.was.copy(this.known);
    }
    const d = a.dist(this.known),
      sits = this.known.distanceTo(this.was) < 4 && this.wasT < 2.5;
    if (
      a.unit?.frags &&
      sim.time > s.nade &&
      d > 9 &&
      d < 27 &&
      a.meleeT <= 0 &&
      !a.motion &&
      this.lost < 8 &&
      ((!this.sees && this.lost > 1.2) || sits)
    ) {
      s.nade = sim.time + 10 + R() * 9;
      a.intent.aim.copy(this.known).setY(this.known.y + 0.1);
      sim.thrown.throw(a, 'frag');
      return;
    }
    if (this.calling > 0) {
      this.calling -= dt;
      a.intent.fire = false;
      if (this.calling <= 0) {
        sim.sfx('radio_out', a.pos, 0.6);
        sim.support.mortar(a, this.known.clone());
      }
      return;
    }
    if (a.unit?.id === 'officer' && sim.time > s.mortar && sits && d > 24 && this.lost < 10 && t.kind === 'player') {
      s.mortar = sim.time + 34 + R() * 20;
      this.calling = 2.6;
      a.view?.left('call', 0.9);
      sim.sfx('radio_in', a.pos, 0.8);
    }
  }
  override update(dt: number) {
    const { a, sim, squad: s } = this,
      i = a.intent;
    if (!a.alive || a.helpless) {
      i.fire = false;
      i.mx = i.mz = 0;
      return;
    }
    const p = sim.player;
    if (p && a.dist(p.pos) > 170 && !this.target) {
      i.mx = i.mz = 0;
      return;
    }
    this.perceive(dt);
    s.alarm = Math.max(0, s.alarm - dt / Math.max(1, s.members.length));
    if (this.target) {
      const out = Math.hypot(a.pos.x - s.x, a.pos.z - s.z);
      if (this.lost > 18 || out > this.leash) {
        this.forget();
        this.state = 'return';
      } else {
        this.state = 'combat';
        // nothing where they thought: try the corners nearby
        this.searchT -= dt;
        if (this.lost > 7 && this.searchT <= 0) {
          this.searchT = 3.5 + R() * 2;
          const q = this.nav.nearest(this.known.x + (R() - 0.5) * 22, this.known.z + (R() - 0.5) * 22, 4);
          if (q) this.known.set(q.x, a.pos.y, q.z);
        }
        this.fight(dt);
        this.more(dt);
        return;
      }
    }
    i.fire = i.ads = i.crouch = i.sprint = false;
    if (this.flee(dt)) {
      a.alert = true;
      return;
    }
    if (this.state === 'combat') this.state = 'return';
    if (this.notice > 0.4 && this.state !== 'check') {
      this.state = 'check';
      this.wake();
      this.wait = 0.7 + R();
    }
    switch (this.state) {
      case 'check':
        this.check(dt);
        return;
      case 'return':
        a.alert = s.alarm > 0;
        if (a.hp < a.maxHp && this.lost > 5) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * dt * 0.1);
        if (this.go(a.home.x, a.home.z, dt, { near: 1.2, pace: a.alert ? 0.7 : 0.34 })) this.state = 'post';
        return;
      case 'patrol':
        a.alert = s.alarm > 0;
        if (this.go(this.toX, this.toZ, dt, { near: 1.2, pace: 0.3 })) {
          this.state = 'post';
          this.wait = 3 + R() * 7;
        }
        return;
    }
    // on guard
    a.alert = s.alarm > 0;
    i.mx = i.mz = 0;
    if (a.alert) this.wake();
    else if (this.ease && a.dist(a.home) < 2.5) {
      a.stow = true;
      a.talk = this.ease;
    }
    const yaw = a.data.yaw as number | undefined;
    if (yaw !== undefined && a.dist(a.home) < 2.5) this.face(yaw + Math.sin(sim.time * 0.35 + a.id) * 0.5, dt, 1.6);
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 4 + R() * 8;
    if (this.stays || this.post || (this.ease && !a.alert)) return;
    const q = R() * 6.283,
      r = 3 + R() * s.r;
    this.toX = s.x + Math.sin(q) * r;
    this.toZ = s.z + Math.cos(q) * r;
    if (this.nav.walkable(this.toX, this.toZ)) this.state = 'patrol';
    else this.wait = 0.4;
  }
  /** Something was there. */
  private check(dt: number) {
    const { a } = this,
      i = a.intent;
    a.alert = true;
    this.lookAt(this.heard, dt, 5);
    this.wait -= dt;
    if (this.wait > 0 || this.notice > 0.7 || this.post) {
      i.mx = i.mz = 0;
      if (this.post && this.heardT <= 0) this.state = 'post';
      return;
    }
    if (this.heardT <= 0 || Math.hypot(this.heard.x - this.squad.x, this.heard.z - this.squad.z) > this.leash) {
      this.state = 'return';
      return;
    }
    if (this.go(this.heard.x, this.heard.z, dt, { near: 3, pace: 0.42 })) this.look(dt);
  }
}

/** On our side: a squadmate for good, or two riflemen for half a minute. */
export class Ally extends Fighter {
  private left = false;
  private goneT = 0;
  /** where they walk, seen from whoever they follow */ slot: [number, number];
  constructor(
    m: Mind,
    a: Actor,
    protected owner: Actor,
    /** seconds they stay */ public ttl = Infinity,
    n = 0,
  ) {
    super(m, a);
    this.acc = 0.66;
    this.react = 0.35;
    this.bold = 0.55;
    this.sight = 80;
    this.keen = 2;
    this.slot = [n % 2 ? 2.6 : -2.6, -1.8 - Math.floor(n / 2) * 2.2];
  }
  override update(dt: number) {
    const { a, sim, owner: o } = this,
      i = a.intent;
    if (!a.alive) return;
    this.ttl -= dt;
    if (this.ttl <= 0 || o.removed) this.left = true;
    if (a.helpless) {
      i.fire = false;
      i.mx = i.mz = 0;
      return;
    }
    if (this.left) {
      // off they go, back to where they came from
      this.goneT += dt;
      i.fire = i.ads = i.crouch = false;
      a.alert = false;
      const q = Math.atan2(a.pos.x - o.pos.x, a.pos.z - o.pos.z);
      this.go(a.pos.x + Math.sin(q) * 14, a.pos.z + Math.cos(q) * 14, dt, { sprint: true });
      if (this.goneT > 7 || (this.goneT > 1.5 && !a.view?.seen)) sim.despawn(a);
      return;
    }
    const seen = o.intent.target;
    if (seen && o.lastFire < 1.2 && seen !== this.target && sim.hostileTo(a, seen)) this.tell(seen, seen.pos);
    this.perceive(dt);
    const d = a.dist(o.pos);
    if (d > 70 && !a.view?.seen) this.catchUp();
    if (this.target && this.lost < 6 && d < 34) {
      if (this.engages(this.target)) {
        this.fight(dt);
        return;
      }
      this.leaveCover();
    }
    i.fire = i.ads = false;
    if (this.flee(dt)) return;
    a.alert = o.lastFire < 6 || o.lastHurt < 6 || (!!this.target && this.lost < 6);
    i.crouch = o.low && d < 9;
    const f = o.facing(v),
      x = o.pos.x + f.z * this.slot[0] + f.x * this.slot[1],
      z = o.pos.z - f.x * this.slot[0] + f.z * this.slot[1],
      off = Math.hypot(x - a.pos.x, z - a.pos.z),
      still = Math.hypot(o.vel.x, o.vel.z) < 1;
    // while the leader stands, any place nearby will do
    if (still && d < 7 && this.giveWay(o, dt)) return;
    if (still ? d > 7 : off > 1.8)
      this.go(x, z, dt, { near: still ? 2 : 1, sprint: d > 9 || (o.intent.sprint && d > 4), pace: i.crouch ? 1 : d < 5 ? 0.7 : 1 });
    else {
      this.stop();
      // everybody watches the side they stand on
      this.face(o.yaw + ((a.pos.x - o.pos.x) * f.z > (a.pos.z - o.pos.z) * f.x ? 0.7 : -0.7), dt, 2.5);
    }
  }
  /** Is this the moment to open fire? */
  protected engages(_t: Actor) {
    return true;
  }
  /** Left behind too far: turns up again behind the back of whoever they follow. */
  private catchUp() {
    const { a, owner: o, nav } = this,
      f = o.facing(v);
    for (let k = 0; k < 5; k++) {
      const x = o.pos.x - f.x * (14 + k * 3) + (R() - 0.5) * 8,
        z = o.pos.z - f.z * (14 + k * 3) + (R() - 0.5) * 8;
      if (!nav.walkable(x, z) || !nav.straight(x, z, o.pos.x, o.pos.z)) continue;
      this.sim.world.physics.place(a.pos, x, z, o.pos.y);
      a.vel.set(0, 0, 0);
      this.stop();
      return;
    }
  }
}

/** People at the base: at work, or turning to whoever comes close. */
export class Civil extends Brain {
  private wait = R() * 5;
  private to: { x: number; z: number } | null = null;
  stay = true;
  idle: string | null = null;
  override update(dt: number) {
    const a = this.a,
      i = a.intent,
      p = this.sim.player;
    if (!p || a.dist(p.pos) > 90) {
      i.mx = i.mz = 0;
      return;
    }
    // whoever leans on something or kneels in front of it stays with it until spoken to
    const held = this.idle === 'rail' || this.idle === 'kneel';
    if ((a.data.talking || (a.dist(p.pos) < 4.5 && !held)) && !this.to) {
      this.lookAt(p.pos, dt, 4);
      i.mx = i.mz = 0;
      a.talk = a.data.talking ? 'talk' : this.idle;
      return;
    }
    a.talk = this.idle;
    if (this.stay) {
      i.mx = i.mz = 0;
      this.face((a.data.yaw as number) ?? a.yaw, dt, 2);
      return;
    }
    if (this.to) {
      a.talk = null;
      if (this.go(this.to.x, this.to.z, dt, { near: 0.9, pace: 0.26 })) {
        this.to = null;
        this.wait = 3 + R() * 7;
      }
      return;
    }
    i.mx = i.mz = 0;
    this.wait -= dt;
    if (this.wait > 0) return;
    const q = R() * 6.283,
      r = 2 + R() * 9,
      x = a.home.x + Math.sin(q) * r,
      z = a.home.z + Math.cos(q) * r;
    if (this.nav.straight(a.pos.x, a.pos.z, x, z)) this.to = { x, z };
    else this.wait = 0.5;
  }
}
