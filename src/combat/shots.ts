import * as THREE from 'three';
import type { Actor, Gun } from '../actors/actor';
import type { Mat } from '../data/props';
import { gradeMul } from '../data/types';
import { falloff, type WeaponInfo } from '../data/weapons';
import { dry } from '../data/world';
import { Flying } from '../fx/flying';
import { newHit, type Hit } from '../world/physics';
import type { Sim } from './sim';
import type { Surface } from '../world/island';

/** Something on its way from one person to another. */
export interface Shot {
  owner: Actor;
  w: WeaponInfo;
  /** before distance and head */ dmg: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  /** metres flown, and how far it may */ way: number;
  reach: number;
  pierce: number;
  bounce: number;
  burns: boolean;
  /** whoever a missile is after */ target: Actor | null;
  splits: number;
  /** people it has already been through */ hit: Set<number>;
  /** people hit by any round of the same pull of the trigger */ group: { met: number };
  model: THREE.Mesh | null;
  size: number;
  /** passed the player's ears */ heard: boolean;
  spin: number;
  smokeT: number;
  ability?: string;
}
const MODEL: Partial<Record<WeaponInfo['round'], string>> = { shell: 'shell', missile: 'missile' };
/** how far off a round may pass and still hit: people are easier to hit from behind a screen than in life */
const SIZE = { bullet: 0.03, arrow: 0.07, shell: 0.12, missile: 0.16, flame: 0.5 } as const;
const REACH = { bullet: 620, arrow: 260, shell: 260, missile: 170, flame: 15 } as const;
/** muzzle flash, times that of a rifle */
const FLASH: Partial<Record<WeaponInfo['cls'], number>> = {
  shotgun: 1.55,
  heavy: 2,
  sniper: 1.5,
  lmg: 1.15,
  launcher: 0.7,
  seeker: 0.8,
  pistol: 0.75,
  smg: 0.8,
  post: 1.2,
};
/** empty case: length and thickness in metres */
const CASE: Partial<Record<WeaponInfo['cls'], [number, number]>> = {
  rifle: [0.045, 0.0098],
  smg: [0.019, 0.0099],
  pistol: [0.019, 0.0099],
  lmg: [0.051, 0.012],
  post: [0.051, 0.012],
  sniper: [0.069, 0.0145],
  heavy: [0.099, 0.0204],
  shotgun: [0.07, 0.0205],
};
/** Where one hears an empty case land, and how well. */
const HARD: Partial<Record<Surface, number>> = { stone: 1, cobble: 1, rock: 0.9, wood: 0.6, path: 0.35 };
const a0 = new THREE.Vector3(),
  b0 = new THREE.Vector3(),
  d0 = new THREE.Vector3(),
  n0 = new THREE.Vector3(),
  t0 = new THREE.Vector3(),
  r0 = new THREE.Vector3(),
  u0 = new THREE.Vector3(),
  hit = newHit(),
  UP = new THREE.Vector3(0, 1, 0);

/** First point along a→b that comes within r of somebody who stands upright; -1 for a miss. */
export function sweepBody(a: THREE.Vector3, b: THREE.Vector3, t: Actor, r: number): number {
  const R = r + t.body.r * 0.86,
    dx = b.x - a.x,
    dz = b.z - a.z,
    ox = a.x - t.pos.x,
    oz = a.z - t.pos.z,
    A = dx * dx + dz * dz,
    B = ox * dx + oz * dz,
    C = ox * ox + oz * oz - R * R;
  let k0 = 0,
    k1 = 1;
  if (A > 1e-9) {
    const q = B * B - A * C;
    if (q < 0) return -1;
    const s = Math.sqrt(q);
    k0 = Math.max(0, (-B - s) / A);
    k1 = Math.min(1, (-B + s) / A);
    if (k0 > k1) return -1;
  } else if (C > 0) return -1;
  const lo = t.pos.y - r * 0.5,
    hi = t.pos.y + t.tall + r * 0.5,
    dy = b.y - a.y,
    y0 = a.y + dy * k0,
    y1 = a.y + dy * k1;
  if (y0 >= lo && y0 <= hi) return k0;
  if ((y0 < lo && y1 < lo) || (y0 > hi && y1 > hi)) return -1;
  const k = ((y0 < lo ? lo : hi) - a.y) / dy;
  return k >= k0 && k <= k1 ? k : -1;
}
/** Does a round that goes along a→b go through the head? */
function throughHead(a: THREE.Vector3, d: THREE.Vector3, t: Actor, r: number) {
  const y = t.pos.y + t.tall * 0.925,
    k = Math.max(0, (t.pos.x - a.x) * d.x + (y - a.y) * d.y + (t.pos.z - a.z) * d.z),
    R = r + 0.155 * t.scale;
  return (a.x + d.x * k - t.pos.x) ** 2 + (a.y + d.y * k - y) ** 2 + (a.z + d.z * k - t.pos.z) ** 2 < R * R;
}

