import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { Interactable } from '../core/player';
import type { Game } from '../core/game';
import { HERO } from '../data/heroes';
import type { HeroId } from '../data/types';
import { UNIT } from '../data/units';
import { VOICE } from '../data/voices';
import { radio, toast, ui, type Task } from '../ui/state';
import type { Waypoint } from '../ui/overlay';
import type { Item } from '../world/scenery';
import { Chopper } from './chopper';
import type { Field } from './field';
import { placeLeader, wave } from './garrison';
import type { Pickup } from './loot';
import { clockText } from './shared';

export type At = [x: number, z: number];
/** What is said, one after the other: voice and words. */
export type Words = [who: string, text: string][];
/** Said face to face. One may ask back before it goes on. */
export interface Say {
  who: string;
  text: string;
  ask?: [question: string, answer: string][];
}
export interface Wave {
  /** seconds after the beginning */ t: number;
  units: string[];
  /** direction, in degrees: 0 south, 90 east, 180 north */ from?: number;
}
export interface Use {
  at: At;
  /** height above the ground */ up?: number;
  label: string;
  sub?: string;
  hold?: number;
  clip?: string;
  sound?: string;
  /** something to put there: model and turn in degrees */ model?: string;
  ry?: number;
  /** it is gone once it has been used */ gone?: boolean;
}
export interface Shot {
  /** metres above the ground are in the middle number */ from: [number, number, number];
  to?: [number, number, number];
  look: [number, number, number];
  look2?: [number, number, number];
  fov?: number;
  t: number;
}
interface Base {
  /** what the list says */ text: string;
  /** on the radio when it begins */ say?: Words;
  /** and when it is done */ then?: Words;
  /** clock of the day it jumps to when it begins */ hour?: number;
}
export type Step = Base &
  (
    | { do: 'go'; at: At; r?: number }
    | { do: 'clear'; id: string }
    | { do: 'use'; on: Use[] }
    /** charges on whatever is called `what` near a place */
    | { do: 'plant'; what: string; at: At; r: number; n?: number; label: string }
    | { do: 'hold'; at: At; r: number; t: number; waves: Wave[] }
    | { do: 'leader'; unit: string; at: At; yaw?: number; guards?: string[]; hp?: number }
    /** an agent, or one of ours */
    | { do: 'free'; hero?: HeroId; unit?: string; name?: string; at: At; up?: number; yaw?: number; clip?: string; label?: string }
    /** `up`: how high the desk or crate it lies on can be */
    | { do: 'take'; id: string; name: string; model: string; at: At; up?: number; ry?: number }
    | { do: 'talk'; to: string; lines: Say[] }
    | { do: 'out'; at: At; yaw?: number; from?: number; t: number; waves?: Wave[] }
    | { do: 'film'; shots: Shot[] }
  );

/** The highest thing one could put something on, at most `up` metres above the ground: a desk, a crate, the floor of a house. */
export function rest(g: Game, [x, z]: At, up = 0.3) {
  const y = Math.max(0, g.world.island.field.at(x, z));
  return new THREE.Vector3(x, g.world.physics.floor(x, y + up, z, 0, up + 1), z);
}
/** A step while it is going on. */
export interface Live {
  /** true when it is done */ update(dt: number): boolean;
  things?(): Interactable[];
  ways(): Waypoint[];
  count?(): string;
  picked?(p: string): void;
  stop?(): void;
  /** nobody can be told to go anywhere else now */ film?: boolean;
}
const v = new THREE.Vector3(),
  RAD = Math.PI / 180;

