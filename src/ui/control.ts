import { batch, effect, signal, untracked } from '@preact/signals';
import { careful } from '../audio/audio';
import type { Game } from '../core/game';
import { NoWebGL, startAfresh } from '../core/context';
import { SLOW } from '../core/governor';
import { SaveFile, type Settings } from '../core/save';
import { HERO } from '../data/heroes';
import { OP, OPS } from '../data/operations';
import { OUTFIT } from '../data/outfits';
import { levelOf, PERK_MAX, type PerkId } from '../data/perks';
import { STORY } from '../data/story';
import { count } from '../data/text';
import type { HeroId } from '../data/types';
import type { Field } from '../modes/field';
import { focus } from './focus';
import { printMini } from './gauge';
import { loadIcons } from './icons';
import { toast, ui, type ModeId, type Tab } from './state';

/** What the menus can do to the game. None of it waits for the game: whatever needs it is done as soon as it is there. */
type Engine = typeof import('../engine');
export const save = new SaveFile();
export const app: { game: Game | null; engine: Engine | null } = { game: null, engine: null };
export const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const outfitOf = (h: HeroId) => save.data.outfits[h];
/** Who stands in the scene behind the menus, and in what. Not necessarily bought yet. */
export const shown = signal<{ hero: HeroId; outfit: string }>({ hero: save.data.hero, outfit: outfitOf(save.data.hero) });
/** on the firing range */
export const demo = signal(false);

/** For the tests and for tinkering from the console. */
Object.assign(globalThis, { game: { app, ui, save } });

// ------------------------------------------------------------------ the picture behind the menus
let picture = '';
/** A photograph of the scene; the old one stays until the new one can be shown. */
function photograph(id: string) {
  const box = document.getElementById('still');
  if (!box || picture === id) return;
  picture = id;
  const im = new Image();
  im.alt = '';
  im.src = `./assets/ui/stills/${id}.webp`;
  im.decode()
    .catch(() => {})
    .then(() => {
      if (picture !== id) return;
      box.append(im);
      requestAnimationFrame(() => im.classList.add('on'));
      setTimeout(() => {
        while (box.firstChild && box.firstChild !== im) box.firstChild.remove();
      }, 500);
    });
}

// ------------------------------------------------------------------ sound
/** The first click often comes before the engine does, and only a click may switch sound on. */
let ear: AudioContext | null = null;
function wake() {
  if (app.game) return app.game.audio.unlock();
  try {
    ear ??= new AudioContext();
    if (ear.state !== 'running') ear.resume().catch(() => {});
  } catch {
    // no sound card
  }
}

// ------------------------------------------------------------------ getting the game
let place: { canvas: HTMLCanvasElement; parent: HTMLElement } | null = null,
  coming: Promise<Game> | null = null;
export function boot(canvas: HTMLCanvasElement, parent: HTMLElement) {
  place = { canvas, parent };
  if (calm && save.first) save.data.settings.shake = 0.25;
  ui.level.value = levelOf(save.data.xp);
  if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) ui.device.value = 'touch';
  void loadIcons();
  focus.start();
  for (const e of ['pointerdown', 'keydown', 'click']) addEventListener(e, wake);
  effect(() => {
    const c = document.documentElement.classList,
      field = ui.screen.value === 'game';
    c.toggle('field', field);
    c.toggle('live', field || ui.live.value);
    c.toggle('touch', ui.device.value === 'touch');
  });
  const first = document.querySelector<HTMLImageElement>('#still img');
  picture = first?.dataset.id ?? '';
  photograph(shown.value.outfit);
  // the first picture comes first
  let once = false;
  const go = () => {
    if (once) return;
    once = true;
    void game().catch(() => {});
  };
  if (!first || first.complete) setTimeout(go, 60);
  else first.addEventListener('load', go);
  setTimeout(go, 1800);
}
export const game = () => (coming ??= fetchGame());
async function fetchGame(): Promise<Game> {
  try {
    const e = (app.engine = await import('../engine'));
    // hooks() takes over once the game is there
    e.Game.onLost = () => {
      if (!startAfresh()) fail(new Error(LOST));
    };
    const g = await e.Game.load(place!.canvas, place!.parent, save, (k, t) => {
      ui.progress.value = Math.min(1, k);
      ui.step.value = t;
    });
    g.audio = careful(new e.Sound());
    g.applySettings();
    g.menu = focus;
    hooks(g);
    app.game = g;
    ui.progress.value = 1;
    void ahead(g);
    if (!ui.starting.value) void alive();
    return g;
  } catch (e) {
    fail(e);
    throw e;
  }
}
/** What the next round needs comes in while one is still in the menus, and only then finer pictures of walls and ground. */
async function ahead(g: Game) {
  try {
    if (!ui.starting.value) await g.provide(round(g, next()).needs());
  } catch {
    // play() asks for it again, and says so if it fails
  }
  await g.sharpen();
}
function round(g: Game, r: Start) {
  const e = app.engine!;
  return r.mode === 'operation'
    ? new e.Operation(g, OP[r.id!], save.data.settings.level)
    : r.mode === 'campaign'
      ? new e.Campaign(g)
      : new e.LastSquad(g);
}
/**
 * The scene in the photograph, moving. Only where it draws easily: everybody else keeps the picture, and menus that
 * answer at once. The range has no picture, so it comes to life there everywhere.
 */
