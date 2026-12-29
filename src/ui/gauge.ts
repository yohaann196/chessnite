import type { Actor } from '../actors/actor';
import type { Game, Marker } from '../core/game';
import { getSheet, tint } from './chart';
import { path } from './icons';
import { FACE } from './sheet';
import { TONE, ui } from './state';

const DEG = 180 / Math.PI,
  SHADE = 'rgba(10,11,9,.8)',
  NAMES: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
/** Degrees from north, clockwise, for a direction on the ground. */
const bearing = (dx: number, dz: number) => (Math.atan2(dx, -dz) * DEG + 360) % 360;

function fit(c: HTMLCanvasElement): [CanvasRenderingContext2D, number, number, number] {
  const d = Math.min(2, devicePixelRatio || 1),
    w = c.clientWidth,
    h = c.clientHeight;
  if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
    c.width = Math.round(w * d);
    c.height = Math.round(h * d);
  }
  const g = c.getContext('2d')!;
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, w, h);
  return [g, w, h, d];
}
function sign(g: CanvasRenderingContext2D, id: string, x: number, y: number, size: number, color: string, alpha = 1) {
  const p = path(id);
  if (!p) return;
  g.save();
  g.globalAlpha = alpha;
  g.translate(x - size / 2, y - size / 2);
  g.scale(size / 1000, size / 1000);
  g.lineJoin = 'round';
  g.lineWidth = 170;
  g.strokeStyle = SHADE;
  g.stroke(p);
  g.fillStyle = color;
  g.fill(p, 'evenodd');
  g.restore();
}
/** What is worth knowing about nearby, besides people. */
const around = (g: Game): Marker[] => (g.mode?.markers?.() ?? []).filter((m) => m.near);
let marks: Marker[] = [],
  marksT = 0;
/** Asking for them builds a list, so not every frame. */
function markers(g: Game, now: number) {
  if (now - marksT > 200) {
    marksT = now;
    marks = around(g);
  }
  return marks;
}

/** A strip of the horizon: directions, and what lies that way. */
export function drawCompass(c: HTMLCanvasElement, game: Game, now: number) {
  const p = game.mode?.watched ?? game.sim.player;
  if (!p) return;
  const [g, w, h] = fit(c),
    rem = parseFloat(getComputedStyle(c).fontSize),
    /** pixels for a degree */ s = w / 130,
    head = (180 - (p === game.sim.player ? game.rig.yaw : p.yaw) * DEG + 720) % 360,
    X = (b: number) => w / 2 + (((((b - head) % 360) + 540) % 360) - 180) * s,
    line = h * 0.62;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.lineWidth = 1;
  for (let b = Math.ceil((head - 66) / 5) * 5; b <= head + 66; b += 5) {
    const d = ((b % 360) + 360) % 360,
      x = Math.round(X(d)) + 0.5,
      name = NAMES[d],
      far = Math.min(1, Math.max(0, 1.25 - Math.abs(x - w / 2) / (w * 0.42)));
    g.globalAlpha = far;
    g.strokeStyle = SHADE;
    g.lineWidth = 3;
    const l = name ? 0.5 : d % 15 ? 0.22 : 0.36;
    g.beginPath();
    g.moveTo(x, line);
    g.lineTo(x, line + rem * l);
    g.stroke();
    g.strokeStyle = name ? '#f1f0ea' : 'rgba(232,232,227,.7)';
    g.lineWidth = name ? 1.5 : 1;
    g.stroke();
    if (name || d % 15 === 0) {
      const t = name ?? String(d);
      g.font = name ? `600 ${rem * 1.02}px ${FACE}` : `500 ${rem * 0.72}px ${FACE}`;
      g.lineWidth = 3;
      g.lineJoin = 'round';
      g.strokeStyle = 'rgba(10,11,9,.6)';
      g.strokeText(t, x, line - rem * 0.32);
      g.fillStyle = name ? '#f1f0ea' : 'rgba(232,232,227,.78)';
      g.fillText(t, x, line - rem * 0.32);
    }
  }
  g.globalAlpha = 1;
  // where one looks
  g.fillStyle = '#f1f0ea';
  g.beginPath();
  g.moveTo(w / 2, line + rem * 0.62);
  g.lineTo(w / 2 - rem * 0.24, line + rem * 1);
  g.lineTo(w / 2 + rem * 0.24, line + rem * 1);
  g.fill();
  const y = line + rem * 0.28,
    put = (x: number, z: number, id: string, col: string, dim = false) => {
      const b = X(bearing(x - p.pos.x, z - p.pos.z)),
        a = Math.max(rem * 0.6, Math.min(w - rem * 0.6, b));
      sign(g, id, a, y, rem * 0.92, col, dim ? 0.5 : 1);
    };
  for (const m of markers(game, now)) put(m.x, m.z, m.icon, tint(m), m.dim);
  for (const a of game.sim.actors) if (a.alive && a !== p && p.hostile(a) && a.has('mark')) put(a.pos.x, a.pos.z, 'foe', TONE.foe);
}

// ---------------------------------------------------------------- the small map
/** half the width of the print, in metres */
const HALF = 470;
let print: HTMLCanvasElement | ImageBitmap | null = null,
  made: Promise<void> | null = null;
