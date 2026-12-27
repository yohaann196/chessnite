import * as THREE from 'three';
import { Actor, type ActorOptions, type StatusId } from '../actors/actor';
import { separate, stepActor, type MoveWorld } from '../actors/motion';
import { ActorView, chestMuzzle, type ActorAssets } from '../actors/view';
import { Emitter } from '../core/emitter';
import { PROMOTE_AT, ULT_COST } from '../data/pieces';
import type { Mat } from '../data/props';
import { DEFAULT_SKIN } from '../data/skins';
import { isLightTile } from '../data/world';
import type { Fx } from '../fx/fx';
import { ShotHeads } from '../fx/heads';
import type { Surface } from '../world/island';
import type { Shape } from '../world/physics';
import type { Item } from '../world/scenery';
import type { World } from '../world/world';
import { Abilities } from './abilities';
import { Shots } from './shotsim';
import { Zones } from './zones';

export type DamageKind = 'shot' | 'ability' | 'dot' | 'storm' | 'fall' | 'melee';
export interface DamageOptions {
  src?: Actor | null;
  kind?: DamageKind;
  crit?: boolean;
  at?: THREE.Vector3;
  pierceShield?: boolean;
  knock?: THREE.Vector3;
  ability?: string;
  quiet?: boolean;
}
export interface DamageEvent {
  target: Actor;
  src: Actor | null;
  amount: number;
  /** What it really took off, without the overkill. */
  dealt: number;
  shield: number;
  crit: boolean;
  kind: DamageKind;
  at: THREE.Vector3;
  dead: boolean;
}
/** Player-built pieces and conjured walls sit in the physics grid as shapes with this as their `ref`. */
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
  kill: [target: Actor, src: Actor | null, kind: DamageKind];
  heal: [target: Actor, amount: number, shield: boolean];
  sound: [id: string, at: THREE.Vector3 | null, volume: number, rate: number];
  break: [item: Item, by: Actor | null, at: THREE.Vector3];
  chop: [item: Item, by: Actor | null, at: THREE.Vector3, amount: number];
  fire: [a: Actor];
  promote: [a: Actor, on: boolean];
  ability: [a: Actor, slot: 'q' | 'f' | 'x'];
  raise: [a: Actor, at: THREE.Vector3];
  blocked: [a: Actor, why: string];
  cheat: [a: Actor];
  status: [a: Actor, s: StatusId];
};
const v = new THREE.Vector3(),
  sph = new THREE.Sphere(),
  fr = new THREE.Frustum(),
  pm = new THREE.Matrix4();
const CROWN = { pawn: '#e9dcc0', knight: '#e9dcc0', bishop: '#e9dcc0', rook: '#e9dcc0', queen: '#e9dcc0', king: '#e9dcc0' };

