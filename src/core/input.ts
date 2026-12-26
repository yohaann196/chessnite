/** Keyboard, mouse, gamepad and touch, merged into one set of actions. */
export type Action =
  | 'fire'
  | 'aim'
  | 'jump'
  | 'sprint'
  | 'crouch'
  | 'reload'
  | 'q'
  | 'f'
  | 'x'
  | 'interact'
  | 'build'
  | 'pickaxe'
  | 'emote'
  | 'i1'
  | 'i2'
  | 'i3'
  | 'i4'
  | 'map'
  | 'quests'
  | 'pause'
  | 'left'
  | 'right'
  | 'fwd'
  | 'back'
  | 'next'
  | 'prev'
  | 'rotate'
  | 'help';
const KEYS: Record<string, Action> = {
  KeyW: 'fwd',
  KeyS: 'back',
  KeyA: 'left',
  KeyD: 'right',
  ArrowUp: 'fwd',
  ArrowDown: 'back',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Space: 'jump',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  KeyC: 'crouch',
  KeyR: 'reload',
  KeyQ: 'q',
  KeyF: 'f',
  KeyX: 'x',
  KeyE: 'interact',
  KeyB: 'build',
  KeyG: 'pickaxe',
  KeyT: 'emote',
  Digit1: 'i1',
  Digit2: 'i2',
  Digit3: 'i3',
  Digit4: 'i4',
  KeyM: 'map',
  Tab: 'quests',
  KeyJ: 'quests',
  Escape: 'pause',
  KeyP: 'pause',
  KeyH: 'help',
  KeyZ: 'rotate',
};
const PAD: [number, Action][] = [
  [0, 'jump'],
  [1, 'crouch'],
  [2, 'reload'],
  [3, 'interact'],
  [4, 'q'],
  [5, 'f'],
  [6, 'aim'],
  [7, 'fire'],
  [8, 'map'],
  [9, 'pause'],
  [10, 'sprint'],
  [11, 'x'],
  [12, 'i1'],
  [13, 'i2'],
  [14, 'build'],
  [15, 'pickaxe'],
];
/** Buttons that do a second thing when held. */
const PAD_HOLD: Record<number, Action> = { 8: 'quests', 12: 'i3', 13: 'i4', 15: 'emote' };
const HOLD = 0.32;
export type Device = 'kbm' | 'pad' | 'touch';

/** Inside a page that forbids gamepads, asking for them throws. */
let forbidden = false;
function gamepads(): (Gamepad | null)[] {
  if (forbidden) return [];
  try {
    return navigator.getGamepads?.() ?? [];
  } catch {
    forbidden = true;
    return [];
  }
}

