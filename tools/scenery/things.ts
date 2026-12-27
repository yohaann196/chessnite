/** What the game hands out, throws up and stands on: trunks, bottles, coins, the airship, build pieces, garden chess. */
import { type Kit, P, type Paint, type Plan, type V3 } from './kit.ts';
import { beam, BRASS, IRON, shadeOf } from './parts.ts';
import { text } from './shell.ts';
import { OAKEN } from './village.ts';

const iron = P('paint', IRON),
  brass = P('paint', BRASS),
  oak = P('planks', OAKEN),
  paper = P('stucco', '#efe6cf');

// ------------------------------------------------------------------ to open and pick up
/** Travelling trunk. Everything above 52 cm is the lid. */
export const chestbase: Plan = (k) => {
  const w = 1.12,
    d = 0.62,
    wood = P('planks', '#7d5a3a', { u: 0.7 }),
    skin = P('cloth', '#5d4a34'),
    strap = P('cloth', '#33261a');
  k.box([w, 0.44, d], [0, 0.27, 0], skin, { skip: 'Y', fix: true });
  k.box([w - 0.06, 0.02, d - 0.06], [0, 0.12, 0], wood);
  for (const s of [-1, 1]) {
    k.box([w - 0.05, 0.4, 0.02], [0, 0.3, s * (d / 2 - 0.02)], wood);
    k.box([0.02, 0.4, d - 0.05], [s * (w / 2 - 0.02), 0.3, 0], wood);
    k.box([w + 0.02, 0.06, 0.05], [0, 0.08, s * (d / 2)], wood);
    k.box([w + 0.02, 0.05, 0.03], [0, 0.475, s * (d / 2 + 0.005)], wood);
    k.box([0.05, 0.05, d + 0.02], [s * (w / 2), 0.475, 0], wood);
    k.box([0.05, 0.06, d + 0.02], [s * (w / 2), 0.08, 0], wood);
    if (k.lod < 2) {
      for (const z of [-1, 1]) {
        k.box([0.1, 0.1, 0.1], [s * (w / 2 - 0.035), 0.08, z * (d / 2 - 0.035)], brass);
        k.box([0.08, 0.07, 0.08], [s * (w / 2 - 0.022), 0.47, z * (d / 2 - 0.022)], brass);
        k.box([0.06, 0.44, 0.022], [s * 0.33, 0.27, z * (d / 2 + 0.006)], strap);
      }
      k.rod([s * (w / 2 + 0.035), 0.31, -0.11], [s * (w / 2 + 0.035), 0.31, 0.11], 0.016, strap, 6, true);
    }
  }
  if (k.lod < 2) {
    k.box([0.15, 0.13, 0.03], [0, 0.42, d / 2 + 0.012], brass);
    // books, letters and straw
    k.box([0.98, 0.16, 0.48], [0, 0.2, 0], P('thatch', '#c9b27c'));
    [['#6a2b23', -0.3, 18], ['#2f4434', -0.02, -12], ['#33415a', 0.27, 6]].forEach(([c, x, r], i) =>
      k.box([0.21, 0.055 + i * 0.01, 0.29], [x as number, 0.31, 0.02 * i], P('cloth', c as string), { ry: r as number }),
    );
    k.box([0.24, 0.012, 0.17], [0.08, 0.352, -0.06], paper, { ry: 30 });
  }
  // the lid
  const lid: [number, number][] = [],
    n = k.lod === 0 ? 9 : 5;
  for (let i = 0; i <= n; i++) {
    const a = (Math.PI * i) / n;
    lid.push([Math.cos(a) * (d / 2 + 0.005), 0.56 + Math.sin(a) * 0.2]);
  }
  for (let i = 0; i < n; i++) {
    const [a, b] = [lid[i], lid[i + 1]];
    k.poly([[-w / 2, a[1], a[0]], [w / 2, a[1], a[0]], [w / 2, b[1], b[0]], [-w / 2, b[1], b[0]]], skin, { cut: false });
    k.poly([[-w / 2 + 0.02, b[1] - 0.025, b[0] * 0.93], [w / 2 - 0.02, b[1] - 0.025, b[0] * 0.93], [w / 2 - 0.02, a[1] - 0.025, a[0] * 0.93], [-w / 2 + 0.02, a[1] - 0.025, a[0] * 0.93]], P('cloth', '#8a7a5e'), { cut: false });
    if (k.lod < 2)
      for (const s of [-1, 1]) {
        const o = 1.03;
        k.poly([[s * 0.33 - 0.03, a[1] + 0.012, a[0] * o], [s * 0.33 + 0.03, a[1] + 0.012, a[0] * o], [s * 0.33 + 0.03, b[1] + 0.012, b[0] * o], [s * 0.33 - 0.03, b[1] + 0.012, b[0] * o]], strap, { cut: false });
      }
  }
  for (const s of [-1, 1]) {
    k.poly(lid.map(([z, y]): V3 => [(s * w) / 2, y, z]).sort((a, b) => (s > 0 ? b[2] - a[2] : a[2] - b[2])), skin, { cut: false });
    k.box([w + 0.02, 0.045, 0.035], [0, 0.553, s * (d / 2 + 0.005)], wood);
    k.box([0.05, 0.045, d + 0.02], [(s * w) / 2, 0.553, 0], wood);
    if (k.lod < 2) for (const z of [-1, 1]) k.box([0.08, 0.06, 0.08], [s * (w / 2 - 0.022), 0.56, z * (d / 2 - 0.022)], brass);
  }
  k.box([w - 0.04, 0.02, 0.09], [0, 0.765, 0], wood);
  if (k.lod < 2) k.box([0.09, 0.11, 0.022], [0, 0.575, d / 2 + 0.03], brass);
};
const bottle = (k: Kit, prof: [number, number][], glass: Paint, label: string, y: number, h: number, r: number) => {
  k.lathe(prof, [0, 0, 0], glass, 18, { cut: false });
  const top = prof.at(-1)![1];
  k.lathe([[0.034, top - 0.02], [0.037, top + 0.05], [0, top + 0.055]], [0, 0, 0], P('bark', '#d9b48a', { u: 0.3 }), 10);
  k.lathe([[r + 0.003, y], [r + 0.003, y + h]], [0, 0, 0], paper, 18);
  if (k.lod < 2) {
    k.at(0, y + h * 0.42, r + 0.006, 0, () => text(k, label, h * 0.26, P('flat', '#2a241b'), 'serif', r * 1.25));
    k.at(0, y + h * 0.42, -r - 0.006, 180, () => text(k, label, h * 0.26, P('flat', '#2a241b'), 'serif', r * 1.25));
  }
};
export const potion_mini: Plan = (k) =>
    bottle(k, [[0, 0], [0.085, 0], [0.09, 0.012], [0.09, 0.15], [0.075, 0.18], [0.036, 0.2], [0.032, 0.25], [0.04, 0.255], [0.04, 0.275], [0.03, 0.28]], P('glass', '#6b3f1c'), 'TONIC', 0.04, 0.09, 0.09),
  potion_big: Plan = (k) =>
    bottle(k, [[0, 0], [0.12, 0], [0.128, 0.015], [0.128, 0.3], [0.1, 0.36], [0.045, 0.4], [0.036, 0.5], [0.048, 0.505], [0.048, 0.53], [0.034, 0.54]], P('glass', '#2f5a3c'), 'DR JEKYLL', 0.1, 0.14, 0.128),
  potion_red: Plan = (k) => {
    const p = P('paint', '#ebe7db');
    k.box([0.46, 0.28, 0.24], [0, 0.15, 0], p);
    k.box([0.48, 0.03, 0.26], [0, 0.215, 0], P('paint', '#d9d4c6'));
    k.box([0.2, 0.02, 0.035], [0, 0.34, 0], iron);
    for (const s of [-1, 1]) {
      k.box([0.018, 0.06, 0.03], [s * 0.09, 0.31, 0], iron);
      const g = P('flat', '#2f7a4c');
      k.box([0.12, 0.036, 0.006], [0, 0.125, s * 0.122], g);
      k.box([0.036, 0.12, 0.006], [0, 0.125, s * 0.122], g);
    }
    k.at(-0.15, 0.24, 0.132, 0, () => text(k, 'FIRST', 0.035, P('flat', '#2f7a4c'), 'sans'));
    k.at(0.15, 0.24, 0.132, 0, () => text(k, 'AID', 0.035, P('flat', '#2f7a4c'), 'sans'));
  };
