import { gamepads } from '../core/input';
import { app, click } from './control';
import { ui } from './state';

/** Everything in a menu that can be pressed. */
const PICK = 'button:not(:disabled), a[href], input:not(:disabled), [role="button"][tabindex]',
  FIRST = 0.36,
  NEXT = 0.12;
type Way = '' | 'left' | 'right' | 'up' | 'down';

/**
 * Menus without a mouse. The stick, the cross or the arrow keys move the focus, A or Enter presses, B or Escape goes
 * back, and the shoulder buttons change the page.
 */
class Focus {
  private was = 0;
  private wait = 0;
  private held: Way = '';
  /** In the menus nothing else is running that could ask the gamepad. */
  start() {
    let last = 0;
    const loop = (t: number) => {
      requestAnimationFrame(loop);
      if (ui.screen.value === 'lobby') this.update(Math.min(0.1, (t - last) / 1000));
      last = t;
    };
    requestAnimationFrame(loop);
    addEventListener('keydown', (e) => {
      if (!this.open || ui.fade.value > 0.5) return;
      const el = e.target as HTMLElement,
        range = el instanceof HTMLInputElement && el.type === 'range',
        way = ({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' } as Record<string, Way>)[e.key];
      if (way && !(range && (way === 'left' || way === 'right'))) {
        e.preventDefault();
        this.seek(way);
      } else if (e.key === 'Escape' && ui.screen.value === 'lobby') this.back(this.root());
    });
    // a menu answers when one passes over it
    let over: Element | null = null;
    document.getElementById('ui')!.addEventListener('pointerover', (e) => {
      const b = (e.target as Element).closest?.('button:not(:disabled)') ?? null;
      if (b && b !== over && e.pointerType === 'mouse' && (ui.screen.value === 'lobby' || ui.overlay.value)) click('ui_move', 0.14);
      over = b;
    });
  }
  private get open() {
    const o = ui.overlay.value;
    return ui.screen.value === 'lobby' || (!!o && o !== 'tuner');
  }
  update(dt: number) {
    const g = gamepads().find((p) => p?.connected);
    if (!g) return;
    let bits = 0;
    g.buttons.forEach((b, i) => {
      if (b.pressed) bits |= 1 << i;
    });
    const fresh = bits & ~this.was,
      ax = (i: number) => (Math.abs(g.axes[i] ?? 0) > 0.5 ? Math.sign(g.axes[i]) : 0);
    this.was = bits;
    if (ui.screen.value === 'lobby' && (bits || ax(0) || ax(1))) ui.device.value = 'pad';
    const pad = (app.game && ui.screen.value === 'game' ? app.game.input.device : ui.device.value) === 'pad';
    document.documentElement.classList.toggle('gamepad', pad);
    if (!this.open || !pad || ui.fade.value > 0.5) return;
    const x = ((bits >> 15) & 1) - ((bits >> 14) & 1) || ax(0),
      y = ((bits >> 13) & 1) - ((bits >> 12) & 1) || ax(1),
      way: Way = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : y < 0 ? 'up' : '';
    this.wait -= dt;
    if (way !== this.held) {
      this.held = way;
      this.wait = FIRST;
      if (way) this.seek(way);
    } else if (way && this.wait <= 0) {
      this.wait = NEXT;
      this.seek(way);
    }
    const root = this.root(),
      box = root.matches('.scroll') ? root : root.querySelector('.scroll'),
      ly = g.axes[3] ?? 0;
    if (box && Math.abs(ly) > 0.2) box.scrollTop += ly * 900 * dt;
    const el = this.current(root);
    if (!el && fresh & 1) this.enter(root);
    else if (fresh & 1) el!.click();
    if (fresh & 2) this.back(root);
    if (fresh & 48 && ui.screen.value === 'lobby') {
      const l = [...document.querySelectorAll<HTMLElement>('.top nav button')],
        n = l.findIndex((b) => b.classList.contains('on')) + (fresh & 32 ? 1 : l.length - 1);
      l[n % l.length]?.click();
      l[n % l.length]?.focus();
    }
  }
  /** The page on top. */
  private root(): HTMLElement {
    const l = document.querySelectorAll<HTMLElement>('#ui [role="dialog"]');
    return l[l.length - 1] ?? document.getElementById('ui')!;
  }
  private current(root: HTMLElement) {
    const e = document.activeElement as HTMLElement | null;
    return e && e !== document.body && root.contains(e) && seen(e) ? e : null;
  }
  private list(root: HTMLElement) {
    return [...root.querySelectorAll<HTMLElement>(PICK)].filter(seen);
  }
  private enter(root: HTMLElement) {
    const e = root.querySelector<HTMLElement>('[data-first]:not(:disabled)') ?? this.list(root)[0];
    e?.focus({ preventScroll: true });
  }
  /** Into the menu with the first push, and from there to whatever lies that way. */
  private seek(way: Way) {
    const root = this.root(),
      el = this.current(root);
    if (el) this.move(root, el, way);
    else this.enter(root);
  }
  private back(root: HTMLElement) {
    const b = root.querySelector<HTMLElement>('[data-back]');
    if (b) b.click();
    else if (ui.overlay.value === 'talk') ui.talk.value?.next();
  }
  private move(root: HTMLElement, el: HTMLElement, way: Way) {
    const flat = way === 'left' || way === 'right',
      sign = way === 'right' || way === 'down' ? 1 : -1;
    if (flat && el instanceof HTMLInputElement && el.type === 'range') {
      const n = Math.max(1, Math.round((Number(el.max) - Number(el.min)) / (Number(el.step) || 1) / 20));
      if (sign < 0) el.stepDown(n);
      else el.stepUp(n);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const a = el.getBoundingClientRect();
    let best: HTMLElement | null = null,
      top = Infinity;
    for (const o of this.list(root)) {
      if (o === el) continue;
      const b = o.getBoundingClientRect(),
        // how far ahead it is, and how far off the line
        go = flat ? (b.left + b.width / 2 - a.left - a.width / 2) * sign : (b.top + b.height / 2 - a.top - a.height / 2) * sign,
        off = flat ? gap(a.top, a.bottom, b.top, b.bottom) : gap(a.left, a.right, b.left, b.right);
      if (go < 6) continue;
      const v = go + off * 3;
      if (v < top) {
        top = v;
        best = o;
      }
    }
    if (best) {
      best.focus({ preventScroll: true });
      best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      click('ui_move', 0.3);
    } else if (!flat) (root.querySelector('.scroll') ?? root).scrollBy({ top: sign * 140, behavior: 'smooth' });
  }
}
export const focus = new Focus();
const gap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, b0 - a1, a0 - b1);
const seen = (e: Element) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
