import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { EIGHT, FOUR } from '../combat/patterns';
import type { Sim } from '../combat/sim';
import type { Mark } from '../fx/marks';
import { Brain } from './brain';
import type { Nav } from './nav';

const R = Math.random,
  v = new THREE.Vector3();
/** People who guard the same place and warn each other. */
export interface Squad {
  id: string;
  members: Actor[];
  x: number;
  z: number;
  r: number;
  alarm: number;
  /** Who may shoot right now, and until when. The rest keep moving. */
  turns?: { a: Actor; till: number }[];
  /** How many may shoot at the player at once; grows with their level when left out. */
  max?: number;
}

/** Camp guard: patrols, spots, fights, gives up when led too far away. */
export class Soldier extends Brain {
  state: 'idle' | 'patrol' | 'combat' | 'return' = 'idle';
  private wait = R() * 4;
  private px = 0;
  private pz = 0;
  leash = 58;
  constructor(
    sim: Sim,
    nav: Nav,
    a: Actor,
    readonly squad: Squad,
  ) {
    super(sim, nav, a);
    const l = a.level;
    this.acc = Math.min(0.86, 0.22 + l * 0.035);
    this.cadence = Math.min(0.85, 0.34 + l * 0.024);
    this.react = Math.max(0.3, 0.95 - l * 0.035);
    this.bold = Math.min(0.9, 0.2 + l * 0.04);
    this.sight = 34 + l * 0.6;
  }
  protected override spotted(t: Actor) {
    this.squad.alarm = 9;
    if (this.state !== 'combat') {
      this.state = 'combat';
      this.sim.sfx('alert', this.a.pos, 0.6);
      this.sim.fx.particles.emit({
        sprite: 'brill',
        at: v.copy(this.a.pos).setY(this.a.pos.y + this.a.height + 0.5),
        vel: new THREE.Vector3(0, 0.6, 0),
        life: 0.9,
        size: 0.9,
        color: '#ffd23f',
        bright: 1.6,
        rot: 0,
        vary: 0,
      });
    }
    for (const m of this.squad.members) {
      const b = m.brain as Soldier | null;
      if (m !== this.a && m.alive && b && !b.target && m.dist(this.a.pos) < 34) {
        b.target = t;
        b.lost = 0.5;
        b.known.copy(t.pos);
        b.holdFire = 0.5 + R() * 0.6;
        b.state = 'combat';
      }
    }
  }
  override hunt(t: Actor) {
    super.hunt(t);
    this.state = 'combat';
  }
  /** A squad takes turns: two guns at a time early on, more of them later. */
  protected override pull(t: Actor, d: number, dt: number): boolean {
    if (t.kind !== 'player') return super.pull(t, d, dt);
    const now = this.sim.time,
      l = (this.squad.turns = (this.squad.turns ?? []).filter((x) => x.till > now && x.a.alive));
    if (!l.some((x) => x.a === this.a)) {
      if (!this.seesNow || now < this.rest || l.length >= (this.squad.max ?? Math.round(1.6 + this.a.level * 0.09))) {
        this.holdFire = Math.max(this.holdFire, 0.12);
        this.aimLine = 0;
        return false;
      }
      const s = 1.6 + R() * 1.4;
      l.push({ a: this.a, till: now + s });
      this.rest = now + s + 0.9 + R() * 0.8;
    }
    return super.pull(t, d, dt);
  }
  private rest = 0;
  /** Abilities need a turn as well, or a whole camp would go off at once. */
  protected override useAbility(t: Actor, d: number) {
    if (t.kind === 'player' && !this.squad.turns?.some((x) => x.a === this.a)) return;
    super.useAbility(t, d);
  }
  override update(dt: number) {
    const a = this.a,
      i = a.intent;
    if (!a.alive || a.helpless) {
      i.fire = false;
      i.mx = i.mz = 0;
      return;
    }
    const p = this.sim.player;
    const near = !p || a.dist(p.pos) < 120;
    if (!near && !this.target) {
      i.mx = i.mz = 0;
      return;
    }
    this.perceive(dt);
    const fromHome = Math.hypot(a.pos.x - this.squad.x, a.pos.z - this.squad.z);
    if (this.state === 'combat') {
      if (!this.target || this.lost > 9 || fromHome > this.leash) {
        this.state = 'return';
        this.target = null;
        this.lost = 99;
        a.alert = false;
        i.fire = false;
      } else {
        this.fight(this.target, dt);
        return;
      }
    }
    i.fire = false;
    a.alert = false;
    if (this.target && this.lost < 1) {
      this.state = 'combat';
      return;
    }
    if (this.state === 'return') {
      if (a.hp < a.maxHp) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * dt * 0.12);
      if (this.go(a.home.x, a.home.z, dt, { near: 2, pace: 0.9 })) this.state = 'idle';
      return;
    }
    if (this.state === 'patrol') {
      if (this.go(this.px, this.pz, dt, { near: 1.2, pace: 0.34 })) {
        this.state = 'idle';
        this.wait = 2 + R() * 5;
      }
      return;
    }
    i.mx = i.mz = 0;
    this.wait -= dt;
    if (this.wait <= 0) {
      const q = R() * 6.283,
        r = 3 + R() * this.squad.r;
      this.px = this.squad.x + Math.sin(q) * r;
      this.pz = this.squad.z + Math.cos(q) * r;
      if (this.nav.walkable(this.px, this.pz)) this.state = 'patrol';
      else this.wait = 0.4;
    }
  }
}