const sovereign = P('paint', '#c79a3e');
const stack = (k: Kit, x: number, z: number, n: number, y = 0) => {
  for (let i = 0; i < n; i++) k.lathe([[0.085, 0], [0.09, 0.004], [0.09, 0.016], [0.085, 0.02], [0, 0.02]], [x + Math.sin(i * 5 + x * 9) * 0.01, y + i * 0.021, z + Math.cos(i * 7) * 0.01], sovereign, 14);
};
export const coinpile: Plan = (k) => {
    for (const [x, z, n] of [[0, 0, 8], [0.2, 0.07, 5], [-0.16, 0.17, 3], [0.05, -0.2, 6], [-0.19, -0.1, 2], [0.24, -0.16, 1]]) stack(k, x, z, n);
    k.lathe([[0.09, 0], [0.09, 0.018], [0, 0.018]], [-0.33, 0.012, 0.03], sovereign, 14, { rx: 8 });
  },
  coin: Plan = (k) => {
    k.lathe([[0, -0.014], [0.16, -0.014], [0.17, -0.008], [0.17, 0.008], [0.16, 0.014], [0.14, 0.014], [0.137, 0.008], [0, 0.008]], [0, 0.3, 0], sovereign, 28, { rx: 90 });
  },
  key: Plan = (k) => {
    k.lathe([[0.1, -0.018], [0.13, 0], [0.1, 0.018], [0.075, 0], [0.1, -0.018]], [0, 0.62, 0], brass, 20, { rx: 90 });
    k.rod([0, 0.5, 0], [0, 0.08, 0], 0.022, brass, 9, true);
    k.lathe([[0.034, 0], [0.04, 0.02], [0.034, 0.04]], [0, 0.45, 0], brass, 10);
    k.box([0.11, 0.05, 0.022], [0.06, 0.13, 0], brass);
    k.box([0.075, 0.035, 0.022], [0.045, 0.21, 0], brass);
  },
  /** papers, rolled and tied */
  scroll: Plan = (k) => {
    k.at(0, 0.26, 0, 0, () => {
      k.lathe([[0, -0.24], [0.05, -0.24], [0.052, 0.24], [0, 0.24]], [0, 0, 0], paper, 14, { rz: 32 });
      k.lathe([[0.055, -0.03], [0.058, 0], [0.055, 0.03]], [0, 0, 0], P('cloth', '#8b2a22'), 14, { rz: 32 });
    });
  };

