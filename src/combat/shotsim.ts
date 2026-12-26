import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { Mat } from '../data/props';
import type { ShotStyle } from '../data/skins';
import { RARITIES } from '../data/types';
import { newHit, type Shape } from '../world/physics';
import { KING_SHOCK, EIGHT, FOUR, shockShare } from './patterns';
import type { Sim } from './sim';
import { planShot, type Effect, type ShotPlan } from './shots';

export interface Shot {
  owner: Actor;
  team: number;
  pts: THREE.Vector3[];
  seg: number;
  base: THREE.Vector3;
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  travelled: number;
  total: number;
  speed: number;
  radius: number;
  dmg: number;
  pierce: number;
  bounce: number;
  gain: number;
  style: ShotStyle;
  color: string;
  color2: string;
  width: number;
  homing: boolean;
  vel: THREE.Vector3;
  life: number;
  track: Actor | null;
  trackAt: THREE.Vector3;
  off: THREE.Vector3;
  trackSpeed: number;
  hit: Set<number>;
  plan: Pick<ShotPlan, 'onTurn' | 'onHit' | 'onEnd' | 'onKill'>;
  group: { met: boolean; volley: number };
  tail: number;
  dead: boolean;
  sub: boolean;
  ability?: string;
  turned: THREE.Vector3;
  size: number;
  spin: number;
  near: boolean;
  whiz: boolean;
}
export interface SubShot {
  owner: Actor;
  pts: THREE.Vector3[];
  dmg: number;
  speed?: number;
  style?: ShotStyle;
  color?: string;
  color2?: string;
  skip?: Iterable<number>;
  onHit?: Effect[];
  onEnd?: Effect[];
  pierce?: number;
  radius?: number;
  ability?: string;
  size?: number;
  homing?: boolean;
  life?: number;
}
const RAR = Object.fromEntries(RARITIES.map((r, i) => [r, 1 + i * 0.1]));
const UP = new THREE.Vector3(0, 1, 0);
const a0 = new THREE.Vector3(),
  b0 = new THREE.Vector3(),
  d0 = new THREE.Vector3(),
  hit = newHit(),
  m4 = new THREE.Matrix4(),
  q4 = new THREE.Quaternion(),
  s3 = new THREE.Vector3(),
  Z = new THREE.Vector3(0, 0, 1),
  q5 = new THREE.Quaternion(),
  tmp = new THREE.Vector3();

/** First point along a→b that comes within r of an upright body; -1 for a miss. */
export function sweepBody(a: THREE.Vector3, b: THREE.Vector3, t: Actor, r: number): number {
  const R = r + t.body.r * 1.08,
    dx = b.x - a.x,
    dz = b.z - a.z,
    ox = a.x - t.pos.x,
    oz = a.z - t.pos.z,
    A = dx * dx + dz * dz,
    B = ox * dx + oz * dz,
    C = ox * ox + oz * oz - R * R;
  let t0 = 0,
    t1 = 1;
  if (A > 1e-9) {
    const q = B * B - A * C;
    if (q < 0) return -1;
    const s = Math.sqrt(q);
    t0 = Math.max(0, (-B - s) / A);
    t1 = Math.min(1, (-B + s) / A);
    if (t0 > t1) return -1;
  } else if (C > 0) return -1;
  const lo = t.pos.y - r * 0.6,
    hi = t.pos.y + t.body.h + r * 0.6,
    dy = b.y - a.y,
    y0 = a.y + dy * t0,
    y1 = a.y + dy * t1;
  if (y0 >= lo && y0 <= hi) return t0;
  if ((y0 < lo && y1 < lo) || (y0 > hi && y1 > hi)) return -1;
  const k = ((y0 < lo ? lo : hi) - a.y) / dy;
  return k >= t0 && k <= t1 ? k : -1;
}

/** Trigger pulls and everything that flies. */
export class Shots {
  readonly list: Shot[] = [];
  volley = 0;
  constructor(private sim: Sim) {}
  clear() {
    this.list.length = 0;
    this.later.length = 0;
  }
  damageOf(a: Actor) {
    return a.info.dmg * a.dmgMul * (RAR[a.rarity] ?? 1);
  }

