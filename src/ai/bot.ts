import * as THREE from 'three';
import type { Actor, ItemId, MatId } from '../actors/actor';
import { COST, type BuildSystem } from '../build/build';
import type { Items } from '../combat/items';
import type { Chest, Loot, Pickup } from '../modes/loot';
import type { Mind } from './brain';
import { Fighter } from './fighter';
import type { P2 } from './nav';

/** The ground that is not shelled yet, where it is moving, and what it costs to stand outside. */
export interface Zone {
  x: number;
  z: number;
  r: number;
  nx: number;
  nz: number;
  nr: number;
  shrink: boolean;
  /** seconds until it starts or stops moving */ t: number;
  dps: number;
  on: boolean;
}
/** What a round offers the squads. */
export interface Match {
  zone: Zone;
  loot: Loot;
  build: BuildSystem;
  items: Items;
  /** cases that can be reached on foot, and who is heading there */ chests: { c: Chest; by: number; /** where to stand */ at: P2 }[];
  open(c: Chest, by: Actor): void;
  floor(x: number, z: number): P2 | null;
  /** somebody has been patched up */ helped(who: Actor, by: Actor): void;
}
const R = Math.random,
  v = new THREE.Vector3(),
  MATS: MatId[] = ['stone', 'wood', 'metal'];