/** Prints the ground for it, which takes a moment: behind the loading page, or the first steps in the field would stutter. */
export const printMini = () =>
  (made ??= getSheet()
    .then(async (s) => {
      const k0 = ui.device.value === 'touch' ? 1.25 : 1.7,
        n = Math.round(HALF * 2 * k0),
        c = document.createElement('canvas');
      c.width = c.height = n;
      s.draw(c.getContext('2d')!, n, n, { x: 0, z: 0, k: k0 }, { fine: 0, names: false, grid: true });
      print = await createImageBitmap(c).catch(() => c);
    })
    .catch(() => {
      made = null;
    }));
const shown = (p: Actor, a: Actor) => {
  const d = a.dist(p.pos);
  return d < 90 && (a.has('mark') || (a.lastFire < 2.5 && a.gun.w.loud > 40) || (a.alert && d < 40));
};
let span = 120;
/** Whoever plays is in the middle, and what is in front of them is up. */
export function drawMini(c: HTMLCanvasElement, game: Game, now: number, dt: number) {
  const p = game.mode?.watched ?? game.sim.player;
  if (!p) return;
  const [g, w, h] = fit(c),
    air = p.moveMode === 'dive' || p.moveMode === 'glide' || !!ui.dropping.value,
    want = air ? 330 : 125;
  span += (want - span) * Math.min(1, dt * 3);
  const k = w / span,
    yaw = p === game.sim.player ? game.rig.yaw : p.yaw,
    turn = yaw + Math.PI,
    cs = Math.cos(turn),
    sn = Math.sin(turn),
    // a place on the ground, on the small map
    on = (x: number, z: number): [number, number] => {
      const a = (x - p.pos.x) * k,
        b = (z - p.pos.z) * k;
      return [w / 2 + a * cs - b * sn, h * 0.6 + a * sn + b * cs];
    },
    rem = parseFloat(getComputedStyle(c).fontSize);
  g.fillStyle = '#1d211a';
  g.fillRect(0, 0, w, h);
  if (!print) void printMini();
  g.save();
  g.translate(w / 2, h * 0.6);
  g.rotate(turn);
  g.scale(k, k);
  g.translate(-p.pos.x, -p.pos.z);
  if (print) {
    g.imageSmoothingQuality = 'medium';
    g.drawImage(print, -HALF, -HALF, HALF * 2, HALF * 2);
  }
  const z = ui.circle.value;
  if (z) {
    if (z.r > 0) {
      g.beginPath();
      g.arc(p.pos.x, p.pos.z, span * 1.2, 0, Math.PI * 2);
      g.arc(z.x, z.z, z.r, 0, Math.PI * 2, true);
      g.fillStyle = 'rgba(160,44,28,.34)';
      g.fill();
      g.strokeStyle = TONE.foe;
      g.lineWidth = 2 / k;
      g.beginPath();
      g.arc(z.x, z.z, z.r, 0, Math.PI * 2);
      g.stroke();
    }
    if (z.nr > 0) {
      g.strokeStyle = '#f1f0ea';
      g.lineWidth = 1.5 / k;
      g.beginPath();
      g.arc(z.nx, z.nz, z.nr, 0, Math.PI * 2);
      g.stroke();
      // the straight way in
      const d = Math.hypot(p.pos.x - z.nx, p.pos.z - z.nz);
      if (d > z.nr) {
        g.setLineDash([5 / k, 4 / k]);
        g.beginPath();
        g.moveTo(p.pos.x, p.pos.z);
        g.lineTo(z.nx, z.nz);
        g.stroke();
        g.setLineDash([]);
      }
    }
  }
  g.restore();
  const edge = rem * 0.7,
    put = (x: number, y: number, id: string, col: string, stay: boolean, dim = false, size = 1) => {
      let [a, b] = on(x, y);
      if (a < edge || b < edge || a > w - edge || b > h - edge) {
        if (!stay) return;
        // along the line from the middle, so that it shows the right way
        const f = Math.min(
          (w / 2 - edge) / Math.abs(a - w / 2 || 1e-6),
          ((b < h * 0.6 ? h * 0.6 : h * 0.4) - edge) / Math.abs(b - h * 0.6 || 1e-6),
        );
        a = w / 2 + (a - w / 2) * f;
        b = h * 0.6 + (b - h * 0.6) * f;
      }
      sign(g, id, a, b, rem * size, col, dim ? 0.55 : 1);
    };
  for (const m of markers(game, now)) put(m.x, m.z, m.icon, tint(m), true, m.dim);
  const dot = (a: Actor, col: string, r: number) => {
    const [x, y] = on(a.pos.x, a.pos.z);
    if (x < 3 || y < 3 || x > w - 3 || y > h - 3) return;
    g.beginPath();
    g.arc(x, y, r + 1.5, 0, 7);
    g.fillStyle = SHADE;
    g.fill();
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = col;
    g.fill();
  };
  for (const a of game.sim.actors) {
    if (a === p || !a.alive || a.kind === 'npc' || a.hidden) continue;
    if (p.hostile(a)) {
      if (shown(p, a)) dot(a, TONE.foe, a.kind === 'boss' ? 5 : 3.4);
    } else if (a.team === p.team) dot(a, TONE.own, 3.4);
  }
  // oneself, and north
  g.save();
  g.translate(w / 2, h * 0.6);
  g.beginPath();
  g.moveTo(0, -rem * 0.62);
  g.lineTo(rem * 0.42, rem * 0.46);
  g.lineTo(0, rem * 0.2);
  g.lineTo(-rem * 0.42, rem * 0.46);
  g.closePath();
  g.lineJoin = 'round';
  g.lineWidth = 3;
  g.strokeStyle = SHADE;
  g.stroke();
  g.fillStyle = '#f1f0ea';
  g.fill();
  g.restore();
}