  /**
   * The next shot of this actor. Corners stay above the ground, and the player's pattern squeezes through:
   * zig-zags tighten and the L or the last step switches sides when something stands in the way.
   */
  plan(a: Actor, from: THREE.Vector3, to: THREE.Vector3, side: 1 | -1): ShotPlan {
    const o = { piece: a.piece, skin: a.skin.id, from, to, side, aimed: a.intent.ads, count: a.shots };
    const p = this.lift(planShot(o));
    if (a.kind !== 'player' || p.beam || p.homing || a.piece === 'rook' || a.piece === 'king') return p;
    const shut = p.paths.map((q) => !this.open(q.pts));
    const twin = a.piece === 'pawn' || a.piece === 'knight';
    for (const alt of twin ? [{ side: -side as 1 | -1 }] : [{ size: 4 }, { size: 2.4 }]) {
      if (!shut.includes(true)) break;
      const q = this.lift(planShot({ ...o, ...alt }));
      for (let i = 0; i < shut.length; i++)
        if (shut[i] && this.open(q.paths[i].pts)) {
          p.paths[i] = q.paths[i];
          shut[i] = false;
        }
    }
    return p;
  }
  private lift(p: ShotPlan) {
    const f = this.sim.world.island.field;
    for (const { pts } of p.paths)
      for (let i = 1; i < pts.length - 1; i++) {
        const v = pts[i];
        v.y = Math.max(v.y, f.at(v.x, v.z) + 0.9);
        // the legs on both sides must clear the ground too
        for (const w of [pts[i - 1], pts[i + 1]]) {
          const need = f.at((v.x + w.x) / 2, (v.z + w.z) / 2) + 0.45 - (v.y + w.y) / 2;
          if (need > 0) v.y += need * 2;
        }
      }
    return p;
  }
  /** True when nothing solid is on a path, short of its very end. */
  private open(pts: THREE.Vector3[]) {
    const ph = this.sim.world.physics;
    for (let i = 1; i < pts.length; i++) {
      let to = pts[i];
      if (i === pts.length - 1) {
        const l = to.distanceTo(pts[i - 1]);
        if (l < 1) return true;
        to = b0.lerpVectors(pts[i - 1], to, (l - 0.8) / l);
      }
      if (!ph.clear(pts[i - 1], to)) return false;
    }
    return true;
  }