/** Pulls of the trigger and everything that flies. */
export class Shots {
  readonly list: Shot[] = [];
  /** things that happen a moment later */
  private jobs: { t: number; f: () => void }[] = [];
  constructor(private sim: Sim) {}
  clear() {
    for (const s of this.list) this.sim.fx.flying.give(s.model);
    this.list.length = 0;
    this.jobs.length = 0;
  }
  later(t: number, f: () => void) {
    this.jobs.push({ t, f });
  }

  // ---------------------------------------------------------------- trigger
  reload(a: Actor) {
    const g = a.gun;
    if (a.reloadT > 0 || g.mag >= g.w.mag || a.lastSwap < 0.3) return;
    a.reloadDur = a.reloadT = g.w.reload;
    a.drawT = a.burst = 0;
    if (this.sim.heard(a, 25)) this.sim.sfx(`reload_${g.w.sound}`, a.pos, a === this.sim.player ? 0.7 : 0.4);
  }
  /** Not everybody can shoot all the time. */
  private hands(a: Actor) {
    const m = a.motion?.kind;
    return (
      !(m && m !== 'slide' && m !== 'leap' && m !== 'lift') &&
      !['swim', 'glide', 'dive'].includes(a.moveMode) &&
      a.meleeT <= 0 &&
      a.lastSwap > 0.28
    );
  }
  trigger(a: Actor, dt: number) {
    const i = a.intent,
      g = a.gun,
      w = g.w;
    a.bloom = Math.max(0, a.bloom - dt * (a.fireT > 0 ? 1.2 : 4.5));
    if (a.burst > 0 && a.fireT <= 0) {
      a.burst--;
      if (g.mag > 0) this.fire(a, 1);
      a.fireT = a.burst > 0 ? 1 / 14 : 1 / w.rate;
      return;
    }
    if (!this.hands(a) || a.reloadT > 0) {
      a.drawT = 0;
      return;
    }
    if (g.mag <= 0) {
      if (a.lastFire > 0.3 || i.fire) {
        if (i.fire && a.data.dry !== true && this.sim.heard(a, 12)) this.sim.sfx('dry', a.pos, 0.5);
        a.data.dry = i.fire;
        this.reload(a);
      }
      return;
    }
    if (w.fire === 'draw') {
      // hold to draw, let go to shoot
      if (i.fire && a.fireT <= 0) {
        if (a.drawT <= 0 && this.sim.heard(a, 10)) this.sim.sfx('bowdraw', a.pos, 0.5);
        a.drawT = Math.min(1, a.drawT + dt / (w.n ?? 0.7));
      } else if (a.drawT > 0) {
        const k = a.drawT;
        a.drawT = 0;
        if (k > 0.22) {
          this.fire(a, k);
          a.fireT = 1 / w.rate;
        }
      }
      return;
    }
    if (!i.fire || a.fireT > 0) return;
    if (w.fire === 'burst') {
      a.burst = (w.n ?? 3) - 1;
      this.fire(a, 1);
      a.fireT = 1 / 14;
    } else {
      this.fire(a, 1);
      a.fireT = 1 / w.rate / (a.has('watch') ? 2 : a.has('brace') && w.fire !== 'auto' ? 1.15 : 1);
    }
  }
  /** Degrees a round may stray at this moment. */
  spread(a: Actor) {
    const w = a.gun.w,
      moving = Math.min(1, Math.hypot(a.vel.x, a.vel.z) / 6),
      hip = w.spread[0] * (1 + moving * 0.55 + a.bloom * 0.8 + (a.body.grounded ? 0 : 0.8)) * (a.low ? 0.72 : 1),
      aimed = w.spread[1] * (1 + moving * 0.9 + a.bloom * 2 + (a.body.grounded ? 0 : 6)) * (a.low ? 0.7 : 1),
      s = a.intent.ads ? aimed : hip;
    return a.has('brace') ? s * 0.3 : s;
  }
  /** What one round of this gun does, before distance. */
  damageOf(a: Actor, g: Gun = a.gun) {
    return g.w.dmg * gradeMul(g.grade) * a.dmgMul;
  }
  fire(a: Actor, k: number) {
    const sim = this.sim,
      g = a.gun,
      w = g.w,
      mine = a === sim.player;
    g.mag--;
    a.shots++;
    a.lastFire = 0;
    a.emote = null;
    a.status.delete('ghost');
    const from = sim.muzzle(a, new THREE.Vector3()),
      eye = a.eye(a0),
      to = a.intent.aim;
    // with the barrel through a wall the round starts on this side of it
    if (!sim.world.physics.clear(eye, from)) from.copy(eye).addScaledVector(a.facing(b0), 0.2);
    const dir = d0.subVectors(to, from),
      near = dir.length();
    if (near < 1.4 || dir.dot(b0.subVectors(to, eye)) <= 0) dir.subVectors(to, eye);
    dir.normalize();
    const sp = (this.spread(a) * Math.PI) / 180,
      power = w.fire === 'draw' ? 0.35 + 0.65 * k : 1,
      group = { met: 0 };
    let dmg = this.damageOf(a, g) * power;
    if (a.hero?.id === 'frost' && a.still > 0.8) dmg *= 1.25;
    // sights are set to the distance of whatever is aimed at
    const T = Math.min(near, w.near * 1.3) / (w.speed * power),
      rise = w.home ? 0 : 0.5 * w.drop * T;
    for (let n = 0; n < w.pellets; n++) {
      const d = this.stray(
        dir,
        w.pellets > 1 ? sp * Math.sqrt((n + 0.3) / w.pellets) : sp * Math.sqrt(Math.random()),
        w.pellets > 1 ? n * 2.4 + a.shots : Math.random() * 6.283,
      );
      const s = this.launch(a, w, from, d.multiplyScalar(w.speed * power), dmg, group);
      s.vel.y += rise;
      s.burns = !!w.burn && (!w.tracer || a.shots % w.tracer === 0);
      if (w.home) s.target = a.intent.target ?? sim.nearest(a, to, 9, undefined, true);
      if (w.pellets > 1 && w.round === 'missile') s.pos.addScaledVector(u0.crossVectors(UP, dir).normalize(), n ? 0.12 : -0.12);
    }
    a.bloom = Math.min(1, a.bloom + (w.fire === 'auto' ? 0.13 : 0.5));
    a.view?.shoot(Math.min(1.6, 0.5 + w.kick * 0.28));
    sim.on.emit('fire', a);
    // light, smoke, noise and the empty case
    if (w.round === 'flame') {
      if (sim.heard(a) && a.shots % 3 === 0) sim.sfx('flamer', from, 0.7);
    } else {
      if (w.round !== 'arrow') sim.fx.muzzle(from, dir, { size: FLASH[w.cls] ?? 1, quiet: w.loud < 30 });
      sim.gunshot(a, from, w);
    }
    const c = CASE[w.cls];
    if (c && a.view?.root.visible && sim.near(a.pos, 30)) {
      const wait = w.cls === 'sniper' || w.cls === 'shotgun' ? 0.38 : 0;
      this.later(wait, () => {
        if (!a.view) return;
        const at = new THREE.Vector3(),
          out = new THREE.Vector3();
        a.view.port(at, out);
        out.multiplyScalar(1.6 + Math.random() * 0.9).add(a.vel);
        out.y += 1.2 + Math.random() * 0.8;
        sim.fx.cases.add(at, out, c[0], c[1], a.pos.y, HARD[sim.under(a)] ?? 0, w.cls === 'shotgun');
      });
    }
    if (mine) sim.fx.onShake?.(from, Math.min(0.5, w.kick * 0.05));
  }
  /** The same direction, `off` radians away from it. */
  private stray(d: THREE.Vector3, off: number, turn: number) {
    r0.set(d.z, 0, -d.x).normalize();
    u0.crossVectors(d, r0);
    return new THREE.Vector3()
      .copy(d)
      .addScaledVector(r0, Math.cos(turn) * Math.tan(off))
      .addScaledVector(u0, Math.sin(turn) * Math.tan(off))
      .normalize();
  }
  launch(owner: Actor, w: WeaponInfo, from: THREE.Vector3, vel: THREE.Vector3, dmg: number, group = { met: 0 }): Shot {
    const s: Shot = {
      owner,
      w,
      dmg,
      pos: from.clone(),
      vel: vel.clone(),
      way: 0,
      reach: REACH[w.round],
      pierce: w.pierce,
      bounce: w.bounce ?? 0,
      burns: false,
      target: null,
      splits: w.split ?? 0,
      hit: new Set(),
      group,
      model: null,
      size: SIZE[w.round],
      heard: owner === this.sim.player,
      spin: Math.random() * 6,
      smokeT: 0,
    };
    const id = w.round === 'arrow' ? w.id.replace('bow', 'arrow') : MODEL[w.round];
    if (id) s.model = this.sim.fx.flying.take(id, w.round === 'missile' && w.split === undefined && w.id === 'cruise' ? 5 : 1);
    this.list.push(s);
    this.pose(s);
    return s;
  }

