import { useEffect, useRef } from 'preact/hooks';
import type { Marker, MarkIcon } from '../core/game';
import { path } from './icons';
import { FACE, Sheet, type View } from './sheet';
import { TONE } from './state';

/** Whose colour a sign has when nobody says. */
const TINT: Record<MarkIcon, keyof typeof TONE> = {
  task: 'task',
  camp: 'foe',
  leader: 'foe',
  relay: 'foe',
  store: 'own',
  place: 'plain',
  friend: 'own',
  foe: 'foe',
  talk: 'task',
  drop: 'neutral',
  exfil: 'own',
  pin: 'task',
  bed: 'own',
};
export const toneOf = (m: Marker) => m.tone ?? TINT[m.icon];
export const tint = (m: Marker) => TONE[toneOf(m)];
/** Something drawn on the map. */
export interface Mark {
  id?: string;
  x: number;
  z: number;
  icon: string;
  label?: string;
  tone: keyof typeof TONE;
  /** a number instead of a sign */ n?: number;
  dim?: boolean;
  /** which way it looks, radians */ yaw?: number;
  size?: number;
}
export interface Drawing {
  marks?: Mark[];
  /** a way in: from the edge of the picture to a point */ routes?: { from: [number, number]; to: [number, number]; tone: keyof typeof TONE }[];
  rings?: { x: number; z: number; r: number; tone: keyof typeof TONE; fill?: boolean; dash?: boolean }[];
  /** everything outside this circle is under fire */ safe?: { x: number; z: number; r: number } | null;
}
let sheet: Promise<Sheet> | null = null;
/** The map, once the typeface for its names is there as well. */
export const getSheet = () => (sheet ??= Promise.all([Sheet.load(), document.fonts.load(`600 14px ${FACE}`).catch(() => {})]).then(([s]) => s));