/** Runs a list of steps, one after the other. */
export class Runner {
  i: number;
  private live: Live | null = null;
  private wait = 0;
  done = false;
  constructor(
    private f: Field,
    readonly title: string,
    readonly steps: Step[],
    private o: { from?: number; onStep?: (i: number) => void; onDone: () => void },
  ) {
    this.i = Math.min(o.from ?? 0, steps.length - 1);
    this.begin();
  }
  get step(): Step {
    return this.steps[this.i];
  }
  get film() {
    return !!this.live?.film;
  }
  private begin() {
    const s = this.step;
    if (s.hour !== undefined) this.f.setHour(s.hour);
    this.live = make(this.f, s);
    speak(s.say);
    this.show();
  }
  /** The same step from its beginning, after a defeat. */
  again() {
    if (this.done) return;
    this.live?.stop?.();
    this.live = make(this.f, this.step);
    this.wait = 0;
    this.show();
  }
  /** What the current step is about, without its enemies. */
  get place(): At | null {
    const s = this.step;
    return 'at' in s && s.at
      ? s.at
      : s.do === 'use'
        ? s.on[0].at
        : s.do === 'clear'
          ? [this.f.garrison(s.id).x, this.f.garrison(s.id).z]
          : null;
  }
  /** On to the next one, whatever is missing. For tests, and for a step that the world has already settled. */
  skip() {
    if (!this.done) this.finish();
  }
  private finish() {
    const s = this.step;
    this.live?.stop?.();
    this.live = null;
    speak(s.then);
    if (this.i + 1 >= this.steps.length) {
      this.done = true;
      this.show();
      this.o.onDone();
      return;
    }
    this.i++;
    // time to look at what one has done
    this.wait = s.do === 'go' || s.do === 'film' || s.do === 'talk' ? 0.2 : 1.1;
    if (s.do !== 'film' && s.do !== 'talk') this.f.g.audio.play('done', null, 0.5);
    this.o.onStep?.(this.i);
    this.show();
  }
  update(dt: number) {
    if (this.done) return;
    if (!this.live) {
      this.wait -= dt;
      if (this.wait <= 0) this.begin();
      return;
    }
    if (this.live.update(dt)) this.finish();
  }
  things() {
    return this.live?.things?.() ?? [];
  }
  ways() {
    return this.live?.ways() ?? [];
  }
  picked(id: string) {
    this.live?.picked?.(id);
  }
  stop() {
    this.live?.stop?.();
    this.live = null;
    this.done = true;
  }
  private key = '';
  show() {
    const t: Task | null = this.done
        ? null
        : {
            title: this.title,
            steps: this.steps
              .map((s, i) => ({
                text: s.text,
                done: i < this.i,
                now: i === this.i,
                count: i === this.i ? this.live?.count?.() || undefined : undefined,
              }))
              // films have nothing one could do
              .filter((s) => s.text),
          },
      key = t ? `${this.i}${t.steps.map((s) => s.count ?? '').join()}` : '';
    if (key === this.key) return;
    this.key = key;
    this.f.task(t);
  }
}
export function speak(w?: Words, now = false) {
  w?.forEach(([who, text], i) => {
    const p = VOICE[who];
    radio(p.name, p.look, text, now && !i);
  });
}
/** Things of that name standing around a place, nearest first. */
export const standing = (f: Field, name: string, [x, z]: At, r: number): Item[] =>
  f.g.world.scenery.items
    .filter((i) => i.name === name && Math.hypot(i.x - x, i.z - z) < r)
    .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));