/** Summoned friend: stays with its owner and attacks whatever they fight. */
export class Ally extends Brain {
  constructor(
    sim: Sim,
    nav: Nav,
    a: Actor,
    private owner: Actor,
    public ttl: number,
  ) {
    super(sim, nav, a);
    this.acc = 0.72;
    this.cadence = 0.7;
    this.react = 0.25;
    this.sight = 34;
    this.bold = 0.6;
  }
  override update(dt: number) {
    const a = this.a,
      i = a.intent,
      o = this.owner;
    if (!a.alive) return;
    this.ttl -= dt;
    if (this.ttl <= 0 || !o.alive || o.removed) {
      this.sim.fx.particles.emit({
        sprite: ['smoke', 'orb'],
        n: 12,
        at: a.centre(v),
        box: 0.4,
        spray: 1.4,
        life: 0.7,
        size: 0.7,
        grow: 1.6,
        color: a.skin.shot.color,
        alpha: 0.6,
        glow: 0.5,
      });
      this.sim.despawn(a);
      return;
    }
    if (a.helpless) {
      i.fire = false;
      return;
    }
    if (o.intent.target && o.lastFire < 1 && this.sim.hostileTo(a, o.intent.target)) {
      this.target = o.intent.target;
      this.lost = Math.min(this.lost, 1);
    }
    this.perceive(dt);
    const d = a.dist(o.pos);
    if (d > 45) {
      a.pos.set(o.pos.x + 1.5, o.pos.y + 0.3, o.pos.z + 1.5);
      a.vel.set(0, 0, 0);
    }
    if (this.target && this.lost < 3 && d < 26) {
      this.fight(this.target, dt);
      return;
    }
    a.alert = false;
    i.fire = false;
    if (d > 4) this.go(o.pos.x, o.pos.z, dt, { near: 3.4, sprint: d > 11 });
    else {
      i.mx = i.mz = 0;
      this.face(o.yaw, dt, 3);
    }
  }
}

