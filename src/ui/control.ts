import { signal } from '@preact/signals';
import { Game, type Mode } from '../core/game';
import { SaveFile, type Settings } from '../core/save';
import { SKIN, SKINS, skinsFor } from '../data/skins';
import type { PieceId } from '../data/types';
import { Adventure } from '../modes/adventure';
import { Lobby } from '../modes/lobby';
import { Royale } from '../modes/royale';
import { PadNav } from './padnav';
import { toast, ui, type Tab } from './state';

/** What the menus can do to the game. */
export const save = new SaveFile();
export const app: { game: Game | null } = { game: null };
/** The piece and skin shown on the pedestal; not necessarily owned. */
export const shown = signal<{ piece: PieceId; skin: string }>({ piece: save.data.piece, skin: save.data.skins[save.data.piece] });
export const demo = signal(false);
/** Shop window: a different legendary each day, skipping what you own. */
const featured = () => {
  const all = SKINS.filter((s) => s.price > 0),
    left = all.filter((s) => !save.owns(s.id)),
    top = left.filter((s) => s.rarity === 'legendary'),
    l = top.length ? top : left.length ? left : all;
  return l[Math.floor(Date.now() / 864e5) % l.length];
};
export const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** For the tests and for tinkering from the console. */
Object.assign(globalThis, { chessnite: { app, ui, save } });

export async function boot(canvas: HTMLCanvasElement, parent: HTMLElement) {
  if (calm && !localStorageHas()) save.data.settings.shake = 0.25;
  try {
    const g = await Game.load(canvas, parent, save, (k, t) => {
      ui.progress.value = Math.min(1, k) * 0.7;
      ui.step.value = t;
    });
    const { Sound } = await import('../audio/sound');
    g.audio = new Sound();
    g.applySettings();
    app.game = g;
    g.menu = new PadNav();
    hooks(g);
    g.start(new Lobby(g));
    ui.step.value = 'Painting the squares';
    await g.ready((k) => (ui.progress.value = 0.7 + 0.3 * k));
    g.run();
    ui.fps.value = 0;
    ui.screen.value = 'lobby';
  } catch (e) {
    fail(e);
  }
}
function fail(e: unknown) {
  console.error(e);
  const m = String((e as Error)?.message ?? e);
  ui.error.value = /webgl/i.test(m)
    ? 'This browser could not start WebGL 2. Turn on hardware acceleration in its settings, or try Chrome, Edge, Firefox or Safari on another device.'
    : /fetch|network|load/i.test(m)
      ? 'Some of the game’s files did not arrive. Check the connection and reload.'
      : `Something went wrong while loading: ${m}`;
  ui.screen.value = 'loading';
  ui.loadingMode.value = null;
  ui.fade.value = 0;
}
/** Change what is on stage behind the curtain, and open it when the first picture is there. */
async function stage(g: Game, make: () => Mode) {
  try {
    g.start(make());
    await g.ready();
    ui.fade.value = 0;
    ui.loadingMode.value = null;
  } catch (e) {
    fail(e);
  }
}
function localStorageHas() {
  try {
    return !!localStorage.getItem('chessnite.save.v1');
  } catch {
    return false;
  }
}
function hooks(g: Game) {
  g.input.onLost = () => {
    if (ui.screen.value === 'game' && !ui.overlay.value && g.input.enabled && g.input.device === 'kbm') g.pause();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && ui.screen.value === 'game' && !ui.overlay.value) g.pause();
    if (document.hidden) save.write();
    g.audio.volume(document.hidden ? 0 : save.data.settings.music, document.hidden ? 0 : save.data.settings.sfx);
  });
  addEventListener('pagehide', () => {
    if (g.mode instanceof Adventure) g.mode.store();
    save.write();
  });
  const wake = () => g.audio.unlock();
  addEventListener('pointerdown', wake);
  addEventListener('keydown', wake);
  g.canvas.addEventListener('pointerdown', (e) => {
    if (ui.overlay.value === 'shrine' && g.mode instanceof Adventure) g.mode.shrineClick(e.clientX / innerWidth, e.clientY / innerHeight);
  });
  let spin = 0;
  g.canvas.addEventListener('pointermove', (e) => {
    if (g.mode instanceof Lobby && e.buttons & 1) {
      spin = e.movementX;
      g.mode.spin += spin * 0.011;
    }
    if (ui.overlay.value === 'shrine' && g.mode instanceof Adventure)
      g.canvas.style.cursor = g.mode.shrineHover(e.clientX / innerWidth, e.clientY / innerHeight) ? 'pointer' : '';
    else if (g.canvas.style.cursor) g.canvas.style.cursor = '';
  });
}
export const click = (id = 'ui_click', v = 0.5) => app.game?.audio.play(id, null, v);
export const lobby = () => (app.game?.mode instanceof Lobby ? app.game.mode : null);
export const adventure = () => (app.game?.mode instanceof Adventure ? app.game.mode : null);
export const royale = () => (app.game?.mode instanceof Royale ? app.game.mode : null);

