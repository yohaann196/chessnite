import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { Mind } from './brain';
import { Soldier, type Squad } from './soldier';

const R = Math.random;
/** One thing a leader does that one has to answer. `run` returns how long it keeps them busy. */
interface Attack {
  name: string;
  /** seconds between two of them */ cd: number;
  /** distances at which it makes sense */ min: number;
  max: number;
  /** 0 from the start, 1 below two thirds, 2 below one third */ phase: number;
  /** seconds until all of it has happened; only then are they out of breath */ whole?: number;
  run: (b: Leader, t: Actor) => number;
}
const flat = (b: Leader, t: Actor) => new THREE.Vector3(t.pos.x - b.a.pos.x, 0, t.pos.z - b.a.pos.z).normalize();
/** Several things thrown at once, spread out sideways. */
function fan(b: Leader, t: Actor, kind: 'frag' | 'charge' | 'smoke' | 'flash', n: number, wide: number, long = 0) {
  const a = b.a,
    d = flat(b, t);
  for (let i = 0; i < n; i++)
    b.mind.sim.shots.later(0.35 + i * 0.16, () => {
      if (!a.alive || a.helpless) return;
      const k = i - (n - 1) / 2;
      a.intent.aim.set(t.pos.x - d.z * k * wide + d.x * k * long, t.pos.y + 0.2, t.pos.z + d.x * k * wide + d.z * k * long);
      b.mind.sim.thrown.throw(a, kind);
    });
}
const LIST: Record<string, Attack[]> = {
  // collects tolls on every road and shoots from the hip
  nottingham: [
    {
      name: 'Flash and rush',
      cd: 11,
      min: 6,
      max: 22,
      phase: 0,
      whole: 3.2,
      run: (b, t) => {
        const { sim } = b.mind,
          a = b.a;
        fan(b, t, 'flash', 1, 0);
        // the flash goes off after two seconds
        for (const w of [2.25, 2.75])
          sim.shots.later(w, () => {
            if (!a.alive || a.helpless || a.motion || a.dist(t.pos) < 5) return;
            const d = flat(b, t);
            a.intent.mx = d.x;
            a.intent.mz = d.z;
            sim.abilities.dash(a, 14, 0.34, 0.1);
          });
        return 0.9;
      },
    },
    { name: 'Satchels', cd: 14, min: 8, max: 26, phase: 0, run: (b, t) => (fan(b, t, 'charge', 3, 3.4), 1.1) },
    { name: 'Steel plate', cd: 18, min: 6, max: 30, phase: 1, run: (b) => (b.mind.sim.abilities.cover(b.a, 'barricade'), 0.7) },
  ],
  // burns what he cannot carry
  bluebeard: [
    {
      name: 'Fire line',
      cd: 12,
      min: 5,
      max: 34,
      phase: 0,
      run: (b, t) => {
        b.a.view?.gesture('call', 1.4);
        b.mind.sim.support.firebreak(b.a, flat(b, t));
        return 1.1;
      },
    },
    { name: 'Broadside', cd: 13, min: 10, max: 28, phase: 0, run: (b, t) => (fan(b, t, 'frag', 4, 4), 1.2) },
    {
      name: 'Smoke screen',
      cd: 20,
      min: 6,
      max: 40,
      phase: 1,
      run: (b) => {
        const a = b.a;
        b.mind.sim.zones.add({ kind: 'smoke', x: a.pos.x, y: a.pos.y, z: a.pos.z, r: 6, life: 8, src: a });
        b.mind.sim.sfx('hiss', a.pos, 0.9);
        b.aside();
        return 0.3;
      },
    },
  ],
  // hunts one person at a time, from far away
  ahab: [
    {
      name: 'Harpoon',
      cd: 8,
      min: 10,
      max: 95,
      phase: 0,
      run: (b, t) => {
        const { sim } = b.mind,
          a = b.a,
          T = 1.6,
          to = new THREE.Vector3();
        sim.sfx('armed', a.pos, 0.9);
        sim.abilities.run(
          T,
          (_dt, at) => {
            if (!a.alive || a.helpless || !t.alive) return;
            // the light follows until a moment before the shot
            if (at < T - 0.35) t.centre(to);
            a.intent.aim.copy(to);
            const from = sim.muzzle(a, new THREE.Vector3()),
              d = to.clone().sub(from),
              l = d.length(),
              // it ends on them, or behind them once they have got out of the way
              far = t.centre(new THREE.Vector3()).distanceTo(to) < 0.5 ? l : l + 30,
              h = sim.world.physics.raycast(from, d.normalize(), far);
            sim.fx.ribbons.add(
              from,
              from.clone().addScaledVector(d, h?.dist ?? far),
              0.012,
              0.012,
              at > T - 0.35 ? '#ffb4a4' : '#ff4a36',
              0.05,
              at > T - 0.35 ? 3.2 : 1.6,
              0.8,
              false,
            );
          },
          () => {
            if (!a.alive || a.helpless) return;
            const g = a.gun;
            g.mag = Math.max(1, g.mag);
            const k = a.dmgMul;
            a.dmgMul = k * 1.7;
            a.intent.ads = true;
            sim.shots.fire(a, 1);
            a.dmgMul = k;
            a.fireT = 1.2;
          },
        );
        return T + 0.3;
      },
    },
    {
      name: 'Ranging fire',
      cd: 16,
      min: 14,
      max: 100,
      phase: 0,
      run: (b, t) => {
        b.a.view?.left('call', 1);
        b.mind.sim.support.mortar(b.a, t.pos.clone());
        return 1;
      },
    },
    {
      name: 'Depth charges',
      cd: 14,
      min: 8,
      max: 26,
      phase: 1,
      run: (b, t) => (fan(b, t, 'charge', 4, 3, 1.2), 1.2),
    },
  ],
  // walks through walls, mostly by shooting them down first
  mordred: [
    {
      name: 'Suppressing fire',
      cd: 10,
      min: 5,
      max: 42,
      phase: 0,
      run: (b, t) => {
        const { sim } = b.mind,
          a = b.a,
          T = 3.4,
          s = R() < 0.5 ? -1 : 1,
          mid = Math.atan2(t.pos.x - a.pos.x, t.pos.z - a.pos.z),
          far = a.dist(t.pos),
          y = t.pos.y + 0.95;
        a.gun.mag = a.gun.w.mag;
        a.reloadT = 0;
        b.sweep = {
          t: 0,
          dur: T,
          at: (k) =>
            new THREE.Vector3(
              a.pos.x + Math.sin(mid + s * (0.55 - k * 1.1)) * far,
              y,
              a.pos.z + Math.cos(mid + s * (0.55 - k * 1.1)) * far,
            ),
        };
        sim.sfx('order', a.pos, 0.8);
        return T;
      },
    },
    {
      name: 'Shoulder charge',
      cd: 9,
      min: 3.5,
      max: 14,
      phase: 0,
      run: (b, t) => {
        const { sim } = b.mind,
          a = b.a;
        sim.sfx('ram', a.pos, 0.5, 0.7);
        sim.shots.later(0.55, () => {
          if (!a.alive || a.helpless || a.motion) return;
          const d = flat(b, t);
          a.intent.mx = d.x;
          a.intent.mz = d.z;
          sim.abilities.ram(a);
        });
        return 1.4;
      },
    },
    {
      name: 'Barrage',
      cd: 18,
      min: 10,
      max: 60,
      phase: 1,
      run: (b, t) => {
        b.a.view?.gesture('call', 1.2);
        b.mind.sim.support.barrage(b.a, flat(b, t));
        return 1.2;
      },
    },
  ],
  // never does himself what somebody else can do
  moriarty: [
    {
      name: 'Air strike',
      cd: 14,
      min: 8,
      max: 90,
      phase: 0,
      run: (b, t) => {
        const d = flat(b, t),
          q = R() < 0.5 ? d : new THREE.Vector3(d.z, 0, -d.x);
        b.a.view?.left('call', 1.1);
        b.mind.sim.support.strafe(b.a, t.pos.clone().addScaledVector(t.vel, 0.6), q);
        return 1.2;
      },
    },
    {
      name: 'Drones',
      cd: 13,
      min: 5,
      max: 48,
      phase: 0,
      run: (b) => {
        for (let i = 0; i < 2 + (b.phase > 1 ? 1 : 0); i++)
          b.mind.sim.shots.later(i * 0.9, () => b.a.alive && b.mind.sim.support.hunter(b.a));
        return 0.8;
      },
    },
    {
      name: 'Gone',
      cd: 21,
      min: 0,
      max: 60,
      phase: 1,
      run: (b) => {
        const a = b.a,
          { sim } = b.mind;
        sim.sfx('blackout', a.pos, 1);
        sim.zones.add({ kind: 'smoke', x: a.pos.x, y: a.pos.y, z: a.pos.z, r: 5, life: 6, src: a });
        sim.status(a, 'ghost', 5, 0, a);
        b.aside();
        return 0.2;
      },
    },
    {
      name: 'Cruise missile',
      cd: 24,
      min: 12,
      max: 120,
      phase: 2,
      run: (b, t) => {
        b.a.view?.left('call', 1);
        b.mind.sim.support.missile(b.a, t.pos.clone());
        return 1.2;
      },
    },
  ],
};