interface Print {
  c: HTMLCanvasElement;
  v: View;
  /** pixels of the bitmap for one of the page */ q: number;
}
const print = (s: Sheet, w: number, h: number, v: View, q: number, o: Parameters<Sheet['draw']>[4]): Print => {
  const c = document.createElement('canvas');
  c.width = Math.round(w * q);
  c.height = Math.round(h * q);
  s.draw(c.getContext('2d')!, w, h, v, { ...o, dpr: q });
  return { c, v, q };
};
/** The whole sheet, small. Everybody shares it. */
let whole: Print | null = null;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Draws the map into a canvas, moves about on it, and puts signs on top. */
export class Chart {
  private s: Sheet | null = null;
  private near: Print | null = null;
  private view: View = { x: 0, z: 0, k: 1 };
  private from: View = { x: 0, z: 0, k: 1 };
  private to: View = { x: 0, z: 0, k: 1 };
  private t = 1;
  private dur = 1;
  private raf = 0;
  private last = 0;
  private late: ReturnType<typeof setTimeout> | 0 = 0;
  private w = 1;
  private h = 1;
  private dpr = 1;
  /** the first view is simply there */ private fresh = true;
  drawing: Drawing = {};
  /** seconds, for things that blink */ clock = 0;
  onView: ((v: View) => void) | null = null;
  dead = false;
  constructor(
    readonly el: HTMLCanvasElement,
    private fine: 1 | 2 = 2,
  ) {
    void getSheet().then((s) => {
      if (this.dead) return;
      this.s = s;
      whole ??= print(s, 1660, 1010, { x: 0, z: 0, k: 1660 / 1560 }, 1.25, { fine: 1, names: false, grid: true });
      this.redo();
    });
    this.size();
  }
  size() {
    const r = this.el.getBoundingClientRect();
    if (r.width < 2) return;
    this.w = r.width;
    this.h = r.height;
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.el.width = Math.round(this.w * this.dpr);
    this.el.height = Math.round(this.h * this.dpr);
    this.near = null;
    this.redo();
  }
  /** Look somewhere else. */
  go(v: View, ms = 900) {
    const { to } = this;
    if (!this.fresh && Math.hypot(v.x - to.x, v.z - to.z) < 0.5 && Math.abs(v.k / to.k - 1) < 0.003) return;
    this.from = { ...this.view };
    this.to = { ...v };
    this.dur = this.fresh || matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : ms;
    this.fresh = false;
    this.t = 0;
    this.last = 0;
    if (this.dur <= 1) {
      this.view = { ...v };
      this.t = 1;
    }
    this.redo();
  }
  /** By hand: shift by pixels, and scale around a point on the page. */
  drag(dx: number, dy: number, f = 1, cx = this.w / 2, cy = this.h / 2) {
    const v = this.view,
      k = Math.max(this.least, Math.min(6, v.k * f)),
      wx = v.x + (cx - this.w / 2) / v.k,
      wz = v.z + (cy - this.h / 2) / v.k;
    v.x = Math.max(-520, Math.min(520, wx - (cx - this.w / 2) / k - dx / k));
    v.z = Math.max(-420, Math.min(420, wz - (cy - this.h / 2) / k - dy / k));
    v.k = k;
    this.to = { ...v };
    this.t = 1;
    this.redo(140);
  }
  /** So far out that the glen just fills the picture. */
  get least() {
    return Math.max(this.w / 1560, this.h / 948) * 0.98;
  }
  at(px: number, py: number): [number, number] {
    const { x, z, k } = this.view;
    return [x + (px - this.w / 2) / k, z + (py - this.h / 2) / k];
  }
  hit(px: number, py: number, r = 20): Mark | null {
    let best: Mark | null = null,
      d = r;
    for (const m of this.drawing.marks ?? []) {
      const [a, b] = this.on(m.x, m.z),
        q = Math.hypot(a - px, b - py);
      if (q < d) {
        d = q;
        best = m;
      }
    }
    return best;
  }
  private on(x: number, z: number): [number, number] {
    const v = this.view;
    return [this.w / 2 + (x - v.x) * v.k, this.h / 2 + (z - v.z) * v.k];
  }
  /** Draw again soon, and a sharp print of the place once it has come to rest. */
  redo(after = 0) {
    if (!this.raf && !this.dead) this.raf = requestAnimationFrame((t) => this.frame(t));
    if (this.late) clearTimeout(this.late);
    this.late = 0;
    if (after) this.late = setTimeout(() => this.press(), after);
    else if (this.t < 1) {
      // made while it is still far away, so that it is there when one arrives
      this.late = setTimeout(() => this.press(), Math.min(60, this.dur * 0.1));
    } else this.press();
  }
  private press() {
    this.late = 0;
    const { s, to } = this;
    if (!s || this.dead) return;
    const n = this.near;
    if (n && n.v.k === to.k && Math.abs(n.v.x - to.x) < 0.01 && Math.abs(n.v.z - to.z) < 0.01) return;
    this.near = print(s, this.w, this.h, { ...to }, this.dpr, { fine: to.k > 0.9 ? this.fine : 1 });
    if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t));
  }
  private frame(now: number) {
    this.raf = 0;
    if (this.dead) return;
    const dt = this.last ? Math.min(60, now - this.last) : 16;
    this.last = now;
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.dur);
      const e = ease(this.t),
        { from: a, to: b, view: v } = this,
        k = a.k * (b.k / a.k) ** e,
        // on a straight line over the ground, however the scale changes
        q = Math.abs(b.k - a.k) < 1e-4 ? e : (1 / k - 1 / a.k) / (1 / b.k - 1 / a.k);
      v.k = k;
      v.x = a.x + (b.x - a.x) * q;
      v.z = a.z + (b.z - a.z) * q;
      this.raf = requestAnimationFrame((t) => this.frame(t));
    } else this.last = 0;
    this.paint();
    this.onView?.(this.view);
  }
  private blit(g: CanvasRenderingContext2D, p: Print, alpha = 1) {
    const v = this.view,
      f = v.k / p.v.k,
      w = (p.c.width / p.q) * f,
      h = (p.c.height / p.q) * f;
    g.globalAlpha = alpha;
    g.drawImage(p.c, this.w / 2 + (p.v.x - v.x) * v.k - w / 2, this.h / 2 + (p.v.z - v.z) * v.k - h / 2, w, h);
    g.globalAlpha = 1;
  }
  private paint() {
    const g = this.el.getContext('2d')!,
      { w, h } = this;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = '#161814';
    g.fillRect(0, 0, w, h);
    g.imageSmoothingQuality = 'high';
    if (whole) this.blit(g, whole);
    const n = this.near;
    if (n) {
      const f = this.view.k / n.v.k;
      this.blit(g, n, Math.max(0, Math.min(1, 1 - Math.abs(Math.log2(f)) * 1.1)));
    }
    this.signs(g);
  }
  private signs(g: CanvasRenderingContext2D) {
    const { w, h, view: v } = this,
      { marks = [], routes = [], rings = [], safe } = this.drawing;
    if (safe) {
      const [a, b] = this.on(safe.x, safe.z);
      g.beginPath();
      g.rect(0, 0, w, h);
      g.arc(a, b, Math.max(1, safe.r * v.k), 0, Math.PI * 2, true);
      g.fillStyle = 'rgba(150,42,28,.2)';
      g.fill();
    }
    for (const r of rings) {
      const [a, b] = this.on(r.x, r.z);
      g.beginPath();
      g.arc(a, b, Math.max(4, r.r * v.k), 0, Math.PI * 2);
      if (r.fill) {
        g.fillStyle = `${TONE[r.tone]}22`;
        g.fill();
      }
      g.setLineDash(r.dash ? [7, 6] : []);
      g.lineWidth = 1.5;
      g.strokeStyle = TONE[r.tone];
      g.stroke();
      g.setLineDash([]);
    }
    for (const r of routes) {
      const [a, b] = this.on(...r.from),
        [c, d] = this.on(...r.to),
        l = Math.hypot(c - a, d - b) || 1,
        ux = (c - a) / l,
        uy = (d - b) / l,
        e = 17;
      g.strokeStyle = TONE[r.tone];
      g.lineWidth = 2;
      g.setLineDash([10, 7]);
      g.beginPath();
      g.moveTo(a, b);
      g.lineTo(c - ux * (e + 8), d - uy * (e + 8));
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = TONE[r.tone];
      g.beginPath();
      g.moveTo(c - ux * e, d - uy * e);
      g.lineTo(c - ux * (e + 13) - uy * 6, d - uy * (e + 13) + ux * 6);
      g.lineTo(c - ux * (e + 13) + uy * 6, d - uy * (e + 13) - ux * 6);
      g.fill();
    }
    g.textBaseline = 'middle';
    const names: [string, number, number, string, boolean][] = [];
    for (const m of marks) {
      const [a, b] = this.on(m.x, m.z);
      if (a < -40 || b < -40 || a > w + 40 || b > h + 40) continue;
      const s = m.size ?? 20;
      g.save();
      g.translate(a, b);
      g.globalAlpha = m.dim ? 0.5 : 1;
      if (m.n !== undefined) {
        g.fillStyle = TONE[m.tone];
        g.fillRect(-10, -10, 20, 20);
        g.fillStyle = '#12130f';
        g.font = `700 13px ${FACE}`;
        g.textAlign = 'center';
        g.fillText(String(m.n), 0, 1);
      } else {
        const p = path(m.icon);
        if (m.yaw !== undefined) g.rotate(Math.PI - m.yaw);
        if (p) {
          g.scale(s / 1000, s / 1000);
          g.translate(-500, -500);
          g.lineWidth = 150;
          g.lineJoin = 'round';
          g.strokeStyle = 'rgba(14,16,12,.85)';
          g.stroke(p);
          g.fillStyle = TONE[m.tone];
          g.fill(p, 'evenodd');
        }
      }
      g.restore();
      if (m.label) names.push([m.label, a + (m.n !== undefined ? 10 : s / 2) + 6, b, TONE[m.tone], !!m.dim]);
    }
    g.textAlign = 'left';
    g.font = `600 13px ${FACE}`;
    g.lineJoin = 'round';
    for (const [t, a, b, c, dim] of names) {
      g.globalAlpha = dim ? 0.6 : 1;
      g.lineWidth = 3.4;
      g.strokeStyle = 'rgba(14,16,12,.85)';
      g.strokeText(t, a, b + 0.5);
      g.fillStyle = c;
      g.fillText(t, a, b + 0.5);
    }
    g.globalAlpha = 1;
  }
  close() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this.late) clearTimeout(this.late);
  }
}

