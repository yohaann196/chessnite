import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { DamageEvent, Sim } from '../combat/sim';
import type { PieceId } from '../data/types';

interface Num {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  t: number;
  text: string;
  color: string;
  size: number;
  crit: boolean;
  id: number;
  amount: number;
}
export interface Waypoint {
  x: number;
  y: number;
  z: number;
  label: string;
  color: string;
  icon: string;
}
const p = new THREE.Vector3();

/** Canvas layer over the 3D view: crosshair, damage numbers, health bars and waypoints. */
export class Overlay {
  readonly el = document.createElement('canvas');
  private g = this.el.getContext('2d')!;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private nums: Num[] = [];
  private hitT = 0;
  private hitKill = false;
  private hitCrit = false;
  private spread = 0;
  private hurts: { yaw: number; t: number; src: Actor | null; x: number; z: number }[] = [];
  private seen = new Map<number, number>();
  private vis = new WeakMap<Actor, { t: number; on: boolean }>();
  numbers = true;
  waypoints: Waypoint[] = [];
  /** Where the HUD's panels are, so markers step aside for them and names don't show through. Measured now and then. */
  private panels: DOMRect[] = [];
  private panelT = 0;
  show = true;
  scale = 1;
  constructor(parent: HTMLElement) {
    this.el.className = 'overlay';
    parent.append(this.el);
  }
  resize(w: number, h: number) {
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.w = w;
    this.h = h;
    this.el.width = Math.round(w * this.dpr);
    this.el.height = Math.round(h * this.dpr);
    this.scale = Math.max(0.7, Math.min(1.35, h / 900));
    this.panelT = 0;
  }
  hit(e: DamageEvent, sim: Sim) {
    if (e.src === sim.player && e.target !== sim.player) {
      if (e.kind !== 'dot') {
        this.hitT = 1;
        this.hitKill = e.dead;
        this.hitCrit = e.crit;
      }
      this.seen.set(e.target.id, sim.time + 4);
      if (this.numbers) {
        const o = this.nums.find((n) => n.id === e.target.id && n.t < 0.22 && n.crit === e.crit);
        if (o) {
          o.amount += e.amount;
          o.text = `${o.amount}`;
          o.t = 0;
          o.size = Math.min(44, o.size + 2);
          return;
        }
        const hd = e.target.height;
        this.nums.push({
          x: e.at.x + (Math.random() - 0.5) * 0.4,
          y: Math.max(e.at.y, e.target.pos.y + hd * 0.7) + 0.3,
          z: e.at.z + (Math.random() - 0.5) * 0.4,
          vx: (Math.random() - 0.5) * 1.2,
          vy: 2.6,
          t: 0,
          text: `${e.amount}`,
          amount: e.amount,
          color: e.crit ? '#ffd83d' : e.shield >= e.amount ? '#6fd3ff' : e.kind === 'dot' ? '#ffb27a' : '#ffffff',
          size: e.crit ? 36 : e.kind === 'dot' ? 20 : 27,
          crit: e.crit,
          id: e.target.id,
        });
        if (this.nums.length > 60) this.nums.shift();
      }
    }
    if (e.target === sim.player && e.src && e.src !== e.target) {
      const h = this.hurts.find((x) => x.src === e.src);
      if (h) {
        h.t = 0;
        h.x = e.src.pos.x;
        h.z = e.src.pos.z;
      } else this.hurts.push({ yaw: 0, t: 0, src: e.src, x: e.src.pos.x, z: e.src.pos.z });
    }
  }
  private measure(dt: number) {
    this.panelT -= dt;
    if (this.panelT > 0) return;
    this.panelT = 0.4;
    this.panels = [
      ...document.querySelectorAll('.hud :is(.tl > *, .tr > *, .vitals, .abilities, .hands), .touch :is(.sys, .thumbs, .belt)'),
    ]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 4 && r.height > 4);
  }
  /** Move a marker off the HUD by the shortest way that keeps it on the screen. */
  private aside(x: number, y: number): [number, number] {
    const S = this.scale,
      side = 22 * S,
      up = 20 * S,
      down = 38 * S;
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
  /** Whether a label this wide would end up under a panel of the HUD. */
  private covered(x: number, y: number, wide: number) {
    return this.panels.some((b) => x > b.left - wide / 2 && x < b.right + wide / 2 && y > b.top - 10 && y < b.bottom + 10);
  }
  clear() {
    this.nums.length = 0;
    this.hurts.length = 0;
    this.seen.clear();
    this.g.clearRect(0, 0, this.el.width, this.el.height);
  }
  private project(cam: THREE.PerspectiveCamera, x: number, y: number, z: number) {
    p.set(x, y, z).project(cam);
    return p.z < 1 && p.z > -1 ? { x: (p.x * 0.5 + 0.5) * this.w, y: (-p.y * 0.5 + 0.5) * this.h } : null;
  }
  private text(s: string, x: number, y: number, size: number, color: string, font = 'Lilita One', line = 0.2) {
    const g = this.g;
    g.font = `${size}px "${font}"`;
    g.lineWidth = size * line;
    g.strokeStyle = 'rgba(12,8,30,.88)';
    g.lineJoin = 'round';
    g.strokeText(s, x, y);
    g.fillStyle = color;
    g.fillText(s, x, y);
  }
  draw(
    dt: number,
    sim: Sim,
    cam: THREE.PerspectiveCamera,
    o: { ads: boolean; onFoe: boolean; tool: string; hideCross: boolean; bossId: number },
  ) {
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    if (!this.show) return;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const a = sim.player,
      S = this.scale;
    this.measure(dt);
    // enemy bars and names
    for (const t of sim.actors) {
      if (t === a || !t.alive || !t.view?.root.visible || t.has('invis')) continue;
      const d = cam.position.distanceTo(t.pos);
      const foe = !!a && a.hostile(t);
      if (t.kind === 'npc') {
        if (d > 16) continue;
        const q = this.project(cam, t.pos.x, t.pos.y + t.height + 0.42, t.pos.z);
        if (q && !this.covered(q.x, q.y, 90 * S)) {
          g.globalAlpha = Math.min(1, (16 - d) / 4);
          this.text(t.name, q.x, q.y, 17 * S, '#fff6d8');
          if (t.data.quest) this.text(t.data.quest as string, q.x, q.y - 26 * S, 30 * S, '#ffd23f');
          g.globalAlpha = 1;
        }
        continue;
      }
      if (t.id === o.bossId) continue;
      const recent = (this.seen.get(t.id) ?? 0) > sim.time;
      if (foe && d > (recent || t.has('mark') ? 90 : 34)) continue;
      if (!foe && d > 40) continue;
      if (foe && !recent && t.kind === 'bot' && !o.onFoe) continue;
      if (foe && !recent && !t.has('mark')) {
        let q = this.vis.get(t);
        if (!q || sim.time > q.t || q.t > sim.time + 1) {
          q = { t: sim.time + 0.25 + (t.id % 7) * 0.03, on: sim.world.physics.clear(cam.position, t.centre(p)) };
          this.vis.set(t, q);
        }
        if (!q.on) continue;
      }
      const q = this.project(cam, t.pos.x, t.pos.y + t.height + 0.34 + d * 0.006, t.pos.z);
      if (!q) continue;
      const k = Math.max(0.55, Math.min(1, 15 / d)) * S,
        W = 74 * k * Math.min(1.6, t.scale),
        H = 8 * k;
      const x = q.x - W / 2,
        y = q.y;
      if (this.covered(q.x, y, W)) continue;
      g.globalAlpha = foe && !recent ? 0.8 : 1;
      g.fillStyle = 'rgba(12,8,30,.78)';
      round(g, x - 2, y - 2, W + 4, H + 4 + (t.shield > 0 ? 5 * k : 0), 3);
      g.fillStyle = foe ? '#ff4d5e' : '#59d97a';
      const f = Math.max(0, t.hp / t.maxHp);
      if (f > 0) round(g, x, y, W * f, H, 2);
      if (t.shield > 0) {
        g.fillStyle = '#4fb3ff';
        round(g, x, y + H + 1, W * Math.min(1, t.shield / t.maxShield), 4 * k, 1.5);
      }
      if (d < 30 || recent) {
        this.text(
          `${(t.level > 1 || t.kind === 'enemy') && !t.data.dummy ? `${t.level} ` : ''}${t.name}`,
          q.x,
          y - 10 * k,
          13 * k + 2,
          foe ? '#ffe3e3' : '#dcffe6',
          'Barlow Condensed',
        );
      }
      g.globalAlpha = 1;
    }
    for (const w of this.waypoints) {
      const d = a ? Math.hypot(w.x - a.pos.x, w.z - a.pos.z) : 0;
      if (d < 5) continue;
      p.set(w.x, w.y, w.z).applyMatrix4(cam.matrixWorldInverse);
      const behind = p.z > 0;
      p.applyMatrix4(cam.projectionMatrix);
      let x = p.x,
        y = p.y;
      if (behind) {
        x = -x;
        y = -Math.abs(y) - 1;
      }
      const m = Math.max(Math.abs(x) / 0.88, Math.abs(y) / 0.8);
      if (m > 1) {
        x /= m;
        y /= m;
      }
      const [sx, sy] = this.aside((x * 0.5 + 0.5) * this.w, (-y * 0.5 + 0.5) * this.h);
      g.save();
      g.translate(sx, sy);
      g.rotate(Math.PI / 4);
      g.fillStyle = 'rgba(12,8,30,.8)';
      round(g, -13 * S, -13 * S, 26 * S, 26 * S, 4);
      g.fillStyle = w.color;
      round(g, -10 * S, -10 * S, 20 * S, 20 * S, 3);
      g.restore();
      this.text(w.icon, sx, sy + 1, 15 * S, '#20143a', 'Lilita One', 0);
      this.text(`${Math.round(d)} m`, sx, sy + 26 * S, 14 * S, '#fff', 'Barlow Condensed');
    }
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i];
      n.t += dt;
      if (n.t > 0.95) {
        this.nums.splice(i, 1);
        continue;
      }
      n.y += n.vy * dt;
      n.vy -= 3.4 * dt;
      n.x += n.vx * dt;
      const q = this.project(cam, n.x, n.y, n.z);
      if (!q) continue;
      const pop = n.t < 0.12 ? 0.6 + (n.t / 0.12) * 0.7 : Math.max(1, 1.3 - (n.t - 0.12) * 2.4);
      g.globalAlpha = Math.min(1, (0.95 - n.t) * 3);
      this.text(n.text + (n.crit ? '!' : ''), q.x, q.y, n.size * pop * S, n.color);
    }
    g.globalAlpha = 1;
    for (let i = this.hurts.length - 1; i >= 0; i--) {
      const h = this.hurts[i];
      h.t += dt;
      if (h.t > 1.5 || !a) {
        this.hurts.splice(i, 1);
        continue;
      }
      const e = cam.matrixWorld.elements,
        yaw = Math.atan2(-e[8], -e[10]),
        to = Math.atan2(h.x - a.pos.x, h.z - a.pos.z),
        r = -(to - yaw);
      g.save();
      g.translate(this.w / 2, this.h / 2);
      g.rotate(r);
      g.globalAlpha = Math.min(1, (1.5 - h.t) * 1.4) * 0.85;
      g.fillStyle = '#ff3b4a';
      g.beginPath();
      g.arc(0, 0, 118 * S, -Math.PI / 2 - 0.3, -Math.PI / 2 + 0.3);
      g.arc(0, 0, 104 * S, -Math.PI / 2 + 0.2, -Math.PI / 2 - 0.2, true);
      g.closePath();
      g.fill();
      g.restore();
    }
    if (a && a.alive && !o.hideCross) this.cross(dt, a, o);
  }
  private cross(dt: number, a: Actor, o: { ads: boolean; onFoe: boolean; tool: string }) {
    const g = this.g,
      S = this.scale,
      x = this.w / 2,
      y = this.h / 2;
    const want = o.ads ? 0 : Math.min(1, Math.hypot(a.vel.x, a.vel.z) / 9 + Math.max(0, 0.3 - a.lastFire) * 2.2);
    this.spread += (want - this.spread) * Math.min(1, dt * 12);
    const s = (6 + this.spread * 9) * S,
      c = o.onFoe ? '#ff5a5a' : '#ffffff';
    const L = (pts: [number, number][][], w = 2.6) => {
      for (const [st, ww] of [
        ['rgba(10,6,24,.75)', w + 2.4],
        [c, w],
      ] as const) {
        g.strokeStyle = st;
        g.lineWidth = ww * S;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath();
        for (const l of pts) {
          l.forEach(([u, v], i) => g[i ? 'lineTo' : 'moveTo'](x + u, y + v));
        }
        g.stroke();
      }
    };
    const dot = (r = 2) => {
      g.fillStyle = 'rgba(10,6,24,.75)';
      g.beginPath();
      g.arc(x, y, (r + 1.4) * S, 0, 7);
      g.fill();
      g.fillStyle = c;
      g.beginPath();
      g.arc(x, y, r * S, 0, 7);
      g.fill();
    };
    if (o.tool !== 'weapon') {
      dot(2.4);
      if (o.tool === 'build') {
        const q = 9 * S;
        L(
          [
            [
              [-q, -q + 5 * S],
              [-q, -q],
              [-q + 5 * S, -q],
            ],
            [
              [q, q - 5 * S],
              [q, q],
              [q - 5 * S, q],
            ],
          ],
          2,
        );
      }
    } else {
      const l = 9 * S;
      GLYPH[a.piece](L, dot, s, l, S);
    }
    if (a.reloadT > 0) {
      g.strokeStyle = 'rgba(10,6,24,.6)';
      g.lineWidth = 6 * S;
      g.beginPath();
      g.arc(x, y, 26 * S, 0, 7);
      g.stroke();
      g.strokeStyle = '#ffd23f';
      g.lineWidth = 3.4 * S;
      g.beginPath();
      g.arc(x, y, 26 * S, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - a.reloadT / a.info.reload));
      g.stroke();
    }
    if (a.chargeT > 0) {
      g.strokeStyle = a.skin.shot.color;
      g.lineWidth = 4 * S;
      g.beginPath();
      g.arc(x, y, 30 * S, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * a.chargeT);
      g.stroke();
    }
    if (this.hitT > 0) {
      this.hitT -= dt * 4.5;
      const k = Math.max(0, this.hitT),
        r0 = (9 + (1 - k) * 5) * S,
        r1 = r0 + 9 * S;
      g.globalAlpha = k;
      const col = this.hitKill ? '#ff4a4a' : this.hitCrit ? '#ffd83d' : '#fff';
      for (const [st, w] of [
        ['rgba(10,6,24,.7)', 5],
        [col, this.hitKill ? 3.6 : 2.8],
      ] as const) {
        g.strokeStyle = st;
        g.lineWidth = w * S;
        g.lineCap = 'round';
        g.beginPath();
        for (const [u, v] of [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ]) {
          g.moveTo(x + u * r0 * 0.72, y + v * r0 * 0.72);
          g.lineTo(x + u * r1 * 0.72, y + v * r1 * 0.72);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
    }
  }
}
type Pen = (pts: [number, number][][], w?: number) => void;
/** Each piece's crosshair is drawn the way the piece moves. */
const GLYPH: Record<PieceId, (L: Pen, dot: (r?: number) => void, s: number, l: number, S: number) => void> = {
  pawn: (L, dot, s, l) => {
    dot(1.8);
    L([
      [
        [0, -s],
        [0, -s - l],
      ],
      [
        [-s * 0.75, -s * 0.75],
        [-s * 0.75 - l * 0.6, -s * 0.75 - l * 0.6],
      ],
      [
        [s * 0.75, -s * 0.75],
        [s * 0.75 + l * 0.6, -s * 0.75 - l * 0.6],
      ],
    ]);
  },
  knight: (L, dot, s, l) => {
    dot(1.8);
    L([
      [
        [-s - l * 0.5, s + l],
        [-s - l * 0.5, -s * 0.4],
        [-s + l * 0.4, -s * 0.4],
      ],
      [
        [s + l * 0.5, -s - l],
        [s + l * 0.5, s * 0.4],
        [s - l * 0.4, s * 0.4],
      ],
    ]);
  },
  bishop: (L, dot, s, l) => {
    dot(1.8);
    L(
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([u, v]) => [
        [u * s * 0.8, v * s * 0.8],
        [u * (s * 0.8 + l * 0.8), v * (s * 0.8 + l * 0.8)],
      ]),
    );
  },
  rook: (L, dot, s, l) => {
    dot(1.8);
    L(
      [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ].map(([u, v]) => [
        [u * s, v * s],
        [u * (s + l * 1.2), v * (s + l * 1.2)],
      ]),
      3.2,
    );
  },
  queen: (L, dot, s, l) => {
    dot(1.8);
    L(
      [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ].map(([u, v]) => [
        [u * s, v * s],
        [u * (s + l), v * (s + l)],
      ]),
    );
    L(
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([u, v]) => [
        [u * s * 0.85, v * s * 0.85],
        [u * (s * 0.85 + l * 0.35), v * (s * 0.85 + l * 0.35)],
      ]),
      2,
    );
  },
  king: (L, dot, s, _l, S) => {
    dot(2.2);
    const r = s + 7 * S;
    const arc = (a: number, b: number): [number, number][] =>
      Array.from({ length: 9 }, (_, i) => {
        const q = a + ((b - a) * i) / 8;
        return [Math.sin(q) * r, -Math.cos(q) * r];
      });
    L([arc(-0.75, 0.75), arc(1.3, 2.1), arc(-2.1, -1.3), arc(2.7, 3.58)]);
  },
};
function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
  g.fill();
}