/** A named leader: three phases, and attacks that announce themselves. */
export class Leader extends Soldier {
  phase = 0;
  /** stands still and looks until the camera is done */ hold = false;
  active = false;
  onPhase: ((b: Leader, n: number) => void) | null = null;
  onAttack: ((name: string) => void) | null = null;
  /** aims along this instead of at anybody */ sweep: { t: number; dur: number; at: (k: number) => THREE.Vector3 } | null = null;
  private next = 4;
  private cds = new Map<string, number>();
  private busy = 0;
  /** seconds until the last big move has cost its breath; negative: none open */ private wind = -1;
  constructor(m: Mind, a: Actor, squad: Squad) {
    super(m, a, squad);
    this.sight = 90;
    this.keen = 3;
    this.leash = 90;
    this.ease = null;
    this.stays = true;
    this.bold = 0.8;
  }
  get mind() {
    return this.m;
  }
  /** Somewhere else, unseen. */
  aside() {
    this.tactic = 'flank';
    this.planT = 6;
    this.leaveCover();
  }
  protected override spotted(t: Actor) {
    super.spotted(t);
    this.active = true;
  }
  override update(dt: number) {
    const { a, sim } = this,
      i = a.intent;
    if (!a.alive) return;
    if (this.hold) {
      i.mx = i.mz = 0;
      i.fire = i.jump = i.sprint = i.crouch = false;
      a.alert = true;
      a.stow = false;
      a.talk = null;
      const p = this.target ?? sim.player;
      if (p) this.lookAt(p.pos, dt, 7);
      return;
    }
    const k = a.hp / a.maxHp,
      ph = k < 0.33 ? 2 : k < 0.66 ? 1 : 0;
    if (ph > this.phase && this.target) {
      this.phase = ph;
      this.next = 1.5;
      this.sweep = null;
      this.acc = Math.min(0.9, this.acc + 0.05);
      sim.zones.add({ kind: 'smoke', x: a.pos.x, y: a.pos.y, z: a.pos.z, r: 4.5, life: 4.5, src: a });
      sim.sfx('hiss', a.pos, 0.8);
      this.aside();
      this.onPhase?.(this, ph);
    }
    for (const [n, c] of this.cds) this.cds.set(n, c - dt);
    if (this.state === 'return') {
      this.active = false;
      this.phase = 0;
      this.sweep = null;
    }
    const t = this.target;
    if (!t || this.state !== 'combat' || a.helpless) {
      this.sweep = null;
      super.update(dt);
      return;
    }
    this.next -= dt;
    this.busy -= dt;
    if (this.wind > 0) this.wind = Math.max(0, this.wind - dt);
    if (this.sweep) {
      const s = this.sweep;
      s.t += dt;
      const at = s.at(Math.min(1, s.t / s.dur));
      a.alert = true;
      i.mx = i.mz = 0;
      i.sprint = i.crouch = false;
      i.aim.copy(at);
      i.ads = true;
      i.fire = s.t > 0.55;
      this.lookAt(at, dt, 9);
      if (s.t >= s.dur) this.sweep = null;
      return;
    }
    if (this.busy > 0 && !a.motion) {
      this.perceive(dt, false);
      this.aim(dt);
      i.mx = i.mz = 0;
      i.sprint = i.crouch = i.fire = false;
      a.alert = true;
      return;
    }
    // every big move costs breath: that is the moment to hit
    if (this.wind === 0 && !a.motion && a.body.grounded) {
      this.wind = -1;
      sim.status(a, 'open', 2.1 - this.phase * 0.3);
      return;
    }
    if (this.next <= 0 && this.sees && !a.motion) {
      const d = a.dist(t.pos),
        l = (LIST[a.look] ?? []).filter((x) => x.phase <= this.phase && d >= x.min && d <= x.max && (this.cds.get(x.name) ?? 0) <= 0);
      if (l.length) {
        const x = l[Math.floor(R() * l.length)];
        this.onAttack?.(x.name);
        this.busy = x.run(this, t);
        const whole = Math.max(this.busy, x.whole ?? 0);
        this.wind = x.name === 'Gone' || x.name === 'Smoke screen' ? -1 : whole;
        this.cds.set(x.name, x.cd * (1 - this.phase * 0.14));
        this.next = whole + 4.6 - this.phase * 0.7 + R() * 1.6;
        return;
      }
    }
    super.update(dt);
  }
}