// ------------------------------------------------------------------ in the air
/** The airship that brings everyone in, nose towards +z. */
export const airship: Plan = (k) => {
  const L = 38,
    R = 4.6,
    hull = P('cloth', '#d8cfbb', { u: 2 }),
    dark = P('cloth', '#8f5a3a', { u: 2 }),
    seg = [28, 18, 10][k.lod],
    n = [22, 12, 7][k.lod],
    prof: [number, number][] = [],
    at = (t: number) => R * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.82)), 0.62);
  for (let i = 0; i <= n; i++) prof.push([Math.max(0.001, at(i / n)), L / 2 - (i / n) * L]);
  const up = prof.map(([r, h]): [number, number] => [r, h]).reverse();
  k.lathe(up, [0, 0, 0], hull, seg, { rx: 90, cut: false });
  if (k.lod < 2)
    for (const t of [0.12, 0.26, 0.42, 0.58, 0.74, 0.88]) k.lathe([[at(t) + 0.015, -0.09], [at(t) + 0.05, 0], [at(t) + 0.015, 0.09]], [0, 0, L / 2 - t * L], dark, seg, { rx: 90 });
  for (let i = 0; i < 4; i++)
    k.at(0, 0, -L / 2 + 5.2, 0, () => {
      const a = (i * 90 * Math.PI) / 180,
        c = Math.cos(a),
        s = Math.sin(a),
        pt = (r: number, z: number, o: number): V3 => [c * r - s * o, s * r + c * o, z],
        o: [number, number][] = [[1.7, 1.6], [4.6, -1.2], [5.0, -4.2], [1.0, -4.0]];
      for (const e of [-1, 1]) {
        const f = o.map(([r, z]) => pt(r, z, e * 0.07));
        k.poly(e > 0 ? f : f.reverse(), dark, { cut: false });
      }
    });
  // gondola
  const w = P('timber', '#6e4a2c'),
    y = -R - 1.35;
  k.box([1.9, 0.95, 7.4], [0, y, 1], w);
  k.box([2.0, 0.09, 7.6], [0, y - 0.48, 1], P('paint', BRASS));
  k.box([2.0, 0.09, 7.6], [0, y + 0.5, 1], P('paint', BRASS));
  k.box([1.8, 0.75, 7.0], [0, y + 0.88, 1], P('glass', '#6d6250', { g: 0.35 }));
  k.box([2.1, 0.12, 7.7], [0, y + 1.32, 1], w);
  if (k.lod < 2) {
    for (let i = 0; i <= 8; i++) for (const s of [-1, 1]) k.box([0.07, 0.76, 0.07], [s * 0.91, y + 0.88, -2.5 + i * 0.875], w);
    for (const z of [-2.2, 1, 4.2]) for (const s of [-1, 1]) k.rod([s * 0.9, y + 1.3, z], [s * 2.1, -R + 0.55, z], 0.03, iron, 5);
  }
  for (const s of [-1, 1]) {
    k.rod([s * 0.9, y + 0.3, -1.2], [s * 3.1, y + 0.7, -1.2], 0.08, iron, 6);
    k.lathe([[0.12, -1.0], [0.42, -0.7], [0.46, 0.5], [0.3, 0.95], [0, 1.05]], [s * 3.2, y + 0.7, -1.2], P('paint', '#3c4a44'), 12, { rx: 90 });
    if (k.lod < 2) for (const a of [20, 80, 140]) k.box([0.13, 2.6, 0.04], [s * 3.2, y + 0.7, -2.3], w, { rz: a });
  }
  if (k.lod < 2) for (const s of [-1, 1]) k.at(s * (R - 0.02), 0.35, 1.5, s * 90, () => text(k, 'ALBATROSS', 1.5, P('flat', '#4a3a2a'), 'serif', 11));
};
/** Crate under a parachute. */
export const airdrop: Plan = (k) => {
  k.box([1.35, 0.95, 1.0], [0, 0.55, 0], P('planks', '#a58a5f'), { fix: true });
  for (const x of [-0.5, 0.5]) k.box([0.12, 1.0, 1.06], [x, 0.55, 0], P('timber', '#8a6f4a'));
  for (const s of [-1, 1]) {
    k.box([1.42, 0.12, 0.06], [0, 0.95, s * 0.5], P('timber', '#8a6f4a'));
    k.box([1.42, 0.12, 0.06], [0, 0.14, s * 0.5], P('timber', '#8a6f4a'));
    if (k.lod < 2) k.at(0, 0.5, s * 0.512, s > 0 ? 0 : 180, () => text(k, 'SUPPLIES', 0.17, P('flat', '#2a251c'), 'sans'));
  }
  const g = [20, 14, 8][k.lod],
    R = 2.7,
    Y = 5.2,
    d = (t: number, a: number): V3 => {
      const r = R * Math.sin((t * Math.PI) / 2) * (1 - 0.05 * (1 - Math.abs(Math.cos((a * g) / 2)))),
        h = 1.75 * Math.cos((t * Math.PI) / 2);
      return [Math.cos(a) * r, Y + h, Math.sin(a) * r];
    };
  for (let i = 0; i < g; i++) {
    const a = (i / g) * 2 * Math.PI,
      b = ((i + 1) / g) * 2 * Math.PI,
      c = P('cloth', i % 2 ? '#d9cfba' : '#a5432c', { u: 1.5 });
    for (let j = 0; j < 4; j++) {
      const q = [d(j / 4, a), d((j + 1) / 4, a), d((j + 1) / 4, b), d(j / 4, b)];
      if (j === 0) q.pop();
      k.poly([...q].reverse(), c, { cut: false });
      k.poly(q.map(([x, y, z]): V3 => [x * 0.985, y - 0.03, z * 0.985]), c, { cut: false });
    }
    if (k.lod < 2 && i % 2 === 0) k.rod(d(1, a), [Math.cos(a) * 0.5, 1.05, Math.sin(a) * 0.4], 0.012, P('cloth', '#cfc6b2'), 3);
  }
};

