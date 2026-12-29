import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { Brain } from '../ai/brain';
import type { DamageEvent, Sim } from '../combat/sim';
import type { WeaponClass } from '../data/weapons';
import { TONE } from './state';

interface Num {
  p: THREE.Vector3;
  t: number;
  amount: number;
  head: boolean;
  plate: boolean;
  id: number;
}
/** Something the player should find, drawn over the picture. */
export interface Waypoint {
  x: number;
  y: number;
  z: number;
  label?: string;
  tone: keyof typeof TONE;
  /** only this far away */ far?: number;
  /** stays where it is instead of sticking to the edge of the screen */ loose?: boolean;
}
export interface Label {
  p: THREE.Vector3;
  text: string;
  color: string;
}
export interface View {
  ads: boolean;
  onFoe: boolean;
  foe: Actor | null;
  tool: string;
  hideCross: boolean;
  bossId: number;
  /** degrees a round may stray */ spread: number;
  /** looking through the sight, metres to what is in the middle, and the breath that is left */ through: boolean;
  far: number;
  breath: number;
  /** nothing electronic works */ lost: boolean;
}
export const FONT = 'Archivo';
/** metres from which on a waypoint has done its work */
const NEAR = 4;
const p = new THREE.Vector3(),
  SHADE = 'rgba(8,9,8,.62)';