  // ---------------------------------------------------------------- flight
  update(dt: number) {
    for (let i = this.jobs.length - 1; i >= 0; i--) {
      const j = this.jobs[i];
      j.t -= dt;
      if (j.t <= 0) {
        this.jobs.splice(i, 1);
        j.f();
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      if (this.fly(s, dt)) continue;
      this.sim.fx.flying.give(s.model);
      this.list.splice(this.list.indexOf(s), 1);
    }
  }
  private pose(s: Shot) {
    if (!s.model) return;
    s.model.position.copy(s.pos);
    Flying.point(s.model, s.vel);
    s.model.rotateZ(s.spin);
  }
  /** One step; false when it is over. */
  private fly(s: Shot, dt: number): boolean {
    const { sim } = this,
      { w, vel } = s;
    if (s.target) {
      if (!s.target.alive) s.target = sim.nearest(s.owner, s.pos, 16, undefined, true);
      else if (w.home && s.way > 3) {
        const v = vel.length(),
          want = s.target.centre(t0).sub(s.pos).normalize(),
          d = r0.copy(vel).divideScalar(v),
          off = d.angleTo(want),
          turn = Math.min(1, (((w.home * Math.PI) / 180) * dt) / Math.max(1e-3, off));
        if (off < 2) vel.copy(d.lerp(want, turn).normalize().multiplyScalar(v));
      }
    }
    vel.y -= w.drop * dt;
    if (w.round === 'flame') vel.multiplyScalar(Math.exp(-dt * 1.1));
    const a = a0.copy(s.pos),
      b = b0.copy(a).addScaledVector(vel, dt),
      d = d0.subVectors(b, a),
      len = d.length();
    d.divideScalar(len || 1);
    // whatever stands there
    const wall = sim.world.physics.raycast(a, d, len, hit),
      stop = wall ? wall.dist : len;
    // everybody it meets before that
    let first = -1,
      who: Actor | null = null;
    const end = t0.copy(a).addScaledVector(d, stop);
    for (const t of sim.actors) {
      if (!t.alive || !s.owner.hostile(t) || s.hit.has(t.id) || t.untouchable) continue;
      const k = sweepBody(a, end, t, s.size);
      if (k >= 0 && (first < 0 || k < first)) {
        first = k;
        who = t;
      }
    }
    if (who) {
      const at = new THREE.Vector3().lerpVectors(a, end, first);
      s.way += stop * first;
      if (!this.strike(s, who, at, d.clone())) return false;
      s.pos.copy(at).addScaledVector(d, 0.05);
      return s.way < s.reach;
    }
    // airbursts and splitting missiles
    if (w.fuse && s.way > 4)
      for (const t of sim.actors)
        if (t.alive && s.owner.hostile(t) && t.centre(n0).distanceTo(b) < w.fuse) {
          this.burst(s, b.clone(), true);
          return false;
        }
    if (s.splits > 1 && s.way > 9) {
      const n = s.splits;
      s.splits = 0;
      for (let i = 1; i < n; i++) {
        const q = this.launch(s.owner, w, s.pos, this.stray(d.clone(), 0.22, (i / (n - 1)) * 6.283).multiplyScalar(vel.length()), s.dmg);
        q.splits = 0;
        q.way = s.way;
        q.target = sim.nearest(s.owner, s.pos, 26, new Set(s.target ? [s.target.id] : []), true) ?? s.target;
      }
    }
    this.trace(s, a, end, dt);
    if (wall) {
      s.way += stop;
      return this.wall(s, wall, d.clone());
    }
    s.pos.copy(b);
    s.way += len;
    this.pose(s);
    this.pass(s, a, b);
    if (s.pos.y < -30) return false;
    if (s.way > s.reach) {
      if (w.blast) this.burst(s, s.pos.clone(), true);
      return false;
    }
    return true;
  }
  /** What one sees of it on the way. */
  private trace(s: Shot, a: THREE.Vector3, b: THREE.Vector3, dt: number) {
    const { fx } = this.sim,
      { w } = s;
    if (w.round === 'bullet') {
      const n = s.owner.shots % 3 === 0 || w.pellets > 1 || w.mag <= 10,
        bright = s.burns ? 2.4 : w.loud < 30 ? 0.35 : n ? 1 : 0.45;
      // starts a little in front of the muzzle, and never fills more than a dozen metres
      const l = a.distanceTo(b),
        k = Math.max(0, 1 - 12 / Math.max(l, 0.01));
      if (s.way + l > 2) fx.tracer(r0.lerpVectors(a, b, k), b, bright);
    } else if (w.round === 'flame') {
      s.smokeT -= dt;
      if (s.smokeT <= 0) {
        s.smokeT = 0.03;
        const k = s.way / 15;
        fx.particles.emit({
          sprite: 'flame',
          at: s.pos,
          vel: r0.copy(s.vel).multiplyScalar(0.7),
          life: 0.42,
          size: 0.35 + k * 1.5,
          grow: 1.7,
          glow: 1.4,
          drag: 2.5,
          fadeIn: 0.1,
          fadeOut: 0.7,
          soft: 0.25,
        });
        if (Math.random() < 0.25) fx.smoke(u0.copy(s.pos).setY(s.pos.y + 0.4), 0.5 + k, '#2e2a27', 0.35);
      }
    } else if (w.round === 'missile') {
      s.smokeT -= dt;
      if (s.smokeT <= 0) {
        s.smokeT = 0.022;
        fx.exhaust(s.pos, s.vel, w.id === 'cruise' ? 4 : 1);
      }
    } else if (s.burns || w.burn) fx.particles.emit({ sprite: 'flame', at: s.pos, life: 0.2, size: 0.24, grow: 0.6, glow: 1.2, rot: 0 });
  }
  /** Rounds that go past the player's head can be heard. */
  private pass(s: Shot, a: THREE.Vector3, b: THREE.Vector3) {
    const p = this.sim.player;
    if (s.heard || !p || !p.alive || s.w.round !== 'bullet' || !s.owner.hostile(p)) return;
    const eye = p.eye(n0),
      d = r0.subVectors(b, a),
      l = d.length();
    d.divideScalar(l || 1);
    const k = u0.subVectors(eye, a).dot(d);
    if (k < 0 || k > l) return;
    const off = u0.addScaledVector(d, -k).length();
    if (off < 2.6) {
      s.heard = true;
      this.sim.sfx('whiz', a0.copy(a).addScaledVector(d, k), 0.9 - off * 0.25, 0.9 + Math.random() * 0.25);
      this.sim.on.emit('near', s.owner, off);
    }
  }

  // ---------------------------------------------------------------- impact
  /** Hits somebody; true if it goes on. */
  private strike(s: Shot, t: Actor, at: THREE.Vector3, dir: THREE.Vector3): boolean {
    const { sim } = this,
      { w, owner: a } = s,
      head = w.head > 1 && t.kind !== 'npc' && throughHead(at, dir, t, s.size * 0.6);
    s.hit.add(t.id);
    s.group.met++;
    const amount = s.dmg * falloff(w, s.way) * (head ? w.head * a.headMul : 1);
    sim.fx.hit(at, dir, t.shield > 0);
    if (sim.near(at, 45)) sim.sfx(t.shield > 0 ? 'hit_plate' : 'hit_body', at, 0.6, 0.94 + Math.random() * 0.12);
    const was = t.hp + t.shield;
    sim.damage(t, amount, { src: a, kind: 'shot', head, at, dir, ability: s.ability });
    if (w.leech) sim.heal(a, Math.min(was, amount) * w.leech, true);
    if (w.slow) sim.status(t, 'slow', w.slow, w.slow > 2 ? 0.55 : 0.35, a);
    if (w.mark) sim.status(t, 'mark', w.mark, 0, a);
    if (s.burns && w.burn) sim.status(t, 'burn', w.burn, 7 * a.dmgMul, a);
    if (w.shards) {
      // splinters fly on to whoever stands behind
      const seen = new Set(s.hit);
      for (let i = 0; i < w.shards; i++) {
        const o = sim.nearest(a, at, 8, seen, true);
        if (!o) break;
        seen.add(o.id);
        const c = o.centre(new THREE.Vector3());
        sim.fx.tracer(at, c, 0.8);
        sim.fx.hit(c, r0.subVectors(c, at).normalize(), o.shield > 0);
        sim.damage(o, amount * 0.45, { src: a, kind: 'shot', at: c });
      }
    }
    if (w.blast) {
      this.burst(s, at);
      return false;
    }
    if (s.pierce-- > 0) {
      s.dmg *= 0.8;
      return true;
    }
    return false;
  }
  /** Hits a wall or the ground; true if it goes on. */
  private wall(s: Shot, h: Hit, dir: THREE.Vector3): boolean {
    const { sim } = this,
      { w, owner: a } = s,
      at = h.point.clone(),
      n = h.normal.clone(),
      surface = h.kind === 'ground' ? sim.world.island.surface(at.x, at.z) : '',
      mat: Mat | 'ground' = h.kind === 'ground' ? 'ground' : h.shape ? h.shape.mat : sim.matOf(h.owner, at),
      water = h.kind === 'ground' && at.y < 0.05 && !dry(at.x, at.z);
    if (w.round === 'flame') {
      if (Math.random() < 0.2 && !water)
        sim.zones.add({ kind: 'fire', x: at.x, y: at.y, z: at.z, r: 1.3, life: 2.6, src: a, dps: 9 * a.dmgMul });
      if (h.shape) sim.hitShape(h.shape, s.dmg * 1.6, a, at);
      return false;
    }
    if (w.blast) {
      this.burst(s, at.addScaledVector(n, 0.12), false, water ? 'water' : surface || mat);
      return false;
    }
    const power = w.cls === 'heavy' ? 2.2 : w.cls === 'sniper' ? 1.5 : w.pellets > 1 ? 0.7 : 1;
    sim.fx.impact(at, n, mat, water ? 'water' : surface, power);
    if (mat === 'metal') sim.fx.hole(at, n, 'metal', power);
    if (sim.near(at, 40) && (w.pellets === 1 || Math.random() < 0.3))
      sim.sfx(`impact_${water ? 'water' : mat === 'ground' ? 'dirt' : mat}`, at, 0.45, 0.9 + Math.random() * 0.2);
    if (s.burns && w.burn && w.round === 'arrow' && !water)
      sim.zones.add({ kind: 'fire', x: at.x, y: at.y, z: at.z, r: 1.8, life: 4, src: a, dps: 10 * a.dmgMul });
    let through = false;
    if (h.shape) {
      const dead = sim.hitShape(h.shape, s.dmg * falloff(w, s.way) * (w.cls === 'heavy' ? 2.4 : 1), a, at);
      // thin things do not stop a heavy round
      through = w.cls === 'heavy' && s.pierce > 0 && (dead || mat === 'wood' || mat === 'cloth' || mat === 'plant');
    }
    if (through) {
      s.pierce--;
      s.dmg *= 0.75;
      s.pos.copy(at).addScaledVector(dir, 0.3);
      return true;
    }
    if (s.bounce > 0) {
      s.bounce--;
      s.dmg *= 1.2;
      s.vel.reflect(n);
      s.pos.copy(at).addScaledVector(n, 0.03);
      // a ricochet looks for the next one
      const o = sim.nearest(a, at, 22, s.hit, true);
      if (o) s.vel.lerp(o.centre(r0).sub(at).setLength(s.vel.length()), 0.7).setLength(w.speed);
      sim.sfx('ricochet', at, 0.4, 0.9 + Math.random() * 0.3);
      return true;
    }
    if (w.round === 'arrow') this.stick(s, at, dir);
    return false;
  }
  /** An arrow stays where it hit for a while. */
  private stick(s: Shot, at: THREE.Vector3, dir: THREE.Vector3) {
    const m = s.model;
    if (!m) return;
    s.model = null;
    m.position.copy(at).addScaledVector(dir, -0.28);
    this.later(9, () => this.sim.fx.flying.give(m));
  }
  private burst(s: Shot, at: THREE.Vector3, air = false, ground?: string) {
    const b = s.w.blast!;
    this.sim.explode(s.owner, at, b.r, b.dmg * (s.dmg / s.w.dmg), { air: air || undefined, ground, ability: s.ability });
    if (s.w.gas)
      this.sim.zones.add({ kind: 'gas', x: at.x, y: at.y, z: at.z, r: 3.4, life: s.w.gas, src: s.owner, dps: 13 * s.owner.dmgMul });
  }
}
