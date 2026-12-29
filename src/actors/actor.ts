import * as THREE from 'three';
import { HERO, type HeroInfo } from '../data/heroes';
import { DEFAULT_OUTFIT, OUTFIT, type Outfit } from '../data/outfits';
import type { Grade, HeroId } from '../data/types';
import { UNIT, type UnitInfo } from '../data/units';
import { weapon, type WeaponInfo } from '../data/weapons';
import { newBody, type Body } from '../world/physics';
import type { ActorView } from './view';

export type ActorKind = 'player' | 'bot' | 'enemy' | 'boss' | 'ally' | 'npc';
export type StatusId =
  | 'burn'
  | 'gas'
  | 'slow'
  /** the ground is freezing */
  | 'cold'
  | 'stun'
  /** sees nothing but white */
  | 'blind'
  /** cannot find anybody */
  | 'lost'
  /** a leader out of breath */
  | 'open'
  /** seen by the other side */
  | 'mark'
  | 'haste'
  | 'ghost'
  | 'brace'
  | 'guard'
  /** reloads faster after a takedown */
  | 'drill'
  /** everyone ahead is outlined, and the bolt flies */
  | 'watch';
export interface Status {
  t: number;
  dur: number;
  power: number;
  src: Actor | null;
  tick: number;
}

/** What a brain (human or not) wants the body to do this frame. */
export interface Intent {
  /** move direction in world space, length 0..1 */ mx: number;
  mz: number;
  yaw: number;
  pitch: number;
  aim: THREE.Vector3;
  target: Actor | null;
  fire: boolean;
  ads: boolean;
  jump: boolean;
  jumpHeld: boolean;
  sprint: boolean;
  roll: boolean;
  crouch: boolean;
  reload: boolean;
  melee: boolean;
  q: boolean;
  f: boolean;
  x: boolean;
}
/** seconds a blow with the weapon takes */
export const BLOW = 0.62;
export const newIntent = (): Intent => ({
  mx: 0,
  mz: 0,
  yaw: 0,
  pitch: 0,
  aim: new THREE.Vector3(),
  target: null,
  fire: false,
  ads: false,
  jump: false,
  jumpHeld: false,
  sprint: false,
  roll: false,
  crouch: false,
  reload: false,
  melee: false,
  q: false,
  f: false,
  x: false,
});

export interface Motion {
  kind: 'dash' | 'roll' | 'slide' | 'leap' | 'pull' | 'lift';
  t: number;
  dur: number;
  vel: THREE.Vector3;
  /** cannot be hit */ ghost: boolean;
  end?: () => void;
  tick?: (dt: number) => void;
}
export type Tool = 'weapon' | 'spade' | 'item' | 'build';

export type MatId = 'wood' | 'stone' | 'metal';
export type ItemId = 'mini' | 'big' | 'med' | 'bomb';
export type Inventory = Record<MatId | ItemId | 'coins', number>;
export const newInventory = (): Inventory => ({ wood: 0, stone: 0, metal: 0, mini: 0, big: 0, med: 0, bomb: 0, coins: 0 });

/** One weapon in somebody's hands. */
export interface Gun {
  w: WeaponInfo;
  grade: Grade;
  mag: number;
}
export const newGun = (id: string, grade: Grade = 0): Gun => {
  const w = weapon(id);
  return { w, grade, mag: w.mag };
};