const busy = () => !!ui.starting.value || ui.screen.value === 'game';
async function alive(force = false) {
  const g = app.game,
    e = app.engine;
  if (!g || !e || busy()) return;
  try {
    if (!lobby()) {
      const l = new e.Lobby(g);
      g.asleep = true;
      await g.provide(l.needs());
      if (busy()) return;
      g.start(l);
      l.show(shown.value.hero, shown.value.outfit);
    }
    const strong = (/high|ultra/.test(g.qualityId) || /apple/.test(g.renderer.card)) && ui.device.value !== 'touch';
    if (ui.live.value || (!strong && !force)) return;
    const l = g.mode,
      smooth = await g.ready(undefined, force ? 'find' : 'ask');
    if (g.mode !== l || (!force && !smooth)) return;
    ui.live.value = true;
    rest();
    g.run();
  } catch (x) {
    fail(x);
  }
}
/** Where a page covers the scene, it stands still. */
function rest() {
  const g = app.game;
  if (g && ui.screen.value === 'lobby')
    g.asleep = !ui.live.value || !!ui.plan.value || ui.tab.value === 'record' || ui.tab.value === 'settings';
}
const LOST = 'graphics card lost';
function fail(e: unknown) {
  console.error(e);
  const m = String((e as Error)?.message ?? e);
  batch(() => {
    ui.error.value =
      m === LOST
        ? 'The graphics card let go of the game. That happens when its memory runs out or its driver restarts. Your progress is saved.'
        : e instanceof NoWebGL
          ? e.blocked
            ? 'The browser has switched off 3D graphics after a crash of the graphics driver. Close all of its windows and open it again, and the game will start as before.'
            : `This browser does not hand out its 3D graphics (WebGL 2). Turn on “graphics acceleration” (also called “hardware acceleration”) in its settings and start it again, or open the game in another browser.${e.reason ? ` The browser says: ${e.reason.slice(0, 160)}` : ''}`
          : /fetch|network|load|import/i.test(m)
            ? 'Some files of the game did not arrive. Check the connection, then load the page again.'
            : `The game stopped with an error: ${m}`;
    ui.starting.value = null;
    ui.fade.value = 0;
  });
}
function hooks(g: Game) {
  app.engine!.Game.onLost = () => {
    g.halt();
    save.write();
    fail(new Error(LOST));
  };
  app.engine!.Game.onError = (e) => {
    save.write();
    fail(e);
  };
  g.input.onLost = () => {
    if (ui.screen.value === 'game' && !ui.overlay.value && g.input.enabled && g.input.device === 'kbm') g.pause();
  };
  const loud = () => {
    const { music, sfx } = save.data.settings;
    g.audio.volume(document.hidden ? 0 : music, document.hidden ? 0 : sfx);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && ui.screen.value === 'game' && !ui.overlay.value) g.pause();
    if (document.hidden) save.write();
    loud();
  });
  addEventListener('pagehide', () => {
    if (g.mode?.id === 'campaign') (g.mode as unknown as { keep(): void }).keep();
    save.write();
  });
  if (ear) g.audio.unlock(ear);
  g.canvas.addEventListener('pointermove', (e) => {
    const l = lobby();
    if (l && e.buttons & 1) l.spin += e.movementX * 0.011;
  });
}
export const click = (id = 'ui_ok', v = 0.5) => app.game?.audio.play(id, null, v);
export const lobby = () => (app.game?.mode?.id === 'lobby' ? (app.game.mode as InstanceType<Engine['Lobby']>) : null);
export const campaign = () => (app.game?.mode?.id === 'campaign' ? (app.game.mode as InstanceType<Engine['Campaign']>) : null);
export const squad = () => (app.game?.mode?.id === 'squad' ? (app.game.mode as InstanceType<Engine['LastSquad']>) : null);
export const field = () => {
  const id = app.game?.mode?.id;
  return id === 'campaign' || id === 'operation' ? (app.game!.mode as unknown as Field) : null;
};