/** The part of the window that panels leave free, and the piece of ground that should fill it. */
export interface Look {
  x: number;
  z: number;
  /** metres across */ span: number;
  /** what panels cover, in rem */ left?: number;
  right?: number;
  bottom?: number;
}
const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
export function viewOf(l: Look, w: number, h: number): View {
  const r = rem(),
    wide = w > h * 1.05,
    a = wide ? (l.left ?? 0) * r : 0,
    b = wide ? (l.right ?? 0) * r : 0,
    c = wide ? 0 : (l.bottom ?? 0) * r,
    fw = Math.max(80, w - a - b),
    fh = Math.max(80, h - c),
    k = Math.max(Math.min(fw, fh) / l.span, Math.max(w / 1560, h / 948) * 0.98);
  return { x: l.x - (a - b) / 2 / k, z: l.z + c / 2 / k, k };
}
/** The map as the ground of a page. */
export function MapGround({
  look,
  drawing,
  from,
  ms,
  onPick,
}: {
  look: Look;
  drawing: Drawing;
  /** where the picture begins, if it is to move at once */ from?: Look;
  ms?: number;
  onPick?: (id: string) => void;
}) {
  const el = useRef<HTMLCanvasElement>(null),
    ch = useRef<Chart | null>(null),
    key = JSON.stringify(look);
  useEffect(() => {
    const c = (ch.current = new Chart(el.current!)),
      size = () => c.size();
    if (from) c.go(viewOf(from, innerWidth, innerHeight));
    addEventListener('resize', size);
    return () => {
      removeEventListener('resize', size);
      c.close();
    };
  }, []);
  useEffect(() => {
    const c = ch.current!,
      go = () => c.go(viewOf(look, innerWidth, innerHeight), ms);
    go();
    addEventListener('resize', go);
    return () => removeEventListener('resize', go);
  }, [key]);
  useEffect(() => {
    const c = ch.current!;
    c.drawing = drawing;
    c.redo();
  });
  return (
    <canvas
      ref={el}
      class="chart"
      aria-hidden="true"
      onPointerMove={(e) => {
        e.currentTarget.style.cursor = onPick && ch.current?.hit(e.offsetX, e.offsetY)?.id ? 'pointer' : '';
      }}
      onClick={(e) => {
        const m = ch.current?.hit(e.offsetX, e.offsetY, 26);
        if (m?.id) onPick?.(m.id);
      }}
    />
  );
}