// ------------------------------------------------------------------ what players build: 4 m wide, 3.2 m high
const timber = P('planks', '#b99a70'),
  timber2 = P('planks', '#a58660'),
  up1 = P('planks', '#b99a70', { t: true }),
  up2 = P('planks', '#a58660', { t: true });
export const bwall_w: Plan = (k) => {
    for (let i = 0; i < 16; i++) k.box([0.243, 3.1, 0.045], [-1.875 + i * 0.25, 1.6, 0.035 + (i % 3) * 0.004], i % 3 ? up1 : up2);
    for (const x of [-1.93, 0, 1.93]) k.box([0.12, 3.2, 0.1], [x, 1.6, -0.035], P('timber', '#a4845c'), { fix: true });
    for (const y of [0.07, 1.6, 3.13]) k.box([4, 0.13, 0.1], [0, y, -0.04], P('timber', '#a4845c'));
    if (k.lod < 2) for (const s of [-1, 1]) beam(k, [s * 1.85, 0.15, -0.045], [s * 0.1, 1.5, -0.045], 0.1, 0.07, P('timber', '#9c7c55'));
  },
  bfloor_w: Plan = (k) => {
    for (let i = 0; i < 14; i++) k.box([0.278, 0.05, 4], [-1.857 + i * 0.2857, -0.025, 0], i % 3 ? timber : timber2, { fix: true });
    for (const x of [-1.9, -0.65, 0.65, 1.9]) k.box([0.09, 0.17, 3.98], [x, -0.135, 0], P('timber', '#94754e'));
    for (const z of [-1.95, 1.95]) k.box([3.98, 0.17, 0.08], [0, -0.135, z], P('timber', '#94754e'));
  },
  bramp_w: Plan = (k) => {
    slope(k, (l) => {
      for (let i = 0; i < 18; i++) k.box([3.9, 0.05, l / 18 - 0.012], [0, -0.02, l / 2 - ((i + 0.5) * l) / 18], i % 3 ? timber : timber2, { fix: true });
      for (const x of [-1.85, 0, 1.85]) k.box([0.1, 0.22, l], [x, -0.15, 0], P('timber', '#94754e'), { fix: true });
      if (k.lod < 2) for (let i = 0; i < 9; i++) k.box([3.4, 0.03, 0.05], [0, 0.018, l / 2 - ((i + 0.7) * l) / 9], P('timber', '#8a6c48'));
    });
  };
