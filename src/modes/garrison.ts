import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { Leader } from '../ai/leader';
import { newSquad, Soldier, type Squad } from '../ai/soldier';
import type { Game } from '../core/game';
import { foeDmg, foeHp, type Garrison } from '../data/garrisons';
import { LAYOUT } from '../data/layout';
import { inView } from './shared';

const R = Math.random,
  RAD = Math.PI / 180,
  NEAR = 165,
  GONE = 235,
  /** seconds a siren goes on, and seconds until the next one */ HOWL = 17,
  QUIET = 100,
  up = new THREE.Vector3();
interface Post {
  x: number;
  z: number;
  /** degrees */ ry: number;
  kind: 'tower' | 'gun' | 'nest' | 'gate' | 'fire' | 'desk' | 'gear';
  taken?: boolean;
}
/** Where somebody stands: metres to the right and in front of what is there. */
const PLACE: Record<string, [kind: Post['kind'], side: number, front: number, turn: number]> = {
  watchtower: ['tower', 0, -0.2, 0],
  booth: ['gate', 1.6, 1.4, 0],
  boom: ['gate', 1.2, 1.6, 0],
  campfire: ['fire', 1.5, 0.4, -110],
  firepit: ['fire', 1.5, 0.4, -110],
  radioset: ['desk', 0, 1.2, 180],
  gp_tent: ['desk', 1.4, 4.2, 0],
  aid_tent: ['desk', 1.4, 4.2, 0],
  ops_tent: ['desk', 1.4, 4.4, 0],
  cabin: ['desk', -1.7, 2.6, 0],
  stores: ['gear', 0, 1.7, 180],
  howitzer_grey: ['gear', 1.8, -1.4, 0],
  mortar: ['gear', 0.9, -0.9, 0],
  truck_grey: ['gear', 2.1, 1.2, 90],
  truck_tan: ['gear', 2.1, 1.2, 90],
  jeep_grey: ['gear', 1.7, 0.4, 90],
  mrap_grey: ['gear', 2, 0.4, 90],
  apc: ['gear', 2.2, 0.8, 90],
  sam: ['gear', 3.4, 0, 90],
  generator: ['gear', 0, 1.6, 180],
  iso_open: ['gear', 0, 4.4, 0],
  notice: ['gear', 0.4, 1.4, 180],
  goods: ['gear', 0, 2, 180],
  dish: ['gear', 1.8, 1.2, 40],
};
/** Which of them each sort of soldier likes, best first. */
const LIKES: Record<string, Post['kind'][]> = {
  marksman: ['tower', 'nest', 'gate'],
  heavy: ['gun', 'nest', 'gate'],
  officer: ['desk', 'fire', 'gear'],
  scout: ['gear', 'fire', 'gate'],
  bomber: ['gear', 'nest', 'fire'],
  rifleman: ['nest', 'gate', 'tower', 'gear', 'fire', 'desk'],
};
interface Live {
  squad: Squad;
  /** by number in the list of units */ men: (Actor | null)[];
}