/** Somebody from another squad, or from your own: lands, finds equipment, stays with the others, fights whoever turns up. */
export class Rival extends Fighter {
  state: 'drop' | 'loot' | 'fight' | 'heal' | 'move' | 'roam' | 'follow' | 'help' = 'drop';
  /** the squad, first one leads */ mates: Actor[] = [];
  /** somebody on the ground who needs them */ help: Actor | null = null;
  helpT = 0;
  private decide = 0;
  private chest: Match['chests'][number] | null = null;
  private pick: Pickup | null = null;
  private openT = 0;
  private wallT = 2;
  private want: P2 | null = null;
  private wantKey = '';
  private avoid = new Map<Chest | Pickup, number>();
  private lootT = 0;
  /** seconds after landing in which equipment comes first */ settle = 8 + R() * 8;
  constructor(
    m: Mind,
    a: Actor,
    readonly skill: number,
    private g: Match,
    private drop: P2,
  ) {
    super(m, a);
    this.acc = 0.3 + skill * 0.42;
    this.react = 1.05 - skill * 0.65;
    this.bold = 0.25 + skill * 0.55;
    this.sight = 66 + skill * 24;
    this.keen = 1.3 + skill;
    this.sly = 0.25 + skill * 0.3;
  }
  /** Whoever the others stay with: you, or the first one still standing. */
  get guide(): Actor | null {
    const l = this.mates.find((x) => x.alive && !x.removed);
    return l && l !== this.a ? l : null;
  }
  protected override alarmed() {
    // curiosity is a matter of character
    if (this.state === 'drop' || R() > 0.12 + this.bold * 0.3) this.heardT = 0;
  }
  protected override spotted(t: Actor) {
    const at = this.known.clone();
    for (const x of this.mates) {
      const b = x.brain;
      if (x === this.a || !x.alive || !(b instanceof Rival) || b.state === 'drop' || (b.target && b.lost < 4) || x.dist(this.a.pos) > 60)
        continue;
      this.sim.shots.later(0.4 + R() * 0.9, () => {
        if (x.alive && t.alive) b.tell(t, at);
      });
    }
  }
  /** Land there instead. */
  aimAt(x: number, z: number) {
    this.drop.x = x;
    this.drop.z = z;
  }
  private weak() {
    return this.a.hp + this.a.shield < 48 + (1 - this.bold) * 34;
  }
  private kit(): ItemId | null {
    const { inv, hp, maxHp, shield } = this.a;
    if (inv.med > 0 && hp < maxHp * 0.55) return 'med';
    if (inv.big > 0 && shield <= 50) return 'big';
    if (inv.mini > 0 && shield <= 48) return 'mini';
    if (inv.med > 0 && hp < maxHp * 0.7) return 'med';
    return null;
  }
  private choose() {
    const a = this.a,
      z = this.g.zone,
      out = z.on && Math.hypot(a.pos.x - z.x, a.pos.z - z.z) > z.r - 5,
      far = Math.hypot(a.pos.x - z.nx, a.pos.z - z.nz) - z.nr + 6,
      // the way there is never straight
      late = far > 0 && (z.shrink || z.t < far * 0.27 + 10),
      near = this.target ? a.dist(this.target.pos) : 99,
      fight = !!this.target && this.lost < 7 && near < this.sight * 1.3 && (this.settle <= 0 || near < 14 || a.lastHurt < 3),
      kit = this.kit(),
      l = this.guide,
      away = l ? a.dist(l.pos) : 0;
    if (a.using) this.state = 'heal';
    else if (out && !(fight && this.sees && near < 16)) this.state = 'move';
    else if (this.help && !this.help.alive && !(fight && this.sees && near < 22)) this.state = 'help';
    else if (fight && !(this.weak() && kit && !this.sees && a.lastHurt > 0.8)) this.state = 'fight';
    else if (kit && a.lastHurt > 2.2 && a.body.grounded) this.state = 'heal';
    else if (late && !l) this.state = 'move';
    else if (away > 44) this.state = 'follow';
    else if (this.find(l)) this.state = 'loot';
    else this.state = l ? 'follow' : 'roam';
  }
  private find(l: Actor | null): boolean {
    const a = this.a,
      now = this.sim.time,
      z = this.g.zone,
      inside = (x: number, y: number) =>
        (!z.on || Math.hypot(x - z.nx, y - z.nz) < z.nr || Math.hypot(x - z.x, y - z.z) < z.r - 30) &&
        (!l || Math.hypot(x - l.pos.x, y - l.pos.z) < 38);
    if (this.pick && (this.pick.dead || !this.g.loot.wants(a, this.pick.drop))) this.pick = null;
    if (this.chest?.c.opened) this.chest = null;
    let b = this.pick ? a.dist(this.pick.pos) : 1e9;
    for (const p of this.g.loot.pickups) {
      if (p.dead || !p.rest || p.drop.kind === 'cash' || p.drop.kind === 'thing') continue;
      const d = a.dist(p.pos);
      // what lies at your feet is yours
      if (l?.kind === 'player' && l.dist(p.pos) < 6 && p.age < 25) continue;
      if (
        d > 24 ||
        d >= b ||
        Math.abs(p.pos.y - a.pos.y) > 1.8 ||
        (this.avoid.get(p) ?? 0) > now ||
        !this.g.loot.wants(a, p.drop) ||
        !inside(p.pos.x, p.pos.z)
      )
        continue;
      b = d;
      this.pick = p;
    }
    if (this.pick || this.chest) return true;
    let bd = l ? 30 : 95;
    for (const e of this.g.chests) {
      if (e.c.opened || (e.by && e.by !== a.id) || (this.avoid.get(e.c) ?? 0) > now || (l?.kind === 'player' && l.dist(e.c.pos) < 14))
        continue;
      const d = a.dist(e.c.pos);
      if (d < bd && inside(e.c.pos.x, e.c.pos.z)) {
        bd = d;
        this.chest = e;
      }
    }
    if (!this.chest) return false;
    (this.chest as Match['chests'][number]).by = a.id;
    this.lootT = 0;
    return true;
  }
  /** Into the ground that stays quiet. */
  private move(dt: number) {
    const z = this.g.zone,
      k = `${z.nx | 0},${z.nz | 0}`;
    if (this.wantKey !== k || !this.want) {
      this.wantKey = k;
      const q = R() * 6.283,
        r = Math.sqrt(R()) * Math.max(0, z.nr - 9) * 0.85;
      this.want = this.g.floor(z.nx + Math.sin(q) * r, z.nz + Math.cos(q) * r) ?? { x: z.nx, z: z.nz };
    }
    if (this.go(this.want.x, this.want.z, dt, { sprint: true, near: 3 })) this.want = null;
  }
  /** Something to hide behind, where there is nothing. */
  private dig(t: Actor) {
    const a = this.a;
    if (this.wallT > 0 || !a.body.grounded || a.motion || this.spot) return;
    const m = MATS.find((x) => a.inv[x] >= COST);
    if (!m) {
      this.wallT = 3;
      return;
    }
    const s = this.g.build.spot(a, R() < 0.75 ? 'low' : 'wall', Math.atan2(t.pos.x - a.pos.x, t.pos.z - a.pos.z), 0);
    if (this.g.build.place(a, s, m)) {
      this.wallT = 5 + R() * 7;
      a.view?.gesture('interact', 2.6);
    } else this.wallT = 1.2;
  }
  override update(dt: number) {
    const a = this.a,
      i = a.intent;
    if (!a.alive) return;
    if (this.state === 'drop') {
      this.fall(dt);
      return;
    }
    if (a.helpless) {
      i.fire = false;
      i.mx = i.mz = 0;
      return;
    }
    const l = this.guide,
      seen = l?.kind === 'player' && l.lastFire < 1.2 ? l.intent.target : null;
    if (seen && seen !== this.target && this.sim.hostileTo(a, seen)) this.tell(seen, seen.pos);
    this.perceive(dt);
    this.wallT -= dt;
    this.settle -= dt;
    this.decide -= dt;
    if (this.decide <= 0) {
      this.decide = 0.28 + R() * 0.3;
      const was = this.state;
      this.choose();
      if (was === 'fight' && this.state !== 'fight') this.leaveCover();
    }
    i.fire = false;
    if (this.state !== 'fight') {
      a.alert = this.lost < 6 || a.lastHurt < 5;
      i.ads = i.crouch = false;
      if (this.state !== 'heal' && this.flee(dt)) return;
    }
    if (this.state !== 'heal' && a.using) this.g.items.cancel(a);
    if (this.state !== 'help') {
      this.helpT = 0;
      if (a.talk === 'kneel') a.talk = null;
    }
    switch (this.state) {
      case 'fight': {
        const t = this.target;
        if (!t) {
          this.state = 'roam';
          break;
        }
        const d = a.dist(t.pos);
        if (a.lastHurt < 0.5 && d > 9 && R() < dt * (0.4 + this.skill * 2)) this.dig(t);
        if (
          a.inv.bomb > 0 &&
          d < 26 &&
          d > 9 &&
          !a.motion &&
          a.meleeT <= 0 &&
          (this.lost > 1 || R() < 0.3) &&
          this.lost < 6 &&
          R() < dt * 0.3
        ) {
          i.aim.copy(this.known).setY(this.known.y + 0.1);
          this.g.items.use(a, 'bomb');
        }
        this.fight(dt);
        break;
      }
      case 'heal':
        this.heal(dt);
        break;
      case 'loot':
        this.looting(dt);
        break;
      case 'move':
        this.move(dt);
        break;
      case 'help':
        this.helping(dt);
        break;
      case 'follow':
        this.follow(dt);
        break;
      case 'roam':
        this.roam(dt);
        break;
    }
  }
  private heal(dt: number) {
    const a = this.a;
    this.stop();
    a.intent.crouch = true;
    if (this.target && this.lost < 8) {
      this.dig(this.target);
      this.face(Math.atan2(this.known.x - a.pos.x, this.known.z - a.pos.z), dt);
    }
    if (a.using) return;
    const p = this.kit();
    if (!p || !this.g.items.use(a, p)) {
      this.state = 'roam';
      this.decide = 0.1;
    }
  }
  private roam(dt: number) {
    if (this.heardT > 0) {
      if (this.go(this.heard.x, this.heard.z, dt, { sprint: this.bold > 0.55, near: 6 })) this.heardT = 0;
      return;
    }
    const z = this.g.zone,
      a = this.a;
    if (!this.want || this.wantKey !== 'roam') {
      this.wantKey = 'roam';
      const q = R() * 6.283,
        r = Math.sqrt(R()) * Math.max(4, Math.min(90, z.nr * 0.8)),
        home = z.nr < 300;
      this.want = this.g.floor((home ? z.nx : a.pos.x) + Math.sin(q) * r, (home ? z.nz : a.pos.z) + Math.cos(q) * r);
    }
    if (!this.want || this.go(this.want.x, this.want.z, dt, { near: 3, pace: 0.85 })) this.want = null;
  }
  private follow(dt: number) {
    const a = this.a,
      i = a.intent,
      l = this.guide;
    if (!l) {
      this.roam(dt);
      return;
    }
    const n = this.mates.indexOf(a),
      f = l.facing(v),
      s = n % 2 ? 3.4 : -3.4,
      b = -2 - Math.floor(n / 2) * 2.6,
      x = l.pos.x + f.z * s + f.x * b,
      z = l.pos.z - f.x * s + f.z * b,
      off = Math.hypot(x - a.pos.x, z - a.pos.z),
      still = Math.hypot(l.vel.x, l.vel.z) < 1;
    i.crouch = l.low && off < 9;
    // while the leader stands, any place nearby will do
    if (still && a.dist(l.pos) < 7 && this.giveWay(l, dt)) return;
    if (still ? a.dist(l.pos) > 7 : off > 2.4)
      this.go(x, z, dt, {
        near: still ? 2.4 : 1.2,
        sprint: off > 10 || (l.intent.sprint && off > 4),
        pace: i.crouch ? 1 : off < 5 ? 0.7 : 1,
      });
    else {
      i.mx = i.mz = 0;
      i.sprint = false;
      // everybody watches another way
      this.face(l.yaw + (n % 2 ? -1 : 1) * 0.8 + Math.sin(this.sim.time * 0.3 + a.id) * 0.5, dt, 2);
    }
  }
  /** Get somebody back on their feet. */
  private helping(dt: number) {
    const a = this.a,
      h = this.help;
    if (!h || h.alive) {
      this.decide = 0;
      this.follow(dt);
      return;
    }
    if (!this.go(h.pos.x, h.pos.z, dt, { near: 1.5, sprint: a.dist(h.pos) > 5 })) {
      this.helpT = 0;
      return;
    }
    this.face(Math.atan2(h.pos.x - a.pos.x, h.pos.z - a.pos.z), dt);
    a.talk = 'kneel';
    this.helpT += dt;
    if (this.helpT < 3.6) return;
    this.help = null;
    this.helpT = 0;
    a.talk = null;
    this.g.helped(h, a);
  }
  private looting(dt: number) {
    const a = this.a,
      p = this.pick;
    this.lootT += dt;
    if (p) {
      if (p.dead) {
        this.pick = null;
        return;
      }
      if (this.lootT > 9 || this.jams > 3) {
        this.avoid.set(p, this.sim.time + 40);
        this.pick = null;
        this.lootT = this.jams = 0;
        return;
      }
      this.go(p.pos.x, p.pos.z, dt, { near: 0.7 });
      if (a.dist(p.pos) < 1) {
        this.avoid.set(p, this.sim.time + 6);
        this.pick = null;
        this.lootT = 0;
      }
      return;
    }
    const e = this.chest;
    if (!e || e.c.opened) {
      this.chest = null;
      this.decide = 0;
      return;
    }
    if (this.lootT > 26 || this.jams > 6) {
      this.avoid.set(e.c, this.sim.time + 90);
      e.by = 0;
      this.chest = null;
      this.lootT = this.jams = 0;
      return;
    }
    const d = Math.hypot(a.pos.x - e.at.x, a.pos.z - e.at.z);
    if (d < 0.9 || (d < 2.2 && a.dist(e.c.pos) < 1.7)) {
      this.stop();
      this.face(Math.atan2(e.c.pos.x - a.pos.x, e.c.pos.z - a.pos.z), dt);
      this.openT += dt;
      if (this.openT > 0.6) {
        this.openT = 0;
        this.g.open(e.c, a);
        this.chest = null;
        this.decide = 0.9;
        this.lootT = 0;
      }
      return;
    }
    this.openT = 0;
    this.go(e.at.x, e.at.z, dt, { near: 0.8, sprint: d > 16 });
  }
  private fall(dt: number) {
    const a = this.a,
      i = a.intent;
    if (a.body.grounded || a.moveMode === 'swim' || (a.moveMode === 'ground' && a.age > 1)) {
      this.state = 'loot';
      this.decide = 0.4 + R() * 0.8;
      i.mx = i.mz = 0;
      return;
    }
    const dx = this.drop.x - a.pos.x,
      dz = this.drop.z - a.pos.z,
      d = Math.hypot(dx, dz) || 1,
      k = Math.min(1, d / 9);
    i.mx = (dx / d) * k;
    i.mz = (dz / d) * k;
    i.sprint = d < 30;
    // open the parachute early when a dive would fall short
    if (a.moveMode === 'dive' && a.age > 0.8 && d > (a.pos.y - 20) * 0.62 + 70) i.jump = true;
    if (d > 1) this.face(Math.atan2(dx, dz), dt, 3);
  }
}