const brick = P('brick', '#ffffff'),
  coping = P('slab', '#d9d3c6');
const slope = (k: Kit, f: (l: number) => void) => k.at(0, 1.6, 0, 0, () => f(Math.hypot(4, 3.2)), (Math.atan2(3.2, 4) * 180) / Math.PI);
export const bwall_s: Plan = (k) => {
    k.box([4, 3.08, 0.26], [0, 1.54, 0], brick, { fix: true });
    k.box([4.02, 0.13, 0.34], [0, 3.14, 0], coping);
    for (const x of [-1.86, 1.86]) k.box([0.3, 3.08, 0.33], [x, 1.54, 0], brick, { fix: true });
    k.box([4.01, 0.22, 0.32], [0, 0.11, 0], P('concrete', '#c9c3b6'));
  },
  bfloor_s: Plan = (k) => {
    k.box([4, 0.1, 4], [0, -0.05, 0], P('slab', '#e4ded0'), { fix: true });
    k.box([3.96, 0.16, 3.96], [0, -0.17, 0], brick, { fix: true });
  },
  bramp_s: Plan = (k) =>
    slope(k, (l) => {
      k.box([3.96, 0.09, l], [0, -0.03, 0], P('slab', '#e4ded0'), { fix: true });
      k.box([3.9, 0.22, l], [0, -0.17, 0], brick, { fix: true });
      if (k.lod < 2) for (let i = 0; i < 10; i++) k.box([3.5, 0.03, 0.06], [0, 0.02, l / 2 - ((i + 0.6) * l) / 10], P('slab', '#cfc8b8'));
    });
const sheet = P('corrugated', '#dfe0dc'),
  angle = P('paint', '#56605e');
export const bwall_m: Plan = (k) => {
    k.box([3.9, 3.06, 0.05], [0, 1.6, 0.03], sheet, { fix: true });
    for (const x of [-1.93, 0, 1.93]) k.box([0.12, 3.2, 0.14], [x, 1.6, -0.03], angle, { fix: true });
    for (const y of [0.06, 1.6, 3.14]) k.box([4, 0.11, 0.13], [0, y, -0.03], angle);
    if (k.lod < 2) for (const s of [-1, 1]) for (const y of [0.35, 0.95, 1.95, 2.55, 2.95]) k.lathe([[0.022, 0], [0.018, 0.014], [0, 0.018]], [s * 1.6, y, 0.055], angle, 6, { rx: 90 });
  },
  bfloor_m: Plan = (k) => {
    k.box([4, 0.05, 4], [0, -0.025, 0], P('plating', '#cfd2cf'), { fix: true });
    for (const x of [-1.93, -0.65, 0.65, 1.93]) k.box([0.1, 0.18, 3.98], [x, -0.14, 0], angle);
    for (const z of [-1.94, 1.94]) k.box([3.98, 0.18, 0.1], [0, -0.14, z], angle);
  },
  bramp_m: Plan = (k) =>
    slope(k, (l) => {
      k.box([3.86, 0.05, l], [0, 0, 0], P('plating', '#cfd2cf'), { fix: true });
      for (const x of [-1.93, 1.93]) k.box([0.1, 0.3, l], [x, -0.08, 0], angle, { fix: true });
      for (const z of [-1.7, 0, 1.7]) k.box([3.8, 0.14, 0.1], [0, -0.1, z], angle);
    });

