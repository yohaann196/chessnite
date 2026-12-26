import type { Actor, ItemId, MatId } from '../actors/actor';
import { COST, type BuildSystem } from '../build/build';
import type { Items } from '../combat/items';
import type { Sim } from '../combat/sim';
import type { Chest, Loot, Pickup } from '../modes/loot';
import { Brain } from './brain';
import type { Nav, P2 } from './nav';

/** The safe circle, where it is heading, and what it costs to stand outside. */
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
/** What the match offers its bots. */
export interface Match {
  zone: Zone;
  loot: Loot;
  build: BuildSystem;
  items: Items;
  /** chests that can be reached on foot, and who is heading there */ chests: { c: Chest; by: number }[];
  open(c: Chest, by: Actor): void;
  floor(x: number, z: number): P2 | null;
}
const R = Math.random;

/** A Battle Royale opponent: drops, loots, heals, builds cover, runs from the storm and fights whoever it meets. */
export class RoyaleBot extends Brain {
  state: 'drop' | 'loot' | 'fight' | 'heal' | 'rotate' | 'roam' = 'drop';
  private decide = 0;
  private chest: { c: Chest; by: number } | null = null;
  private pick: Pickup | null = null;
  private openT = 0;
  private wallT = 2;
  private want: P2 | null = null;
  private wantKey = '';
  private heardT = 0;
  private hearX = 0;
  private hearZ = 0;
  private avoid = new Map<Chest | Pickup, number>();
  private lootT = 0;
  private cheer = 0;
  /** seconds after landing in which looting comes first */ private settle = 9 + R() * 10;
  constructor(
    sim: Sim,
    nav: Nav,
    a: Actor,
    readonly skill: number,
    private m: Match,
    private drop: P2,
  ) {
    super(sim, nav, a);
    this.acc = 0.26 + skill * 0.42;
    this.cadence = 0.34 + skill * 0.46;
    this.react = 1 - skill * 0.6;
    this.bold = 0.25 + skill * 0.55;
    this.sight = 52 + skill * 16;
    this.fov = -0.05;
  }
  /** Somebody is shooting nearby. */
  hear(x: number, z: number) {
    if (this.state === 'drop' || this.target || R() > 0.1 + this.bold * 0.25) return;
    this.hearX = x + (R() - 0.5) * 16;
    this.hearZ = z + (R() - 0.5) * 16;
    this.heardT = 7;
  }
  won() {
    this.cheer = 2.4;
  }
  private weak() {
    return this.a.hp + this.a.shield < 48 + (1 - this.bold) * 34;
  }
  private potion(): ItemId | null {
    const { inv, hp, maxHp, shield, maxShield } = this.a;
    if (inv.med > 0 && hp < maxHp * 0.55) return 'med';
    if (inv.big > 0 && shield <= maxShield - 45) return 'big';
    if (inv.mini > 0 && shield <= 25) return 'mini';
    if (inv.med > 0 && hp < maxHp * 0.7) return 'med';
    return null;
  }
  private choose() {
    const a = this.a,
      z = this.m.zone,
      out = z.on && Math.hypot(a.pos.x - z.x, a.pos.z - z.z) > z.r - 5,
      dn = Math.hypot(a.pos.x - z.nx, a.pos.z - z.nz) - z.nr + 6;
    const late = z.on && dn > 0 && (z.shrink || z.t < dn / 5.2 + 7);
    const near = this.target ? a.dist(this.target.pos) : 99,
      fight = !!this.target && this.lost < 6 && near < this.sight * 1.3 && (this.settle <= 0 || near < 9 || a.lastHurt < 3);
    const pot = this.potion();
    if (a.using) this.state = 'heal';
    else if (out && !(fight && this.seesNow && a.dist(this.target!.pos) < 14)) this.state = 'rotate';
    else if (fight && !(this.weak() && pot && !this.seesNow && a.lastHurt > 0.8)) this.state = 'fight';
    else if (pot && a.lastHurt > 2.2 && a.body.grounded) this.state = 'heal';
    else if (late) this.state = 'rotate';
    else if (this.findLoot()) this.state = 'loot';
    else this.state = 'roam';
  }
  private findLoot(): boolean {
    const a = this.a,
      now = this.sim.time,
      z = this.m.zone;
    const inside = (x: number, zz: number) => !z.on || Math.hypot(x - z.nx, zz - z.nz) < z.nr || Math.hypot(x - z.x, zz - z.z) < z.r - 30;
    if (this.pick && (this.pick.dead || !this.m.loot.wants(a, this.pick.drop))) this.pick = null;
    if (this.chest?.c.opened) this.chest = null;
    let b = this.pick ? a.dist(this.pick.pos) : 1e9;
    for (const p of this.m.loot.pickups) {
      if (p.dead || !p.rest || p.drop.kind === 'coins' || p.drop.kind === 'key') continue;
      const d = a.dist(p.pos);
      if (
        d > 24 ||
        d >= b ||
        Math.abs(p.pos.y - a.pos.y) > 1.8 ||
        (this.avoid.get(p) ?? 0) > now ||
        !this.m.loot.wants(a, p.drop) ||
        !inside(p.pos.x, p.pos.z)
      )
        continue;
      b = d;
      this.pick = p;
    }
    if (this.pick) return true;
    if (this.chest) return true;
    let bd = 95;
    for (const e of this.m.chests) {
      if (e.c.opened || (e.by && e.by !== a.id) || (this.avoid.get(e.c) ?? 0) > now) continue;
      const d = a.dist(e.c.pos);
      if (d < bd && inside(e.c.pos.x, e.c.pos.z)) {
        bd = d;
        this.chest = e;
      }
    }
    if (this.chest) {
      (this.chest as { by: number }).by = a.id;
      this.lootT = 0;
      return true;
    }
    return false;
  }
  private rotateTo(dt: number) {
    const z = this.m.zone,
      k = `${z.nx | 0},${z.nz | 0}`;
    if (this.wantKey !== k || !this.want) {
      this.wantKey = k;
      const q = R() * 6.283,
        r = Math.sqrt(R()) * Math.max(0, z.nr - 9) * 0.85;
      this.want = this.m.floor(z.nx + Math.sin(q) * r, z.nz + Math.cos(q) * r) ?? { x: z.nx, z: z.nz };
    }
    if (this.go(this.want.x, this.want.z, dt, { sprint: true, near: 3 })) this.want = null;
  }
  private cover(t: Actor) {
    const a = this.a;
    if (this.wallT > 0 || !a.body.grounded || a.motion) return;
    const m = (['wood', 'stone', 'marble'] as MatId[]).find((x) => a.inv[x] >= COST);
    if (!m) {
      this.wallT = 3;
      return;
    }
    const yaw = Math.atan2(t.pos.x - a.pos.x, t.pos.z - a.pos.z),
      s = this.m.build.spot(a, 'wall', yaw, 0);
    if (this.m.build.place(a, s, m)) {
      this.wallT = 4.5 + R() * 6;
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
    this.perceive(dt);
    this.wallT -= dt;
    this.heardT -= dt;
    this.settle -= dt;
    this.decide -= dt;
    if (this.decide <= 0) {
      this.decide = 0.28 + R() * 0.3;
      this.choose();
    }
    i.fire = false;
    if (this.state !== 'fight') a.alert = false;
    if (this.state !== 'heal' && a.using) this.m.items.cancel(a);
    if (this.cheer > 0) {
      this.cheer -= dt;
      if (!this.target && a.body.grounded && this.state !== 'rotate') {
        a.emote = 'dance';
        this.stop();
        return;
      }
      this.cheer = 0;
    }
    if (a.emote) a.emote = null;
    switch (this.state) {
      case 'fight': {
        const t = this.target;
        if (!t) {
          this.state = 'roam';
          break;
        }
        if (a.lastHurt < 0.5 && a.dist(t.pos) > 7 && R() < dt * (0.5 + this.skill * 2.4)) this.cover(t);
        if (a.inv.bomb > 0 && this.seesNow && a.dist(t.pos) < 24 && a.dist(t.pos) > 7 && R() < dt * 0.22) {
          this.aimAt(t, dt);
          this.m.items.use(a, 'bomb');
        }
        this.fight(t, dt);
        break;
      }
      case 'heal': {
        this.stop();
        if (this.target && this.lost < 8) {
          this.cover(this.target);
          this.face(Math.atan2(this.known.x - a.pos.x, this.known.z - a.pos.z), dt);
        }
        if (!a.using) {
          const p = this.potion();
          if (!p || !this.m.items.use(a, p)) {
            this.state = 'roam';
            this.decide = 0.1;
          }
        }
        break;
      }
      case 'loot':
        this.looting(dt);
        break;
      case 'rotate':
        this.rotateTo(dt);
        break;
      case 'roam': {
        if (this.heardT > 0) {
          if (this.go(this.hearX, this.hearZ, dt, { sprint: this.bold > 0.55, near: 6 })) this.heardT = 0;
          break;
        }
        const z = this.m.zone;
        if (!this.want || this.wantKey !== 'roam') {
          this.wantKey = 'roam';
          const q = R() * 6.283,
            r = Math.sqrt(R()) * Math.max(4, Math.min(90, z.nr * 0.8));
          this.want = this.m.floor((z.nr < 300 ? z.nx : a.pos.x) + Math.sin(q) * r, (z.nr < 300 ? z.nz : a.pos.z) + Math.cos(q) * r);
        }
        if (!this.want || this.go(this.want.x, this.want.z, dt, { near: 3, pace: 0.85 })) this.want = null;
        break;
      }
    }
  }
  private looting(dt: number) {
    const a = this.a;
    this.lootT += dt;
    const p = this.pick;
    if (p) {
      if (p.dead) {
        this.pick = null;
        return;
      }
      if (this.lootT > 9) {
        this.avoid.set(p, this.sim.time + 40);
        this.pick = null;
        this.lootT = 0;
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
    if (this.lootT > 26) {
      this.avoid.set(e.c, this.sim.time + 90);
      e.by = 0;
      this.chest = null;
      this.lootT = 0;
      return;
    }
    const d = a.dist(e.c.pos);
    if (d < 2.2) {
      this.stop();
      this.face(Math.atan2(e.c.pos.x - a.pos.x, e.c.pos.z - a.pos.z), dt);
      this.openT += dt;
      if (this.openT > 0.6) {
        this.openT = 0;
        this.m.open(e.c, a);
        this.chest = null;
        this.decide = 0.9;
        this.lootT = 0;
      }
      return;
    }
    this.openT = 0;
    this.go(e.c.pos.x, e.c.pos.z, dt, { near: 1.5, sprint: d > 16 });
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
    /* open the glider early when a dive would fall short */ if (a.moveMode === 'dive' && a.age > 0.8 && d > (a.pos.y - 20) * 0.62 + 70)
      i.jump = true;
    if (d > 1) this.face(Math.atan2(dx, dz), dt, 3);
  }
}