type Attack = { name: string; cd: number; min: number; max: number; phase: number; run: (b: Boss, t: Actor) => number };
const RED = '#ff3b4a';
/** Light a line of squares, then let it go off. */
function squares(b: Boss, cells: { x: number; z: number }[], delay: number, dmg: number, size = 1.7) {
  const s = b.sim_,
    a = b.a_,
    marks: Mark[] = [];
  for (const c of cells) marks.push(s.fx.marks.add('tile', c.x, c.z, size, RED, delay + 0.15, { fade: 0.15 }));
  s.sfx('telegraph', a.pos, 0.8);
  s.shots.later.push({
    t: delay,
    go: () => {
      if (!a.alive) return;
      const seen = new Set<number>();
      for (const [i, c] of cells.entries()) {
        const y = s.world.physics.floor(c.x, a.pos.y + 2, c.z, 3, 12);
        v.set(c.x, y + 0.6, c.z);
        if (i % 2 === 0)
          s.fx.particles.emit({
            sprite: ['burst', 'flare'],
            at: v,
            life: 0.25,
            size: 2.6,
            grow: 1.4,
            color: a.skin.shot.color2,
            color2: a.skin.shot.color,
            bright: 1.8,
          });
        s.fx.particles.emit({
          sprite: 'streak',
          n: 3,
          at: v,
          box: 0.8,
          up: 9,
          life: 0.45,
          size: 0.22,
          color: a.skin.shot.color,
          bright: 2.2,
          stretch: 0.25,
        });
        for (const t of [...s.enemies(a, c, size * 1.05)]) {
          if (seen.has(t.id) || Math.abs(t.pos.y - y) > 2.2 || Math.abs(t.pos.x - c.x) > size + 0.3 || Math.abs(t.pos.z - c.z) > size + 0.3)
            continue;
          seen.add(t.id);
          s.damage(t, dmg * a.dmgMul, {
            src: a,
            kind: 'ability',
            ability: 'boss',
            knock: new THREE.Vector3((t.pos.x - a.pos.x) * 0.3, 5, (t.pos.z - a.pos.z) * 0.3).clampLength(0, 9),
          });
        }
      }
      s.sfx('squares', a.pos, 0.9);
      s.fx.onShake?.(a.pos, 0.5);
    },
  });
}
const line = (b: Boss, dirs: { x: number; z: number }[], n: number, step = 3.4, from = 1) =>
  dirs.flatMap((d) =>
    Array.from({ length: n }, (_, k) => ({ x: b.a_.pos.x + d.x * step * (k + from), z: b.a_.pos.z + d.z * step * (k + from) })),
  );