  reload(a: Actor) {
    if (a.reloadT > 0 || a.mag >= a.info.mag) return;
    a.reloadT = a.info.reload;
    a.chargeT = 0;
    if (this.sim.heard(a))
      this.sim.sfx(
        a.piece === 'bishop' || a.piece === 'queen' || a.piece === 'king' ? 'recharge' : 'reload',
        a.pos,
        a === this.sim.player ? 0.6 : 0.3,
      );
  }
  trigger(a: Actor, dt: number) {
    const i = a.intent,
      neon = a.skin.id === 'neoncitadel';
    if (
      (a.motion && a.motion.kind !== 'hover' && a.motion.kind !== 'leap') ||
      a.moveMode === 'swim' ||
      a.moveMode === 'glide' ||
      a.moveMode === 'dive' ||
      a.reloadT > 0
    ) {
      a.chargeT = 0;
      return;
    }
    if (a.mag <= 0) {
      if (i.fire || a.lastFire > 0.25) this.reload(a);
      return;
    }
    if (neon) {
      if (i.fire && a.fireT <= 0) {
        if (a.chargeT <= 0 && this.sim.heard(a)) this.sim.sfx('charge', a.pos, 0.6);
        a.chargeT = Math.min(1, a.chargeT + dt / 0.85);
        if (a.kind !== 'player' && a.chargeT >= 1) this.fire(a, 1);
      } else if (a.chargeT > 0) {
        this.fire(a, a.chargeT);
      }
      return;
    }
    if (i.fire && a.fireT <= 0) this.fire(a, 1);
  }
  fire(a: Actor, charge: number) {
    const sim = this.sim,
      sk = a.skin,
      sh = sk.shot;
    a.fireT = 1 / a.info.rate;
    a.mag--;
    a.lastFire = 0;
    a.chargeT = 0;
    a.side = a.side === 1 ? -1 : 1;
    a.emote = null;
    if (a.has('invis')) a.status.delete('invis');
    const from = sim.muzzle(a, new THREE.Vector3()),
      to = a.intent.aim.clone();
    const c = a.centre(new THREE.Vector3());
    if (!sim.world.physics.clear(c, from)) from.copy(c).addScaledVector(a.facing(new THREE.Vector3()), 0.2);
    if (a.info.spread && a.piece === 'pawn') {
      const d = from.distanceTo(to),
        e = (a.info.spread * (a.intent.ads ? 0.3 : 1) * Math.PI) / 180;
      to.x += (Math.random() - 0.5) * d * e;
      to.y += (Math.random() - 0.5) * d * e;
      to.z += (Math.random() - 0.5) * d * e;
    }
    if (from.distanceTo(to) < 1.2) to.copy(from).addScaledVector(a.facing(new THREE.Vector3()), 1.2);
    const plan = this.plan(a, from, to, a.side);
    a.shots++;
    const dmg = this.damageOf(a),
      vol = a === sim.player ? 0.7 : 0.5;
    a.view?.shoot();
    sim.on.emit('fire', a);
    if (sim.heard(a)) sim.sfx(`shot_${sh.style}`, from, vol, 0.94 + Math.random() * 0.12);
    const dir = d0
      .copy(plan.paths[0]?.pts[1] ?? to)
      .sub(from)
      .normalize()
      .clone();
    if (plan.shock) {
      this.shock(a, plan, dmg);
      return;
    }
    sim.fx.muzzle(from, dir, sh.color, sh.color2, a.piece === 'rook' ? 1.7 : a.piece === 'knight' ? 1.25 : 0.9);
    if (a === sim.player) sim.fx.onShake?.(from, a.piece === 'rook' ? 0.22 : a.piece === 'knight' ? 0.12 : 0.05);
    if (plan.beam) {
      this.beam(a, from, plan.paths[0].pts[1], dmg * (0.6 + charge * 0.9), sh.color, sh.color2, 0.1 + charge * 0.16);
      return;
    }
    const group = { met: false, volley: ++this.volley };
    for (const p of plan.paths) {
      const pts = p.pts.map((x) => x.clone());
      let tail = 0;
      const n = pts.length;
      if (a.piece !== 'rook' && !plan.onEnd.length && !plan.homing) {
        const e = d0.subVectors(pts[n - 1], pts[n - 2]).normalize();
        pts.push(pts[n - 1].clone().addScaledVector(e, a.piece === 'pawn' && sk.id === 'toysoldier' ? 9 : 2.4));
        tail = 1;
      }
      const s = this.make(a, pts, dmg * p.share, plan.speed, plan.radius, sh.style, sh.color, sh.color2);
      s.pierce = plan.pierce;
      s.bounce = plan.bounce;
      s.gain = plan.bounceGain;
      s.plan = plan;
      s.group = group;
      s.tail = tail;
      s.homing = plan.homing;
      if (plan.homing) {
        s.vel.subVectors(pts[1], pts[0]).normalize().multiplyScalar(plan.speed);
        s.life = 2.6;
      }
      if (a.intent.target && a.piece !== 'rook') {
        s.track = a.intent.target;
        s.trackAt.copy(to);
        s.trackSpeed = a.kind === 'player' ? 4.5 : a.kind === 'boss' ? 2 : 1;
      }
      s.size = a.piece === 'rook' ? 1.2 : 1;
      this.list.push(s);
    }
  }
  private make(
    owner: Actor,
    pts: THREE.Vector3[],
    dmg: number,
    speed: number,
    radius: number,
    style: ShotStyle,
    color: string,
    color2: string,
  ): Shot {
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += pts[i].distanceTo(pts[i - 1]);
    return {
      owner,
      team: owner.team,
      pts,
      seg: 0,
      base: pts[0].clone(),
      pos: pts[0].clone(),
      dir: new THREE.Vector3().subVectors(pts[1], pts[0]).normalize(),
      travelled: 0,
      total,
      speed,
      radius,
      dmg,
      pierce: 0,
      bounce: 0,
      gain: 0,
      style,
      color,
      color2,
      width: radius * 0.42,
      homing: false,
      vel: new THREE.Vector3(),
      life: 4,
      track: null,
      trackAt: new THREE.Vector3(),
      off: new THREE.Vector3(),
      trackSpeed: 0,
      hit: new Set(),
      plan: { onTurn: [], onHit: [], onEnd: [], onKill: [] },
      group: { met: false, volley: ++this.volley },
      tail: 0,
      dead: false,
      sub: false,
      turned: pts[0].clone(),
      size: 1,
      spin: Math.random() * 6,
      near: false,
      whiz: false,
    };
  }
  /** Extra projectiles made by skins and abilities. */
  sub(o: SubShot) {
    const sh = o.owner.skin.shot;
    const s = this.make(
      o.owner,
      o.pts,
      o.dmg,
      o.speed ?? 46,
      o.radius ?? 0.3,
      o.style ?? sh.style,
      o.color ?? sh.color,
      o.color2 ?? sh.color2,
    );
    s.sub = true;
    s.pierce = o.pierce ?? 0;
    for (const i of o.skip ?? []) s.hit.add(i);
    s.plan = { onTurn: [], onHit: o.onHit ?? [], onEnd: o.onEnd ?? [], onKill: [] };
    s.ability = o.ability;
    s.size = o.size ?? 0.8;
    if (o.homing) {
      s.homing = true;
      s.vel.copy(s.dir).multiplyScalar(s.speed);
      s.life = o.life ?? 2;
    }
    this.list.push(s);
    return s;
  }

