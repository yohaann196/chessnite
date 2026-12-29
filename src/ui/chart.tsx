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
  /** a way in: from the edge of the picture to a point */ routes?: {
    from: [number, number];
    to: [number, number];
    tone: keyof typeof TONE;
  }[];
  rings?: { x: number; z: number; r: number; tone: keyof typeof TONE; fill?: boolean; dash?: boolean }[];
  /** everything outside this circle is under fire */ safe?: { x: number; z: number; r: number } | null;
}
let sheet: Promise<Sheet> | null = null;
/** The map, once the typeface for its names is there as well. */
export const getSheet = () =>
  (sheet ??= Promise.all([Sheet.load(), document.fonts.load(`600 14px ${FACE}`).catch(() => {})]).then(([s]) => s));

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
/** A print is this much larger than the page, on every side, */
const ROOM = 0.1;
/** and fades away there. Otherwise its edges would show for as long as the picture closes in on it. */
const soften = (c: HTMLCanvasElement, x: number, y: number) => {
  const g = c.getContext('2d')!,
    { width: w, height: h } = c;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-out';
  for (const [x0, y0, x1, y1] of [
    [0, 0, x, 0],
    [w, 0, w - x, 0],
    [0, 0, 0, y],
    [0, h, 0, h - y],
  ]) {
    const f = g.createLinearGradient(x0, y0, x1, y1);
    [1, 0.84, 0.5, 0.16, 0].forEach((k, i) => f.addColorStop(i / 4, `rgba(0,0,0,${k})`));
    g.fillStyle = f;
    g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) || w, Math.abs(y1 - y0) || h);
  }
};
/** The whole sheet, small. Everybody shares it. */
let whole: Print | null = null;

