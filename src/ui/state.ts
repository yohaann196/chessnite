import { signal } from '@preact/signals';
import type { Inventory, ItemId, MatId } from '../actors/actor';
import type { BuildKind } from '../build/build';
import type { Device } from '../core/input';
import type { Grade, HeroId } from '../data/types';

export type ModeId = 'operation' | 'campaign' | 'squad';
export type Overlay = null | 'pause' | 'map' | 'talk' | 'tuner' | 'dead' | 'results' | 'settings' | 'help' | 'store' | 'training';
export type Tab = 'play' | 'operators' | 'record' | 'settings';
/** Colours with a meaning, as on a staff map: ours, theirs, nobody's, and where to go. */
export const TONE = { own: '#8fb7d3', foe: '#d2523f', neutral: '#93b48b', task: '#e3b94f', plain: '#e9e8e2', dim: '#9b9d96' };
export interface Feed {
  id: number;
  /** who did it, empty for an accident */ a: string;
  b: string;
  /** what did it: a weapon, a piece of equipment or a sign */ by: string;
  head: boolean;
  /** 0 has nothing to do with you, 1 your doing, 2 your end */ you: 0 | 1 | 2;
}
export interface Toast {
  id: number;
  text: string;
  sub?: string;
  tone: keyof typeof TONE;
}
export interface Line {
  who: string;
  role: string;
  /** model, for the portrait */ look: string;
  text: string;
  more: boolean;
  options?: { label: string; go: () => void }[];
  next: () => void;
}
export interface TaskStep {
  text: string;
  done: boolean;
  now: boolean;
  count?: string;
}
export interface Task {
  title: string;
  steps: TaskStep[];
}
/** Everything there is to do in the campaign: missions in their order, and what people have asked for. */
export interface Quest {
  id: string;
  kind: 'mission' | 'job';
  title: string;
  place: string;
  text: string;
  state: 'now' | 'open' | 'done';
}
/** Something the quartermaster has on the table. */
export interface Ware {
  id: string;
  name: string;
  text: string;
  price: number;
  /** picture: a weapon, an item or a material */ icon: string;
  have?: number;
  max?: number;
  /** why not, or null */ no: string | null;
  buy: () => void;
}
/** Two waves on a relay's screen, theirs and yours. */
export interface TunerView {
  name: string;
  /** what the knobs stand at, 0–1: frequency, strength, phase */ at: [number, number, number];
  to: [number, number, number];
  /** knobs that matter here */ knobs: 2 | 3;
  /** 0–1: how well they lie on top of each other */ match: number;
  /** 0–1: how long they have */ held: number;
  done: boolean;
}
export interface Results {
  mode: ModeId;
  win: boolean;
  title: string;
  text: string;
  place: number;
  of: number;
  rows: [string, string][];
  cash: number;
  xp: number;
  unlocked: string[];
}
export interface GunView {
  id: string;
  grade: Grade;
  mag: number;
}
let id = 1;

/** Everything the interface shows. The game writes, the components read. */
export const ui = {
  screen: signal<'lobby' | 'game'>('lobby'),
  /** 0–1 while files arrive, 1 once one can start */ progress: signal(0),
  step: signal('Loading'),
  error: signal<string | null>(null),
  tab: signal<Tab>('play'),
  overlay: signal<Overlay>(null),
  mode: signal<ModeId>('operation'),
  device: signal<Device>('kbm'),
  needClick: signal(false),
  save: signal(0),
  hint: signal<{ text: string; keys?: string[] } | null>(null),
  /** black in front of the picture */ fade: signal(0),
  /** seconds left to turn back into the valley */ border: signal<number | null>(null),
  /** what is being got ready, with how far it is */ starting: signal<{ mode: ModeId; id?: string; k: number } | null>(null),
  /** the page about one way to play, or the first page */ plan: signal<ModeId | null>(null),
  /** the scene behind the menus moves; until then there is a photograph of it */ live: signal(false),

  hp: signal(100),
  maxHp: signal(100),
  shield: signal(0),
  maxShield: signal(100),
  hero: signal<HeroId>('mulan'),
  outfit: signal('mulan'),
  guns: signal<GunView[]>([]),
  slot: signal(0),
  reload: signal(0),
  q: signal(0),
  qCharges: signal(0),
  f: signal(0),
  x: signal(0),
  inv: signal<Inventory | null>(null),
  tool: signal<'weapon' | 'spade' | 'build' | 'item'>('weapon'),
  kind: signal<BuildKind>('low'),
  mat: signal<MatId>('wood'),
  using: signal<{ id: ItemId; k: number } | null>(null),
  prompt: signal<{ label: string; sub?: string; k: number; hold: boolean } | null>(null),
  place: signal(''),
  heading: signal(0),
  alive: signal(0),
  squads: signal(0),
  kills: signal(0),
  /** the sight's picture instead of the crosshair */ scope: signal(0),
  breath: signal(1),
  /** white-out, and sights that are dead */ blind: signal(0),
  jammed: signal(false),
  ring: signal<{ text: string; t: number; danger: boolean } | null>(null),
  clock: signal<number | null>(null),
  xp: signal(0),
  level: signal(1),
  points: signal(0),
  boss: signal<{ name: string; title: string; k: number; phase: number; attack: string; open: boolean } | null>(null),
  team: signal<{ name: string; look: string; k: number; down: boolean }[]>([]),
  task: signal<Task | null>(null),
  quests: signal<Quest[]>([]),
  wares: signal<Ware[]>([]),
  tuner: signal<TunerView | null>(null),
  feed: signal<Feed[]>([]),
  toasts: signal<Toast[]>([]),
  banner: signal<{ title: string; sub: string; id: number } | null>(null),
  /** how badly one was just hit */ hurt: signal(0),
  /** outside the safe ground */ shelled: signal(false),
  fps: signal(0),
  /** the browser draws without a graphics card */ soft: signal(false),
  talk: signal<Line | null>(null),
  results: signal<Results | null>(null),
  dead: signal<{ by: string; how: string; t: number; again: boolean } | null>(null),
  dropping: signal<string | null>(null),
  /** a scripted shot is playing: only titles and speech stay on screen */ film: signal(false),
  spectate: signal<string | null>(null),
  radio: signal<{ who: string; look: string; text: string; id: number } | null>(null),
  circle: signal<{ x: number; z: number; r: number; nx: number; nz: number; nr: number } | null>(null),
  waypoint: signal<{ x: number; z: number } | null>(null),
};
export function toast(text: string, tone: Toast['tone'] = 'plain', sub?: string, life = 3400) {
  const t = { id: id++, text, sub, tone };
  // the same message again replaces the old one instead of piling up
  ui.toasts.value = [...ui.toasts.value.filter((x) => x.text !== text || x.sub !== sub).slice(-2), t];
  setTimeout(() => {
    ui.toasts.value = ui.toasts.value.filter((x) => x.id !== t.id);
  }, life);
}
export function feed(a: string, b: string, by: string, head: boolean, you: Feed['you']) {
  const t = { id: id++, a, b, by, head, you };
  ui.feed.value = [...ui.feed.value.slice(-4), t];
  setTimeout(() => {
    ui.feed.value = ui.feed.value.filter((x) => x.id !== t.id);
  }, 6000);
}
let bannerT: ReturnType<typeof setTimeout> | 0 = 0,
  since = 0;