/** The fight: every actor, projectile and lingering area, and the rules between them. */
export class Sim {
  readonly actors: Actor[] = [];
  readonly on = new Emitter<SimEvents>();
  readonly shots: Shots;
  readonly zones: Zones;
  readonly abilities: Abilities;
  readonly heads: ShotHeads;
  readonly root = new THREE.Group();
  time = 0;
  player: Actor | null = null;
  viewDist = 150;
  private mw: MoveWorld;
  falling: { g: THREE.Group; t: number; ax: THREE.Vector3; q: THREE.Quaternion; it: Item }[] = [];
  broken: { it: Item; t: number }[] = [];
  slowmo = 1;
  friendly = false;
  maxViews = 40;
  constructor(
    readonly world: World,
    readonly fx: Fx,
    readonly assets: ActorAssets,
  ) {
    this.heads = new ShotHeads(assets.gear);
    this.shots = new Shots(this);
    this.zones = new Zones(this);
    this.abilities = new Abilities(this);
    this.root.add(this.heads.group);
    this.mw = {
      physics: world.physics,
      island: world.island,
      surfaceOf: (a) => this.surfaceOf(a),
      events: {
        land: (a, s, h) => this.landed(a, s, h),
        step: (a, s) => {
          const near = this.heard(a);
          if (near) {
            this.sfx(
              `step_${s === 'path' || s === 'soil' || s === 'litter' || s === 'needles' ? 'dirt' : s === 'rock' || s === 'cobble' ? 'stone' : s}`,
              a.pos,
              a.kind === 'player' ? 0.35 : 0.5,
              0.92 + Math.random() * 0.16,
            );
            if (s === 'water') this.fx.splash(v.set(a.pos.x, 0.05, a.pos.z), 0.5);
            else if (a.intent.sprint && s !== 'wood' && s !== 'stone' && s !== 'cobble') this.fx.dust(a.pos, s, 2, 0.8);
          }
        },
        jump: (a, second) => {
          if (this.heard(a)) {
            this.sfx(second ? 'jump2' : 'jump', a.pos, 0.4);
            if (second)
              this.fx.particles.emit({
                sprite: 'ring2',
                at: a.pos,
                life: 0.35,
                size: 0.5,
                grow: 4,
                color: a.skin.shot.color,
                bright: 1.6,
                vary: 0,
              });
          }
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
  heard(a: Actor) {
    return !this.player || a === this.player || a.dist(this.player.pos) < 60;
  }
  sfx(id: string, at: THREE.Vector3 | null = null, volume = 1, rate = 1) {
    this.on.emit('sound', id, at, volume, rate);
  }
  private surfaceOf(a: Actor): Surface {
    const r = a.body.floorShape?.ref as Item | Structure | undefined;
    const m = r?.mat;
    return m === 'wood' || m === 'plant' || m === 'cloth'
      ? 'wood'
      : m
        ? 'stone'
        : a.body.floor === 'static'
          ? /(bridge|dock|pier|deck|house|inn|tavern|mill|barn)/.test(this.world.scenery.items[a.body.owner]?.name ?? '')
            ? 'wood'
            : 'stone'
          : 'grass';
  }

  // ---------------------------------------------------------------- actors
  spawn(o: ActorOptions, x: number, z: number, y?: number): Actor {
    const a = new Actor(o);
    a.body.pos.set(x, y ?? this.world.physics.floor(x, this.world.island.field.at(x, z) + 1, z, 2, 3), z);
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
    a.mag = a.info.mag;
    a.reloadT = 0;
    a.streak = 0;
    a.body.vel.set(0, 0, 0);
    a.moveMode = 'ground';
    if (a.view) a.view.dissolve = 0;
  }
  clear() {
    for (const a of [...this.actors]) this.despawn(a);
    this.shots.clear();
    this.zones.clear();
    this.fx.clear();
    for (const f of this.falling) f.g.removeFromParent();
    this.falling.length = 0;
    this.abilities.clear();
  }
  /** Rebuild the model after a change of piece or skin. */
  transform(a: Actor, piece: Actor['piece'], skin: string) {
    if (a.view) {
      a.view.dispose();
      a.view = null;
    }
    a.setPiece(piece, skin);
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
      if (!o.alive || !a.hostile(o) || skip?.has(o.id) || o.untouchable || o.has('invis')) continue;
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
  damage(t: Actor, amount: number, o: DamageOptions = {}): number {
    if (!t.alive || (t.untouchable && o.kind !== 'storm') || amount <= 0) return 0;
    const src = o.src ?? null,
      kind = o.kind ?? 'shot';
    let d = amount * t.takenMul * (src?.kind === 'bot' && t.kind === 'bot' ? this.botDuel : 1);
    let crit = o.crit ?? false;
    const at = o.at ?? t.centre(new THREE.Vector3());
    if (src && kind !== 'dot' && kind !== 'storm') {
      if (!crit && src.critBonus > 0 && Math.random() < src.critBonus) crit = true;
      if (src.piece === 'bishop' && kind === 'shot' && isLightTile(t.pos.x, t.pos.z) === (src.data.dark !== true)) d *= 1.2;
      if (src.piece === 'queen' && kind === 'shot') {
        if (src.comboTarget === t.id && src.comboT > 0) src.combo++;
        else src.combo = 1;
        src.comboTarget = t.id;
        src.comboT = 3;
        if (src.combo >= 3) {
          crit = true;
          src.combo = 0;
        }
      }
      if (t.has('mark') || t.has('open')) d *= 1.25;
      if (t.has('dance')) d *= 1.15;
    }
    if (crit) d *= 1.5;
    if (kind !== 'storm' && kind !== 'fall') d *= 1 - t.info.armor;
    if (t.has('guard')) d *= 0.6;
    d = Math.max(1, Math.round(d));
    let sh = 0;
    if (!o.pierceShield && kind !== 'storm' && kind !== 'fall' && t.shield > 0) {
      sh = Math.min(t.shield, d);
      t.shield -= sh;
    }
    const hp = d - sh,
      dealt = sh + Math.min(hp, Math.max(0, t.hp));
    t.hp -= hp;
    t.lastHurt = 0;
    if (src) t.lastHurtBy = src;
    if (t.view) t.view.flash = Math.min(1, 0.55 + d / 80);
    if (sh > 0 && t.shield <= 0) {
      this.sfx('shieldbreak', t.pos, 0.8);
      this.fx.particles.emit({
        sprite: ['ngon', 'hexagon'],
        n: 14,
        at: t.centre(v),
        box: 0.5,
        spray: 4,
        life: 0.6,
        size: 0.28,
        color: '#6fd3ff',
        bright: 1.8,
        spin: 8,
        gravity: 5,
      });
    }
    if (o.knock && t.piece !== 'rook' && t.kind !== 'boss' && t.kind !== 'npc' && !t.motion) {
      t.vel.x += o.knock.x;
      t.vel.z += o.knock.z;
      if (o.knock.y > 0) {
        t.vel.y = Math.max(t.vel.y, o.knock.y);
        t.body.grounded = false;
      }
    }
    if (src && src !== t) {
      src.damageDone += dealt;
      src.ult = Math.min(ULT_COST, src.ult + d * (kind === 'dot' ? 0.5 : o.ability === 'x' ? 0 : 1));
      if (src.leech) this.heal(src, dealt * src.leech, true);
    }
    if (t.hp <= 0 && this.cheatDeath(t)) t.hp = Math.min(50, t.maxHp);
    const dead = t.hp <= 0;
    if (dead) t.hp = 0;
    this.on.emit('damage', { target: t, src, amount: d, dealt, shield: sh, crit, kind, at: at.clone(), dead });
    t.brain?.onHurt?.(src, d);
    if (
      !dead &&
      t.view &&
      kind !== 'dot' &&
      kind !== 'storm' &&
      t !== this.player &&
      d >= 12 &&
      !t.motion &&
      t.lastFire > 0.25 &&
      t.reloadT <= 0
    )
      t.view.gesture(d > 40 ? 'hithead' : 'hit', 1.2);
    if (dead) this.kill(t, src, kind);
    return d;
  }
  private cheatDeath(t: Actor) {
    if (t.piece !== 'king' || t.kind === 'boss' || ((t.data.cheat as number) ?? 0) > this.time) return false;
    t.data.cheat = this.time + 120;
    const from = t.pos.clone();
    this.abilities.tower(from.x, from.y, from.z, t, 6);
    const a = Math.random() * 6.28;
    for (let k = 0; k < 8; k++) {
      const q = a + (k * Math.PI) / 4,
        x = from.x + Math.sin(q) * 10,
        z = from.z + Math.cos(q) * 10,
        y = this.world.physics.floor(x, from.y + 1.5, z, 2, 6);
      if (y > 0.2 && Math.abs(y - from.y) < 4) {
        t.pos.set(x, y + 0.05, z);
        break;
      }
    }
    t.vel.set(0, 0, 0);
    t.invulnerable = true;
    t.data.cheatEnd = this.time + 0.8;
    this.fx.tiles(from.x, from.z, 8, '#ffd76a');
    this.fx.explosion(from.clone().setY(from.y + 1), 2.4, '#ffd76a', '#ffffff', false);
    this.fx.tiles(t.pos.x, t.pos.z, 5, '#ffd76a');
    this.sfx('castle', t.pos, 1);
    this.on.emit('cheat', t);
    return true;
  }
  kill(t: Actor, src: Actor | null, kind: DamageKind = 'shot') {
    if (!t.alive) return;
    t.alive = false;
    t.deadT = 0;
    t.hp = 0;
    t.motion = null;
    t.emote = null;
    if (t.moveMode === 'glide' || t.moveMode === 'dive') t.moveMode = 'air';
    const frozen = t.has('freeze');
    t.status.clear();
    this.fx.shatter(
      t.centre(new THREE.Vector3()),
      t.team === 2 && t.kind !== 'bot' ? '#3a3342' : CROWN[t.piece],
      t.piece,
      src?.skin.shot.color ?? '#9fe8ff',
    );
    this.sfx('capture', t.pos, t.kind === 'boss' ? 1 : 0.8);
    if (frozen) this.sfx('icebreak', t.pos, 0.8);
    if (src && src !== t) {
      src.kills++;
      src.streak++;
      src.ult = Math.min(ULT_COST, src.ult + 45);
    }
    this.on.emit('kill', t, src, kind);
    if (src && src.piece === 'pawn' && src.streak >= PROMOTE_AT && (src.kind === 'player' || src.kind === 'bot') && !src.data.promoted)
      this.promote(src, this.queenTime);
  }
  /** Damage computer opponents do to each other, so their duels last long enough to walk in on. */
  botDuel = 1;
  /** How long a promoted pawn stays a queen. */
  queenTime = 60;
  promote(a: Actor, seconds = 60) {
    a.data.promoted = true;
    a.data.was = [a.piece, a.skin.id];
    a.data.until = this.time + seconds;
    const q = (a.data.queenSkin as string) ?? DEFAULT_SKIN.queen;
    this.transform(a, 'queen', q);
    a.hp = a.maxHp;
    this.fx.tiles(a.pos.x, a.pos.z, 9, '#ffb0f8', 1);
    this.fx.explosion(a.centre(new THREE.Vector3()), 3, '#ff9df5', '#ffffff', false);
    this.sfx('promote', a.pos, 1);
    this.on.emit('promote', a, true);
  }
  heal(t: Actor, n: number, quiet = false) {
    if (!t.alive) return 0;
    const k = Math.min(n, t.maxHp - t.hp);
    if (k <= 0) return 0;
    t.hp += k;
    if (!quiet) {
      this.on.emit('heal', t, k, false);
      this.fx.heal(t.centre(new THREE.Vector3()));
    }
    return k;
  }
  addShield(t: Actor, n: number, cap = t.maxShield) {
    const k = Math.min(n, Math.max(0, cap - t.shield));
    if (k <= 0) return 0;
    t.shield += k;
    this.on.emit('heal', t, k, true);
    this.fx.heal(t.centre(new THREE.Vector3()), '#6fd3ff');
    return k;
  }
  status(t: Actor, id: StatusId, dur: number, power = 0, src: Actor | null = null) {
    if (!t.alive || t.untouchable) return;
    const boss = t.kind === 'boss';
    if (id === 'chill') {
      const c = t.status.get('chill');
      const n = (c?.stacks ?? 0) + 1;
      if (n >= (boss ? 8 : 3)) {
        t.status.delete('chill');
        this.status(t, 'freeze', boss ? 0.8 : 1.5, 0, src);
        return;
      }
      t.status.set('chill', { t: 3, dur: 3, power: 0, src, tick: 0, stacks: n });
      return;
    }
    if (id === 'dance') {
      if (t.has('danced') || (boss && Math.random() < 0.5)) return;
      t.status.set('danced', { t: dur + 6, dur: dur + 6, power: 0, src, tick: 0, stacks: 1 });
      this.sfx('disco', t.pos, 0.7);
    }
    if (id === 'freeze') {
      if ((t.data.thaw as number) > this.time) return;
      t.data.thaw = this.time + dur + 4;
      this.sfx('freeze', t.pos, 0.8);
      t.motion = null;
    }
    if (id === 'stun') {
      if (boss) dur *= 0.35;
      t.motion = null;
    }
    const o = t.status.get(id);
    if (o && o.t > dur && o.power >= power) return;
    t.status.set(id, { t: dur, dur, power, src, tick: o?.tick ?? 0.5, stacks: 1 });
    if (!o) this.on.emit('status', t, id);
    if (t.helpless) {
      t.chargeT = 0;
      t.reloadT = 0;
    }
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
      los?: boolean;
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
        if (o.los && !this.world.physics.clear(v.copy(at).setY(at.y + 0.4), c)) continue;
        const k = 1 - (o.falloff ?? 0.3) * Math.min(1, d / r);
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
  hitShapes(src: Actor | null, at: THREE.Vector3, r: number, amount: number) {
    const l: Shape[] = [];
    this.world.physics.near(at.x, at.z, r, (s) => {
      const e = s.kind === 'cyl' ? s.r : Math.max(s.half!.x, s.half!.z);
      if (Math.hypot(s.x - at.x, s.z - at.z) < r + e * 0.8 && Math.abs(s.y - at.y) < r + s.hh) l.push(s);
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
      for (let k = 0; k < 3; k++)
        this.fx.chips(
          v.copy(c).add(new THREE.Vector3((Math.random() - 0.5) * it.size, Math.random() * it.size * 0.4, (Math.random() - 0.5) * it.size)),
          new THREE.Vector3(0, 1, 0),
          it.mat,
          'grass',
          1.5,
        );
      this.sfx(it.mat === 'stone' || it.mat === 'crystal' ? 'break_stone' : it.mat === 'metal' ? 'break_metal' : 'break_wood', c, 0.8);
    }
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
    if (this.heard(a)) {
      const s = a.body.floor === 'ground' ? this.world.island.surface(a.pos.x, a.pos.z) : this.surfaceOf(a);
      this.fx.dust(a.pos, s, Math.min(9, 2 + speed * 0.4), Math.min(1.8, speed * 0.09));
      this.sfx('land', a.pos, Math.min(0.9, speed * 0.045));
    }
    if (a === this.player && speed > 11) this.fx.onShake?.(a.pos, Math.min(0.5, speed * 0.02));
    if (height > 9 && !a.motion && a.kind !== 'boss' && a.piece !== 'knight') this.damage(a, (height - 8) * 5.5, { kind: 'fall' });
  }

  // ---------------------------------------------------------------- frame
  update(dt: number, cam: THREE.PerspectiveCamera) {
    this.time += dt;
    for (const a of this.actors) {
      a.age += dt;
      a.lastHurt += dt;
      a.comboT -= dt;
      a.busy -= dt;
      if (!a.alive) {
        a.deadT += dt;
      }
    }
    for (const a of [...this.actors]) if (!a.alive && a.deadT > 2.1 && a !== this.player && !a.data.keep) this.despawn(a);
    for (const a of this.actors) {
      a.brain?.tick(dt);
      this.think(a, dt);
      stepActor(a, dt, this.mw);
    }
    separate(this.actors);
    this.shots.update(dt);
    this.zones.update(dt);
    this.abilities.update(dt);
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.t += dt;
      const k = Math.min(1, f.t / 1.15),
        an = k * k * 1.45;
      f.g.quaternion.setFromAxisAngle(f.ax, an).multiply(f.q);
      if (f.t - dt < 1.15 && f.t >= 1.15) {
        const tip = new THREE.Vector3(-f.ax.z, 0, f.ax.x);
        for (let q = 1; q < 5; q++)
          this.fx.particles.emit({
            sprite: ['leaf', 'puff'],
            n: 8,
            at: v.set(f.it.x + tip.x * q * 1.6, f.it.y + 0.7, f.it.z + tip.z * q * 1.6),
            box: 0.8,
            spray: 2.4,
            up: 1.6,
            life: 1.1,
            size: 0.3,
            color: f.it.tint,
            glow: 0,
            gravity: 4,
            drag: 1.5,
            spin: 5,
          });
        this.sfx('treeland', f.g.position, 0.9);
        if (this.player && this.player.dist(f.it) < 14) this.fx.onShake?.(f.g.position, 0.25);
      }
      if (f.t > 1.6) f.g.scale.multiplyScalar(Math.exp(-dt * 7));
      if (f.t > 2.2) {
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
    if (a.data.cheatEnd && (a.data.cheatEnd as number) < this.time) {
      a.invulnerable = false;
      a.data.cheatEnd = 0;
    }
    if (a.data.until && a.data.promoted && (a.data.until as number) < this.time) {
      const w = a.data.was as [Actor['piece'], string];
      a.data.promoted = false;
      a.data.until = 0;
      a.streak = 0;
      this.transform(a, w[0], w[1]);
      this.fx.tiles(a.pos.x, a.pos.z, 6, '#7fd8ff');
      this.on.emit('promote', a, false);
    }
    for (const [id, s] of a.status) {
      s.t -= dt;
      s.tick -= dt;
      if (s.tick <= 0 && (id === 'burn' || id === 'toxin')) {
        s.tick = 0.5;
        this.damage(a, s.power * 0.5, { src: s.src, kind: 'dot', pierceShield: id === 'toxin' });
        if (!a.alive) return;
        if (a.view?.root.visible)
          this.fx.particles.emit(
            id === 'burn'
              ? {
                  sprite: ['flame', 'fire'],
                  n: 5,
                  at: a.centre(v),
                  box: 0.4,
                  up: 1.8,
                  life: 0.5,
                  size: 0.5,
                  grow: 0.3,
                  color: '#ffb35c',
                  color2: '#ff4a12',
                  bright: 2,
                }
              : { sprite: 'bubble', n: 4, at: a.centre(v), box: 0.4, up: 1, life: 0.7, size: 0.2, color: '#9dff3c', bright: 1.3 },
          );
      }
      if (id === 'open' && s.tick <= 0) {
        s.tick = 0.16;
        const q = this.time * 5;
        this.fx.particles.emit({
          sprite: 'star',
          at: v.set(a.pos.x + Math.sin(q) * 0.62 * a.scale, a.pos.y + a.height + 0.22, a.pos.z + Math.cos(q) * 0.62 * a.scale),
          life: 0.55,
          size: 0.42 * a.scale,
          grow: 0.5,
          color: '#ffe066',
          bright: 1.7,
          spin: 3,
        });
      }
      if (s.t <= 0) a.status.delete(id);
    }
    a.cool.q -= dt * a.coolMul;
    a.cool.f -= dt * a.coolMul;
    const mc = a.info.q.charges ?? 1;
    if (mc > 1) {
      if (a.charges < mc && a.cool.q <= 0) {
        a.charges++;
        a.cool.q = a.charges < mc ? a.info.q.cd : 0;
      }
    }
    if (a.reloadT > 0) {
      a.reloadT -= dt * a.reloadMul;
      if (a.reloadT <= 0) {
        a.mag = a.info.mag;
        a.reloadT = 0;
        if (a === this.player) this.sfx('reloaded', a.pos, 0.5);
      }
    }
    if (a.helpless || a.busy > 0 || a.kind === 'npc') {
      a.chargeT = 0;
      return;
    }
    if (i.roll) {
      i.roll = false;
      this.abilities.roll(a);
    }
    if (i.q) {
      i.q = false;
      this.abilities.cast(a, 'q');
    }
    if (i.f) {
      i.f = false;
      this.abilities.cast(a, 'f');
    }
    if (i.x) {
      i.x = false;
      this.abilities.cast(a, 'x');
    }
    if (a.tool === 'weapon') {
      if (i.reload) {
        i.reload = false;
        this.shots.reload(a);
      }
      this.shots.trigger(a, dt);
    } else i.reload = false;
  }
  private views(dt: number, cam: THREE.PerspectiveCamera) {
    pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    fr.setFromProjectionMatrix(pm);
    let n = 0;
    const order = this.actors
      .map((a) => [a, a === this.player ? -1 : cam.position.distanceTo(a.pos) / a.scale] as const)
      .sort((p, q) => p[1] - q[1]);
    for (const [a, d] of order) {
      const want = d < this.viewDist && n < this.maxViews;
      if (want) {
        n++;
        if (!a.view) {
          a.view = new ActorView(a, this.assets);
          this.root.add(a.view.root);
        }
        sph.center.copy(a.pos);
        sph.center.y += a.height * 0.5;
        sph.radius = a.height * 1.1 + 1.2;
        a.view.update(dt, cam.position, fr.intersectsSphere(sph) || d < 9);
      } else if (a.view) {
        a.view.dispose();
        a.view = null;
      }
    }
  }
}