function make(f: Field, s: Step): Live {
  const { g } = f,
    ground = (x: number, z: number) => g.world.island.field.at(x, z),
    spot = ([x, z]: At, up = 0) => new THREE.Vector3(x, Math.max(0, ground(x, z)) + up, z),
    // somebody else has arrived, not only you
    near = (a: At, r: number) => f.me.alive && Math.hypot(f.me.pos.x - a[0], f.me.pos.z - a[1]) < r,
    way = (a: At, label?: string, up = 1.8): Waypoint => ({
      x: a[0],
      y: Math.max(0, ground(a[0], a[1])) + up,
      z: a[1],
      tone: 'task',
      label,
    });
  switch (s.do) {
    case 'go':
      return { update: () => near(s.at, s.r ?? 10), ways: () => [way(s.at)] };
    case 'talk':
      return f.talkStep(s);
    case 'clear': {
      const d = f.garrison(s.id);
      let left = f.garrisons.left(s.id);
      return {
        update: () => (left = f.garrisons.left(s.id)) <= 0,
        ways: () => {
          const m = f.garrisons.men(s.id);
          // nobody has to search for the last ones
          if (m.length && left <= 3) return m.map((a) => ({ x: a.pos.x, y: a.pos.y + 2.2, z: a.pos.z, tone: 'foe' as const }));
          return near([d.x, d.z], d.r * 0.8) ? [] : [way([d.x, d.z])];
        },
        count: () => `${left} left`,
      };
    }
    case 'use': {
      const on = s.on.map((u) => {
        const p = spot(u.at, u.up ?? 0);
        let mesh: THREE.Object3D | null = null;
        if (u.model) {
          const e = g.world.scenery.geometry(u.model);
          mesh = e ? new THREE.Mesh(e.meshes[0], g.world.solidMat) : g.fx.flying.take(u.model);
          if (mesh) {
            // on whatever stands there, e.g. the crest of the dam
            mesh.position.copy(p).setY(g.world.physics.floor(p.x, p.y + 6, p.z, 0, 8) + (u.up ?? 0));
            p.y = mesh.position.y;
            mesh.rotation.y = (u.ry ?? 0) * RAD;
            mesh.castShadow = true;
            g.sim.root.add(mesh);
          }
        }
        return { u, p, mesh, done: false };
      });
      return {
        update: () => on.every((o) => o.done),
        ways: () => on.filter((o) => !o.done).map((o) => way(o.u.at, undefined, (o.u.up ?? 0) + 1.4)),
        count: () => (on.length > 1 ? `${on.filter((o) => o.done).length}/${on.length}` : ''),
        things: () =>
          on
            .filter((o) => !o.done)
            .map((o) => ({
              pos: o.p,
              r: 2.4,
              rank: 2,
              label: o.u.label,
              sub: o.u.sub,
              hold: o.u.hold ?? 1,
              clip: o.u.clip,
              use: () => {
                o.done = true;
                g.audio.play(o.u.sound ?? 'switch', o.p, 0.8);
                if (o.u.gone) o.mesh?.removeFromParent();
              },
            })),
        stop: () => on.forEach((o) => o.mesh?.removeFromParent()),
      };
    }
    case 'plant': {
      const on = standing(f, s.what, s.at, s.r)
        .filter((i) => !i.dead)
        .slice(0, s.n ?? 9)
        .map((it) => ({
          it,
          p: new THREE.Vector3(it.x, it.y, it.z),
          at: null as THREE.Vector3 | null,
          mesh: null as THREE.Object3D | null,
        }));
      let t = -1,
        beep = 0,
        next = 0,
        after = 0;
      const FUSE = 9;
      return {
        update: (dt) => {
          if (!on.length) return true;
          if (t < 0) {
            if (on.every((o) => o.at)) t = 0;
            return false;
          }
          const was = t;
          t += dt;
          if (t < FUSE) {
            beep -= dt;
            if (beep <= 0) {
              beep = t > FUSE - 3 ? 0.25 : 1;
              for (const o of on) {
                g.audio.play('bomb_tick', o.at!, 0.7, t > FUSE - 3 ? 1.2 : 1);
                g.fx.flash(o.at!, '#ff3b28', 4, 0.1, 4);
              }
            }
            return false;
          }
          if (was < FUSE) after = 0;
          if (next < on.length) {
            after -= dt;
            if (after <= 0) {
              const o = on[next++];
              o.mesh?.removeFromParent();
              f.blow(o.it, o.at!);
              after = 0.32 + Math.random() * 0.3;
            }
            return false;
          }
          after += dt;
          return after > 2.4;
        },
        ways: () => (t < 0 ? on.filter((o) => !o.at).map((o) => ({ x: o.p.x, y: o.p.y + 2.4, z: o.p.z, tone: 'task' as const })) : []),
        count: () => (t < 0 ? `${on.filter((o) => o.at).length}/${on.length}` : t < FUSE ? `Get clear: ${Math.ceil(FUSE - t)}` : ''),
        things: () =>
          t >= 0
            ? []
            : on
                .filter((o) => !o.at)
                .map((o) => ({
                  pos: o.p,
                  r: Math.max(2.2, o.it.size * 0.55 + 1.6),
                  rank: 2,
                  label: s.label,
                  hold: 1.6,
                  use: () => {
                    const a = f.me,
                      f0 = a.facing(new THREE.Vector3());
                    // where the hands are, against the side one stands at
                    o.at = new THREE.Vector3(a.pos.x + f0.x * 0.75, a.pos.y + 0.75, a.pos.z + f0.z * 0.75);
                    o.mesh = g.fx.flying.take('satchel');
                    if (o.mesh) {
                      o.mesh.position.copy(o.at);
                      o.mesh.rotation.y = a.yaw;
                      g.sim.root.add(o.mesh);
                    }
                    g.audio.play('stick', o.at, 0.8);
                    g.audio.play('armed', o.at, 0.7);
                  },
                })),
        stop: () => on.forEach((o) => o.mesh?.removeFromParent()),
      };
    }
    case 'hold': {
      let t = 0,
        on = false,
        n = 0,
        out = 0;
      const men: Actor[] = [];
      return {
        update: (dt) => {
          const here = near(s.at, s.r);
          if (!on) {
            on = here;
            return false;
          }
          if (here || !f.me.alive) out = 0;
          else if ((out += dt) > 1 && out - dt <= 1) toast('Get back to your position', 'foe');
          if (out < 1) t += dt;
          while (n < s.waves.length && s.waves[n].t <= t) {
            const w = s.waves[n++];
            men.push(
              ...wave(
                g,
                w.units,
                { x: s.at[0], z: s.at[1] },
                { level: f.tough, from: w.from === undefined ? undefined : w.from * RAD, hunt: f.me },
              ),
            );
          }
          return t >= s.t;
        },
        ways: () => (near(s.at, s.r) ? [] : [way(s.at)]),
        count: () => (on ? clockText(Math.max(0, Math.ceil(s.t - t))) : ''),
        stop: () => {
          // whoever is left goes home
          for (const a of men) if (a.alive && !a.view?.seen) g.sim.despawn(a);
        },
      };
    }
    case 'leader': {
      let l: ReturnType<typeof placeLeader> | null = null,
        dead = 0;
      const info = UNIT[s.unit],
        voice = VOICE[s.unit];
      return {
        update: (dt) => {
          if (!l) {
            if (near(s.at, 125)) {
              l = placeLeader(g, s.unit, s.at[0], s.at[1], { yaw: (s.yaw ?? 0) * RAD, level: f.tough, guards: s.guards, hp: s.hp });
              f.bossId = l.a.id;
              l.b.onAttack = (name) => {
                if (ui.boss.value) ui.boss.value = { ...ui.boss.value, attack: name };
              };
              l.b.onPhase = (_b, n) => f.leaderPhase(s.unit, n);
            }
            return false;
          }
          const { a, b } = l;
          if (!a.alive) {
            if (!dead) {
              ui.boss.value = null;
              f.bossId = -1;
              f.leaderDown(s.unit, a);
            }
            return (dead += dt) > 2.6;
          }
          const show = b.active && f.me.alive && a.dist(f.me.pos) < 110,
            k = Math.max(0, Math.round((a.hp / a.maxHp) * 100) / 100),
            was = ui.boss.value;
          if (!show) {
            if (was) ui.boss.value = null;
          } else if (!was || was.k !== k || was.phase !== b.phase || was.open !== a.helpless) {
            if (!was) f.leaderMeets(s.unit, a);
            ui.boss.value = { name: info.name, title: voice.role, k, phase: b.phase, attack: was?.attack ?? '', open: a.helpless };
          }
          return false;
        },
        ways: () => {
          if (l?.a.alive && (l.b.active || near([l.a.pos.x, l.a.pos.z], 40)))
            return [{ x: l.a.pos.x, y: l.a.pos.y + 2.3, z: l.a.pos.z, tone: 'foe', label: info.name }];
          return dead ? [] : [way(s.at)];
        },
        stop: () => {
          ui.boss.value = null;
          f.bossId = -1;
          if (l?.a.alive) for (const a of [l.a, ...l.guards]) if (!a.removed) g.sim.despawn(a);
        },
      };
    }
    case 'free': {
      let a: Actor | null = null,
        done = false;
      const p = spot(s.at),
        name = s.name ?? (s.hero ? HERO[s.hero].sign : 'your people');
      return {
        update: () => {
          if (!a && !done && near(s.at, 130)) {
            a = g.sim.spawn(
              { kind: 'npc', hero: s.hero, outfit: s.hero && f.dress(s.hero), unit: s.unit, name, team: 0 },
              s.at[0],
              s.at[1],
              rest(g, s.at, s.up ?? 0.9).y,
            );
            a.invulnerable = a.stow = true;
            a.yaw = (s.yaw ?? 0) * RAD;
            a.talk = s.clip ?? 'sittalk';
            p.copy(a.pos);
          }
          return done;
        },
        ways: () => [way(s.at, near(s.at, 34) ? name : undefined)],
        things: () =>
          a && !done
            ? [
                {
                  pos: p,
                  r: 2.4,
                  rank: 3,
                  label: s.label ?? `Cut ${name} loose`,
                  hold: 1.8,
                  use: () => {
                    done = true;
                    const { x, z } = a!.pos,
                      yaw = a!.yaw;
                    g.sim.despawn(a!);
                    a = null;
                    f.join(s.hero ?? null, x, z, yaw, s.unit, name);
                  },
                },
              ]
            : [],
        stop: () => {
          if (a && !a.removed) g.sim.despawn(a);
        },
      };
    }
    case 'take': {
      let got = false,
        p: Pickup | null = g.loot.drop(
          { kind: 'thing', id: s.id, name: s.name, model: s.model },
          rest(g, s.at, s.up).setY(rest(g, s.at, s.up).y + 0.02),
          0,
          s.ry === undefined ? Math.random() * 6 : s.ry * RAD,
        );
      return {
        update: () => got,
        ways: () => [way(s.at, undefined, (s.up ?? 0) + 1)],
        picked: (id) => {
          if (id === s.id) {
            got = true;
            p = null;
          }
        },
        stop: () => {
          if (p) p.dead = true;
        },
      };
    }
    case 'out': {
      let t = 0,
        phase: 'mark' | 'wait' | 'board' | 'off' = 'mark',
        c: Chopper | null = null,
        n = 0,
        smoke = 0,
        done = false;
      const from = (s.from ?? 0) * RAD,
        lz = spot(s.at),
        lead = 15;
      return {
        update: (dt) => {
          if (phase === 'mark') return false;
          t += dt;
          smoke -= dt;
          if (smoke <= 0 && t < s.t + 20 && phase !== 'off') {
            smoke = 0.12;
            g.fx.smoke(v.copy(lz).setY(lz.y + 0.2), 1.3, '#5d8a5a', 0.5);
          }
          while (s.waves && n < s.waves.length && s.waves[n].t <= t) {
            const w = s.waves[n++];
            wave(
              g,
              w.units,
              { x: s.at[0], z: s.at[1] },
              { level: f.tough, from: w.from === undefined ? undefined : w.from * RAD, hunt: f.me },
            );
          }
          if (!c && t >= s.t - lead) {
            c = f.chopper = new Chopper(g, { x: s.at[0], z: s.at[1], yaw: s.yaw === undefined ? undefined : s.yaw * RAD }, from);
            speak([['pilot', 'Longship One, on approach. Keep their heads down.']]);
          }
          if (phase === 'wait' && c?.landed) {
            phase = 'board';
            speak([['pilot', 'Wheels down. Get in, get in.']], true);
          }
          return done;
        },
        count: () => (phase === 'wait' ? clockText(Math.max(0, Math.ceil(s.t - t))) : ''),
        ways: () =>
          phase === 'board' && c
            ? [{ x: c.at.x, y: c.at.y + 2.4, z: c.at.z, tone: 'own', label: 'Helicopter' }]
            : near(s.at, 7)
              ? []
              : [way(s.at, 'Landing zone')],
        things: () =>
          phase === 'mark'
            ? [
                {
                  pos: lz,
                  r: 8,
                  rank: 2,
                  label: 'Throw smoke for the helicopter',
                  sub: `It takes ${s.t} seconds to get here`,
                  hold: 0.5,
                  use: () => {
                    phase = 'wait';
                    g.audio.play('throw', f.me.pos, 0.6);
                    g.sim.shots.later(0.6, () => g.audio.play('hiss', lz, 0.8));
                    f.me.view?.gesture('throw', 1.2);
                    speak([['pilot', 'I see your smoke. On my way.']]);
                    g.audio.music('ring', 2);
                  },
                },
              ]
            : phase === 'board' && c
              ? [
                  {
                    pos: c.at,
                    r: 5.2,
                    rank: 3,
                    label: 'Get in',
                    hold: 0.5,
                    use: () => {
                      phase = 'off';
                      done = true;
                    },
                  },
                ]
              : [],
        stop: () => {
          // a defeat sends it home, otherwise the film needs it
          if (!done) c?.remove();
        },
      };
    }
    case 'film': {
      let i = 0,
        t = 0;
      const up = ([x, h, z]: [number, number, number]) => new THREE.Vector3(x, Math.max(0, ground(x, z)) + h, z);
      let a = up(s.shots[0].from),
        b = s.shots[0].to ? up(s.shots[0].to) : a,
        l = up(s.shots[0].look),
        m = s.shots[0].look2 ? up(s.shots[0].look2) : l;
      const cut = () => {
        const q = s.shots[i];
        a = up(q.from);
        b = q.to ? up(q.to) : a;
        l = up(q.look);
        m = q.look2 ? up(q.look2) : l;
      };
      f.film(true);
      return {
        film: true,
        update: (dt) => {
          const q = s.shots[i],
            k = Math.min(1, t / q.t),
            e = k * k * (3 - 2 * k);
          f.shoot(v.lerpVectors(a, b, e), new THREE.Vector3().lerpVectors(l, m, e), q.fov ?? 40, t === 0);
          t += dt;
          if (t >= q.t || f.skipped()) {
            t = 0;
            if (++i >= s.shots.length) return true;
            cut();
          }
          return false;
        },
        ways: () => [],
        stop: () => f.film(false),
      };
    }
  }
}