/** Everybody Meridian has standing about: there when you come near, gone when you are far away, beaten for good once all of them are down. */
export class Garrisons {
  readonly live = new Map<string, Live>();
  /** seconds of play at which a place was taken */ readonly beaten = new Map<string, number>();
  private fallen = new Map<string, Set<number>>();
  /** when somebody last cranked the siren of a place */ private howls = new Map<string, number>();
  private t = 0;
  /** nobody new turns up, e.g. while a film is playing */ hold = false;
  onBeaten: (d: Garrison) => void = () => {};
  constructor(
    private g: Game,
    readonly defs: Garrison[],
    private level: (d: Garrison) => number,
  ) {}
  private def(id: string) {
    return this.defs.find((d) => d.id === id);
  }
  /** Standing soldiers of a place, whether they are there right now or not. */
  left(id: string) {
    const d = this.def(id);
    if (!d || this.beaten.has(id)) return 0;
    return d.units.length - (this.fallen.get(id)?.size ?? 0);
  }
  men(id: string): Actor[] {
    return (this.live.get(id)?.men ?? []).filter((a): a is Actor => !!a && a.alive);
  }
  /** Everybody is back at their post, e.g. because a mission starts there. */
  restore(id: string) {
    this.beaten.delete(id);
    this.fallen.delete(id);
    this.send(id);
  }
  private send(id: string) {
    const l = this.live.get(id);
    if (!l) return;
    for (const a of l.men) if (a && !a.removed) this.g.sim.despawn(a);
    this.live.delete(id);
  }
  clear() {
    for (const id of [...this.live.keys()]) this.send(id);
    this.howls.clear();
  }
  /** Somebody has seen something. Larger places have a siren with a crank, and one of them at a time is enough. */
  private alarm(d: Garrison) {
    const { time } = this.g.sim;
    for (const t of this.howls.values()) if (time - t < HOWL) return;
    if (d.units.length > 4 && time - (this.howls.get(d.id) ?? -Infinity) >= QUIET) this.howls.set(d.id, time);
  }
  private howl() {
    const { sim, world } = this.g;
    for (const [id, t0] of this.howls) {
      const t = sim.time - t0,
        d = this.def(id);
      if (!d || t > HOWL) continue;
      // it takes a moment to get going, and runs down once nobody turns it any more
      const k = Math.min(1, 0.1 + t / 2.6, (HOWL - t) / 6);
      sim.on.emit('hum', `siren_${id}`, 'siren', up.set(d.x, world.island.field.at(d.x, d.z) + 6, d.z), 0.55 * k, 0.5 + 0.5 * k);
    }
  }
  update(dt: number) {
    this.howl();
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.4;
    const { sim } = this.g,
      p = sim.player;
    if (!p) return;
    let fresh = false;
    for (const d of this.defs) {
      const l = this.live.get(d.id),
        far = Math.hypot(d.x - p.pos.x, d.z - p.pos.z) - d.r;
      if (!l) {
        // one place at a time, so that nobody notices the work it makes
        if (!fresh && !this.hold && far < NEAR && !this.beaten.has(d.id)) {
          this.spawn(d);
          fresh = true;
        }
        continue;
      }
      const lost = this.fallen.get(d.id) ?? new Set<number>();
      l.men.forEach((a, i) => {
        if (a && (!a.alive || a.removed)) {
          lost.add(i);
          l.men[i] = null;
        }
      });
      this.fallen.set(d.id, lost);
      if (lost.size >= d.units.length) {
        this.live.delete(d.id);
        this.fallen.delete(d.id);
        this.beaten.set(d.id, this.g.time);
        this.onBeaten(d);
      } else if (far > GONE && !l.men.some((a) => a?.brain?.target)) this.send(d.id);
    }
  }
  private posts(d: Garrison): Post[] {
    const near = LAYOUT.filter((q) => Math.hypot(q.x - d.x, q.z - d.z) < d.r + 4),
      guns = near.filter((q) => q.p === 'mg'),
      out: Post[] = [];
    for (const q of near) {
      let e = PLACE[q.p];
      if (q.p === 'nest') e = [guns.some((m) => Math.hypot(m.x - q.x, m.z - q.z) < 2.2) ? 'gun' : 'nest', 0, -0.75, 0];
      if (!e) continue;
      const [kind, side, front, turn] = e,
        a = (q.ry ?? 0) * RAD,
        s = Math.sin(a),
        c = Math.cos(a);
      out.push({ kind, x: q.x - c * side + s * front, z: q.z + s * side + c * front, ry: (q.ry ?? 0) + turn });
      // a fire is for two
      if (kind === 'fire') out.push({ kind, x: q.x + c * side - s * front, z: q.z - s * side - c * front, ry: (q.ry ?? 0) + turn + 180 });
    }
    return out
      .map((p) => [R(), p] as const)
      .sort((a, b) => a[0] - b[0])
      .map((p) => p[1]);
  }
  private spawn(d: Garrison) {
    const { g } = this,
      { sim, nav, mind } = g,
      level = this.level(d),
      squad = newSquad(d.id, d.x, d.z, d.r * 0.8, {
        max: level >= 7 ? 3 : 2,
        mortar: d.tier >= 3 && level >= 4 ? sim.time + 22 : Infinity,
        onAlarm: () => this.alarm(d),
      }),
      posts = this.posts(d),
      lost = this.fallen.get(d.id),
      men: Live['men'] = d.units.map((unit, i) => {
        if (lost?.has(i)) return null;
        const likes = LIKES[unit] ?? LIKES.rifleman;
        let p: Post | undefined;
        for (const k of likes)
          if ((p = posts.find((x) => !x.taken && x.kind === k && (k === 'tower' || !!nav.nearest(x.x, x.z, 3))))) break;
        if (p) p.taken = true;
        const q = R() * 6.283,
          r = Math.sqrt(R()) * d.r * 0.8,
          at =
            p?.kind === 'tower' ? p : (nav.nearest(p?.x ?? d.x + Math.sin(q) * r, p?.z ?? d.z + Math.cos(q) * r, 9) ?? { x: d.x, z: d.z }),
          // the exact spot where it is free, otherwise the middle of the nearest square
          x = p && nav.walkable(p.x, p.z) ? p.x : at.x,
          z = p && nav.walkable(p.x, p.z) ? p.z : at.z,
          high = p?.kind === 'tower' ? g.world.physics.floor(x, g.world.island.field.at(x, z) + 6, z, 0.2, 5) : undefined,
          a = sim.spawn({ kind: 'enemy', unit, team: 2, level, hp: foeHp(level), dmg: foeDmg(level) }, x, z, high),
          b = new Soldier(mind, a, squad);
        a.data.place = d.id;
        if (p) {
          const yaw = p.kind === 'tower' ? Math.atan2(x - d.x, z - d.z) : p.ry * RAD;
          a.yaw = yaw;
          a.data.yaw = yaw;
        } else a.yaw = q;
        b.post = p?.kind === 'tower';
        b.stays = p?.kind === 'tower' || p?.kind === 'gun' || p?.kind === 'nest' || p?.kind === 'gate';
        if (b.stays) b.ease = null;
        a.brain = b;
        squad.members.push(a);
        return a;
      });
    this.live.set(d.id, { squad, men });
  }
}

