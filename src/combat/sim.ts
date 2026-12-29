import * as THREE from 'three';
import { Actor, type ActorOptions, type StatusId } from '../actors/actor';
import { separate, stepActor, type MoveWorld } from '../actors/motion';
import { ActorView, FADE_AFTER, chestMuzzle, gearFor, type ActorAssets } from '../actors/view';
import { Emitter } from '../core/emitter';
import type { Mat } from '../data/props';
import type { Grade, HeroId } from '../data/types';
import { dry, PIT } from '../data/world';
import type { WeaponInfo } from '../data/weapons';
import type { Fx } from '../fx/fx';
import type { Surface } from '../world/valley';
import { newHit, type Shape } from '../world/physics';
import type { Item } from '../world/scenery';
import type { World } from '../world/world';
import { Abilities } from './abilities';
import { Shots } from './shots';
import { Support } from './support';
import { Throwing } from './throw';
import { Zones } from './zones';

export type DamageKind = 'shot' | 'blast' | 'ability' | 'dot' | 'zone' | 'fall' | 'melee';
export interface DamageOptions {
  src?: Actor | null;
  kind?: DamageKind;
  head?: boolean;
  at?: THREE.Vector3;
  dir?: THREE.Vector3;
  pierceShield?: boolean;
  knock?: THREE.Vector3;
  ability?: string;
}
export interface DamageEvent {
  target: Actor;
  src: Actor | null;
  amount: number;
  /** What it really took off, without the overkill. */
  dealt: number;
  shield: number;
  head: boolean;
  kind: DamageKind;
  at: THREE.Vector3;
  dead: boolean;
}
/** Walls and barricades that people put up sit in the physics grid as shapes with this as their `ref`. */
export interface Structure {
  structure: true;
  hp: number;
  maxHp: number;
  mat: Mat;
  team: number;
  owner: Actor | null;
  hurt(amount: number, by: Actor | null, at: THREE.Vector3): void;
}
export const isStructure = (r: unknown): r is Structure => !!r && (r as Structure).structure === true;

export type SimEvents = {
  damage: [DamageEvent];
  kill: [target: Actor, src: Actor | null, kind: DamageKind, head: boolean];
  sound: [id: string, at: THREE.Vector3 | null, volume: number, rate: number];
  /** something that keeps sounding; sent every frame while it does */
  hum: [key: string, id: string, at: THREE.Vector3, volume: number, rate: number];
  /** a charge of this radius went off */
  boom: [at: THREE.Vector3, r: number];
  break: [item: Item, by: Actor | null, at: THREE.Vector3];
  chop: [item: Item, by: Actor | null, at: THREE.Vector3, amount: number];
  fire: [a: Actor];
  /** a round went past the player, this many metres away */
  near: [a: Actor, off: number];
  /** somebody calls people to their side */
  raise: [a: Actor, at: THREE.Vector3, n: number, seconds: number];
  blocked: [a: Actor, why: string];
  status: [a: Actor, s: StatusId];
};
/** What it takes to earn a support call, in damage done. */
export const SUPPORT_COST = 520;
/** how much a round has to do before somebody flinches */
const FLINCH = 14;
const v = new THREE.Vector3(),
  sph = new THREE.Sphere(),
  feel = new THREE.Ray(),
  felt = newHit(),
  fr = new THREE.Frustum(),
  pm = new THREE.Matrix4();
/** what bigger things are made of, by the name of their model */
const MADE: [RegExp, Mat][] = [
  [/(tent|hesco|sandwall|nest|camonet|cot|bladder|haybale|tarp)/, 'cloth'],
  [
    /(truck|mrap|jeep|apc|tank|car|heli|rotor|airlifter|uav|howitzer|mortar|sam|^mg|boxcar|flatcar|signal|shunter|buffer|iso|hangar|quonset|radome|dish|mast|silo|chain|relay|crane|gantry|boom|pylon|wire)/,
    'metal',
  ],
  [/(barn|shed|sawmill|hut|cabin|dock|pier|logs|fence|platform|footbridge|stall|cart|crate|booth|mill)/, 'wood'],
];

