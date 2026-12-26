import * as THREE from 'three';
import { PIECE, type PieceInfo } from '../data/pieces';
import { DEFAULT_SKIN, SKIN, type Skin } from '../data/skins';
import type { PieceId, PieceLook, Rarity } from '../data/types';
import { newBody, type Body } from '../world/physics';
import type { ActorView } from './view';

export type ActorKind = 'player' | 'bot' | 'enemy' | 'boss' | 'ally' | 'npc';
export type StatusId =
  | 'burn'
  | 'slow'
  | 'stun'
  /** a boss catching its breath */
  | 'open'
  | 'freeze'
  | 'chill'
  | 'toxin'
  | 'dance'
  | 'danced'
  | 'mark'
  | 'haste'
  | 'guard'
  | 'invis'
  | 'sting'
  | 'gallop'
  | 'castled';
export interface Status {
  t: number;
  dur: number;
  power: number;
  src: Actor | null;
  tick: number;
  stacks: number;
}

/** What a brain (human or AI) wants the body to do this frame. */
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
  q: boolean;
  f: boolean;
  x: boolean;
}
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
  q: false,
  f: false,
  x: false,
});

export interface Motion {
  kind: 'dash' | 'roll' | 'leap' | 'hover';
  t: number;
  dur: number;
  vel: THREE.Vector3;
  /** cannot be hit */ ghost: boolean;
  end?: () => void;
  tick?: (dt: number) => void;
}
export type Tool = 'weapon' | 'pickaxe' | 'item' | 'build';

export type MatId = 'wood' | 'stone' | 'marble';
export type ItemId = 'mini' | 'big' | 'med' | 'bomb';
export type Inventory = Record<MatId | ItemId | 'coins', number>;
export const newInventory = (): Inventory => ({ wood: 0, stone: 0, marble: 0, mini: 0, big: 0, med: 0, bomb: 0, coins: 0 });
export interface ActorOptions {
  kind: ActorKind;
  name: string;
  piece: PieceId;
  skin?: string;
  team: number;
  look?: PieceLook;
  scale?: number;
  level?: number;
  hp?: number;
  dmg?: number;
}
let nextId = 1;
/** One piece on the board: the player, a bot, an enemy, a boss or a villager. */
export class Actor {
  readonly id = nextId++;
  kind: ActorKind;
  name: string;
  team: number;
  piece!: PieceId;
  info!: PieceInfo;
  skin!: Skin;
  look!: PieceLook;
  customLook: PieceLook | null;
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
  critBonus = 0;
  leech = 0;
  rarity: Rarity = 'common';
  mag = 0;
  reloadT = 0;
  fireT = 0;
  chargeT = 0;
  shots = 0;
  side: 1 | -1 = 1;
  lastFire = 9;
  lastHurt = 99;
  lastHurtBy: Actor | null = null;
  combo = 0;
  comboTarget = 0;
  comboT = 0;
  streak = 0;
  kills = 0;
  damageDone = 0;
  cool = { q: 0, f: 0 };
  charges = 1;
  ult = 0;
  readonly status = new Map<StatusId, Status>();
  /** weapon put away, e.g. while talking */ stow = false;
  motion: Motion | null = null;
  moveMode: 'ground' | 'air' | 'glide' | 'dive' | 'swim' = 'ground';
  coyote = 0;
  jumpBuf = 0;
  airJumps = 0;
  fallFrom = 0;
  rollCd = 0;
  stepAcc = 0;
  stun = 0;
  swing = 0;
  swingHit = false;
  tool: Tool = 'weapon';
  emote: string | null = null;
  emoteT = 0;
  talk: string | null = null;
  invulnerable = false;
  hidden = false;
  frozenInput = false;
  riding = false;
  busy = 0;
  alert = false;
  inv = newInventory();
  using: { id: ItemId; t: number; dur: number } | null = null;
  view: ActorView | null = null;
  brain: { tick(dt: number): void; onHurt?(by: Actor | null, amount: number): void } | null = null;
  home = new THREE.Vector3();
  data: Record<string, unknown> = {};
  marks = 0;
  constructor(o: ActorOptions) {
    this.kind = o.kind;
    this.name = o.name;
    this.team = o.team;
    this.scale = o.scale ?? 1;
    this.level = o.level ?? 1;
    this.customLook = o.look ?? null;
    this.hpMul = o.hp ?? 1;
    this.dmgMul = o.dmg ?? 1;
    this.body = newBody(0.42 * Math.min(2, this.scale), 1.8 * this.scale);
    this.setPiece(o.piece, o.skin);
    this.hp = this.maxHp;
  }
  setPiece(piece: PieceId, skin?: string) {
    this.piece = piece;
    this.info = PIECE[piece];
    this.skin = SKIN[skin ?? DEFAULT_SKIN[piece]] ?? SKIN[DEFAULT_SKIN[piece]];
    this.look = this.customLook ?? this.skin.look;
    const k = this.maxHp ? this.hp / this.maxHp : 1;
    this.maxHp = Math.round(this.info.hp * this.hpMul);
    this.hp = Math.max(1, Math.round(this.maxHp * k));
    this.mag = this.info.mag;
    this.charges = this.info.q.charges ?? 1;
    this.reloadT = 0;
    this.chargeT = 0;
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
  /** Middle of the body, where AI aims and labels attach. */
  centre(out = new THREE.Vector3()) {
    return out.set(this.body.pos.x, this.body.pos.y + this.body.h * 0.58, this.body.pos.z);
  }
  eye(out = new THREE.Vector3()) {
    return out.set(this.body.pos.x, this.body.pos.y + this.body.h * 0.86, this.body.pos.z);
  }
  has(s: StatusId) {
    return this.status.has(s);
  }
  get helpless() {
    return this.has('stun') || this.has('freeze') || this.has('dance') || this.has('open');
  }
  get untouchable() {
    return this.invulnerable || !this.alive || (this.motion?.ghost ?? false);
  }
  get speed() {
    let m = this.speedMul;
    for (const [id, s] of this.status) {
      if (id === 'slow' || id === 'mark') m *= 1 - s.power;
      else if (id === 'sting') m *= 0.75;
      else if (id === 'chill') m *= 1 - 0.12 * s.stacks;
      else if (id === 'haste') m *= 1 + s.power;
      else if (id === 'gallop') m *= 1.6;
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