// ------------------------------------------------------------------ pages
export function tab(t: Tab) {
  if (ui.tab.value === t && !ui.plan.value) return;
  click('ui_tab', 0.4);
  if (demo.value) range(false);
  batch(() => {
    ui.tab.value = t;
    ui.plan.value = null;
  });
  if (t !== 'operators') show(save.data.hero, outfitOf(save.data.hero));
  rest();
}
export function plan(m: ModeId | null) {
  click(m ? 'ui_open' : 'ui_back', 0.4);
  ui.plan.value = m;
  rest();
}
/** Put somebody in the scene. */
export function show(hero: HeroId, outfit = outfitOf(hero)) {
  if (shown.value.hero === hero && shown.value.outfit === outfit) return;
  shown.value = { hero, outfit };
  photograph(outfit);
  void lobby()?.show(hero, outfit);
}
/** The one you play from now on. */
export function choose(h: HeroId) {
  if (save.data.hero !== h) {
    const d = save.data,
      i = d.team.indexOf(h);
    // whoever was with you takes your old place
    if (i >= 0) d.team[i] = d.hero;
    d.hero = h;
    changed();
  }
  show(h);
  click('ui_equip', 0.5);
}
export function wear(outfit: string) {
  const o = OUTFIT[outfit];
  if (!save.owns(outfit)) return;
  save.data.outfits[o.hero] = outfit;
  changed();
  show(o.hero, outfit);
  click('ui_equip', 0.6);
}
export function buy(outfit: string) {
  const o = OUTFIT[outfit],
    d = save.data;
  if (save.owns(outfit) || o.unlock) return;
  if (d.cash < o.price) {
    toast(`${count(o.price - d.cash)} short`, 'foe', 'Operations pay best');
    click('denied');
    return;
  }
  d.cash -= o.price;
  save.unlock(outfit);
  click('ui_buy', 0.7);
  toast(`${o.name} is yours`, 'own', HERO[o.hero].sign);
  wear(outfit);
}
/** Swap one of the two who come along. */
export function companion(slot: 0 | 1, h: HeroId) {
  const t = save.data.team,
    other = t[1 - slot];
  if (h === other) t[1 - slot] = t[slot];
  t[slot] = h;
  changed();
  click('ui_equip', 0.4);
}
/** To the firing range and back. */
export function range(on = !demo.value) {
  click(on ? 'ui_open' : 'ui_back', 0.4);
  demo.value = on;
  if (!on) {
    lobby()?.setDemo(false);
    if (app.game && app.game.pace.ms > SLOW) ui.live.value = false;
    rest();
    return;
  }
  void game()
    .then(() => alive(true))
    .then(() => demo.value && lobby()?.setDemo(true))
    .catch(() => {});
}
export function sign(id: string) {
  save.data.emote = id;
  changed();
  lobby()?.emote(id);
  click();
}
export function setting<K extends keyof Settings>(k: K, v: Settings[K]) {
  save.data.settings[k] = v;
  changed();
  app.game?.applySettings();
  if (k === 'full') fill();
}
export const points = () => levelOf(save.data.xp) - 1 - Object.values(save.data.perks).reduce((s, n) => s + (n ?? 0), 0);
export function learn(id: PerkId) {
  const p = save.data.perks;
  if (points() < 1 || (p[id] ?? 0) >= PERK_MAX) {
    click('denied', 0.4);
    return;
  }
  p[id] = (p[id] ?? 0) + 1;
  changed();
  ui.points.value = points();
  click('rank', 0.35);
}
export function forget() {
  save.reset();
  batch(() => {
    ui.save.value++;
    ui.level.value = 1;
    ui.plan.value = null;
    ui.tab.value = 'play';
  });
  show(save.data.hero);
  toast('Everything is back to the start', 'plain', 'Your settings are as they were');
}
function changed() {
  save.touch();
  ui.save.value++;
}

// ------------------------------------------------------------------ in and out
export interface Start {
  mode: ModeId;
  /** operation */ id?: string;
  /** campaign from the beginning */ fresh?: boolean;
}
/** What the big button on the first page does. */
export function next(): Start & { name: string; place: string } {
  const d = save.data,
    c = d.campaign;
  if (d.last === 'squad') return { mode: 'squad', name: 'Last Squad', place: '' };
  if (d.last === 'campaign' && c && !c.done) return { mode: 'campaign', name: STORY[c.mission].name, place: STORY[c.mission].place };
  const o = OPS.find((x) => !d.ops[x.id]) ?? OPS[0];
  return { mode: 'operation', id: o.id, name: o.name, place: o.place };
}
let turn = 0,
  now: Start | null = null;