/** The fight: every actor, projectile and lingering area, and the rules between them. */
export class Sim {
  readonly actors: Actor[] = [];
  readonly on = new Emitter<SimEvents>();
  readonly shots: Shots;
  readonly zones: Zones;
  readonly abilities: Abilities;
  readonly thrown: Throwing;
  readonly support: Support;
  /** places where something is about to go off, for whoever has the sense to run */
  readonly dangers: { x: number; y: number; z: number; r: number; until: number; by: Actor | null }[] = [];
  readonly root = new THREE.Group();
  time = 0;
  player: Actor | null = null;
  viewDist = 150;
  private mw: MoveWorld;
  falling: { g: THREE.Group; t: number; ax: THREE.Vector3; q: THREE.Quaternion; it: Item }[] = [];
  broken: { it: Item; t: number }[] = [];
  friendly = false;
  maxViews = 40;
  constructor(
    readonly world: World,
    readonly fx: Fx,
    readonly assets: ActorAssets,
  ) {
    this.shots = new Shots(this);
    this.zones = new Zones(this);
    this.abilities = new Abilities(this);
    this.thrown = new Throwing(this);
    this.support = new Support(this);
    fx.cases.onLand = (at, long, hard) => {
      if (hard && this.near(at, 12)) this.sfx('casing', at, hard * 2, Math.max(0.7, 1.24 - long * 6));
    };
    this.mw = {
      physics: world.physics,
      valley: world.valley,
      surfaceOf: (a) => this.surfaceOf(a),
      events: {
        land: (a, s, h) => this.landed(a, s, h),
        step: (a, s) => {
          const loud = a.low ? 0.25 : a.intent.sprint ? 1 : 0.6;
          if (a.has('cold') && this.heard(a, 30)) this.sfx('icebreak', a.pos, loud * 0.5, 0.9 + Math.random() * 0.3);
          if (!(a.hero?.id === 'hood' && a !== this.player) && this.heard(a, 10 + loud * 26)) {
            this.sfx(
              `step_${s === 'path' || s === 'soil' || s === 'litter' || s === 'needles' ? 'dirt' : s === 'rock' || s === 'cobble' ? 'stone' : s}`,
              a.pos,
              loud * (a === this.player ? 0.32 : 0.6) * (a.hero?.id === 'hood' ? 0.4 : 1),
              0.92 + Math.random() * 0.16,
            );
            if (s === 'water') this.fx.splash(v.set(a.pos.x, 0.05, a.pos.z), 0.45);
            else if (a.intent.sprint && !['wood', 'stone', 'cobble', 'snow'].includes(s)) this.fx.dust(a.pos, s, 1, 0.8);
          }
        },
        jump: (a) => {
          if (this.heard(a, 25)) this.sfx('jump', a.pos, 0.35);
        },
        splash: (a, s) => {
          if (this.heard(a)) {
            this.sfx('splash', a.pos, Math.min(1, 0.3 + s * 0.05));
            this.fx.splash(v.set(a.pos.x, 0.05, a.pos.z), Math.min(2, 0.6 + s * 0.08));
          }
        },
        glide: (a, on) => {
          if (on && this.heard(a)) this.sfx('glide', a.pos, 0.6);
        },
      },
    };
  }
  /** Is the player close enough to notice? */
  near(p: { x: number; z: number }, d: number) {
    return !this.player || this.player.dist(p) < d;
  }
  heard(a: Actor, d = 60) {
    return a === this.player || this.near(a.pos, d);
  }
  /** Something that can be heard far away; whoever is not on the same side turns to it. */
  noise(at: THREE.Vector3, loud: number, by: Actor | null) {
    for (const o of this.actors) if (o.alive && o !== by && (!by || o.hostile(by)) && o.dist(at) < loud) o.brain?.onNoise?.(at, by);
  }
  danger(at: { x: number; y: number; z: number }, r: number, seconds: number, by: Actor | null) {
    this.dangers.push({ x: at.x, y: at.y, z: at.z, r, until: this.time + seconds, by });
  }
  gunshot(a: Actor, at: THREE.Vector3, w: WeaponInfo) {
    this.sfx(`gun_${w.sound}`, at, a === this.player ? 0.85 : 1, 0.97 + Math.random() * 0.06);
    if (a.lastFire < 0.02 && (a.shots % 4 === 1 || w.rate < 4)) this.noise(at, w.loud * (a.hero?.id === 'hood' ? 0.7 : 1), a);
  }
  /** What a piece of the fixed world is made of. */
  matOf(owner: number, _at: THREE.Vector3): Mat {
    const n = this.world.scenery.items[owner]?.name ?? '';
    for (const [re, m] of MADE) if (re.test(n)) return m;
    return 'stone';
  }
  sfx(id: string, at: THREE.Vector3 | null = null, volume = 1, rate = 1) {
    this.on.emit('sound', id, at, volume, rate);
  }
  /** What somebody stands on. */
  under(a: Actor): Surface {
    return a.body.floor === 'ground' ? this.world.valley.surface(a.pos.x, a.pos.z) : this.surfaceOf(a);
  }
  private surfaceOf(a: Actor): Surface {
    const r = a.body.floorShape?.ref as Item | Structure | undefined;
    const m = r?.mat;
    return m === 'wood' || m === 'plant' || m === 'cloth'
      ? 'wood'
      : m
        ? 'stone'
        : a.body.floor === 'static'
          ? this.matOf(a.body.owner, a.pos) === 'wood'
            ? 'wood'
            : 'stone'
          : 'grass';
  }