export class Input {
  /** movement in camera space: x right, y forward */
  mx = 0;
  my = 0;
  lookX = 0;
  lookY = 0;
  wheel = 0;
  device: Device = 'kbm';
  locked = false;
  /** true when the browser refused to capture the mouse */ loose = false;
  enabled = false;
  sensitivity = 1;
  invertY = false;
  padLook = { x: 0, y: 0 };
  /** gamepad buttons that are down, one bit each */ padBits = 0;
  /** direction for menus and boards, from the D-pad, stick or arrow keys: -1, 0 or 1, up is positive */
  nav = { x: 0, y: 0 };
  private padT: number[] = [];
  stick = { x: 0, y: 0, on: false };
  private keys = new Set<Action>();
  private virtual = new Set<Action>();
  private pad = new Set<Action>();
  private now = new Set<Action>();
  private was = new Set<Action>();
  private tapped = new Set<Action>();
  private dx = 0;
  private dy = 0;
  private hover: { x: number; y: number } | null = null;
  /** The game wants the mouse. Browsers answer late, and by then the game may have changed its mind. */
  private want = false;
  /** the mouse was let go by the game itself */ private freed = false;
  private refused = 0;
  /** The player pressed Escape or switched away, and the mouse is gone. */
  onLost: (() => void) | null = null;
  onDevice: ((d: Device) => void) | null = null;
  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => {
      const a = KEYS[e.code];
      if (!a) return;
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(t?.tagName ?? '')) return;
      if (this.enabled || a === 'quests') e.preventDefault();
      if (!e.repeat) {
        this.keys.add(a);
        this.tapped.add(a);
      }
      this.use('kbm');
    });
    addEventListener('keyup', (e) => {
      const a = KEYS[e.code];
      if (a) this.keys.delete(a);
    });
    addEventListener('blur', () => {
      this.keys.clear();
      this.virtual.clear();
      this.stick.on = false;
    });
    el.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (this.device === 'touch') return;
      if (!this.locked) {
        // one refusal is not final: for a moment after Escape browsers always say no
        if (this.refused < 4) this.capture();
        if (!this.loose) return;
      }
      const a: Action | null = e.button === 0 ? 'fire' : e.button === 2 ? 'aim' : e.button === 1 ? 'pickaxe' : null;
      if (a) {
        this.keys.add(a);
        this.tapped.add(a);
        e.preventDefault();
      }
    });
    addEventListener('mouseup', (e) => {
      this.keys.delete(e.button === 0 ? 'fire' : e.button === 2 ? 'aim' : 'pickaxe');
    });
    addEventListener('mousemove', (e) => {
      if (!this.enabled || !(this.locked || this.loose)) return;
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
      this.hover = { x: e.clientX / innerWidth, y: e.clientY / innerHeight };
      this.use('kbm');
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener(
      'wheel',
      (e) => {
        if (this.enabled) this.wheel += Math.sign(e.deltaY);
      },
      { passive: true },
    );
    document.addEventListener('pointerlockchange', () => {
      const had = this.locked,
        freed = this.freed;
      this.locked = document.pointerLockElement === el;
      if (this.locked) {
        this.loose = false;
        this.refused = 0;
        if (!this.want) this.release();
        return;
      }
      this.freed = false;
      if (freed) {
        if (this.want) this.capture();
      } else if (had) {
        this.keys.clear();
        this.onLost?.();
      }
    });
    // the camera can still be turned by moving the pointer to the edges
    document.addEventListener('pointerlockerror', () => {
      this.loose = true;
      this.refused++;
    });
    this.touch();
  }
  private use(d: Device) {
    if (this.device !== d) {
      this.device = d;
      this.onDevice?.(d);
    }
  }
  capture() {
    if (this.device === 'touch') return;
    this.want = true;
    if (this.locked) return;
    try {
      const p = (this.el.requestPointerLock as (o?: unknown) => Promise<void> | void).call(this.el, { unadjustedMovement: false });
      p?.catch(() => {}); // the error event says the same
    } catch {
      this.loose = true;
    }
  }
  release() {
    this.want = false;
    if (document.pointerLockElement) {
      this.freed = true;
      document.exitPointerLock();
    }
    this.keys.clear();
    this.virtual.clear();
  }
  /** Right half of the screen turns the camera; the on-screen buttons and stick are UI components. */
  private touch() {
    const ids = new Map<number, { x: number; y: number }>();
    this.el.addEventListener(
      'touchstart',
      (e) => {
        this.use('touch');
        for (const t of Array.from(e.changedTouches))
          if (t.clientX > innerWidth * 0.36) ids.set(t.identifier, { x: t.clientX, y: t.clientY });
        if (this.enabled) e.preventDefault();
      },
      { passive: false },
    );
    this.el.addEventListener(
      'touchmove',
      (e) => {
        for (const t of Array.from(e.changedTouches)) {
          const o = ids.get(t.identifier);
          if (!o) continue;
          this.dx += (t.clientX - o.x) * 2.1;
          this.dy += (t.clientY - o.y) * 1.9;
          o.x = t.clientX;
          o.y = t.clientY;
        }
        if (this.enabled) e.preventDefault();
      },
      { passive: false },
    );
    const up = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) ids.delete(t.identifier);
    };
    this.el.addEventListener('touchend', up);
    this.el.addEventListener('touchcancel', up);
    if (matchMedia?.('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) this.device = 'touch';
  }
  /** For on-screen buttons and tests. */
  press(a: Action, on: boolean) {
    if (on) {
      this.virtual.add(a);
      this.tapped.add(a);
    } else this.virtual.delete(a);
  }
  look(x: number, y: number) {
    this.dx += x;
    this.dy += y;
  }
  update(dt: number) {
    this.pad.clear();
    this.padLook.x = this.padLook.y = 0;
    this.padBits = 0;
    let px = 0,
      py = 0;
    for (const g of gamepads()) {
      if (!g || !g.connected) continue;
      const dz = (v: number) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);
      px = dz(g.axes[0] ?? 0);
      py = -dz(g.axes[1] ?? 0);
      const lx = dz(g.axes[2] ?? 0),
        ly = dz(g.axes[3] ?? 0);
      this.padLook.x = lx * Math.abs(lx);
      this.padLook.y = ly * Math.abs(ly);
      for (const [i, a] of PAD) {
        const on = !!g.buttons[i]?.pressed,
          more = PAD_HOLD[i],
          t = this.padT[i] ?? 0;
        if (on) this.padBits |= 1 << i;
        if (!more) {
          if (on) this.pad.add(a);
        } else if (on) {
          // a short press does one thing when let go, a long one another as soon as it is long enough
          this.padT[i] = t + dt;
          if (t < HOLD && t + dt >= HOLD) this.tapped.add(more);
        } else {
          if (t > 0 && t < HOLD) this.tapped.add(a);
          this.padT[i] = 0;
        }
      }
      if (this.padBits || px || py || lx || ly) this.use('pad');
      break;
    }
    this.was = this.now;
    this.now = new Set([...this.keys, ...this.virtual, ...this.pad, ...this.tapped]);
    this.tapped.clear();
    const s = 0.0023 * this.sensitivity,
      iy = this.invertY ? -1 : 1;
    this.lookX = this.dx * s + this.padLook.x * 3.1 * dt * this.sensitivity;
    this.lookY = (this.dy * s + this.padLook.y * 2.1 * dt * this.sensitivity) * iy;
    this.dx = this.dy = 0;
    if (this.loose && !this.locked && this.hover && this.enabled) {
      const e = 0.09,
        h = this.hover;
      const t = (v: number) => (v < e ? -(e - v) / e : v > 1 - e ? (v - 1 + e) / e : 0);
      this.lookX += t(h.x) * 2.6 * dt;
      this.lookY += t(h.y) * 1.4 * dt;
    }
    const n = this.now;
    let x = (n.has('right') ? 1 : 0) - (n.has('left') ? 1 : 0) + px,
      y = (n.has('fwd') ? 1 : 0) - (n.has('back') ? 1 : 0) + py;
    if (this.stick.on) {
      x = this.stick.x;
      y = this.stick.y;
    }
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    this.mx = x;
    this.my = y;
    const d = (i: number) => (this.padBits >> i) & 1;
    this.nav.x = d(15) - d(14) || (Math.abs(x) > 0.5 ? Math.sign(x) : 0);
    this.nav.y = d(12) - d(13) || (Math.abs(y) > 0.5 ? Math.sign(y) : 0);
  }
  down(a: Action) {
    return this.enabled && this.now.has(a);
  }
  pressed(a: Action) {
    return this.now.has(a) && !this.was.has(a);
  }
  released(a: Action) {
    return !this.now.has(a) && this.was.has(a);
  }
  takeWheel() {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }
}
/** Label shown on prompts for an action. */
export const KEY_LABEL: Record<Device, Record<Action, string>> = {
  kbm: {
    fire: 'LMB',
    aim: 'RMB',
    jump: 'Space',
    sprint: 'Shift',
    crouch: 'C',
    reload: 'R',
    q: 'Q',
    f: 'F',
    x: 'X',
    interact: 'E',
    build: 'B',
    pickaxe: 'G',
    emote: 'T',
    i1: '1',
    i2: '2',
    i3: '3',
    i4: '4',
    map: 'M',
    quests: 'Tab',
    pause: 'Esc',
    rotate: 'Z',
    help: 'H',
    left: 'A',
    right: 'D',
    fwd: 'W',
    back: 'S',
    next: 'Wheel',
    prev: 'Wheel',
  },
  pad: {
    fire: 'RT',
    aim: 'LT',
    jump: 'A',
    sprint: 'L3',
    crouch: 'B',
    reload: 'X',
    q: 'LB',
    f: 'RB',
    x: 'R3',
    interact: 'Y',
    build: '◀',
    pickaxe: '▶',
    i1: '▲',
    i2: '▼',
    map: 'View',
    pause: 'Menu',
    emote: 'Hold ▶',
    i3: 'Hold ▲',
    i4: 'Hold ▼',
    quests: 'Hold View',
    rotate: 'X',
    help: '',
    left: '',
    right: '',
    fwd: '',
    back: '',
    next: '',
    prev: '',
  },
  touch: Object.fromEntries(
    (
      [
        'fire',
        'aim',
        'jump',
        'sprint',
        'crouch',
        'reload',
        'q',
        'f',
        'x',
        'interact',
        'build',
        'pickaxe',
        'emote',
        'i1',
        'i2',
        'i3',
        'i4',
        'map',
        'quests',
        'pause',
        'left',
        'right',
        'fwd',
        'back',
        'next',
        'prev',
        'rotate',
        'help',
      ] as const
    ).map((k) => [k, '']),
  ) as Record<Action, string>,
};