/** Canvas layer over the 3D view: sights, hits, where fire comes from, who has noticed, and the way to go. */
export class Overlay {
  readonly el = document.createElement('canvas');
  private g = this.el.getContext('2d')!;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private nums: Num[] = [];
  private hit0 = { t: 0, kill: false, head: false, plate: false };
  private gap = 0;
  private hurts: { t: number; src: Actor | null; x: number; z: number }[] = [];
  private seen = new Map<number, number>();
  numbers = true;
  waypoints: Waypoint[] = [];
  labels: Label[] = [];
  /** Where the HUD's panels are, so markers step aside for them. Measured now and then. */
  private panels: DOMRect[] = [];
  private panelT = 0;
  show = true;
  scale = 1;
  /** radius of what a telescopic sight shows; everything counts without one */ private lens = Infinity;
  /** names of things already written in this picture, half as wide as `w` */ private words: { x: number; y: number; w: number }[] = [];
  constructor(parent: HTMLElement) {
    this.el.className = 'overlay';
    // exactly over the picture on every page, and never in the way of the mouse
    Object.assign(this.el.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
    parent.append(this.el);
  }
  resize(w: number, h: number) {
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.w = w;
    this.h = h;
    this.el.width = Math.round(w * this.dpr);
    this.el.height = Math.round(h * this.dpr);
    this.scale = Math.max(0.78, Math.min(1.4, h / 900));
    this.panelT = 0;
  }
  hit(e: DamageEvent, sim: Sim) {
    if (e.src === sim.player && e.target !== sim.player) {
      if (e.kind !== 'dot') Object.assign(this.hit0, { t: 1, kill: e.dead, head: e.head, plate: e.shield >= e.amount });
      this.seen.set(e.target.id, sim.time + 3.5);
      if (this.numbers) {
        const o = this.nums.find((n) => n.id === e.target.id && n.t < 0.25 && n.head === e.head);
        if (o) {
          o.amount += e.amount;
          o.t = 0;
        } else
          this.nums.push({
            p: new THREE.Vector3(e.at.x, Math.max(e.at.y, e.target.pos.y + e.target.height * 0.8) + 0.25, e.at.z),
            t: 0,
            amount: e.amount,
            head: e.head,
            plate: e.shield >= e.amount,
            id: e.target.id,
          });
        if (this.nums.length > 40) this.nums.shift();
      }
    }
    if (e.target === sim.player && e.src && e.src !== e.target) {
      const h = this.hurts.find((x) => x.src === e.src) ?? { t: 0, src: e.src, x: 0, z: 0 };
      if (!this.hurts.includes(h)) this.hurts.push(h);
      h.t = 0;
      h.x = e.src.pos.x;
      h.z = e.src.pos.z;
    }
  }
  private measure(dt: number) {
    this.panelT -= dt;
    if (this.panelT > 0) return;
    this.panelT = 0.4;
    this.panels = [...document.querySelectorAll('[data-hud]')]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 4 && r.height > 4);
  }
  /** Move a marker off the HUD by the shortest way that keeps it on the screen. */
  private aside(x: number, y: number): [number, number] {
    const S = this.scale,
      side = 20 * S,
      up = 16 * S,
      down = 34 * S;
    for (const b of this.panels) {
      if (x < b.left - side || x > b.right + side || y < b.top - down || y > b.bottom + up) continue;
      let best = 1e9,
        to: [number, number] = [x, y];
      for (const [u, v] of [
        [b.left - side, y],
        [b.right + side, y],
        [x, b.top - down],
        [x, b.bottom + up],
      ]) {
        const d = Math.abs(u - x) + Math.abs(v - y);
        if (d < best && u > side && u < this.w - side && v > up && v < this.h - down) {
          best = d;
          to = [u, v];
        }
      }
      [x, y] = to;
    }
    return [x, y];
  }
  private covered(x: number, y: number, wide: number) {
    return this.panels.some((b) => x > b.left - wide / 2 && x < b.right + wide / 2 && y > b.top - 10 && y < b.bottom + 10);
  }
  clear() {
    this.nums.length = 0;
    this.hurts.length = 0;
    this.labels = [];
    this.waypoints = [];
    this.seen.clear();
    this.g.clearRect(0, 0, this.el.width, this.el.height);
  }
  private project(cam: THREE.PerspectiveCamera, x: number, y: number, z: number) {
    p.set(x, y, z).project(cam);
    return p.z < 1 && p.z > -1 ? { x: (p.x * 0.5 + 0.5) * this.w, y: (-p.y * 0.5 + 0.5) * this.h } : null;
  }
  /** Right over somebody's head, a little higher the smaller they look. */
  private above(cam: THREE.PerspectiveCamera, t: Actor, d: number) {
    const q = this.project(cam, t.pos.x, t.pos.y + (t.view?.top ?? t.tall) + d * 0.006, t.pos.z);
    return q && this.inside(q.x, q.y) ? q : null;
  }
  private inside(x: number, y: number) {
    return Math.hypot(x - this.w / 2, y - this.h / 2) < this.lens;
  }
  private text(s: string, x: number, y: number, size: number, color: string, weight = 500) {
    const g = this.g;
    g.font = `${weight} ${size}px ${FONT}, sans-serif`;
    // a dark edge all around, to be read on grass, on snow and against the sky
    g.lineJoin = 'round';
    g.lineWidth = Math.max(2, size * 0.2);
    g.strokeStyle = SHADE;
    g.strokeText(s, x, y);
    g.fillStyle = color;
    g.fillText(s, x, y);
  }
  /** Writing that keeps clear of what is written already, line by line upwards, or downwards. */
  private line(s: string, x: number, y: number, color: string, weight = 600, down = false) {
    const g = this.g,
      size = 13 * this.scale,
      high = 15 * this.scale;
    g.font = `${weight} ${size}px ${FONT}, sans-serif`;
    const w = g.measureText(s).width / 2 + 4 * this.scale;
    for (let i = 0; i < this.words.length; i++) {
      const o = this.words[i];
      if (Math.abs(o.x - x) >= o.w + w || Math.abs(o.y - y) >= high - 0.01) continue;
      y = o.y + (down ? high : -high);
      i = -1;
    }
    this.words.push({ x, y, w });
    this.text(s, x, y, size, color, weight);
  }
  private diamond(x: number, y: number, r: number, color: string, hollow = false) {
    const g = this.g;
    g.beginPath();
    g.moveTo(x, y - r);
    g.lineTo(x + r, y);
    g.lineTo(x, y + r);
    g.lineTo(x - r, y);
    g.closePath();
    g.lineWidth = 3 * this.scale;
    g.strokeStyle = SHADE;
    g.stroke();
    if (hollow) {
      g.lineWidth = 1.6 * this.scale;
      g.strokeStyle = color;
      g.stroke();
    } else {
      g.fillStyle = color;
      g.fill();
    }
  }
  draw(dt: number, sim: Sim, cam: THREE.PerspectiveCamera, o: View) {
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    if (!this.show) return;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const a = sim.player,
      S = this.scale;
    this.measure(dt);
    this.lens = Infinity;
    this.words.length = 0;
    if (o.through && a?.alive) this.sight(o);
    if (!o.lost) {
      this.people(sim, cam, a, o);
      if (!o.through) for (const l of this.labels) this.lying(cam, l, a);
      for (const w of this.waypoints) this.way(cam, w, a, o.through);
    }
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i];
      n.t += dt;
      if (n.t > 0.8) {
        this.nums.splice(i, 1);
        continue;
      }
      n.p.y += dt * 0.7;
      const q = this.project(cam, n.p.x, n.p.y, n.p.z);
      if (!q) continue;
      g.globalAlpha = Math.min(1, (0.8 - n.t) * 4);
      this.text(`${n.amount}`, q.x + 16 * S, q.y, (n.head ? 19 : 16) * S, n.head ? TONE.task : n.plate ? TONE.own : TONE.plain, 600);
    }
    g.globalAlpha = 1;
    if (a?.alive) {
      const e = cam.matrixWorld.elements,
        yaw = Math.atan2(-e[8], -e[10]);
      this.around(dt, sim, a, yaw);
      if (!o.hideCross) {
        if (!o.through) this.cross(dt, a, o, cam);
        this.marks(dt, a);
      }
    }
  }
  private people(sim: Sim, cam: THREE.PerspectiveCamera, a: Actor | null, o: View) {
    const g = this.g,
      S = this.scale;
    for (const t of sim.actors) {
      if (t === a || !t.alive || t.id === o.bossId) continue;
      const d = cam.position.distanceTo(t.pos),
        foe = !!a && a.hostile(t);
      if (foe) {
        if (t.has('ghost') || !t.view?.root.visible) continue;
        const hurt = (this.seen.get(t.id) ?? 0) > sim.time,
          aimed = o.foe === t && t.kind === 'bot';
        if (!hurt && !aimed) continue;
        const q = this.above(cam, t, d);
        if (!q || this.covered(q.x, q.y, 60)) continue;
        if (aimed) this.line(t.name, q.x, q.y - 10 * S, TONE.foe);
        if (hurt) {
          const W = 46 * S * Math.max(0.6, Math.min(1, 24 / d)),
            f = Math.max(0, t.hp / t.maxHp);
          g.fillStyle = SHADE;
          g.fillRect(q.x - W / 2 - 1, q.y - 1, W + 2, 5);
          g.fillStyle = t.shield > 0 ? TONE.own : TONE.plain;
          g.fillRect(q.x - W / 2, q.y, W * (t.shield > 0 ? Math.min(1, t.shield / t.maxShield) : f), 3);
        }
        continue;
      }
      if (t.kind === 'npc') {
        // unless the way there already says who it is
        if (d > 9 || !t.data.named || (a && a.dist(t.pos) >= NEAR && this.waypoints.some((w) => w.label === t.name))) continue;
        const q = this.above(cam, t, d);
        if (!q || this.covered(q.x, q.y, 90)) continue;
        g.globalAlpha = Math.min(1, (9 - d) / 2);
        this.text(t.name, q.x, q.y, 15 * S, TONE.plain, 600);
        g.globalAlpha = 1;
        continue;
      }
      // one's own side: a small mark, the name when near
      if (d > 220) continue;
      const q = this.above(cam, t, d);
      if (!q || this.covered(q.x, q.y, 60)) continue;
      g.fillStyle = SHADE;
      tri(g, q.x, q.y + 1, 6.5 * S);
      g.fillStyle = TONE.own;
      tri(g, q.x, q.y, 5 * S);
      if (d < 45) this.line(t.name, q.x, q.y - 14 * S, TONE.own);
    }
  }
  private lying(cam: THREE.PerspectiveCamera, l: Label, a: Actor | null) {
    const q = this.project(cam, l.p.x, l.p.y + 0.32, l.p.z);
    if (!q || !a) return;
    const d = Math.hypot(l.p.x - a.pos.x, l.p.z - a.pos.z),
      g = this.g,
      S = this.scale;
    g.globalAlpha = Math.min(1, (13 - d) / 4);
    g.fillStyle = SHADE;
    g.fillRect(q.x - 3 * S, q.y - 3 * S, 6 * S, 6 * S);
    g.fillStyle = l.color;
    g.fillRect(q.x - 2 * S, q.y - 2 * S, 4 * S, 4 * S);
    if (d < 5.5) this.line(l.text, q.x, q.y - 13 * S, l.color, 500);
    g.globalAlpha = 1;
  }
  private way(cam: THREE.PerspectiveCamera, w: Waypoint, a: Actor | null, through: boolean) {
    const d = a ? Math.hypot(w.x - a.pos.x, w.z - a.pos.z) : 0,
      S = this.scale;
    if (d < NEAR || d > (w.far ?? 1e9)) return;
    p.set(w.x, w.y, w.z).applyMatrix4(cam.matrixWorldInverse);
    const behind = p.z > 0;
    p.applyMatrix4(cam.projectionMatrix);
    let x = p.x,
      y = p.y;
    if (behind) {
      if (w.loose || through) return;
      x = -x;
      y = -Math.abs(y) - 1;
    }
    const m = Math.max(Math.abs(x) / 0.92, Math.abs(y) / 0.84);
    if (m > 1) {
      if (w.loose || through) return;
      x /= m;
      y /= m;
    }
    const [sx, sy] = this.aside((x * 0.5 + 0.5) * this.w, (-y * 0.5 + 0.5) * this.h),
      c = TONE[w.tone];
    if (!this.inside(sx, sy)) return;
    // out of the way of the sights, unless it is about somebody
    this.g.globalAlpha = Math.min(1, (w.tone === 'foe' ? 0.75 : 0.45) + Math.hypot(sx - this.w / 2, sy - this.h / 2) / (160 * S));
    this.diamond(sx, sy, 6.5 * S, c);
    this.line(`${Math.round(d)} m`, sx, sy + 19 * S, TONE.plain, 600, true);
    if (w.label) this.line(w.label, sx, sy - 19 * S, c);
    this.g.globalAlpha = 1;
  }
  /** What is going on around: fire from outside the picture, eyes that turn, things about to go off. */
  private around(dt: number, sim: Sim, a: Actor, yaw: number) {
    const g = this.g,
      S = this.scale,
      // on a low screen everything moves in, clear of the panels at the bottom
      ring = (r: number) => Math.min(r * S, r * this.h * 0.00136),
      arc = (to: number, r: number, wide: number, thick: number, color: string, k: number) => {
        g.globalAlpha = k;
        g.strokeStyle = color;
        g.lineWidth = thick;
        g.lineCap = 'butt';
        g.beginPath();
        g.arc(this.w / 2, this.h / 2, r, to - wide - Math.PI / 2, to + wide - Math.PI / 2);
        g.stroke();
      },
      dir = (x: number, z: number) => -(Math.atan2(x - a.pos.x, z - a.pos.z) - yaw);
    for (let i = this.hurts.length - 1; i >= 0; i--) {
      const h = this.hurts[i];
      h.t += dt;
      if (h.t > 1.4) this.hurts.splice(i, 1);
      else {
        const k = Math.min(1, (1.4 - h.t) * 1.6);
        arc(dir(h.x, h.z), ring(132), 0.24, 9 * S, SHADE, k * 0.6);
        arc(dir(h.x, h.z), ring(132), 0.22, 6 * S, TONE.foe, k);
      }
    }
    for (const t of sim.actors) {
      const b = t.brain as Brain | null;
      if (!t.alive || !a.hostile(t) || !b || b.suspect !== a || b.known || !(b.notice > 0.06)) continue;
      const n = Math.min(1, b.notice);
      arc(dir(t.pos.x, t.pos.z), ring(156), 0.17, 6 * S, SHADE, 0.7);
      arc(dir(t.pos.x, t.pos.z), ring(156), 0.16 * n, 3.4 * S, n > 0.7 ? TONE.task : TONE.plain, 1);
    }
    g.globalAlpha = 1;
    for (const d of sim.dangers) {
      const l = Math.hypot(d.x - a.pos.x, d.z - a.pos.z);
      if (d.until < sim.time || l > d.r + 3 || (d.by && d.by !== a && !a.hostile(d.by) && !sim.friendly)) continue;
      const to = dir(d.x, d.z) - Math.PI / 2,
        x = this.w / 2 + Math.cos(to) * ring(92),
        y = this.h / 2 + Math.sin(to) * ring(92);
      g.save();
      g.translate(x, y);
      g.rotate(to + Math.PI / 2);
      g.fillStyle = SHADE;
      tri2(g, 0, -1, 13 * S);
      g.fillStyle = l < d.r ? TONE.foe : TONE.task;
      tri2(g, 0, 0, 10 * S);
      g.restore();
      this.text('!', x, y + 1 * S, 12 * S, '#121312', 700);
    }
  }
  private lines(l: [number, number, number, number][], color: string, w = 1.6) {
    const g = this.g,
      x = this.w / 2,
      y = this.h / 2;
    g.lineCap = 'butt';
    for (const [c, t] of [
      [SHADE, w + 1.8],
      [color, w],
    ] as const) {
      g.strokeStyle = c;
      g.lineWidth = t * this.scale;
      g.beginPath();
      for (const [a, b, c2, d] of l) {
        g.moveTo(x + a, y + b);
        g.lineTo(x + c2, y + d);
      }
      g.stroke();
    }
  }
  private dot(color: string, r = 1.5) {
    const g = this.g;
    g.fillStyle = SHADE;
    g.beginPath();
    g.arc(this.w / 2, this.h / 2, (r + 1.1) * this.scale, 0, 7);
    g.fill();
    g.fillStyle = color;
    g.beginPath();
    g.arc(this.w / 2, this.h / 2, r * this.scale, 0, 7);
    g.fill();
  }
  /** Lines stand where the rounds can go. */
  private cross(dt: number, a: Actor, o: View, cam: THREE.PerspectiveCamera) {
    const S = this.scale,
      px = (Math.tan((o.spread * Math.PI) / 180) / Math.tan((cam.fov * Math.PI) / 360)) * (this.h / 2);
    this.gap += (Math.max(4 * S, Math.min(px, 120 * S)) - this.gap) * Math.min(1, dt * 16);
    const c = o.onFoe ? TONE.foe : TONE.plain,
      s = this.gap;
    if (o.tool !== 'weapon') {
      this.dot(c, 1.8);
      return;
    }
    const w = a.gun.w,
      k: WeaponClass = w.cls;
    if (k === 'bow') {
      const r = (20 - a.drawT * 14) * S;
      this.lines(
        [
          [-r - 6 * S, 0, -r, 0],
          [r, 0, r + 6 * S, 0],
          [0, r, 0, r + 6 * S],
        ],
        c,
      );
      this.dot(a.drawT >= 1 ? TONE.task : c);
    } else if (k === 'shotgun' || k === 'flame') {
      const g = this.g,
        r = Math.max(s, 14 * S);
      for (const [col, t] of [
        [SHADE, 3.4],
        [c, 1.6],
      ] as const) {
        g.strokeStyle = col;
        g.lineWidth = t * S;
        for (let i = 0; i < 4; i++) {
          g.beginPath();
          g.arc(this.w / 2, this.h / 2, r, i * (Math.PI / 2) + 0.35, i * (Math.PI / 2) + Math.PI / 2 - 0.35);
          g.stroke();
        }
      }
      this.dot(c);
    } else if (k === 'launcher') {
      this.lines(
        [
          [-s - 9 * S, 0, -s, 0],
          [s, 0, s + 9 * S, 0],
          [-7 * S, 14 * S, 7 * S, 14 * S],
          [-5 * S, 26 * S, 5 * S, 26 * S],
          [-3 * S, 38 * S, 3 * S, 38 * S],
        ],
        c,
      );
      this.dot(c);
    } else if (w.scope && !o.ads) this.dot(c, 1.8);
    else {
      const l = (k === 'lmg' ? 11 : 8) * S;
      if (!o.ads || s > 7 * S)
        this.lines(
          [
            [-s - l, 0, -s, 0],
            [s, 0, s + l, 0],
            [0, s, 0, s + l],
            ...(o.ads ? [] : ([[0, -s - l, 0, -s]] as [number, number, number, number][])),
          ],
          c,
        );
      this.dot(c, o.ads ? 1.7 : 1.1);
    }
    if (a.intent.target && w.home) {
      const q = this.project(cam, a.intent.target.pos.x, a.intent.target.pos.y + a.intent.target.tall * 0.6, a.intent.target.pos.z);
      if (q) this.diamond(q.x, q.y, 15 * S, TONE.foe, true);
    }
  }
  /** Hits, and how far along the magazine change is. */
  private marks(dt: number, a: Actor) {
    const g = this.g,
      S = this.scale,
      h = this.hit0;
    if (a.reloadT > 0) {
      const k = 1 - a.reloadT / (a.reloadDur || 1);
      g.lineCap = 'butt';
      for (const [c, w, to] of [
        [SHADE, 4, 1],
        [TONE.plain, 2, k],
      ] as const) {
        g.strokeStyle = c;
        g.lineWidth = w * S;
        g.beginPath();
        g.arc(this.w / 2, this.h / 2, 24 * S, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * to);
        g.stroke();
      }
    }
    if (h.t <= 0) return;
    h.t -= dt * 4.2;
    const k = Math.max(0, h.t),
      r0 = 6 * S,
      r1 = (13 + (h.kill ? 4 : 0)) * S;
    g.globalAlpha = Math.min(1, k * 1.6);
    this.lines(
      [
        [r0, r0, r1, r1],
        [-r0, r0, -r1, r1],
        [r0, -r0, r1, -r1],
        [-r0, -r0, -r1, -r1],
      ],
      h.kill ? TONE.foe : h.head ? TONE.task : h.plate ? TONE.own : '#ffffff',
      h.kill ? 2.6 : 1.8,
    );
    g.globalAlpha = 1;
  }
  /** The view through a telescopic sight: black all around, fine lines with a mark for every milliradian or so. */
  private sight(o: View) {
    const g = this.g,
      x = this.w / 2,
      y = this.h / 2,
      R = Math.min(this.w, this.h) * 0.455,
      S = this.scale;
    const edge = g.createRadialGradient(x, y, R * 0.9, x, y, R);
    edge.addColorStop(0, 'rgba(0,0,0,0)');
    edge.addColorStop(0.75, 'rgba(0,0,0,.72)');
    edge.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = edge;
    g.beginPath();
    g.arc(x, y, R + 1, 0, 7);
    g.fill();
    g.fillStyle = '#000';
    g.beginPath();
    g.rect(0, 0, this.w, this.h);
    g.moveTo(x + R, y);
    g.arc(x, y, R, 0, Math.PI * 2);
    g.fill('evenodd');
    if (o.lost) return;
    const c = 'rgba(10,11,10,.92)',
      line = (a: number, b: number, d: number, e: number, w: number) => {
        g.lineWidth = w * S;
        g.beginPath();
        g.moveTo(x + a, y + b);
        g.lineTo(x + d, y + e);
        g.stroke();
      },
      step = R * 0.082;
    g.strokeStyle = c;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      line(dx * step * 0.28, dy * step * 0.28, dx * R * 0.62, dy * R * 0.62, 1.1);
      line(dx * R * 0.62, dy * R * 0.62, dx * R, dy * R, 4.4);
    }
    for (let i = 1; i <= 7; i++) {
      const l = (i % 5 === 0 ? 9 : 5) * S;
      for (const s of [-1, 1]) line(s * i * step, -l / 2, s * i * step, l / 2, 1);
      line(-l * (i < 6 ? 1 : 0.7), i * step, l * (i < 6 ? 1 : 0.7), i * step, 1);
    }
    g.fillStyle = o.onFoe ? TONE.foe : '#c3341f';
    g.beginPath();
    g.arc(x, y, 1.9 * S, 0, 7);
    g.fill();
    // distance and breath stand in the lens, next to what is aimed at
    const u = x + step * 2.4,
      v = y + step * 2.6,
      long = 46 * S;
    this.lens = R * 0.94;
    g.textAlign = 'left';
    this.text(o.far > 690 ? '– – –' : `${Math.round(o.far)} m`, u, v, 14 * S, TONE.plain, 600);
    g.textAlign = 'center';
    g.fillStyle = SHADE;
    g.fillRect(u - 1, v + 13 * S - 1, long + 2, 2.4 * S + 2);
    g.fillStyle = o.breath > 0.25 ? TONE.plain : TONE.foe;
    g.fillRect(u, v + 13 * S, long * o.breath, 2.4 * S);
  }
}
function tri(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.moveTo(x - r, y - r * 0.7);
  g.lineTo(x + r, y - r * 0.7);
  g.lineTo(x, y + r * 0.7);
  g.closePath();
  g.fill();
}
function tri2(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.moveTo(x, y - r * 1.25);
  g.lineTo(x + r, y + r * 0.6);
  g.lineTo(x - r, y + r * 0.6);
  g.closePath();
  g.fill();
}