  // ---------------------------------------------------------------- actors
  spawn(o: ActorOptions, x: number, z: number, y?: number): Actor {
    const a = new Actor(o);
    if (y === undefined) this.world.physics.place(a.body.pos, x, z);
    else a.body.pos.set(x, y, z);
    a.home.copy(a.body.pos);
    this.actors.push(a);
    return a;
  }
  despawn(a: Actor) {
    a.removed = true;
    a.alive = false;
    if (a.view) {
      a.view.dispose();
      a.view = null;
    }
    const i = this.actors.indexOf(a);
    if (i >= 0) this.actors.splice(i, 1);
    if (this.player === a) this.player = null;
  }
  revive(a: Actor, hp = 1) {
    a.alive = true;
    a.deadT = 0;
    a.hp = Math.round(a.maxHp * hp);
    a.status.clear();
    a.motion = null;
    for (const g of a.slots) g.mag = g.w.mag;
    a.reloadT = a.drawT = a.burst = 0;
    a.body.vel.set(0, 0, 0);
    a.moveMode = 'ground';
    // a fresh body: the fallen one lies in a different pose
    a.view?.dispose();
    a.view = null;
  }
  clear() {
    for (const a of [...this.actors]) this.despawn(a);
    this.shots.clear();
    this.zones.clear();
    this.fx.clear();
    for (const f of this.falling) f.g.removeFromParent();
    this.falling.length = 0;
    this.abilities.clear();
    this.thrown.clear();
    this.support.clear();
    this.dangers.length = 0;
  }
  /** Somebody else steps in. */
  transform(a: Actor, hero: HeroId, outfit?: string, grade: Grade = 0) {
    a.view?.dispose();
    a.view = null;
    a.setHero(hero, outfit, grade);
  }
  hostileTo(a: Actor, o: Actor) {
    return o.alive && a !== o && a.hostile(o);
  }
  *enemies(a: Actor, at: { x: number; z: number }, r: number) {
    for (const o of this.actors) if (o.alive && a.hostile(o) && Math.hypot(o.pos.x - at.x, o.pos.z - at.z) <= r + o.body.r) yield o;
  }
  nearest(a: Actor, at: THREE.Vector3, r: number, skip?: Set<number>, los = false) {
    let best: Actor | null = null,
      bd = r;
    for (const o of this.actors) {
      if (!o.alive || !a.hostile(o) || skip?.has(o.id) || o.untouchable || o.has('ghost')) continue;
      const d = o.centre(v).distanceTo(at);
      if (d < bd && (!los || this.world.physics.clear(at, o.centre(new THREE.Vector3())))) {
        bd = d;
        best = o;
      }
    }
    return best;
  }
  muzzle(a: Actor, out = new THREE.Vector3()) {
    // right after a blink or a flight the drawn weapon is still where the piece used to be
    if (a.view?.root.visible && a.view.muzzle(out).distanceToSquared(a.pos) < (a.height * 1.7 + 1) ** 2) return out;
    return chestMuzzle(a, out);
  }