const ATTACKS: Record<string, Attack[]> = {
  knight: [
    {
      name: 'Knight move',
      cd: 7,
      min: 5,
      max: 26,
      phase: 0,
      run: (b, t) => {
        const s = b.sim_,
          a = b.a_,
          x = t.pos.x + t.vel.x * 0.5,
          z = t.pos.z + t.vel.z * 0.5;
        s.fx.marks.add('disc', x, z, 5, RED, 1, { fade: 0.1 });
        s.sfx('telegraph', a.pos, 0.8);
        a.view?.act('flipstart', 1.3);
        s.shots.later.push({
          t: 0.35,
          go: () => {
            if (!a.alive) return;
            const T = 0.62;
            const f = new THREE.Vector3((x - a.pos.x) / T, 0, (z - a.pos.z) / T);
            a.motion = {
              kind: 'leap',
              t: 0,
              dur: 9,
              vel: f,
              ghost: false,
              tick: () => {
                a.vel.x = f.x;
                a.vel.z = f.z;
              },
              end: () => {
                a.vel.x = a.vel.z = 0;
                const p = a.pos.clone().setY(a.pos.y + 0.6);
                s.splash(a, p, 5, 46 * a.dmgMul, { kind: 'ability', knock: new THREE.Vector3(9, 6, 0), height: 3 });
                s.fx.explosion(p, 3.6, a.skin.shot.color, a.skin.shot.color2);
                s.fx.marks.add('cracks', a.pos.x, a.pos.z, 5, a.skin.shot.color, 2.2);
                s.fx.tiles(a.pos.x, a.pos.z, 8, a.skin.shot.color);
                s.sfx('stomp', a.pos, 1);
                s.fx.onShake?.(a.pos, 0.7);
              },
            };
            a.vel.set(f.x, 21 * T * 0.5 + 0.4, f.z);
            a.body.grounded = false;
          },
        });
        return 1.6;
      },
    },
    {
      name: 'Eight ways to jump',
      cd: 12,
      min: 0,
      max: 22,
      phase: 1,
      run: (b) => {
        const c: { x: number; z: number }[] = [];
        for (const [i, j] of [
          [1, 2],
          [2, 1],
          [2, -1],
          [1, -2],
          [-1, -2],
          [-2, -1],
          [-2, 1],
          [-1, 2],
        ])
          for (let k = 1; k <= 2; k++) c.push({ x: b.a_.pos.x + i * 3.6 * k, z: b.a_.pos.z + j * 3.6 * k });
        squares(b, c, 1.05, 40, 2);
        b.a_.view?.gesture('call', 1.4);
        return 1.3;
      },
    },
  ],
  bishop: [
    {
      name: 'Long diagonal',
      cd: 8,
      min: 0,
      max: 34,
      phase: 0,
      run: (b) => {
        squares(
          b,
          line(
            b,
            EIGHT.filter((e) => e.diagonal),
            9,
            3.4 / Math.SQRT1_2 / 1.4142,
          ),
          1.05,
          38,
          1.75,
        );
        b.a_.view?.gesture('slam', 1.2);
        return 1.3;
      },
    },
    {
      name: 'Light squares only',
      cd: 13,
      min: 0,
      max: 26,
      phase: 1,
      run: (b, t) => {
        const s = 5,
          cx = Math.floor(t.pos.x / s),
          cz = Math.floor(t.pos.z / s),
          odd = R() < 0.5 ? 0 : 1,
          c: { x: number; z: number }[] = [];
        for (let i = -3; i <= 3; i++)
          for (let j = -3; j <= 3; j++)
            if (Math.abs((cx + i + cz + j) % 2) === odd) c.push({ x: (cx + i + 0.5) * s, z: (cz + j + 0.5) * s });
        squares(b, c, 1.5, 34, 2.45);
        b.a_.view?.gesture('call', 1.1);
        return 1.6;
      },
    },
  ],
  rook: [
    {
      name: 'Rank and file',
      cd: 8,
      min: 0,
      max: 40,
      phase: 0,
      run: (b) => {
        squares(b, line(b, FOUR, 11), 1.05, 42, 1.75);
        b.a_.view?.gesture('slam', 1.2);
        return 1.3;
      },
    },
    {
      name: 'Closing walls',
      cd: 14,
      min: 0,
      max: 26,
      phase: 1,
      run: (b, t) => {
        const c: { x: number; z: number }[] = [],
          h = R() < 0.5;
        for (let k = -6; k <= 6; k++)
          for (const o of [-1, 1])
            c.push(h ? { x: t.pos.x + k * 3.4, z: t.pos.z + o * 4.6 } : { x: t.pos.x + o * 4.6, z: t.pos.z + k * 3.4 });
        for (let k = -6; k <= 6; k++) c.push(h ? { x: t.pos.x + k * 3.4, z: t.pos.z } : { x: t.pos.x, z: t.pos.z + k * 3.4 });
        squares(b, c.slice(0, 26), 0.95, 34, 1.75);
        b.sim_.shots.later.push({
          t: 0.75,
          go: () => {
            if (b.a_.alive) squares(b, c.slice(26), 0.85, 42, 1.75);
          },
        });
        return 1.7;
      },
    },
  ],
  queen: [
    {
      name: 'Every direction',
      cd: 8,
      min: 0,
      max: 36,
      phase: 0,
      run: (b) => {
        squares(
          b,
          line(b, R() < 0.5 ? FOUR : EIGHT.filter((e) => e.diagonal).map((e) => ({ x: e.x * 1.2, z: e.z * 1.2 })), 9),
          0.95,
          40,
          1.75,
        );
        b.a_.view?.gesture('slam', 1.3);
        return 1.2;
      },
    },
    {
      name: 'Royal storm',
      cd: 13,
      min: 0,
      max: 26,
      phase: 1,
      run: (b) => {
        const s = b.sim_,
          a = b.a_;
        for (let k = 0; k < 4; k++)
          s.shots.later.push({
            t: 0.3 + k * 0.42,
            go: () => {
              if (a.alive) s.abilities.starburst(a, a.centre(new THREE.Vector3()).setY(a.pos.y + 1.3), 22 * a.dmgMul, 'boss');
            },
          });
        a.view?.act('dance', 1.6);
        return 2;
      },
    },
  ],
  king: [
    {
      name: 'One square at a time',
      cd: 7,
      min: 0,
      max: 24,
      phase: 0,
      run: (b, t) => {
        const c: { x: number; z: number }[] = [];
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (i || j) c.push({ x: t.pos.x + i * 4, z: t.pos.z + j * 4 });
        squares(b, [...c, { x: t.pos.x, z: t.pos.z }], 1.0, 44, 2);
        b.a_.view?.gesture('call', 1.3);
        return 1.1;
      },
    },
    {
      name: 'All ranks, all files',
      cd: 11,
      min: 0,
      max: 40,
      phase: 1,
      run: (b) => {
        squares(b, line(b, FOUR, 10), 1.0, 40, 1.75);
        b.sim_.shots.later.push({
          t: 0.8,
          go: () => {
            if (b.a_.alive)
              squares(
                b,
                line(
                  b,
                  EIGHT.filter((e) => e.diagonal).map((e) => ({ x: e.x * 1.4, z: e.z * 1.4 })),
                  8,
                ),
                0.9,
                40,
                1.75,
              );
          },
        });
        b.a_.view?.gesture('slam', 1.1);
        return 1.9;
      },
    },
    {
      name: 'Zugzwang',
      cd: 16,
      min: 0,
      max: 30,
      phase: 2,
      run: (b, t) => {
        const s = 5,
          cx = Math.floor(b.a_.pos.x / s),
          cz = Math.floor(b.a_.pos.z / s);
        for (const [n, odd] of [0, 1].entries())
          b.sim_.shots.later.push({
            t: n * 1.35,
            go: () => {
              if (!b.a_.alive) return;
              const c: { x: number; z: number }[] = [];
              for (let i = -4; i <= 4; i++)
                for (let j = -4; j <= 4; j++)
                  if (Math.abs((cx + i + cz + j) % 2) === odd) c.push({ x: (cx + i + 0.5) * s, z: (cz + j + 0.5) * s });
              squares(b, c, 1.25, 38, 2.45);
            },
          });
        void t;
        return 2.8;
      },
    },
  ],
  pawn: [],
};
/** Named boss: a big piece with telegraphed board attacks and three phases. */
export class Boss extends Soldier {
  phase = 0;
  private atk = 3;
  private cds = new Map<string, number>();
  private lockT = 0;
  private tired = false;
  /** on show: stand still and stare until the camera is done */ hold = false;
  active = false;
  onPhase: ((b: Boss, n: number) => void) | null = null;
  onAttack: ((name: string) => void) | null = null;
  arena = 34;
  adds: ((b: Boss, n: number) => void) | null = null;
  constructor(sim: Sim, nav: Nav, a: Actor, squad: Squad) {
    super(sim, nav, a, squad);
    this.sight = 40;
    this.fov = -1;
    this.leash = 60;
    this.acc = 0.62;
    this.cadence = 0.55;
    this.react = 0.7;
    this.bold = 0.9;
  }
  get sim_() {
    return this.sim;
  }
  get a_() {
    return this.a;
  }
  protected override spotted(t: Actor) {
    super.spotted(t);
    this.active = true;
  }
  override update(dt: number) {
    const a = this.a;
    if (!a.alive) return;
    const k = a.hp / a.maxHp,
      ph = k < 0.33 ? 2 : k < 0.66 ? 1 : 0;
    if (ph > this.phase && this.state === 'combat') {
      this.phase = ph;
      this.onPhase?.(this, ph);
      this.adds?.(this, ph);
      this.atk = 1.2;
      this.sim.fx.explosion(a.centre(new THREE.Vector3()), 4.5, a.skin.shot.color, a.skin.shot.color2, false);
      this.sim.fx.tiles(a.pos.x, a.pos.z, 14, a.skin.shot.color, 0.9);
      this.sim.sfx('phase', a.pos, 1);
      this.sim.splash(a, a.pos, 7, 6, { kind: 'ability', knock: new THREE.Vector3(12, 6, 0) });
      this.cadence = Math.min(0.9, this.cadence + 0.12);
      a.speedMul = 1 + ph * 0.1;
    }
    for (const [n, c] of this.cds) this.cds.set(n, c - dt);
    if (this.state === 'return' || this.state === 'idle') {
      this.active = this.state === 'return' ? false : this.active;
      if (this.state === 'return') this.phase = 0;
    }
    if (this.hold && this.target) {
      a.intent.mx = a.intent.mz = 0;
      a.intent.fire = a.intent.jump = a.intent.sprint = false;
      a.alert = true;
      this.face(Math.atan2(this.target.pos.x - a.pos.x, this.target.pos.z - a.pos.z), dt, 9);
      return;
    }
    if (this.state === 'combat' && this.target && !a.helpless) {
      this.atk -= dt;
      this.lockT -= dt;
      if (this.lockT > 0) {
        a.intent.mx = a.intent.mz = 0;
        a.intent.fire = false;
        a.alert = true;
        this.aimAt(this.target, dt);
        return;
      }
      // every big move costs breath: stand still, take more damage
      if (this.tired && !a.motion && a.body.grounded) {
        this.tired = false;
        this.sim.status(a, 'open', 2 - this.phase * 0.25);
        return;
      }
      if (this.atk <= 0 && this.seesNow && !a.motion) {
        const d = a.dist(this.target.pos);
        const l = (ATTACKS[a.piece] ?? []).filter(
          (x) => x.phase <= this.phase && d >= x.min && d <= x.max && (this.cds.get(x.name) ?? 0) <= 0,
        );
        if (l.length) {
          const x = l[Math.floor(R() * l.length)];
          this.onAttack?.(x.name);
          this.lockT = x.run(this, this.target);
          this.tired = true;
          this.cds.set(x.name, x.cd * (1 - this.phase * 0.14));
          this.atk = this.lockT + 2 + (2.6 - this.phase * 0.6) + R() * 1.4;
          return;
        }
      }
    }
    super.update(dt);
  }
}

/** Townsfolk: stand around, wander a little, look at whoever comes close. */
export class Villager extends Brain {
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
    const d = a.dist(p.pos);
    if (d < 5.5 && !this.to) {
      this.face(Math.atan2(p.pos.x - a.pos.x, p.pos.z - a.pos.z), dt, 4);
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
      if (this.go(this.to.x, this.to.z, dt, { near: 0.9, pace: 0.24 })) {
        this.to = null;
        this.wait = 3 + R() * 7;
      }
      return;
    }
    i.mx = i.mz = 0;
    this.wait -= dt;
    if (this.wait <= 0) {
      const q = R() * 6.283,
        r = 2 + R() * 8,
        x = a.home.x + Math.sin(q) * r,
        z = a.home.z + Math.cos(q) * r;
      if (this.nav.straight(a.pos.x, a.pos.z, x, z)) this.to = { x, z };
      else this.wait = 0.5;
    }
  }
}