// ------------------------------------------------------------------ what the captain brings up
const hull = P('paint', '#5f716b'),
  rib = P('paint', '#4c5a55');
const rivets = (k: Kit, a: V3, b: V3, n: number, rx: number, ry = 0) => {
  if (k.lod) return;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    k.at(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, ry, () => k.lathe([[0.03, 0], [0.024, 0.018], [0, 0.026]], [0, 0, 0], rib, 6, { rx }));
  }
};
export const conj_tower: Plan = (k) => {
    k.lathe([[1.0, -0.4], [1.0, 0.1], [0.94, 0.14], [0.94, 2.5], [1.0, 2.54], [1.0, 2.66], [0.9, 2.72], [0.5, 2.95], [0.46, 3.1], [0, 3.14]], [0, 0, 0], hull, [26, 16, 9][k.lod], { cut: true });
    for (let i = 0; i < 4; i++)
      k.at(0, 1.75, 0, i * 90, () => {
        k.lathe([[0.3, 0], [0.3, 0.07], [0.22, 0.09], [0.2, 0.03]], [0, 0, 0.92], rib, 16, { rx: 90 });
        k.lathe([[0.21, 0], [0, 0.03]], [0, 0, 0.94], P('glass', '#ffd58a', { g: 0.7 }), 14, { rx: 90 });
      });
    for (const y of [0.3, 1.2, 2.35]) for (let i = 0; i < 20; i++) if (!k.lod) k.at(0, y, 0, i * 18, () => k.lathe([[0.03, 0], [0.024, 0.018], [0, 0.026]], [0, 0, 0.94], rib, 5, { rx: 90 }));
  },
  conj_rampart: Plan = (k) => {
    k.box([9.2, 3.3, 0.16], [0, 1.2, 0], hull, { fix: true });
    for (let i = 0; i <= 6; i++) for (const s of [-1, 1]) k.box([0.12, 3.3, 0.2], [-4.5 + i * 1.5, 1.2, s * 0.17], rib, { fix: true });
    for (const y of [-0.3, 1.1, 2.78]) for (const s of [-1, 1]) k.box([9.2, 0.13, 0.16], [0, y, s * 0.15], rib);
    for (const s of [-1, 1])
      k.at(0, 0, 0, s > 0 ? 0 : 180, () => {
        k.lathe([[0.56, 0], [0.56, 0.1], [0.46, 0.12], [0.44, 0.05], [0, 0.07]], [0, 1.95, 0.1], rib, 22, { rx: 90 });
        k.lathe([[0.2, -0.02], [0.225, 0], [0.2, 0.02], [0.18, 0], [0.2, -0.02]], [0, 1.95, 0.24], brass, 16, { rx: 90 });
        for (const a of [0, 60, 120]) k.box([0.4, 0.025, 0.025], [0, 1.95, 0.24], brass, { rz: a });
        for (let i = 0; i < 6; i++) for (const y of [0.4, 1.7]) rivets(k, [-3.75 + i * 1.5 - 0.6, y, 0.08], [-3.75 + i * 1.5 + 0.6, y, 0.08], 5, 90);
      });
  };

// ------------------------------------------------------------------ gardens and streets
const light = P('marble', '#efe9dc'),
  basalt = P('granite', '#5b5753');
