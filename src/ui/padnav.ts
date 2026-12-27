import { app } from './control';
import { ui } from './state';

/** Everything in a menu that can be pressed. */
const PICK = 'button:not(:disabled), a[href], input:not(:disabled), summary, [role="button"][tabindex]';
const FIRST = 0.36,
  NEXT = 0.12;

/** Menus without a mouse: the stick or D-pad moves the focus, A presses, B goes back, LB and RB change page. */
export class PadNav {
  private was = 0;
  private wait = 0;
  private held = '';
  update(dt: number) {
    const g = app.game,
      i = g?.input,
      over = ui.overlay.value,
      open = ui.screen.value === 'lobby' || (ui.screen.value === 'game' && !!over && over !== 'shrine');
    if (!i) return;
    const bits = i.padBits,
      fresh = bits & ~this.was;
    this.was = bits;
    if (ui.screen.value === 'lobby') ui.device.value = i.device;
    document.documentElement.classList.toggle('gamepad', i.device === 'pad');
    if (!open || i.device !== 'pad' || ui.fade.value > 0.5) return;
    const root = this.root();
    const { x, y } = i.nav,
      dir = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'up' : y < 0 ? 'down' : '';
    let el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body || !root.contains(el) || !shown(el)) {
      el =
        root.querySelector<HTMLElement>('[data-first]') ??
        this.list(root).find((x) => x.classList.contains('sun')) ??
        this.list(root)[0] ??
        null;
      el?.focus({ preventScroll: true });
      // a first push only shows where the focus is
      this.held = dir;
      this.wait = FIRST;
    }
    this.wait -= dt;
    if (dir !== this.held) {
      this.held = dir;
      this.wait = FIRST;
      if (dir) this.move(root, el, dir);
    } else if (dir && this.wait <= 0) {
      this.wait = NEXT;
      this.move(root, el, dir);
    }
    const box = root.querySelector('.scroll') ?? (root.matches('.scroll') ? root : null);
    if (box && i.padLook.y) box.scrollTop += i.padLook.y * 900 * dt;
    // shapes on the map have no click() of their own
    if (fresh & 1) el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    if (fresh & 2) this.back(root);
    if (fresh & (16 | 32) && ui.screen.value === 'lobby') {
      const l = [...document.querySelectorAll<HTMLElement>('.lobby nav button')],
        n = l.findIndex((b) => b.classList.contains('on')) + (fresh & 32 ? 1 : l.length - 1);
      l[n % l.length]?.click();
      l[n % l.length]?.focus();
    }
  }
  /** The page on top: a dialog, a card, or the lobby. */
  private root(): HTMLElement {
    const l = document.querySelectorAll<HTMLElement>('#ui :is([role="dialog"], .talk, .fall, .results, .overlay-page)');
    return l[l.length - 1] ?? document.getElementById('ui')!;
  }
  private list(root: HTMLElement) {
    return [...root.querySelectorAll<HTMLElement>(PICK)].filter(shown);
  }
  private back(root: HTMLElement) {
    const b = root.querySelector<HTMLElement>('[data-back]');
    if (b) b.click();
    else if (ui.screen.value === 'game' && ui.overlay.value === 'dialogue') ui.dialogue.value?.next();
  }
  private move(root: HTMLElement, el: HTMLElement | null, dir: string) {
    if (el instanceof HTMLInputElement && el.type === 'range' && (dir === 'left' || dir === 'right')) {
      const step = Number(el.step) || 1,
        n = Math.max(1, Math.round((Number(el.max) - Number(el.min)) / step / 20));
      if (dir === 'left') el.stepDown(n);
      else el.stepUp(n);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const a = el?.getBoundingClientRect(),
      flat = dir === 'left' || dir === 'right',
      sign = dir === 'right' || dir === 'down' ? 1 : -1;
    let best: HTMLElement | null = null,
      top = Infinity;
    if (a)
      for (const o of this.list(root)) {
        if (o === el) continue;
        const b = o.getBoundingClientRect();
        // how far ahead it is, and how far off the line
        const go = flat ? (b.left + b.width / 2 - a.left - a.width / 2) * sign : (b.top + b.height / 2 - a.top - a.height / 2) * sign,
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
      app.game?.audio.play('ui_tick', null, 0.35);
    } else if (!flat) (root.querySelector('.scroll') ?? root).scrollBy({ top: sign * 140, behavior: 'smooth' });
  }
}
const gap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, b0 - a1, a0 - b1);
const shown = (e: HTMLElement | SVGElement) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