export function tab(t: Tab) {
  if (ui.tab.value === t) return;
  ui.tab.value = t;
  demo.value = false;
  lobby()?.setDemo(false);
  click('ui_tab');
  if (t === 'shop') {
    const s = save.owns(shown.value.skin) ? featured() : SKIN[shown.value.skin];
    show(s.piece, s.id);
  } else if (t !== 'locker') show(save.data.piece, save.data.skins[save.data.piece]);
}
/** Put a piece and skin on the pedestal. */
export function show(piece: PieceId, skin: string) {
  shown.value = { piece, skin };
  lobby()?.show(piece, skin);
}
export function choosePiece(p: PieceId) {
  save.data.piece = p;
  save.touch();
  ui.save.value++;
  show(p, save.data.skins[p]);
}
export function equip(skin: string) {
  const s = SKIN[skin];
  if (!save.owns(skin)) return;
  save.data.skins[s.piece] = skin;
  save.data.piece = s.piece;
  save.touch();
  ui.save.value++;
  click('equip', 0.7);
}
export function buy(skin: string) {
  const s = SKIN[skin];
  if (save.owns(skin)) return;
  if (save.data.coins < s.price) {
    toast(`${(s.price - save.data.coins).toLocaleString()} more coins needed`, '#ffb84a', 'Play either mode to earn them');
    click('denied');
    return;
  }
  save.data.coins -= s.price;
  save.unlock(skin);
  click('unlock', 0.8);
  toast(`${s.name} is yours`, '#8dff9a', 'Equipped');
  equip(skin);
}
export function toggleDemo(on = !demo.value) {
  demo.value = on;
  lobby()?.setDemo(on);
  // the shop has no page for the outfit everybody starts with
  if (!on && ui.tab.value === 'shop' && !SKIN[shown.value.skin].price) {
    const s = skinsFor(shown.value.piece).find((x) => x.price > 0)!;
    show(s.piece, s.id);
  }
  click('ui_tab');
}
export function setEmote(id: string) {
  save.data.emote = id;
  save.touch();
  ui.save.value++;
  lobby()?.emote(id);
  click();
}
export function setting<K extends keyof Settings>(k: K, v: Settings[K]) {
  save.data.settings[k] = v;
  save.touch();
  ui.save.value++;
  app.game?.applySettings();
}

/** Start playing. Must run inside a click so the browser lets us take the mouse. */
export function play(mode: 'adventure' | 'royale') {
  const g = app.game;
  if (!g || ui.loadingMode.value) return;
  click('start', 0.8);
  g.audio.unlock();
  ui.loadingMode.value = mode;
  ui.fade.value = 1;
  g.input.capture();
  setTimeout(() => {
    demo.value = false;
    void stage(g, () => (mode === 'adventure' ? new Adventure(g) : new Royale(g)));
  }, 380);
}
export function leave(to: Tab = 'play') {
  const g = app.game;
  if (!g) return;
  click('ui_close');
  ui.fade.value = 1;
  setTimeout(() => {
    ui.tab.value = to;
    shown.value = { piece: save.data.piece, skin: save.data.skins[save.data.piece] };
    void stage(g, () => new Lobby(g));
    save.write();
  }, 350);
}
export function resetAdventure() {
  save.data.adv = null;
  save.write();
  ui.save.value++;
  toast('Adventure reset', '#ffffff', 'Your skins and coins are untouched');
}