  // ---------------------------------------------------------------- damage
  /** Damage computer opponents do to each other, so their duels last long enough to walk in on. */
  botDuel = 1;
  damage(t: Actor, amount: number, o: DamageOptions = {}): number {
    if (!t.alive || (t.untouchable && o.kind !== 'zone') || amount <= 0) return 0;
    const src = o.src ?? null,
      kind = o.kind ?? 'shot',
      rule = kind !== 'zone' && kind !== 'fall';
    let d = amount * t.takenMul * (src?.kind === 'bot' && t.kind === 'bot' ? this.botDuel : 1);
    const at = o.at ?? t.centre(new THREE.Vector3());
    if (rule) {
      if (src && kind !== 'dot' && t.has('open')) d *= 1.4;
      d *= 1 - t.info.armor;
      if (t.has('guard') || t.has('brace')) d *= 0.6;
      if (kind === 'blast' && t.hero?.id === 'red') d *= 0.6;
    }
    d = Math.max(1, Math.round(d));
    let sh = 0;
    if (!o.pierceShield && rule && t.shield > 0) {
      sh = Math.min(t.shield, d);
      t.shield -= sh;
    }
    const hp = d - sh,
      dealt = sh + Math.min(hp, Math.max(0, t.hp));
    t.hp -= hp;
    t.lastHurt = 0;
    if (src) t.lastHurtBy = src;
    if (sh > 0 && t.shield <= 0 && this.heard(t, 40)) this.sfx('platebreak', t.pos, 0.8);
    if (o.knock && t.hero?.id !== 'henry' && t.kind !== 'boss' && t.kind !== 'npc' && !t.motion) {
      t.vel.x += o.knock.x;
      t.vel.z += o.knock.z;
      if (o.knock.y > 0) {
        t.vel.y = Math.max(t.vel.y, o.knock.y);
        t.body.grounded = false;
      }
    }
    if (src && src !== t) {
      src.ult = Math.min(SUPPORT_COST, src.ult + d * (kind === 'dot' ? 0.5 : o.ability === 'x' ? 0 : 1));
    }
    const dead = t.hp <= 0;
    if (dead) t.hp = 0;
    this.on.emit('damage', { target: t, src, amount: d, dealt, shield: sh, head: !!o.head, kind, at: at.clone(), dead });
    t.brain?.onHurt?.(src, d);
    if (
      !dead &&
      t.view &&
      kind !== 'dot' &&
      kind !== 'zone' &&
      t !== this.player &&
      d >= FLINCH &&
      !t.motion &&
      t.lastFire > 0.2 &&
      t.reloadT <= 0
    )
      t.view.gesture(o.head || d > 45 ? 'hithead' : 'hit', 1.25);
    if (dead) {
      t.data.endedBy = o.ability;
      this.kill(t, src, kind, !!o.head);
    }
    return d;
  }
  kill(t: Actor, src: Actor | null, kind: DamageKind = 'shot', head = false) {
    if (!t.alive) return;
    t.alive = false;
    t.deadT = 0;
    t.hp = 0;
    t.motion = null;
    t.emote = null;
    if (t.moveMode === 'glide' || t.moveMode === 'dive') t.moveMode = 'air';
    t.status.clear();
    if (this.heard(t, 30)) this.sfx('down', t.pos, 0.6);
    if (src && src !== t) {
      src.kills++;
      src.ult = Math.min(SUPPORT_COST, src.ult + 45);
      if (src.hero?.id === 'drac' && this.heal(src, 25) > 0 && src === this.player) this.sfx('drain', null, 0.7);
      if (src.hero?.id === 'mulan') this.status(src, 'drill', 4);
    }
    this.on.emit('kill', t, src, kind, head);
  }
  heal(t: Actor, n: number) {
    if (!t.alive) return 0;
    const k = Math.min(n, t.maxHp - t.hp);
    if (k <= 0) return 0;
    t.hp += k;
    return k;
  }
  addShield(t: Actor, n: number, cap = t.maxShield) {
    const k = Math.min(n, Math.max(0, cap - t.shield));
    if (k <= 0) return 0;
    t.shield += k;
    return k;
  }
  status(t: Actor, id: StatusId, dur: number, power = 0, src: Actor | null = null) {
    if (!t.alive || (t.untouchable && src !== t && t !== this.player)) return;
    const boss = t.kind === 'boss';
    if (id === 'gas' && t.hero?.id === 'nemo') return;
    if (boss && (id === 'stun' || id === 'blind' || id === 'lost')) dur *= 0.35;
    if (boss && (id === 'slow' || id === 'cold')) power *= 0.5;
    if (id === 'stun') t.motion = null;
    const o = t.status.get(id);
    if (o && o.t > dur && o.power >= power) return;
    t.status.set(id, { t: Math.max(dur, o?.t ?? 0), dur, power, src, tick: o?.tick ?? 0.25 });
    if (!o) this.on.emit('status', t, id);
    if (t.helpless) t.reloadT = t.drawT = t.burst = 0;
  }
  /** Damage everyone hostile inside a circle. */
  splash(
    src: Actor | null,
    at: THREE.Vector3,
    r: number,
    amount: number,
    o: DamageOptions & {
      skip?: Set<number>;
      falloff?: number;
      status?: [StatusId, number, number?];
      /** walls between keep most of it away */ cover?: boolean;
      height?: number;
      props?: number;
    } = {},
  ) {
    let n = 0;
    if (src)
      for (const t of [...this.enemies(src, at, r)]) {
        if (o.skip?.has(t.id) || Math.abs(t.pos.y + t.height / 2 - at.y) > (o.height ?? r) + t.height / 2) continue;
        const c = t.centre(new THREE.Vector3()),
          d = Math.hypot(t.pos.x - at.x, t.pos.z - at.z);
        let k = 1 - (o.falloff ?? 0.3) * Math.min(1, d / r);
        if (
          o.cover &&
          !this.world.physics.clear(v.copy(at).setY(at.y + 0.35), c) &&
          !this.world.physics.clear(v, t.eye(new THREE.Vector3()))
        )
          k *= 0.25;
        const knock = o.knock
          ? new THREE.Vector3(
              ((t.pos.x - at.x) / Math.max(0.5, d)) * o.knock.x,
              o.knock.y,
              ((t.pos.z - at.z) / Math.max(0.5, d)) * o.knock.x,
            )
          : undefined;
        if (this.damage(t, amount * k, { ...o, src, at: c, knock })) n++;
        if (o.status) this.status(t, o.status[0], o.status[1], o.status[2] ?? 0, src);
      }
    if (o.props !== 0) this.hitShapes(src, at, r, amount * (o.props ?? 1));
    return n;
  }
  /** A charge goes off. */
  explode(
    src: Actor | null,
    at: THREE.Vector3,
    r: number,
    amount: number,
    o: { air?: boolean; ground?: string; ability?: string; props?: number; quiet?: boolean } = {},
  ) {
    const g = this.world.valley.field.at(at.x, at.z),
      ground = o.ground ?? (g < 0.02 && at.y < 0.4 && !dry(at.x, at.z) ? 'water' : this.world.valley.surface(at.x, at.z));
    this.fx.blast(at, r, { air: o.air, ground });
    this.sfx(r > 6 ? 'blast_big' : r > 3 ? 'blast' : 'blast_small', at, 1, 0.94 + Math.random() * 0.12);
    this.on.emit('boom', at, r);
    if (!o.quiet) this.noise(at, 60 + r * 14, src);
    this.splash(src, at, r, amount, {
      kind: 'blast',
      falloff: 0.62,
      cover: true,
      ability: o.ability,
      knock: new THREE.Vector3(3 + r * 0.8, 2.6, 0),
      props: o.props ?? 2.4,
    });
    // nobody is spared by their own charge
    if (src?.alive && src.kind !== 'boss') {
      const d = src.centre(v).distanceTo(at);
      if (d < r * 0.8) this.damage(src, amount * 0.4 * (1 - d / r), { src: null, kind: 'blast' });
    }
  }
  hitShapes(src: Actor | null, at: THREE.Vector3, r: number, amount: number) {
    const l: Shape[] = [];
    this.world.physics.near(at.x, at.z, r, (s) => {
      const e = s.kind === 'cyl' ? s.r : Math.max(s.half!.x, s.half!.z);
      if (Math.hypot(s.x - at.x, s.z - at.z) < r * 0.8 + e * 0.8 && Math.abs(s.y - at.y) < r + s.hh) l.push(s);
    });
    for (const s of l) if (!s.off) this.hitShape(s, amount, src, v.set(s.x, Math.min(at.y, s.y + s.hh), s.z).clone());
  }