/** Garden chess: a paved board of eight by eight metres. */
export const chessboard: Plan = (k) => {
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) k.box([0.985, 0.12, 0.985], [-3.5 + i, 0.04, -3.5 + j], (i + j) % 2 ? basalt : light, { cut: false, skip: k.lod ? 'yxXzZ' : 'y' });
  for (const s of [-1, 1]) {
    k.box([9.1, 0.2, 0.55], [0, 0.03, s * 4.28], P('slab', '#d8d0bf'), { fix: true });
    k.box([0.55, 0.2, 8], [s * 4.28, 0.03, 0], P('slab', '#d8d0bf'), { fix: true });
    for (const z of [-1, 1]) k.scan('planter_pot_clay', s * 4.9, 0.02, z * 4.9, z * 30, { s: 1.5, far: 2 });
    k.at(s * 5.5, 0, 0, s * 90 + 180, () => seat(k));
  }
  if (k.solid) k.cbox([9.1, 0.3, 9.1], [0, -0.03, 0]);
};
/** Cast-iron park bench, looking towards +z. */
export const seat: Plan = (k) => {
  const w = P('planks', '#7f6a4c');
  for (const s of [-1, 1])
    k.at(s * 0.78, 0, 0, 0, () => {
      k.rod([0, 0, 0.24], [0, 0.42, 0.2], 0.022, iron, 6);
      k.rod([0, 0, -0.26], [0, 0.42, -0.16], 0.022, iron, 6);
      k.rod([0, 0.42, 0.22], [0, 0.42, -0.18], 0.022, iron, 6);
      k.rod([0, 0.42, -0.18], [0, 0.88, -0.32], 0.022, iron, 6);
      if (k.lod < 2) {
        k.rod([0, 0.42, 0.22], [0, 0.63, 0.2], 0.018, iron, 6);
        k.rod([0, 0.63, 0.22], [0, 0.63, -0.24], 0.022, iron, 6, true);
      }
    });
  for (let i = 0; i < 4; i++) k.box([1.75, 0.03, 0.085], [0, 0.45, 0.17 - i * 0.105], w);
  for (let i = 0; i < 3; i++) k.box([1.75, 0.085, 0.028], [0, 0.56 + i * 0.13, -0.205 - i * 0.04], w, { rx: -17 });
  if (k.solid) k.cbox([1.75, 0.5, 0.5], [0, 0.22, 0]);
};
/** Ten metres of pavement with its kerb towards +z. */
export const pave: Plan = (k) => {
  k.box([10, 0.35, 2.3], [0, -0.045, -0.1], P('slab', '#d2ccbf'), { fix: true, skip: 'yzxX' });
  for (let i = 0; i < 10; i++) k.box([0.985, 0.36, 0.2], [-4.5 + i, -0.05, 1.15], P('granite', shadeOf('#c9c4b8', 0.94 + k.rnd() * 0.1)), { skip: 'yz' });
  if (k.solid) k.cbox([10, 0.35, 2.5], [0, -0.045, 0]);
};
/** Small wooden bridge, 9 m along z. */
export const footbridge: Plan = (k) => {
  const y = (z: number) => 0.55 * (1 - (z / 4.5) ** 2) + 0.12;
  for (let i = 0; i < 30; i++) {
    const z = -4.35 + i * 0.3;
    k.box([1.9, 0.06, 0.27], [0, y(z), z], i % 4 ? timber : timber2, { rx: ((-1.1 * z) / 20.25) * -57.3, fix: true });
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 6; i++) {
      const a = -4.5 + i * 1.5,
        b = a + 1.5;
      beam(k, [s * 0.8, y(a) - 0.17, a], [s * 0.8, y(b) - 0.17, b], 0.16, 0.24, oak);
      k.box([0.1, 1.2, 0.1], [s * 0.98, y(a) + 0.4, a], oak);
      beam(k, [s * 0.98, y(a) + 0.95, a], [s * 0.98, y(b) + 0.95, b], 0.09, 0.06, oak);
      if (k.lod < 2) beam(k, [s * 0.98, y(a) + 0.5, a], [s * 0.98, y(b) + 0.5, b], 0.06, 0.05, oak);
      if (k.solid) k.cbox([0.12, 1.3, 1.5], [s * 0.98, (y(a) + y(b)) / 2 + 0.45, (a + b) / 2]);
    }
  if (k.solid)
    for (let i = 0; i < 6; i++) {
      const a = -4.5 + i * 1.5;
      k.cpoly([[-1, y(a), a], [-1, y(a + 1.5), a + 1.5], [1, y(a + 1.5), a + 1.5], [1, y(a), a]]);
    }
};