/** Start playing. Call it from a click, so that the browser lets us have the mouse later on. */
export async function play(r: Start) {
  if (ui.starting.value) return;
  const me = ++turn,
    began = performance.now(),
    step = (k: number) => {
      if (me === turn && ui.starting.value) ui.starting.value = { ...ui.starting.value, k };
    };
  now = { mode: r.mode, id: r.id };
  click('deploy', 0.8);
  app.game?.audio.unlock();
  borrow();
  fill();
  if (demo.value) lobby()?.setDemo(false);
  batch(() => {
    demo.value = false;
    ui.starting.value = { mode: r.mode, id: r.id, k: 0 };
  });
  save.data.last = r.mode;
  if (r.fresh) save.data.campaign = null;
  save.touch();
  try {
    const files = setInterval(() => step(ui.progress.value * 0.5), 120),
      g = await game().finally(() => clearInterval(files));
    if (me !== turn) return;
    ui.live.value = false;
    g.asleep = true;
    const m = round(g, r);
    g.early();
    await Promise.all([g.provide(m.needs(), (k) => step(0.5 + k * 0.25)), printMini()]);
    if (me !== turn) return;
    // long enough to see where one is going
    await wait(500 - (performance.now() - began));
    if (me !== turn) return;
    ui.fade.value = 1;
    await wait(200);
    g.start(m);
    ui.fade.value = 1;
    await g.ready((k) => step(0.75 + k * 0.25));
    batch(() => {
      ui.screen.value = 'game';
      ui.starting.value = null;
      ui.plan.value = null;
      ui.fade.value = 0;
    });
    g.asleep = false;
    g.run();
    g.play();
  } catch (e) {
    if (me === turn) fail(e);
  }
}
/** Changed your mind while it loads. */
export function stay() {
  if (!ui.starting.value || ui.fade.value) return;
  turn++;
  click('ui_back');
  ui.starting.value = null;
  if (ui.screen.value === 'lobby') {
    rest();
    void alive();
  }
}
export const again = () => now && void play(now);
/** Out of the field, back to the menus. */
export function leave(to: Tab = 'play', page: ModeId | null = null) {
  const g = app.game;
  if (!g) return;
  click('ui_back');
  ui.fade.value = 1;
  turn++;
  setTimeout(() => {
    const l = new app.engine!.Lobby(g);
    picture = '';
    g.asleep = true;
    batch(() => {
      shown.value = { hero: save.data.hero, outfit: outfitOf(save.data.hero) };
      ui.live.value = false;
      ui.screen.value = 'lobby';
      ui.tab.value = to;
      ui.plan.value = page;
    });
    photograph(shown.value.outfit);
    g.start(l);
    ui.fade.value = 0;
    save.write();
    void alive();
  }, 300);
}
const wait = (ms: number) => new Promise<void>((f) => setTimeout(f, Math.max(0, ms)));
export const full = () => save.data.settings.full ?? ui.device.value === 'touch';
/** Take the whole screen or give it back, whatever is wanted. Browsers only allow it right after a click. */
function fill() {
  const on = full();
  if (!document.fullscreenEnabled || on === !!document.fullscreenElement) return;
  const { keyboard } = navigator as { keyboard?: { lock?(keys: string[]): Promise<void> } },
    turn = screen.orientation as { lock?(o: string): Promise<void> } | undefined,
    phone = ui.device.value === 'touch' && Math.min(screen.width, screen.height) < 600;
  (on ? document.documentElement.requestFullscreen({ navigationUI: 'hide' }) : document.exitFullscreen())
    // a phone lies on its side then; on a computer the Escape key pauses the game, and held down it still leaves
    .then(() => (on ? (phone ? turn?.lock?.('landscape') : keyboard?.lock?.(['Escape'])) : undefined))
    .catch(() => {});
}
// where Escape cannot be kept, pausing gives the screen back, so going on asks for it again
let covered = false;
effect(() => {
  const o = !!ui.overlay.value;
  if (covered && !o && ui.screen.peek() === 'game') untracked(fill);
  covered = o;
});
/** Have the mouse for a moment and hand it back: after that the game may take it without another click. */
function borrow() {
  const c = place?.canvas;
  if (!c || ui.device.value !== 'kbm' || !c.requestPointerLock || document.pointerLockElement) return;
  const back = () => {
    document.removeEventListener('pointerlockchange', back);
    if (document.pointerLockElement && ui.starting.value) document.exitPointerLock();
  };
  document.addEventListener('pointerlockchange', back);
  try {
    (c.requestPointerLock() as Promise<void> | undefined)?.catch?.(() => document.removeEventListener('pointerlockchange', back));
  } catch {
    document.removeEventListener('pointerlockchange', back);
  }
}