  /** Instant piercing beam. */
  beam(
    a: Actor,
    from: THREE.Vector3,
    to: THREE.Vector3,
    dmg: number,
    color: string,
    color2: string,
    w = 0.2,
    o: { ability?: string; walls?: boolean } = {},
  ) {
    const sim = this.sim,
      ph = sim.world.physics;
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    dir.normalize();
    let start = from.clone(),
      left = len,
      end = to.clone(),
      skip: Shape | null = null;
    for (let k = 0; k < 14 && left > 0.1; k++) {
      const h = ph.raycast(start, dir, left, hit, skip);
      if (!h) break;
      if (h.kind === 'shape' && h.shape) {
        const s = h.shape;
        sim.hitShape(s, dmg * 0.8, a, h.point.clone());
        skip = s;
        left -= h.dist + 0.02;
        start = h.point.clone().addScaledVector(dir, 0.02);
        continue;
      }
      end = h.point.clone();
      sim.fx.impact(end, h.normal, color, color2, 1.4);
      if (h.kind === 'ground') sim.fx.marks.add('scorch', end.x, end.z, 1.1, '#000', 6);
      break;
    }
    for (const t of [...sim.actors]) {
      if (!sim.hostileTo(a, t) || t.untouchable) continue;
      const k = sweepBody(from, end, t, 0.35);
      if (k < 0) continue;
      const p = from.clone().lerp(end, k);
      sim.damage(t, dmg, {
        src: a,
        at: p,
        crit: this.head(t, p),
        ability: o.ability,
        kind: o.ability ? 'ability' : 'shot',
        knock: dir.clone().multiplyScalar(4).setY(1.5),
      });
      sim.fx.impact(p, dir.clone().negate(), color, color2, 1);
    }
    const n = Math.max(1, Math.ceil(from.distanceTo(end) / 40)),
      p = from.clone(),
      q = new THREE.Vector3();
    for (let i = 1; i <= n; i++) {
      q.lerpVectors(from, end, i / n);
      sim.fx.ribbons.add(p, q, w * 2.2, w * 2.2, color, 0.32, 1, 1.6, false);
      sim.fx.ribbons.add(p, q, w, w, color2, 0.24, 1, 2.6, false);
      p.copy(q);
    }
    const L = from.distanceTo(end);
    for (let i = 0; i < Math.min(26, L / 3); i++)
      sim.fx.particles.emit({
        sprite: 'orb',
        at: tmp.copy(from).addScaledVector(dir, Math.random() * Math.min(L, 80)),
        spray: 0.8,
        life: 0.7,
        size: 0.14,
        grow: 0.1,
        color,
        color2,
        bright: 2,
      });
    return end;
  }
  private head(t: Actor, p: THREE.Vector3) {
    return t.kind !== 'boss' && p.y > t.pos.y + t.height * 0.78;
  }

  /** The king hits an area instead of shooting. */
  private shock(a: Actor, plan: ShotPlan, dmg: number) {
    const sim = this.sim,
      fx = sim.fx,
      sk = a.skin,
      c = sk.shot.color,
      c2 = sk.shot.color2,
      sc = plan.shock!.scale,
      f = a.facing(new THREE.Vector3()),
      at = a.pos.clone(),
      rot = Math.atan2(f.x, f.z);
    const flat = a.body.floor !== 'ground' && a.body.grounded ? at.y : undefined;
    const go = () => {
      const R = KING_SHOCK.front * sc,
        r = KING_SHOCK.around * sc;
      fx.marks.add('cone', at.x, at.z, R, c, 0.42, { rot: Math.PI + rot, fill: 1, alpha: 0.8, y: flat });
      fx.marks.add('ring', at.x, at.z, r * 0.3, c2, 0.4, { grow: (r / 0.4) * 0.75, y: flat });
      fx.marks.add('board', at.x, at.z, 2, c, 0.55, { grow: r / 0.5, fade: 0.5, y: flat });
      for (let k = 0; k < 22; k++) {
        const q = (Math.random() - 0.5) * 1.7 + rot,
          d = 1.2 + Math.random() * 2,
          dir = tmp.set(Math.sin(q), 0, Math.cos(q));
        fx.particles.emit({
          sprite:
            sk.shot.style === 'note'
              ? ['note', 'note2', 'star']
              : sk.shot.style === 'bone'
                ? ['wisp', 'skull']
                : sk.shot.style === 'sun'
                  ? ['flame', 'fire', 'sun']
                  : ['square', 'orb'],
          at: new THREE.Vector3(at.x + dir.x * d, at.y + 0.3 + Math.random() * 0.8, at.z + dir.z * d),
          vel: dir
            .clone()
            .multiplyScalar(R * 2.1)
            .setY(Math.random() * 2.4),
          life: 0.45,
          size: 0.34,
          grow: 0.5,
          color: c2,
          color2: c,
          bright: 2,
          drag: 2.5,
          spin: 5,
        });
      }
      fx.dust(at, sim.world.island.surface(at.x, at.z), 8, 1.8);
      fx.flash(at.clone().setY(at.y + 1.4), c, 60, 0.2, 14);
      if (a === sim.player) fx.onShake?.(at, 0.3);
      const eye = a.centre(new THREE.Vector3());
      let any = false;
      for (const t of [...sim.enemies(a, at, R)]) {
        const k = shockShare(t.pos.x - at.x, t.pos.z - at.z, f, KING_SHOCK, sc);
        if (!k || Math.abs(t.pos.y - at.y) > 3.5 + t.height * 0.3 || t.untouchable) continue;
        const tc = t.centre(new THREE.Vector3());
        if (!sim.world.physics.clear(eye, tc, t.body.floorShape)) continue;
        const kn = tmp
          .subVectors(t.pos, at)
          .setY(0)
          .normalize()
          .multiplyScalar(5 * k)
          .setY(2.4)
          .clone();
        const had = t.alive;
        any = true;
        sim.damage(t, dmg * k * (plan.shock!.nova ? 1.35 : 1), { src: a, at: tc, knock: kn });
        for (const e of plan.onHit) this.effect(e, a, tc, t, dmg * k);
        if (had && !t.alive) for (const e of plan.onKill) this.effect(e, a, tc, t, dmg);
        fx.impact(tc, UP, c, c2, 1.1);
      }
      const front = at
        .clone()
        .addScaledVector(f, R * 0.45)
        .setY(at.y + 1);
      sim.hitShapes(a, front, R * 0.5, dmg * 0.9);
      if (plan.shock!.nova) {
        fx.explosion(at.clone().setY(at.y + 1), 4.2, c, c2, false);
        sim.sfx('explode', at, 0.9);
      }
      void any;
    };
    this.later.push({ t: 0.11, go });
  }
  later: { t: number; go: () => void }[] = [];