// ------------------------------------------------------------------ garden chess men, about a metre tall
const man = (prof: [number, number][], more?: (k: Kit) => void): Plan => (k) => {
  k.lathe(prof, [0, 0, 0], light, [30, 18, 9][k.lod], { cut: true });
  more?.(k);
};
const foot: [number, number][] = [[0.34, 0], [0.34, 0.07], [0.3, 0.1], [0.32, 0.14], [0.31, 0.18], [0.22, 0.24]];
export const man_p = man([...foot, [0.13, 0.42], [0.115, 0.56], [0.2, 0.6], [0.2, 0.64], [0.11, 0.67], [0.17, 0.73], [0.19, 0.81], [0.16, 0.9], [0.09, 0.96], [0, 0.98]]),
  man_r = man([...foot, [0.18, 0.4], [0.165, 0.72], [0.24, 0.78], [0.24, 0.98], [0.17, 0.98], [0.17, 0.88], [0, 0.88]], (k) => {
    for (let i = 0; i < 6; i++) k.at(0, 1.02, 0, i * 60, () => k.box([0.13, 0.1, 0.07], [0, 0, 0.205], light));
  }),
  man_b = man([...foot, [0.14, 0.46], [0.115, 0.78], [0.21, 0.83], [0.21, 0.87], [0.12, 0.9], [0.18, 1.0], [0.18, 1.08], [0.11, 1.2], [0.05, 1.25], [0.06, 1.29], [0, 1.33]], (k) => {
    if (k.lod < 2) k.box([0.03, 0.17, 0.3], [0.085, 1.12, 0], P('flat', '#4a4640'), { rz: -30 });
  }),
  man_q = man([...foot, [0.15, 0.5], [0.12, 0.94], [0.23, 1.0], [0.23, 1.04], [0.12, 1.08], [0.21, 1.36], [0.16, 1.38], [0.05, 1.43], [0.07, 1.48], [0, 1.52]], (k) => {
    for (let i = 0; i < 9; i++) k.at(0, 1.37, 0, i * 40, () => k.lathe([[0.035, -0.03], [0.04, 0.02], [0, 0.06]], [0, 0, 0.19], light, 7));
  }),
  man_k = man([...foot, [0.16, 0.52], [0.13, 1.02], [0.25, 1.08], [0.25, 1.13], [0.13, 1.17], [0.21, 1.46], [0.17, 1.5], [0, 1.54]], (k) => {
    k.box([0.05, 0.2, 0.05], [0, 1.6, 0], light);
    k.box([0.15, 0.05, 0.05], [0, 1.62, 0], light);
  }),
  man_n: Plan = (k) => {
    k.lathe([...foot, [0.24, 0.27], [0, 0.27]], [0, 0, 0], light, [30, 18, 9][k.lod], { cut: true });
    k.scan('horse_statue_01', 0, 0.26, 0, 0, { s: 0.42 });
  };

// ------------------------------------------------------------------ pumpkins
export const gourd = (k: Kit, at: V3, r: number, h: number, c: string) => {
  const U = [30, 20, 10][k.lod],
    W = [12, 8, 5][k.lod],
    f = (i: number, j: number): V3 => {
      const a = (i / U) * 2 * Math.PI,
        b = (j / W) * Math.PI,
        rib = 1 - 0.075 * (1 - Math.abs(Math.cos(a * 5))) * Math.sin(b),
        R = Math.pow(Math.sin(b), 0.8) * r * rib,
        y = 0.5 - 0.5 * Math.cos(b),
        dent = 0.16 * Math.exp(-((b - Math.PI) ** 2) / 0.12);
      return [Math.cos(a) * R, h * (y - dent), Math.sin(a) * R];
    },
    v: { p: V3; n: V3; u: number; v: number }[] = [],
    t: number[] = [];
  for (let j = 0; j <= W; j++)
    for (let i = 0; i <= U; i++) {
      const e = 0.02,
        a = f(i - e, j),
        b = f(i + e, j),
        c1 = f(i, Math.max(0.01, j - e)),
        d = f(i, Math.min(W - 0.01, j + e)),
        x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        y = [d[0] - c1[0], d[1] - c1[1], d[2] - c1[2]];
      let n: V3 = [y[1] * x[2] - y[2] * x[1], y[2] * x[0] - y[0] * x[2], y[0] * x[1] - y[1] * x[0]];
      const l = Math.hypot(...n);
      n = j === 0 ? [0, -1, 0] : j === W ? [0, 1, 0] : [n[0] / l, n[1] / l, n[2] / l];
      const p = f(i, j);
      v.push({ p: [p[0] + at[0], p[1] + at[1], p[2] + at[2]], n, u: (i / U) * 3, v: j / W });
      if (j < W && i < U) {
        const q = j * (U + 1) + i;
        t.push(q, q + U + 1, q + 1, q + 1, q + U + 1, q + U + 2);
      }
    }
  k.mesh(v, t, P('stucco', c));
  k.lathe([[0.16 * r, 0], [0.09 * r, 0.12 * r], [0.07 * r, 0.42 * r], [0, 0.46 * r]], [at[0], at[1] + h * 0.84, at[2]], P('bark', '#8a8a5a', { u: 0.3 }), 7, { rx: 12 });
};
export const pumpkin: Plan = (k) => gourd(k, [0, -0.02, 0], 0.27, 0.38, '#b8601c'),
  pumpkins: Plan = (k) => {
    gourd(k, [0, -0.03, 0], 0.3, 0.42, '#b8601c');
    gourd(k, [0.56, -0.02, 0.12], 0.22, 0.27, '#c4702a');
    gourd(k, [0.2, -0.02, 0.52], 0.19, 0.3, '#a8541a');
    if (k.lod < 2) gourd(k, [-0.44, -0.02, 0.3], 0.16, 0.2, '#c98436');
  };