  // ---------------------------------------------------------------- breakable things
  hitShape(s: Shape, amount: number, by: Actor | null, at: THREE.Vector3, harvest = false): boolean {
    const r = s.ref;
    if (isStructure(r)) {
      if (by && r.team === by.team && !this.friendly && !harvest) return false;
      r.hurt(amount, by, at);
      return r.hp <= 0;
    }
    const it = r as Item | null;
    if (!it || it.dead || it.maxHp >= 1e6 || !it.maxHp) return false;
    it.hp -= amount;
    if (harvest) this.on.emit('chop', it, by, at, amount);
    if (it.hp <= 0) {
      this.breakItem(it, by, at);
      return true;
    }
    return false;
  }
  breakItem(it: Item, by: Actor | null, at: THREE.Vector3) {
    if (it.dead) return;
    const w = this.world;
    const c = new THREE.Vector3(it.x, it.y + Math.min(1.2, it.size * 0.4), it.z);
    if (it.kind === 'tree') {
      const g = w.scenery.ghost(it, w.solidMat, w.leafMat);
      this.root.add(g);
      const dir = by ? new THREE.Vector3(it.x - by.pos.x, 0, it.z - by.pos.z).normalize() : new THREE.Vector3(1, 0, 0);
      this.falling.push({ g, t: 0, ax: new THREE.Vector3(dir.z, 0, -dir.x), q: g.quaternion.clone(), it });
      this.sfx('treefall', c, 0.9);
    } else {
      this.fx.shatter(c, it.size, it.mat);
      this.sfx(it.mat === 'stone' || it.mat === 'crystal' ? 'break_stone' : it.mat === 'metal' ? 'break_metal' : 'break_wood', c, 0.8);
    }
    this.fx.decals.wipe(c, it.size * 0.7 + 0.6);
    w.scenery.kill(it, w.physics);
    this.broken.push({ it, t: this.time });
    this.on.emit('break', it, by, at);
  }
  /** Bring back broken props that nobody is looking at. */
  regrow(age: number, far: number) {
    const p = this.player?.pos;
    for (let i = this.broken.length - 1; i >= 0; i--) {
      const b = this.broken[i];
      if (this.time - b.t < age || (p && Math.hypot(b.it.x - p.x, b.it.z - p.z) < far)) continue;
      this.world.scenery.restore(b.it, this.world.physics);
      this.broken.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------- landing
  private landed(a: Actor, speed: number, height: number) {
    if (speed > 4 && this.heard(a, 40)) {
      const s = this.under(a);
      this.fx.dust(a.pos, s, Math.min(6, 1 + speed * 0.3), Math.min(1.6, speed * 0.1));
      this.sfx('land', a.pos, Math.min(0.9, speed * 0.05));
    }
    if (a === this.player && speed > 9) this.fx.onShake?.(a.pos, Math.min(0.4, speed * 0.018));
    if (height > 6.5 && !a.motion && a.kind !== 'boss') {
      const hurt = (height - 5.5) * 8;
      // nobody but you is careless enough to die of it
      this.damage(a, a === this.player ? hurt : Math.min(hurt, a.hp * 0.3), { kind: 'fall' });
    }
  }

  // ---------------------------------------------------------------- frame
  update(dt: number, cam: THREE.PerspectiveCamera) {
    this.time += dt;
    for (const a of this.actors) {
      a.age += dt;
      a.lastHurt += dt;
      a.lastSwap += dt;
      a.busy -= dt;
      if (!a.alive) {
        a.deadT += dt;
      }
    }
    for (const a of [...this.actors]) if (!a.alive && a.deadT > FADE_AFTER + 1.2 && a !== this.player && !a.data.keep) this.despawn(a);
    for (const a of this.actors) {
      if (a.seat) {
        const { on, at, yaw } = a.seat;
        on.updateMatrixWorld();
        on.localToWorld(a.pos.copy(at));
        a.vel.set(0, 0, 0);
        a.yaw = on.rotation.y + yaw;
        a.fallFrom = a.pos.y;
        continue;
      }
      a.brain?.tick(dt);
      this.think(a, dt);
      stepActor(a, dt, this.mw);
      // nobody climbs out of the ravine behind the dam
      if (a.alive && a.pos.y < PIT && a.body.grounded && dry(a.pos.x, a.pos.z)) this.damage(a, 9999, { kind: 'fall', pierceShield: true });
    }
    separate(this.actors);
    this.shots.update(dt);
    this.zones.update(dt);
    this.abilities.update(dt);
    this.thrown.update(dt);
    this.support.update(dt);
    for (let i = this.dangers.length - 1; i >= 0; i--) if (this.dangers[i].until < this.time) this.dangers.splice(i, 1);
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.t += dt;
      const k = Math.min(1, f.t / 1.15),
        an = k * k * 1.45;
      f.g.quaternion.setFromAxisAngle(f.ax, an).multiply(f.q);
      if (f.t - dt < 1.15 && f.t >= 1.15) {
        const tip = new THREE.Vector3(-f.ax.z, 0, f.ax.x);
        for (let q = 1; q < 5; q++) {
          v.set(f.it.x + tip.x * q * 1.6, f.it.y + 0.5, f.it.z + tip.z * q * 1.6);
          this.fx.shatter(v.clone(), 1.6, 'plant');
          this.fx.dust(v.clone(), 'litter', 3, 2.4);
        }
        this.sfx('treeland', f.g.position, 0.9);
        if (this.player && this.player.dist(f.it) < 14) this.fx.onShake?.(f.g.position, 0.25);
      }
      // it lies there for a while and then sinks into the undergrowth
      if (f.t > 9) f.g.position.y -= dt * 0.55;
      if (f.t > 12) {
        f.g.removeFromParent();
        this.falling.splice(i, 1);
      }
    }
    this.views(dt, cam);
  }
  /** Timers, reloads, damage over time and trigger pulls. */
  private think(a: Actor, dt: number) {
    if (!a.alive) return;
    const i = a.intent;
    a.lastFire += dt;
    a.fireT -= dt;
    a.meleeT = Math.max(0, a.meleeT - dt);
    for (const [id, s] of a.status) {
      s.t -= dt;
      s.tick -= dt;
      if (s.tick <= 0 && (id === 'burn' || id === 'gas')) {
        s.tick = 0.5;
        this.damage(a, s.power * 0.5, { src: s.src, kind: 'dot', pierceShield: id === 'gas' });
        if (!a.alive) return;
        if (id === 'burn' && a.view?.root.visible)
          this.fx.burn(
            v.set(a.pos.x + (Math.random() - 0.5) * 0.3, a.pos.y + 0.35 + Math.random() * 0.6, a.pos.z + (Math.random() - 0.5) * 0.3),
            0.6,
          );
      }
      if (s.t <= 0) a.status.delete(id);
    }
    a.cool.q = Math.max(0, a.cool.q - dt * a.coolMul);
    a.cool.f = Math.max(0, a.cool.f - dt * a.coolMul);
    const mc = a.hero?.q.charges ?? 1;
    if (a.hero && mc > 1 && a.charges < mc && a.cool.q <= 0) {
      a.charges++;
      a.cool.q = a.charges < mc ? a.hero.q.cd : 0;
    }
    if (a.reloadT > 0) {
      a.reloadT -= dt * a.reloadMul * (a.has('drill') ? 1.5 : 1);
      if (a.reloadT <= 0) {
        a.gun.mag = a.gun.w.mag;
        a.reloadT = 0;
      }
    }
    if (a.helpless || a.busy > 0 || a.unarmed) {
      a.drawT = 0;
      return;
    }
    if (i.roll) {
      i.roll = false;
      this.abilities.roll(a);
    }
    // crouching out of a sprint
    if (i.crouch && !a.crouched) this.abilities.slide(a);
    a.crouched = i.crouch;
    if (i.melee) {
      i.melee = false;
      this.abilities.melee(a);
    }
    // pressed a moment too early: it follows as soon as the feet are free
    const wait = a.meleeT > 0 || !!a.motion;
    for (const k of ['q', 'f', 'x'] as const)
      if (i[k] && !(wait && this.abilities.ready(a, k))) {
        i[k] = false;
        this.abilities.cast(a, k);
      }
    if (a.tool === 'weapon') {
      if (i.reload) this.shots.reload(a);
      this.shots.trigger(a, dt);
    }
    i.reload = false;
  }
  /** Models and pictures arrive the first time they are needed. */
  private ready(a: Actor) {
    const { people, gear } = this.assets,
      ids = a.slots.flatMap((g) => gearFor(g.w.id));
    if (people.assets.has(a.look) && ids.every((id) => gear.has(id))) return true;
    void people.load(a.look).catch(() => 0);
    void gear.need(ids).catch(() => 0);
    return false;
  }
  /** How much sky somebody stands under, felt out with one ray at a time, so that they are as dim as the room they are in. */
  private roofed(a: Actor, w: ActorView, dt: number) {
    const look = (i: number) => {
        const up = i ? 0.64 : 1,
          k = Math.sqrt(1 - up * up);
        feel.origin.set(a.pos.x, a.pos.y + a.height * 0.6, a.pos.z);
        feel.direction.set(Math.sin((i * Math.PI) / 3) * k, up, Math.cos((i * Math.PI) / 3) * k);
        const open = !this.world.physics.raycast(feel.origin, feel.direction, 16, felt);
        w.sky = open ? w.sky | (1 << i) : w.sky & ~(1 << i);
      },
      first = w.probe < 0;
    if (first) for (let i = 0; i < 7; i++) look(i);
    else if (w.probe % 3 === 0) look((w.probe / 3) % 7);
    w.probe = (w.probe + 1) % 21;
    let open = w.sky & 1 ? 0.28 : 0;
    for (let i = 1; i < 7; i++) if (w.sky & (1 << i)) open += 0.12;
    // a cabin has a roof as well, though no ray meets it
    if (a.seat) open = 0.4;
    const u = w.mat.u.uShade;
    u.value += (0.3 + 0.7 * open - u.value) * (first ? 1 : 1 - Math.exp(-dt * 5));
  }
  private views(dt: number, cam: THREE.PerspectiveCamera) {
    pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    fr.setFromProjectionMatrix(pm);
    let n = 0;
    const order = this.actors
      .map((a) => [a, a === this.player ? -1 : cam.position.distanceTo(a.pos) / a.scale] as const)
      .sort((p, q) => p[1] - q[1]);
    for (const [a, d] of order) {
      const zoom = ActorView.zoom,
        want =
          n < this.maxViews &&
          (d < this.viewDist || (zoom > 1.2 && d < this.viewDist * zoom && fr.containsPoint(v.copy(a.pos).setY(a.pos.y + 1))));
      if (want) {
        n++;
        if (!a.view) {
          if (!this.ready(a)) continue;
          a.view = new ActorView(a, this.assets);
          this.root.add(a.view.root);
        }
        sph.center.copy(a.pos);
        sph.center.y += a.height * 0.5;
        sph.radius = a.height * 1.1 + 1.2;
        a.view.update(dt, cam.position, fr.intersectsSphere(sph) || d < 9);
        if (a.view.seen && d < 60) this.roofed(a, a.view, dt);
      } else if (a.view) {
        a.view.dispose();
        a.view = null;
      }
    }
  }
}