  // ---------------------------------------------------------------- flight
  update(dt: number) {
    for (let i = this.later.length - 1; i >= 0; i--) {
      const l = this.later[i];
      l.t -= dt;
      if (l.t <= 0) {
        this.later.splice(i, 1);
        l.go();
      }
    }
    const cam = this.sim.player?.pos;
    for (const s of [...this.list]) {
      s.near = !cam || Math.hypot(s.pos.x - cam.x, s.pos.z - cam.z) < 130;
      if (s.homing) this.fly(s, dt);
      else this.follow(s, dt);
      if ((s.life -= dt) <= 0) this.end(s, true);
    }
    const H = this.sim.heads;
    H.begin();
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      if (s.dead) {
        this.list[i] = this.list[this.list.length - 1];
        this.list.pop();
        continue;
      }
      if (!s.near) continue;
      s.spin += dt * (s.style === 'shuriken' ? 26 : s.style === 'coin' ? 18 : 7);
      q4.setFromUnitVectors(Z, s.dir);
      if (s.style === 'shuriken') q4.multiply(q5.setFromAxisAngle(UP, s.spin));
      else q4.multiply(q5.setFromAxisAngle(Z, s.spin));
      m4.compose(s.pos, q4, s3.setScalar(s.size));
      H.put(s.style, m4, s.color, s.color2);
    }
    H.end();
  }
  private trail(s: Shot, from: THREE.Vector3) {
    if (!s.near) return;
    const w = s.width * s.size;
    this.sim.fx.ribbons.add(from, s.pos, w, w, s.color, s.owner.piece === 'pawn' ? 0.3 : s.owner.piece === 'rook' ? 0.4 : 0.55, 1, 1.5);
    if (Math.random() < 0.55) this.sim.fx.tail(s.style, s.pos, s.color, s.color2);
  }
  private follow(s: Shot, dt: number) {
    if (s.track && s.track.alive) {
      a0.copy(s.track.centre(b0)).sub(s.trackAt);
      a0.clampLength(0, 3.2);
      d0.subVectors(a0, s.off);
      const m = s.trackSpeed * dt;
      if (d0.length() > m) d0.setLength(m);
      s.off.add(d0);
    }
    let left = s.speed * dt;
    const from = s.pos.clone();
    for (let g = 0; g < 12 && left > 1e-5 && !s.dead; g++) {
      const e = s.pts[s.seg + 1];
      const d = e.distanceTo(s.base),
        m = Math.min(left, d);
      a0.copy(s.base).addScaledVector(s.dir, m);
      if (m >= d - 1e-6) a0.copy(e);
      const k = Math.min(1, (s.travelled + m) / Math.max(1, s.total * 0.9));
      b0.copy(a0).addScaledVector(s.off, k * k * (3 - 2 * k));
      if (this.sweep(s, s.pos, b0)) break;
      s.base.copy(a0);
      s.pos.copy(b0);
      s.travelled += m;
      left -= m;
      if (m >= d - 1e-6) {
        s.seg++;
        if (s.seg >= s.pts.length - 1) {
          this.end(s, false);
          break;
        }
        const at = s.pos.clone();
        s.dir.subVectors(s.pts[s.seg + 1], s.pts[s.seg]).normalize();
        if (!(s.tail && s.seg === s.pts.length - 2)) this.turn(s, at);
      }
    }
    this.trail(s, from);
  }
  private fly(s: Shot, dt: number) {
    const from = s.pos.clone();
    if (!s.track?.alive || s.hit.has(s.track.id)) s.track = this.sim.nearest(s.owner, s.pos, 24, s.hit);
    if (s.track) {
      a0.copy(s.track.centre(b0)).sub(s.pos).normalize();
      const c = Math.cos(5.4 * dt);
      d0.copy(s.vel).normalize();
      if (d0.dot(a0) < c) {
        const ax = b0.crossVectors(d0, a0);
        if (ax.lengthSq() > 1e-8) d0.applyAxisAngle(ax.normalize(), 5.4 * dt);
        else d0.copy(a0);
      } else d0.copy(a0);
      s.vel.copy(d0).multiplyScalar(s.speed);
    }
    s.spin += dt;
    b0.copy(s.pos).addScaledVector(s.vel, dt);
    const w = Math.sin(this.sim.time * 13 + s.group.volley + s.dmg * 7 + s.pts[1].x) * 1.6 * dt;
    b0.y += w;
    s.dir.copy(s.vel).normalize();
    if (!this.sweep(s, s.pos, b0)) s.pos.copy(b0);
    this.trail(s, from);
  }
  /** Move from p to q; true when the projectile stopped or changed course. */
  private sweep(s: Shot, p: THREE.Vector3, q: THREE.Vector3): boolean {
    const sim = this.sim,
      d = tmp.subVectors(q, p);
    const len = d.length();
    if (len < 1e-6) return false;
    const dir = d.clone().multiplyScalar(1 / len);
    const from = p.clone(),
      to = q.clone();
    let wall = sim.world.physics.raycast(from, dir, len + 0.05, hit);
    let lim = wall ? wall.dist / len : 1.001;
    let skip: Shape | null = null;
    // whoever is closest first
    const cand: [number, Actor][] = [];
    for (const t of sim.actors) {
      if (!sim.hostileTo(s.owner, t) || s.hit.has(t.id) || t.untouchable) continue;
      if (Math.abs(t.pos.x - from.x) > len + 3 || Math.abs(t.pos.z - from.z) > len + 3) continue;
      const k = sweepBody(from, to, t, s.radius);
      if (k >= 0 && k <= lim) cand.push([k, t]);
    }
    cand.sort((x, y) => x[0] - y[0]);
    for (const [k, t] of cand) {
      const at = from.clone().addScaledVector(dir, k * len);
      this.strike(s, t, at, dir);
      if (s.dead) {
        s.pos.copy(at);
        return true;
      }
    }
    if (sim.player && !s.whiz && s.team !== sim.player.team && s.pos.distanceTo(sim.player.eye(b0.clone())) < 2.6) {
      s.whiz = true;
      sim.sfx('whiz', s.pos, 0.5, 0.9 + Math.random() * 0.3);
    }
    for (let g = 0; wall && g < 8; g++) {
      const h = wall,
        at = h.point.clone(),
        n = h.normal.clone();
      if (h.kind === 'shape' && h.shape) {
        const sh = h.shape;
        const mat = (sh.ref as { mat?: Mat })?.mat ?? 'wood';
        const gone = sim.hitShape(sh, s.dmg, s.owner, at);
        if (s.near) {
          sim.fx.chips(at, n, mat);
          if (Math.random() < 0.6) sim.sfx(`hit_${mat === 'plant' || mat === 'cloth' ? 'wood' : mat}`, at, 0.4);
        }
        if (s.pierce > 0 || (gone && s.owner.piece === 'rook')) {
          skip = sh;
          const used = h.dist + 0.02;
          from.copy(at).addScaledVector(dir, 0.02);
          const rest = Math.max(0, len - used);
          if (rest <= 0) return false;
          wall = sim.world.physics.raycast(from, dir, rest, hit, skip);
          lim = 0;
          continue;
        }
      }
      if (s.bounce > 0) {
        s.bounce--;
        s.dmg *= 1 + s.gain;
        s.hit.clear();
        const r = dir
          .clone()
          .addScaledVector(n, -2 * dir.dot(n))
          .normalize();
        const rest = Math.max(7, Math.min(24, s.total - s.travelled));
        s.pos.copy(at).addScaledVector(n, 0.06);
        s.base.copy(s.pos);
        s.pts = [s.pos.clone(), s.pos.clone().addScaledVector(r, rest)];
        s.seg = 0;
        s.dir.copy(r);
        s.off.set(0, 0, 0);
        s.track = null;
        s.travelled = 0;
        s.total = rest;
        s.tail = 0;
        s.vel.copy(r).multiplyScalar(s.speed);
        if (s.near) {
          sim.fx.impact(at, n, s.color, s.color2, 0.6);
          sim.sfx('bounce', at, 0.35, 0.9 + Math.random() * 0.3);
        }
        return true;
      }
      s.pos.copy(at).addScaledVector(n, 0.05);
      if (s.near) {
        sim.fx.impact(at, n, s.color, s.color2, s.size * (s.owner.piece === 'rook' ? 1.6 : 0.9));
        if (h.kind !== 'shape') {
          sim.fx.chips(at, n, h.kind === 'ground' ? 'ground' : 'stone', sim.world.island.surface(at.x, at.z), s.size);
          sim.sfx(h.kind === 'ground' ? 'hit_dirt' : 'hit_stone', at, 0.35);
        }
      }
      this.end(s, false);
      return true;
    }
    return false;
  }
  private strike(s: Shot, t: Actor, at: THREE.Vector3, dir: THREE.Vector3) {
    const sim = this.sim;
    s.hit.add(t.id);
    let dmg = s.dmg,
      crit = this.head(t, at);
    if (s.plan.onHit.includes('backstab') && t.facing(b0.clone()).dot(dir) > 0.35) {
      dmg *= 1.75 / 1.5;
      crit = true;
    }
    const had = t.alive,
      k = s.owner.piece === 'rook' && !s.sub ? 7 : s.owner.piece === 'knight' && !s.sub ? 4 : 1.4;
    const froze = t.has('freeze');
    sim.damage(t, dmg, {
      src: s.owner,
      at,
      crit,
      kind: s.ability ? 'ability' : 'shot',
      ability: s.ability,
      knock: dir
        .clone()
        .multiplyScalar(k)
        .setY(k > 3 ? 2 : 0),
    });
    if (s.near) {
      sim.fx.impact(at, dir.clone().negate(), s.color, s.color2, crit ? 1.4 : 1);
      sim.sfx('hit_flesh', at, 0.35, 0.9 + Math.random() * 0.2);
    }
    for (const e of s.plan.onHit) if (e === 'shatter' ? froze : true) this.effect(e, s.owner, at, t, s.dmg, s);
    if (had && !t.alive) for (const e of s.plan.onKill) this.effect(e, s.owner, at, t, s.dmg, s);
    if (s.pierce-- <= 0) {
      for (const e of s.plan.onEnd) if (!s.plan.onHit.includes(e) && e !== 'hunt') this.effect(e, s.owner, at, t, s.dmg, s);
      s.dead = true;
    }
  }
  private turn(s: Shot, at: THREE.Vector3) {
    if (s.near) {
      this.sim.fx.particles.emit({ sprite: 'ring', at, life: 0.2, size: 0.3, grow: 3, color: s.color, bright: 1.4, vary: 0 });
      if (s.owner.piece === 'knight') this.sim.sfx('turn', at, 0.3);
    }
    for (const e of s.plan.onTurn) this.effect(e, s.owner, at, null, s.dmg, s);
    s.turned.copy(at);
  }
  private end(s: Shot, timeout: boolean) {
    if (s.dead) return;
    s.dead = true;
    if (timeout && !s.homing) return;
    for (const e of s.plan.onEnd) this.effect(e, s.owner, s.pos.clone(), null, s.dmg, s);
    if (s.plan.onTurn.includes('firetrail')) this.effect('firetrail', s.owner, s.pos.clone(), null, s.dmg, s);
  }

  // ---------------------------------------------------------------- skin effects
  effect(e: Effect, a: Actor, at: THREE.Vector3, t: Actor | null, dmg: number, s?: Shot) {
    const sim = this.sim,
      fx = sim.fx,
      c = s?.color ?? a.skin.shot.color,
      c2 = s?.color2 ?? a.skin.shot.color2;
    const skip = new Set(t ? [t.id] : []);
    const radial = (dirs: { x: number; z: number }[], r: number, share: number, style?: ShotStyle) => {
      for (const d of dirs) {
        const p = at.clone();
        const q = p.clone().add(new THREE.Vector3(d.x, 0, d.z).multiplyScalar(r));
        this.sub({ owner: a, pts: [p, q], dmg: dmg * share, skip, style, size: 0.7, speed: 34, radius: 0.32 });
      }
    };
    switch (e) {
      case 'burst':
        sim.splash(a, at, 2.4, dmg * 0.4, { skip, props: 0.3 });
        fx.particles.emit({
          sprite: 'coin',
          n: 9,
          at,
          spray: 5,
          up: 3,
          life: 0.9,
          size: 0.24,
          color: '#ffd23f',
          color2: '#ff9d2e',
          bright: 1.5,
          gravity: 15,
          spin: 8,
        });
        fx.particles.emit({ sprite: 'burst', at, life: 0.2, size: 2.4, grow: 1.5, color: c2, color2: c, bright: 2 });
        sim.sfx('coin', at, 0.4, 0.9 + Math.random() * 0.3);
        break;
      case 'jackpot':
        radial(EIGHT, 9, 0.6, 'coin');
        fx.explosion(at, 2.2, '#ffd23f', '#fff3b0', false);
        sim.sfx('jackpot', at, 0.8);
        break;
      case 'icepatch':
        sim.zones.add({ kind: 'ice', x: at.x, z: at.z, r: 3, life: 4, src: a });
        sim.sfx('ice', at, 0.5);
        break;
      case 'chill':
        if (t) sim.status(t, 'chill', 3, 0, a);
        break;
      case 'strike': {
        const g = sim.world.physics.floor(at.x, at.y, at.z, 1, 14);
        const p = new THREE.Vector3(at.x, g, at.z);
        for (let k = 0; k < 3; k++)
          fx.ribbons.lightning(
            p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, 17, (Math.random() - 0.5) * 6)),
            p,
            k ? c2 : c,
            0.16,
            0.26,
          );
        fx.explosion(p.clone().setY(g + 0.4), 1.8, c, c2, false);
        fx.marks.add('scorch', at.x, at.z, 1.8, '#000', 5);
        sim.splash(a, p, 2.6, dmg * 0.4, { height: 4 });
        sim.sfx('thunder', at, 0.6, 0.9 + Math.random() * 0.2);
        break;
      }
      case 'chain': {
        if (!t) break;
        const seen = new Set([t.id]);
        let p = at.clone();
        for (const k of [0.6, 0.4]) {
          const n = sim.nearest(a, p, 9, seen);
          if (!n) break;
          const q = n.centre(new THREE.Vector3());
          fx.ribbons.lightning(p, q, c, 0.12, 0.28);
          fx.ribbons.lightning(p, q, c2, 0.07, 0.22);
          sim.damage(n, dmg * k, { src: a, at: q });
          fx.particles.emit({ sprite: 'zap', at: q, life: 0.18, size: 1.3, color: c, bright: 2 });
          seen.add(n.id);
          p = q;
        }
        sim.sfx('zap', at, 0.5);
        break;
      }
      case 'hunt': {
        const n = sim.nearest(a, at, 13, s?.hit, true);
        if (!n) {
          fx.explosion(at, 1.2, c, c2, false);
          break;
        }
        const q = n.centre(new THREE.Vector3());
        const k = this.sub({
          owner: a,
          pts: [at.clone(), q, q.clone().add(q.clone().sub(at).setLength(1.5))],
          dmg: dmg * 0.8,
          speed: 52,
          onHit: ['burn'],
          size: 1,
        });
        k.track = n;
        k.trackAt.copy(q);
        k.trackSpeed = 7;
        k.plan.onTurn = [];
        fx.particles.emit({ sprite: 'ring2', at, life: 0.25, size: 0.5, grow: 4, color: c, bright: 2, vary: 0 });
        sim.zones.line('fire', at, q, 0.9, 3, a, 12);
        break;
      }
      case 'firetrail':
        if (s) sim.zones.line('fire', s.turned, at, 0.95, 3, a, 12);
        break;
      case 'burn':
        if (t) sim.status(t, 'burn', 3, 8 * a.dmgMul, a);
        break;
      case 'cloud':
        sim.zones.add({ kind: 'toxin', x: at.x, y: at.y, z: at.z, r: 2.2, life: 3, src: a, dps: 10 * a.dmgMul });
        break;
      case 'meet':
        break;
      case 'hole':
        if (s?.group.met) break;
        if (s) s.group.met = true;
        sim.zones.add({ kind: 'hole', x: at.x, y: at.y, z: at.z, r: 6, life: 1.25, src: a, dps: 45 * a.dmgMul });
        sim.sfx('hole', at, 0.8);
        break;
      case 'plus':
        fx.particles.emit({
          sprite: ['chip', 'dirt', 'puff'],
          n: 14,
          at,
          spray: 4,
          up: 2,
          life: 0.7,
          size: 0.4,
          color: '#f0d69a',
          glow: 0,
          gravity: 8,
        });
        radial(FOUR, 8, 0.45, 'sand');
        sim.sfx('sand', at, 0.6);
        break;
      case 'burnline':
        if (s) {
          const b = s.pts[0].clone(),
            e = at.clone();
          if (b.distanceTo(e) > 60) e.copy(b).addScaledVector(d0.subVectors(at, b).normalize(), 60);
          sim.zones.line('fire', b, e, 1.1, 4, a, 14);
        }
        break;
      case 'sting':
        if (t) sim.status(t, 'sting', 1.5, 0.25, a);
        break;
      case 'shatter':
        if (t) t.status.delete('freeze');
        radial(EIGHT, 7, 0.3 * 1.8, 'icicle');
        fx.particles.emit({
          sprite: ['shard', 'flake'],
          n: 24,
          at,
          spray: 6,
          up: 2,
          life: 0.9,
          size: 0.3,
          color: '#e8fbff',
          color2: '#7fd8ff',
          bright: 1.5,
          gravity: 10,
          spin: 8,
        });
        sim.sfx('icebreak', at, 0.8);
        break;
      case 'split8':
        radial(EIGHT, 5, 0.25, 'star');
        sim.sfx('sparkle', at, 0.35, 0.9 + Math.random() * 0.4);
        break;
      case 'leech':
        sim.heal(a, dmg * 0.35, true);
        if (t) {
          const p = t.centre(new THREE.Vector3()),
            q = a.centre(new THREE.Vector3());
          fx.ribbons.add(p, q, 0.05, 0.12, c, 0.4, 0.8, 1.4);
          fx.particles.emit({
            sprite: 'orb',
            n: 6,
            at: p,
            vel: q.sub(p).multiplyScalar(1.6),
            spray: 1,
            life: 0.55,
            size: 0.2,
            color: c,
            bright: 2,
          });
        }
        break;
      case 'raise':
        sim.on.emit('raise', a, at.clone());
        break;
      case 'nova':
        break;
      case 'dance':
        if (t) {
          sim.status(t, 'dance', 1.6, 0, a);
          fx.particles.emit({
            sprite: ['note', 'note2'],
            n: 6,
            at,
            spray: 1.6,
            up: 2,
            life: 1.1,
            size: 0.4,
            color: c,
            color2: c2,
            bright: 1.6,
            rot: 0,
          });
        }
        break;
      case 'backstab':
        break;
      case 'vanish':
        sim.status(a, 'invis', 3, 0, a);
        fx.particles.emit({
          sprite: ['smoke', 'wisp'],
          n: 12,
          at: a.centre(new THREE.Vector3()),
          box: 0.4,
          spray: 1.6,
          life: 0.9,
          size: 1,
          grow: 1.8,
          color: '#2b1147',
          color2: '#6a2fa8',
          alpha: 0.6,
          glow: 0.1,
          drag: 2,
        });
        sim.sfx('vanish', a.pos, 0.6);
        break;
    }
  }
}