export interface WaveOptions {
  level: number;
  /** metres from the middle */ min?: number;
  max?: number;
  /** direction they come from, in radians; from everywhere if left out */ from?: number;
  /** what they go for */ hunt?: Actor | null;
}
/** Soldiers who come running from out of sight. */
export function wave(g: Game, units: string[], at: { x: number; z: number }, o: WaveOptions): Actor[] {
  const { sim, nav, mind } = g,
    lo = o.min ?? 48,
    hi = o.max ?? 78,
    squad = newSquad(`wave${sim.time.toFixed(1)}`, at.x, at.z, 16, { max: o.level >= 7 ? 3 : 2, nade: sim.time + 7 }),
    out: Actor[] = [];
  let spot: { x: number; z: number } | null = null;
  for (let k = 0; k < 46 && !spot; k++) {
    const q = o.from === undefined || k > 30 ? R() * 6.283 : o.from + (R() - 0.5) * 1.1,
      r = lo + R() * (hi - lo) + (k > 20 ? k * 0.7 : 0),
      p = nav.nearest(at.x + Math.sin(q) * r, at.z + Math.cos(q) * r, 8);
    if (!p || (k < 40 && inView(g, p.x, p.z)) || !nav.path(p.x, p.z, at.x, at.z).length) continue;
    spot = p;
  }
  if (!spot) return out;
  units.forEach((unit, i) => {
    const p = nav.nearest(spot.x + (R() - 0.5) * 9, spot.z + (R() - 0.5) * 9, 7) ?? spot,
      a = sim.spawn({ kind: 'enemy', unit, team: 2, level: o.level, hp: foeHp(o.level), dmg: foeDmg(o.level) }, p.x, p.z),
      b = new Soldier(mind, a, squad),
      home = nav.nearest(at.x + (R() - 0.5) * 14, at.z + (R() - 0.5) * 14, 8) ?? at;
    b.leash = Infinity;
    b.ease = null;
    a.alert = true;
    // when they lose you they go on to the place itself
    a.home.set(home.x, a.pos.y, home.z);
    a.yaw = Math.atan2(at.x - p.x, at.z - p.z);
    a.brain = b;
    a.data.wave = true;
    squad.members.push(a);
    if (o.hunt) sim.shots.later(0.2 + i * 0.25, () => a.alive && o.hunt?.alive && b.hunt(o.hunt));
    out.push(a);
  });
  return out;
}
/** One of the names on the list, with whoever stands around them. */
export function placeLeader(
  g: Game,
  unit: string,
  x: number,
  z: number,
  o: { yaw?: number; level: number; guards?: string[]; hp?: number; y?: number },
) {
  const { sim, nav, mind } = g,
    p = nav.nearest(x, z, 6) ?? { x, z },
    at = nav.walkable(x, z) ? { x, z } : p,
    squad = newSquad(unit, at.x, at.z, 12, { max: 3, nade: sim.time + 12 }),
    a = sim.spawn(
      { kind: 'boss', unit, team: 2, level: o.level, hp: (o.hp ?? 1) * (0.7 + o.level * 0.06), dmg: foeDmg(o.level) },
      at.x,
      at.z,
      o.y,
    ),
    b = new Leader(mind, a, squad);
  a.yaw = o.yaw ?? 0;
  a.data.yaw = a.yaw;
  a.brain = b;
  squad.members.push(a);
  const guards = (o.guards ?? []).map((u, i) => {
    const q = a.yaw + (i % 2 ? 1 : -1) * (0.9 + Math.floor(i / 2) * 0.7),
      s = nav.nearest(at.x + Math.sin(q) * 4.5, at.z + Math.cos(q) * 4.5, 6) ?? at,
      e = sim.spawn({ kind: 'enemy', unit: u, team: 2, level: o.level, hp: foeHp(o.level), dmg: foeDmg(o.level) }, s.x, s.z, o.y),
      w = new Soldier(mind, e, squad);
    e.yaw = a.yaw + (R() - 0.5) * 0.8;
    e.data.yaw = e.yaw;
    w.stays = true;
    e.brain = w;
    squad.members.push(e);
    return e;
  });
  return { a, b, guards };
}