export interface ActorOptions {
  kind: ActorKind;
  team: number;
  name?: string;
  /** an agent, in one of their outfits */ hero?: HeroId;
  outfit?: string;
  /** or anybody else */ unit?: string;
  weapon?: string;
  grade?: Grade;
  scale?: number;
  level?: number;
  hp?: number;
  dmg?: number;
}
let nextId = 1;
/** Anybody who walks about: the player, other squads, the Meridian Group, their leaders, people at the base. */
export class Actor {
  readonly id = nextId++;
  kind: ActorKind;
  name: string;
  team: number;
  hero: HeroInfo | null = null;
  outfit: Outfit | null = null;
  unit: UnitInfo | null = null;
  /** health, speed and size, of the agent or the unit */ info!: HeroInfo | UnitInfo;
  /** name of the model */ look!: string;
  readonly body: Body;
  readonly intent = newIntent();
  yaw = 0;
  pitch = 0;
  scale: number;
  level: number;
  alive = true;
  removed = false;
  deadT = 0;
  age = 0;
  hp = 100;
  maxHp = 100;
  shield = 0;
  maxShield = 100;
  hpMul = 1;
  dmgMul = 1;
  takenMul = 1;
  speedMul = 1;
  reloadMul = 1;
  coolMul = 1;
  headMul = 1;
  /** own weapon and, for whoever picks one up, a found one */ slots: Gun[] = [];
  slot = 0;
  reloadT = 0;
  reloadDur = 1;
  fireT = 0;
  /** 0–1 how far the bow is drawn */ drawT = 0;
  /** rounds of a burst still to come */ burst = 0;
  /** 0–1: spread from firing on */ bloom = 0;
  shots = 0;
  lastFire = 9;
  /** seconds since swapping weapons */ lastSwap = 9;
  lastHurt = 99;
  lastHurtBy: Actor | null = null;
  /** seconds without moving */ still = 0;
  kills = 0;
  cool = { q: 0, f: 0 };
  charges = 1;
  ult = 0;
  readonly status = new Map<StatusId, Status>();
  /** weapon put away, e.g. while talking */ stow = false;
  motion: Motion | null = null;
  moveMode: 'ground' | 'air' | 'glide' | 'dive' | 'swim' = 'ground';
  coyote = 0;
  jumpBuf = 0;
  fallFrom = 0;
  rollCd = 0;
  stepAcc = 0;
  swing = 0;
  meleeT = 0;
  tool: Tool = 'weapon';
  emote: string | null = null;
  talk: string | null = null;
  /** one of the people at the camp who keeps the weapon in hand */ guard = false;
  invulnerable = false;
  hidden = false;
  frozenInput = false;
  /** wanted to crouch a moment ago */ crouched = false;
  /** sits in something that moves: in what, where in it, and which way they face */ seat: {
    on: THREE.Object3D;
    at: THREE.Vector3;
    yaw: number;
  } | null = null;
  busy = 0;
  alert = false;
  inv = newInventory();
  using: { id: ItemId; t: number; dur: number } | null = null;
  view: ActorView | null = null;
  brain: {
    tick(dt: number): void;
    onHurt?(by: Actor | null, amount: number): void;
    onNoise?(at: THREE.Vector3, by: Actor | null): void;
    /** whoever they are after, and seconds since they last saw them */ target?: Actor | null;
    lost?: number;
    /** overlooked by whoever suspects nothing */ discreet?: boolean;
  } | null = null;
  home = new THREE.Vector3();
  data: Record<string, unknown> = {};
  constructor(o: ActorOptions) {
    this.kind = o.kind;
    this.team = o.team;
    this.level = o.level ?? 1;
    this.hpMul = o.hp ?? 1;
    this.dmgMul = o.dmg ?? 1;
    const base = o.hero ? HERO[o.hero] : UNIT[o.unit ?? 'rifleman'];
    this.scale = (o.scale ?? 1) * base.scale;
    this.body = newBody(0.38 * Math.min(2, this.scale), 1.8 * this.scale);
    this.name = o.name ?? (o.hero ? HERO[o.hero].sign : base.name);
    if (o.hero) this.setHero(o.hero, o.outfit, o.grade);
    else {
      this.unit = UNIT[o.unit ?? 'rifleman'];
      this.info = this.unit;
      this.look = this.unit.id;
      this.slots = [newGun(o.weapon ?? this.unit.weapon, o.grade)];
      this.maxHp = Math.round(this.info.hp * this.hpMul);
    }
    this.hp = this.maxHp;
  }
  setHero(id: HeroId, outfit?: string, grade: Grade = 0) {
    const h = HERO[id],
      o = outfit ? OUTFIT[outfit] : undefined;
    this.hero = h;
    this.info = h;
    this.outfit = o?.hero === id ? o : OUTFIT[DEFAULT_OUTFIT[id]];
    this.look = this.outfit.id;
    const k = this.maxHp ? this.hp / this.maxHp : 1;
    this.maxHp = Math.round(h.hp * this.hpMul);
    this.hp = Math.max(1, Math.round(this.maxHp * k));
    this.slots[0] = newGun(this.outfit.weapon, grade);
    this.slot = 0;
    this.charges = h.q.charges ?? 1;
    this.reloadT = this.drawT = this.burst = 0;
  }
  /** Somebody who does not carry a weapon here. */
  get unarmed() {
    return this.kind === 'npc' && !this.guard;
  }
  get gun(): Gun {
    return this.slots[this.slot] ?? this.slots[0];
  }
  swap(to: number) {
    if (to === this.slot || !this.slots[to]) return false;
    this.slot = to;
    this.lastSwap = 0;
    this.reloadT = this.drawT = this.burst = 0;
    this.fireT = Math.max(this.fireT, 0.35);
    return true;
  }
  get pos() {
    return this.body.pos;
  }
  get vel() {
    return this.body.vel;
  }
  get height() {
    return this.body.h;
  }
  /** Lower when crouching: what can be hit and where the eyes are. */
  get tall() {
    return this.body.h * (this.low ? 0.7 : 1);
  }
  get low() {
    return (this.intent.crouch && this.moveMode === 'ground') || this.motion?.kind === 'slide' || this.motion?.kind === 'roll';
  }
  /** Middle of the body, where others aim and labels attach. */
  centre(out = new THREE.Vector3()) {
    return out.set(this.body.pos.x, this.body.pos.y + this.tall * 0.62, this.body.pos.z);
  }
  eye(out = new THREE.Vector3()) {
    return out.set(this.body.pos.x, this.body.pos.y + this.tall * 0.92, this.body.pos.z);
  }
  has(s: StatusId) {
    return this.status.has(s);
  }
  get helpless() {
    return this.has('stun') || this.has('open');
  }
  get untouchable() {
    return this.invulnerable || !this.alive || (this.motion?.ghost ?? false);
  }
  get speed() {
    let m = this.speedMul;
    for (const [id, s] of this.status) {
      if (id === 'slow') m *= 1 - s.power;
      else if (id === 'cold') m *= 0.5;
      else if (id === 'haste') m *= 1 + s.power;
      else if (id === 'ghost') m *= 1.2;
      else if (id === 'blind') m *= 0.7;
    }
    return m;
  }
  hostile(o: Actor) {
    return this.team !== o.team && this.team > 0 && o.team > 0;
  }
  /** Unit vector the body faces. */
  facing(out = new THREE.Vector3()) {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }
  dist(o: { x: number; z: number }) {
    return Math.hypot(this.body.pos.x - o.x, this.body.pos.z - o.z);
  }
}
