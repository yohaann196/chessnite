import { signal } from '@preact/signals';
import type { Inventory, ItemId, MatId } from '../actors/actor';
import type { BuildKind } from '../build/build';
import type { Device } from '../core/input';
import type { PieceId, Rarity } from '../data/types';

export type Overlay = null | 'pause' | 'map' | 'quests' | 'dialogue' | 'shrine' | 'dead' | 'results' | 'settings' | 'help' | 'shop';
export type Tab = 'play' | 'locker' | 'shop' | 'career' | 'settings';
export interface Feed {
  id: number;
  a: string;
  b: string;
  piece: PieceId | null;
  you: boolean;
  how: string;
}
export interface Toast {
  id: number;
  text: string;
  sub?: string;
  color: string;
  icon?: string;
}
export interface Line {
  who: string;
  piece: PieceId;
  text: string;
  more: boolean;
  options?: { label: string; go: () => void }[];
  next: () => void;
}
export interface QuestView {
  title: string;
  steps: { text: string; done: boolean; now: boolean; count?: string }[];
  text: string;
}
export interface ShrineView {
  fen: string;
  turn: 'w' | 'b';
  message: string;
  state: 'play' | 'wrong' | 'solved';
  n: number;
  goal: string;
}
export interface Results {
  win: boolean;
  place: number;
  of: number;
  kills: number;
  damage: number;
  time: number;
  coins: number;
  unlocked: string | null;
  by: string;
}
let id = 1;

/** Everything the interface shows. The game writes, the components read. */
export const ui = {
  screen: signal<'loading' | 'lobby' | 'game'>('loading'),
  progress: signal(0),
  step: signal('Setting up the board'),
  error: signal<string | null>(null),
  tab: signal<Tab>('play'),
  overlay: signal<Overlay>(null),
  mode: signal<'adventure' | 'royale'>('adventure'),
  device: signal<Device>('kbm'),
  needClick: signal(false),
  save: signal(0),
  hint: signal<string | null>(null),
  fade: signal(0),
  loadingMode: signal<string | null>(null),
  hp: signal(100),
  maxHp: signal(100),
  shield: signal(0),
  maxShield: signal(100),
  piece: signal<PieceId>('pawn'),
  skin: signal('recruit'),
  rarity: signal<Rarity>('common'),
  mag: signal(0),
  magMax: signal(1),
  reload: signal(0),
  q: signal(0),
  qCharges: signal(0),
  f: signal(0),
  x: signal(0),
  inv: signal<Inventory | null>(null),
  tool: signal<'weapon' | 'pickaxe' | 'build' | 'item'>('weapon'),
  kind: signal<BuildKind>('wall'),
  mat: signal<MatId>('wood'),
  using: signal<{ id: ItemId; k: number } | null>(null),
  prompt: signal<{ label: string; k: number } | null>(null),
  square: signal('a1'),
  place: signal(''),
  heading: signal(0),
  light: signal(true),
  promoted: signal(0),
  /** a pawn's rank on the way to promotion, 0 for other pieces */ rank: signal(0),
  alive: signal(0),
  kills: signal(0),
  storm: signal<{ text: string; t: number; danger: boolean } | null>(null),
  elo: signal(800),
  level: signal(1),
  points: signal(0),
  boss: signal<{ name: string; title: string; k: number; phase: number; attack: string; open: boolean } | null>(null),
  quest: signal<QuestView | null>(null),
  feed: signal<Feed[]>([]),
  toasts: signal<Toast[]>([]),
  banner: signal<{ title: string; sub: string; id: number; color?: string } | null>(null),
  hurt: signal(0),
  inStorm: signal(false),
  fps: signal(0),
  dialogue: signal<Line | null>(null),
  shrine: signal<ShrineView | null>(null),
  results: signal<Results | null>(null),
  dead: signal<{ by: string; t: number } | null>(null),
  dropping: signal<string | null>(null),
  /** A scripted shot is playing: only titles and speech stay on screen. */
  film: signal(false),
  spectate: signal<string | null>(null),
  side: signal<{ title: string; text: string }[]>([]),
  bark: signal<{ who: string; text: string; id: number } | null>(null),
  zone: signal<{ x: number; z: number; r: number; nx: number; nz: number; nr: number } | null>(null),
  combat: signal(false),
};
export function toast(text: string, color = '#ffffff', sub?: string, icon?: string, life = 3200) {
  const t = { id: id++, text, sub, color, icon };
  // the same message again replaces the old one instead of piling up
  ui.toasts.value = [...ui.toasts.value.filter((x) => x.text !== text || x.sub !== sub).slice(-2), t];
  setTimeout(() => {
    ui.toasts.value = ui.toasts.value.filter((x) => x.id !== t.id);
  }, life);
}
export function feed(a: string, b: string, piece: PieceId | null, you: boolean, how = 'captured') {
  const t = { id: id++, a, b, piece, you, how };
  ui.feed.value = [...ui.feed.value.slice(-5), t];
  setTimeout(() => {
    ui.feed.value = ui.feed.value.filter((x) => x.id !== t.id);
  }, 6500);
}
let bannerT: ReturnType<typeof setTimeout> | 0 = 0,
  since = 0;
type Banner = [title: string, sub: string, color: string | undefined, life: number];
const next: Banner[] = [];
/** Big words in the middle of the screen. A second one waits until the first could be read. */
export function banner(title: string, sub = '', color?: string, life = 3600) {
  next.push([title, sub, color, life]);
  if (next.length > 3) next.shift();
  if (bannerT) clearTimeout(bannerT);
  const wait = ui.banner.value ? 1900 - (performance.now() - since) : 0;
  if (wait > 0) bannerT = setTimeout(turn, wait);
  else turn();
}
function turn() {
  const b = next.shift();
  bannerT = 0;
  if (!b) {
    ui.banner.value = null;
    return;
  }
  since = performance.now();
  ui.banner.value = { title: b[0], sub: b[1], id: id++, color: b[2] };
  bannerT = setTimeout(turn, next.length ? 1900 : b[3]);
}
export function clearBanners() {
  next.length = 0;
  if (bannerT) clearTimeout(bannerT);
  turn();
}
export const resetHud = () => {
  ui.feed.value = [];
  ui.toasts.value = [];
  clearBanners();
  ui.boss.value = null;
  ui.quest.value = null;
  ui.prompt.value = null;
  ui.storm.value = null;
  ui.dead.value = null;
  ui.results.value = null;
  ui.dialogue.value = null;
  ui.shrine.value = null;
  ui.hint.value = null;
  ui.dropping.value = null;
  ui.spectate.value = null;
  ui.using.value = null;
  ui.inStorm.value = false;
  ui.promoted.value = 0;
  ui.side.value = [];
  ui.bark.value = null;
  ui.zone.value = null;
  ui.combat.value = false;
  ui.film.value = false;
};
let barkT = 0;
/** A line shouted across the battlefield. */ export function bark(who: string, text: string, life = 4200) {
  ui.bark.value = { who, text, id: id++ };
  clearTimeout(barkT);
  barkT = window.setTimeout(() => {
    ui.bark.value = null;
  }, life);
}