const next: [title: string, sub: string, life: number][] = [];
/** A title in the middle of the screen. A second one waits until the first could be read. */
export function banner(title: string, sub = '', life = 3800) {
  next.push([title, sub, life]);
  if (next.length > 3) next.shift();
  if (bannerT) clearTimeout(bannerT);
  const wait = ui.banner.value ? 2000 - (performance.now() - since) : 0;
  if (wait > 0) bannerT = setTimeout(turn, wait);
  else turn();
}
function turn() {
  // nobody can read it before the picture is there
  if (ui.starting.value && next.length) {
    bannerT = setTimeout(turn, 120);
    return;
  }
  const b = next.shift();
  bannerT = 0;
  if (!b) {
    ui.banner.value = null;
    return;
  }
  since = performance.now();
  ui.banner.value = { title: b[0], sub: b[1], id: id++ };
  bannerT = setTimeout(turn, next.length ? 2000 : b[2]);
}
export function clearBanners() {
  next.length = 0;
  if (bannerT) clearTimeout(bannerT);
  turn();
}
/** Speech over the radio, one after the other. */
const lines: { who: string; look: string; text: string; life: number }[] = [];
let radioT: ReturnType<typeof setTimeout> | 0 = 0;
export function radio(who: string, look: string, text: string, now = false) {
  if (now) lines.length = 0;
  lines.push({ who, look, text, life: 1500 + text.length * 52 });
  // what comes too late to be of interest is dropped, but nobody is cut off in the middle of a report
  if (lines.length > 8) lines.shift();
  if (now || !radioT) speak();
}
function speak() {
  if (radioT) clearTimeout(radioT);
  if (ui.starting.value && lines.length) {
    radioT = setTimeout(speak, 120);
    return;
  }
  const l = lines.shift();
  radioT = 0;
  if (!l) {
    ui.radio.value = null;
    return;
  }
  ui.radio.value = { ...l, id: id++ };
  onRadio?.();
  radioT = setTimeout(speak, l.life);
}
/** the click of the radio */
let onRadio: (() => void) | null = null;
export const hearRadio = (f: () => void) => {
  onRadio = f;
};
export const resetHud = () => {
  ui.feed.value = [];
  ui.toasts.value = [];
  clearBanners();
  lines.length = 0;
  speak();
  ui.boss.value = null;
  ui.team.value = [];
  ui.task.value = null;
  ui.quests.value = [];
  ui.wares.value = [];
  ui.tuner.value = null;
  ui.fade.value = 0;
  ui.border.value = null;
  ui.prompt.value = null;
  ui.ring.value = null;
  ui.clock.value = null;
  ui.dead.value = null;
  ui.results.value = null;
  ui.talk.value = null;
  ui.hint.value = null;
  ui.dropping.value = null;
  ui.spectate.value = null;
  ui.using.value = null;
  ui.shelled.value = false;
  ui.circle.value = null;
  ui.waypoint.value = null;
  ui.film.value = false;
  ui.scope.value = 0;
  ui.blind.value = 0;
  ui.jammed.value = false;
};