/** Metres the sheet covers. */
const WIDE = 1560,
  HIGH = 948;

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
  /** pixels that panels cover, from each edge */ private pad = { l: 0, r: 0, t: 0, b: 0 };
  /** the same with the panels in corners, which leave some of the map beside them in view */ private aim = this.pad;
  private panels: number[][] = [];
  drawing: Drawing = {};
  /** seconds, for things that blink */ clock = 0;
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
  /** Which part of the map can be seen: everything marked `data-panel` beside it lies on top. */
  private measure() {
    const m = this.el.getBoundingClientRect(),
      corners: DOMRect[] = [],
      beside = (p: Chart['pad'], r: DOMRect) =>
        r.left - m.left < m.right - r.right ? { ...p, l: Math.max(p.l, r.right - m.left) } : { ...p, r: Math.max(p.r, m.right - r.left) },
      over = (p: Chart['pad'], r: DOMRect) =>
        r.top - m.top < m.bottom - r.bottom ? { ...p, t: Math.max(p.t, r.bottom - m.top) } : { ...p, b: Math.max(p.b, m.bottom - r.top) },
      free = (p: Chart['pad']) => Math.min(m.width - p.l - p.r, m.height - p.t - p.b);
    let p = { l: 0, r: 0, t: 0, b: 0 };
    this.panels = [];
    for (const e of this.el.parentElement?.querySelectorAll('[data-panel]') ?? []) {
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      this.panels.push([r.left - m.left, r.top - m.top, r.right - m.left, r.bottom - m.top]);
      if (r.height > m.height * 0.7 && r.width < m.width * 0.75) p = beside(p, r);
      else if (r.width > m.width * 0.7 && r.height < m.height * 0.85) p = over(p, r);
      else if (r.width < m.width * 0.5 && r.height < m.height * 0.5) corners.push(r);
    }
    this.pad = p;
    // round a corner there are two ways: the one that leaves more
    for (const r of corners) {
      const a = beside(p, r),
        b = over(p, r);
      p = free(a) >= free(b) ? a : b;
    }
    this.aim = p;
  }
  /** Put a piece of ground into the middle of what panels leave free. */
  show(l: Look, ms?: number) {
    this.measure();
    const { l: a, r: b, t, b: c } = this.aim,
      k = Math.max(Math.min(Math.max(80, this.w - a - b), Math.max(80, this.h - t - c)) / l.span, this.least);
    this.go({ x: l.x - (a - b) / 2 / k, z: l.z - (t - c) / 2 / k, k }, ms);
  }
  private go(v: View, ms = 900) {
    const { to } = this;
    this.keep(v);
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
    v.x = wx - (cx - this.w / 2) / k - dx / k;
    v.z = wz - (cy - this.h / 2) / k - dy / k;
    v.k = k;
    this.keep(v);
    this.to = { ...v };
    this.t = 1;
    this.redo(140);
  }
  /** So far out that the sheet just fills what can be seen. */
  get least() {
    const { l, r, t, b } = this.pad;
    return Math.max((this.w - l - r) / WIDE, (this.h - t - b) / HIGH);
  }
  /** Not past the edge of the paper. */
  private keep(v: View) {
    const { l, r, t, b } = this.pad,
      into = (at: number, half: number, size: number, a: number, c: number) => {
        const lo = (size / 2 - a) / v.k - half,
          hi = half - (size / 2 - c) / v.k;
        return lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, at));
      };
    v.x = into(v.x, WIDE / 2, this.w, l, r);
    v.z = into(v.z, HIGH / 2, this.h, t, b);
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
    const { w, h, dpr } = this,
      x = Math.round(w * ROOM * dpr),
      y = Math.round(h * ROOM * dpr),
      [a, b, W, H] = [x / dpr, y / dpr, w + (2 * x) / dpr, h + (2 * y) / dpr],
      // names only where they can be read
      under = [
        [0, 0, W, b],
        [0, H - b, W, H],
        [0, 0, a, H],
        [W - a, 0, W, H],
        ...this.panels.map((q) => [q[0] + a, q[1] + b, q[2] + a, q[3] + b]),
      ];
    this.near = print(s, W, H, { ...to }, dpr, { fine: to.k > 0.9 ? this.fine : 1, under });
    soften(this.near.c, x, y);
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
    // where a name must not go: on the end of a route, on a sign, on another name
    const taken: number[][] = [];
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
      // counted from the arrow, so that the dashes keep still while the scale changes
      g.lineDashOffset = -((l - e - 8) % 17);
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
      taken.push([Math.min(c, c - ux * 70), Math.min(d, d - uy * 70), Math.max(c, c - ux * 70), Math.max(d, d - uy * 70)]);
    }
    g.textBaseline = 'middle';
    const names: { t: string; a: number; b: number; r: number; m: Mark }[] = [];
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
      const r = m.n !== undefined ? 10 : s / 2;
      taken.push([a - r, b - r, a + r, b + r]);
      if (m.label) names.push({ t: m.label, a, b, r, m });
    }
    g.textAlign = 'left';
    g.font = `600 13px ${FACE}`;
    g.lineJoin = 'round';
    // objectives first; a name that finds no free place beside its sign is left out
    names.sort((p, q) => +(q.m.tone === 'task') - +(p.m.tone === 'task'));
    for (const { t, a, b, r, m } of names) {
      const l = g.measureText(t).width,
        at = [
          [a + r + 6, b],
          [a - r - 6 - l, b],
          [a - l / 2, b + r + 11],
          [a - l / 2, b - r - 11],
        ].find(([x, y]) => !taken.some((q) => x - 3 < q[2] && x + l + 3 > q[0] && y - 8 < q[3] && y + 8 > q[1]));
      if (!at) continue;
      const [x, y] = at;
      taken.push([x, y - 8, x + l, y + 8]);
      g.globalAlpha = m.dim ? 0.6 : 1;
      g.lineWidth = 5;
      g.strokeStyle = 'rgba(14,16,12,.92)';
      g.strokeText(t, x, y + 0.5);
      g.fillStyle = TONE[m.tone];
      g.fillText(t, x, y + 0.5);
    }
    g.globalAlpha = 1;
  }
  close() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this.late) clearTimeout(this.late);
  }
}

/** A piece of ground that should be in the picture. */
export interface Look {
  x: number;
  z: number;
  /** metres across */ span: number;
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
    if (from) c.show(from);
    addEventListener('resize', size);
    return () => {
      removeEventListener('resize', size);
      c.close();
    };
  }, []);
  useEffect(() => {
    const c = ch.current!,
      go = () => c.show(look, ms);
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
