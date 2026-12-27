/** Things that stand about: lamps, signs, fences, graves, barrows, and the photo-scanned props. */
import { type Kit, P, type Paint, type Plan, type V3 } from './kit.ts';
import { beam, BRASS, IRON, shadeOf } from './parts.ts';
import { sign, text } from './shell.ts';
import { OAKEN } from './village.ts';

const oak = P('planks', OAKEN),
  worn = P('planks', '#a99780'),
  iron = P('paint', IRON);

// ------------------------------------------------------------------ straight from the scanner
const one =
  (id: string, o: { s?: number; ry?: number; rx?: number; y?: number } = {}): Plan =>
  (k) =>
    k.scan(id, 0, o.y ?? 0, 0, o.ry ?? 0, { s: o.s, rx: o.rx });
export const barrel = one('wine_barrel_01', { s: 1.08 }),
  drum = one('Barrel_01'),
  drum2 = one('barrel_03'),
  crate = one('wooden_crate_02'),
  crate2 = one('wooden_crate_01', { s: 1.15 }),
  ammobox = one('old_military_crate'),
  carton = one('cardboard_box_01', { s: 1.2 }),
  basket = one('wicker_basket_01', { s: 1.5 }),
  planter = one('planter_box_01', { s: 1.2 }),
  bench = one('painted_wooden_bench', { s: 1.1 }),
  binbag = one('trashbag', { s: 1.25 }),
  picnic = one('wooden_picnic_table'),
  terrace_set = one('outdoor_table_chair_set_01'),
  barrier = one('concrete_road_barrier', { s: 1.15 }),
  car = one('covered_car'),
  bins = one('metal_trash_can'),
  generator = one('portable_generator', { s: 1.2 }),
  toolchest = one('metal_tool_chest'),
  handtruck = one('hand_truck'),
  toolcart = one('tool_cart'),
  buoy = one('ocean_buoy', { rx: 24, y: 0.25 }),
  ladder = one('wooden_ladder', { s: 1.2 }),
  jerrycan = one('metal_jerrycan'),
  firepit = one('stone_fire_pit', { y: 0.12 }),
  stump = one('tree_stump_01', { y: 0.05 }),
  cabinet = one('utility_box_02', { s: 1.15 }),
  gastank = one('small_lpg_tank'),
  gnome = one('garden_gnome'),
  watering = one('watering_can_metal_01'),
  tyre = one('old_tyre', { rx: 90, y: 0.09 });
export const tyres: Plan = (k) => {
  for (let i = 0; i < 4; i++) k.scan('old_tyre', (k.rnd() - 0.5) * 0.1, 0.09 + i * 0.165, (k.rnd() - 0.5) * 0.1, k.rnd() * 360, { rx: 90 });
};
/** Barrels, crates and sacks as they come off a cart. */
export const goods: Plan = (k) => {
  k.scan('wooden_crate_02', -0.55, 0, 0.1, 88);
  k.scan('wooden_crate_02', -0.5, 0.45, 0.05, 74, { far: 2 });
  k.scan('wine_barrel_01', 0.55, 0, -0.1, 30, { s: 1.05 });
  k.scan('wicker_basket_01', 0.2, 0, 0.72, 10, { s: 1.5, far: 2 });
};
/** On a pedestal. */
const statue =
  (id: string, s: number, h: number, name = ''): Plan =>
  (k) => {
    const p = P('blocks', '#e8dfcc');
    k.box([1.9, 0.24, 1.9], [0, 0.08, 0], p, { fix: true, col: true });
    k.box([1.3, h, 1.3], [0, h / 2, 0], p, { fix: true, col: true });
    k.box([1.5, 0.14, 1.5], [0, h, 0], P('stucco', '#ece4d0'));
    k.box([1.42, 0.14, 1.42], [0, 0.27, 0], P('stucco', '#ece4d0'));
    k.scan(id, 0, h + 0.06, 0, 0, { s, col: true });
    if (name && k.lod < 2) k.at(0, h * 0.62, 0.655, 0, () => text(k, name, 0.17, P('flat', '#4d4538'), 'serif', 1.1));
  };
export const statue_horse = statue('horse_statue_01', 1.15, 1.7, 'SILVER BLAZE'),
  statue_bust = statue('marble_bust_01', 1.9, 1.75, 'F. DARCY'),
  statue_angel = statue('gothic_statue', 0.9, 1.4);

// ------------------------------------------------------------------ street
/** Cast-iron gas lamp. */
export const lamp: Plan = (k) => {
  k.lathe([[0.2, 0], [0.2, 0.12], [0.13, 0.2], [0.12, 0.62], [0.15, 0.68], [0.075, 0.8], [0.055, 1.1], [0.05, 2.6], [0.075, 2.66], [0.075, 2.74], [0.04, 2.8], [0.04, 3.05]], [0, 0, 0], iron, k.lod === 0 ? 12 : 7);
  if (k.lod < 2) k.rod([-0.34, 2.72, 0], [0.34, 2.72, 0], 0.022, iron, 5, true);
  const g = P('glass', '#ffd9a0', { g: 0.95 }),
    a = 0.13,
    b = 0.21,
    y0 = 3.06,
    y1 = 3.5;
  for (let s = 0; s < 4; s++)
    k.at(0, 0, 0, s * 90, () => {
      k.poly([[-a, y0, a], [a, y0, a], [b, y1, b], [-b, y1, b]], g, { cut: false });
      if (k.lod < 2) k.rod([a, y0, a], [b, y1, b], 0.014, iron, 4);
      k.poly([[-b - 0.03, y1, b + 0.03], [b + 0.03, y1, b + 0.03], [0.07, y1 + 0.2, 0.07], [-0.07, y1 + 0.2, 0.07]], iron, { cut: false });
    });
  k.lathe([[0.075, 0], [0.09, 0.07], [0.03, 0.13], [0.03, 0.2], [0, 0.24]], [0, y1 + 0.19, 0], iron, 7);
};
/** Red pillar box. */
export const postbox: Plan = (k) => {
  const r = P('paint', '#9a2a22');
  k.lathe([[0.27, 0], [0.27, 0.16]], [0, 0, 0], iron, 20, { cut: true });
  k.lathe([[0.235, 0.16], [0.235, 1.3], [0.27, 1.34], [0.275, 1.42], [0.2, 1.5], [0, 1.54]], [0, 0, 0], r, 22, { cut: true });
  if (k.lod < 2) {
    k.box([0.24, 0.045, 0.03], [0, 1.18, 0.232], P('flat', '#17130f'), { cut: false });
    k.box([0.18, 0.26, 0.02], [0, 0.86, 0.233], P('paint', '#e6dfcf'), { cut: false });
    k.at(0, 1.26, 0.262, 0, () => text(k, 'POST OFFICE', 0.045, P('paint', '#e6dfcf'), 'sans'));
  }
};
/** Round basin with a column and bowls. */
export const fountain: Plan = (k) => {
  const p = P('blocks', '#e2d9c6'),
    w = P('glass', '#7f98a0');
  k.lathe([[3.1, -0.4], [3.1, 0.16], [2.75, 0.16], [2.75, 0.62], [2.9, 0.68], [2.9, 0.78], [2.45, 0.78], [2.45, 0.1]], [0, 0, 0], p, 40, { cut: true });
  k.lathe([[2.46, 0.56], [0, 0.56]], [0, 0, 0], w, 32);
  k.lathe([[0.55, 0.1], [0.55, 0.9], [0.3, 1.05], [0.24, 1.75], [0.4, 1.86], [1.25, 2.1], [1.3, 2.2], [1.16, 2.2], [0.3, 2.02]], [0, 0, 0], p, 26, { cut: true });
  k.lathe([[1.15, 2.14], [0, 2.14]], [0, 0, 0], w, 22);
  k.lathe([[0.2, 2.0], [0.15, 2.7], [0.55, 2.88], [0.58, 2.95], [0.5, 2.95], [0.12, 2.86], [0.1, 3.15], [0.17, 3.3], [0, 3.5]], [0, 0, 0], p, 18, { cut: true });
  if (k.solid) {
    for (let i = 0; i < 16; i++) k.at(0, 0, 0, i * 22.5, () => k.cbox([1.16, 1.18, 0.5], [0, 0.19, 2.7]));
    k.ccyl(2.5, 0.5, [0, 0.0, 0], 14);
    k.ccyl(0.55, 3.4, [0, 1.7, 0], 10);
    k.ccyl(1.25, 0.3, [0, 2.05, 0], 12);
  }
};
/** Stone well with a little roof and a windlass. */
export const well: Plan = (k) => {
  const p = P('rubble', '#e6decf');
  k.lathe([[1.0, -0.8], [1.0, 0.85], [0.72, 0.85], [0.72, -0.8]], [0, 0, 0], p, 22, { cut: true });
  k.lathe([[1.06, 0.82], [1.06, 0.95], [0.68, 0.95], [0.68, 0.82]], [0, 0, 0], P('blocks', '#d9d0bd'), 22);
  k.lathe([[0.73, 0.1], [0, 0.1]], [0, 0, 0], P('flat', '#10100e'), 14);
  if (k.solid) k.ccyl(1.04, 1.7, [0, 0.1, 0], 12);
  for (const s of [-1, 1]) k.box([0.14, 2.5, 0.14], [s * 0.95, 1.25, 0], oak, { col: true });
  k.rod([-0.95, 1.55, 0], [1.2, 1.55, 0], 0.075, worn, 8, true);
  if (k.lod < 2) {
    k.rod([1.2, 1.55, 0], [1.2, 1.3, 0.1], 0.02, iron, 5);
    k.rod([0.1, 1.5, 0.07], [0.1, 1.05, 0.07], 0.012, P('cloth', '#b9a888'), 4);
    k.lathe([[0.11, 0], [0.14, 0.26], [0.12, 0.26], [0.1, 0.02]], [0.1, 0.8, 0.07], worn, 10);
  }
  for (const s of [-1, 1]) {
    k.at(0, 2.5, 0, 0, () => {
      const f: V3[] = [[-1.35, -0.12, s * 0.95], [1.35, -0.12, s * 0.95], [1.35, 0.62, 0], [-1.35, 0.62, 0]];
      k.poly(s > 0 ? f : [...f].reverse(), P('slate', '#a59a8c'), { ux: [1, 0, 0], uy: [0, 0.6, -s * 0.8] });
      k.poly((s > 0 ? [...f].reverse() : f).map(([x, y, z]): V3 => [x, y - 0.05, z]), worn, { ux: [1, 0, 0], uy: [0, 0.6, -s * 0.8] });
    });
  }
};
/** Market stall under a striped awning. */
const stall =
  (a: string, b: string, load: (k: Kit) => void): Plan =>
  (k) => {
    for (const x of [-1.35, 1.35]) for (const z of [-0.85, 0.85]) k.box([0.08, z > 0 ? 2.15 : 2.5, 0.08], [x, (z > 0 ? 2.15 : 2.5) / 2, z], worn, { col: true });
    const n = 8;
    for (let i = 0; i < n; i++) {
      const x0 = -1.6 + (3.2 * i) / n,
        x1 = -1.6 + (3.2 * (i + 1)) / n,
        c = P('cloth', i % 2 ? a : b, { u: 1.4 });
      k.poly([[x0, 2.1, 1.2], [x1, 2.1, 1.2], [x1, 2.55, -1.0], [x0, 2.55, -1.0]], c, { cut: false });
      k.poly([[x1, 2.09, 1.2], [x0, 2.09, 1.2], [x0, 2.54, -1.0], [x1, 2.54, -1.0]], c, { cut: false });
      k.poly([[x0, 1.88, 1.2], [x1, 1.88, 1.2], [x1, 2.1, 1.2], [x0, 2.1, 1.2]], c, { cut: false });
      k.poly([[x1, 1.88, 1.19], [x0, 1.88, 1.19], [x0, 2.1, 1.19], [x1, 2.1, 1.19]], c, { cut: false });
    }
    k.box([2.8, 0.05, 1.3], [0, 0.86, 0.1], worn, { col: true, rx: 6 });
    k.box([2.8, 0.72, 0.04], [0, 0.48, 0.66], P('siding', '#8f7d68', { u: 0.6 }), { col: true });
    if (k.lod < 2) load(k);
  };
const fruit = (k: Kit, cs: string[]) => {
  cs.forEach((c, j) => {
    const x = -1.05 + (2.1 * j) / (cs.length - 1);
    k.at(x, 0.94, 0.12, 0, () => {
      k.box([0.5, 0.05, 0.9], [0, 0, 0], worn, { cut: false });
      for (const s of [-1, 1]) {
        k.box([0.03, 0.14, 0.9], [s * 0.25, 0.06, 0], worn, { cut: false });
        k.box([0.5, 0.14, 0.03], [0, 0.06, s * 0.45], worn, { cut: false });
      }
      const r = 0.062;
      for (let i = 0; i < (k.lod ? 12 : 30); i++) {
        const q = i % 4,
          w = Math.floor(i / 4) % 8;
        k.lathe([[0, -r], [r * 0.75, -r * 0.6], [r, 0], [r * 0.75, r * 0.6], [0, r * 0.95]], [-0.18 + q * 0.12 + k.rnd() * 0.01, 0.08 + (i > 23 ? 0.08 : 0), -0.38 + w * 0.11 + k.rnd() * 0.02], P('paint', shadeOf(c, 0.8 + k.rnd() * 0.4)), 6);
      }
    }, 6);
  });
};
export const stall_a = stall('#e9e0cc', '#7d2f28', (k) => fruit(k, ['#a8382a', '#c98a2c', '#6d8f3a', '#b5542c'])),
  stall_b = stall('#e9e0cc', '#3a5a48', (k) => {
    for (const x of [-0.95, 0, 0.95]) k.scan('wicker_basket_01', x, 0.95, 0.15, x * 20, { s: 1.7 });
    fruit(k, ['#d9c79a', '#a8763c']);
  }),
  stall_c = stall('#e9e0cc', '#2f4a63', (k) => {
    k.scan('jug_01', -1.0, 0.95, 0.1, 20, { s: 1.2 });
    k.scan('antique_ceramic_vase_01', -0.55, 0.94, 0.0, 0);
    k.scan('Lantern_01', -0.15, 0.94, 0.2, 40);
    k.scan('watering_can_metal_01', 0.4, 0.94, 0.1, 60);
    k.scan('garden_gnome', 0.95, 0.94, 0, 10);
  });
/** Finger post. Arms: [text, direction in degrees]. */
const post =
  (...arms: [string, number][]): Plan =>
  (k) => {
    k.box([0.13, 2.95, 0.13], [0, 1.47, 0], P('paint', '#e6e1d4'), { fix: true });
    k.box([0.14, 0.7, 0.14], [0, 0.35, 0], iron, { fix: true });
    k.lathe([[0.11, 0], [0.11, 0.05], [0, 0.18]], [0, 2.95, 0], iron, 8);
    arms.forEach(([s, a], i) =>
      k.at(0, 2.72 - i * 0.27, 0, a, () => {
        const L = 0.42 + s.length * 0.083,
          o: [number, number][] = [[0.06, -0.105], [L, -0.105], [L + 0.12, 0], [L, 0.105], [0.06, 0.105]];
        k.at(0, 0, 0.02, 0, () => k.slab(o, 0.04, P('paint', '#e9e5d9')));
        if (k.lod < 2) for (const f of [0, 180]) k.at((L + 0.08) / 2, 0, f ? -0.024 : 0.024, f, () => text(k, s, 0.125, P('flat', '#25231f'), 'sans', L - 0.14));
      }),
    );
  };
export const post_sherwood = post(['BAKER STREET 1/4', 90], ['HOWARDS END', 0], ['BENBOW', 180]),
  post_baker = post(['CARFAX', 180], ['BIG BEND', 0], ['CAMELOT', 90], ['SHERWOOD', 270]),
  post_north = post(['PEMBERLEY', 150], ['CAMELOT', 60], ['GRIMPEN MIRE', 205]),
  post_mire = post(['REICHENBACH', 160], ['CARFAX', 220], ['KEEP TO THE PATH', 0]),
  post_hollow = post(['SLEEPY HOLLOW', 180], ['SHERWOOD', 0]),
  post_bend = post(['CHÂTEAU D’IF', 90], ['AVALON', 270], ['BIG BEND', 10]);

// ------------------------------------------------------------------ fences and walls, 4 m along x
export const fence: Plan = (k) => {
  for (const x of [-2, 0]) k.box([0.14, 1.35, 0.12], [x, 0.55, 0], worn, { rz: k.rnd() * 3 - 1.5 });
  for (const y of [0.42, 0.78, 1.12]) k.box([4.1, 0.13, 0.05], [0, y, 0.07], worn, { cut: false, rz: k.rnd() * 1.4 - 0.7 });
  k.cbox([4, 1.25, 0.16], [0, 0.6, 0]);
};
export const picket: Plan = (k) => {
  const p = P('siding', '#e9e6dc', { u: 0.4, t: true });
  for (const y of [0.3, 0.8]) k.box([4.0, 0.08, 0.04], [0, y, -0.03], p, { cut: false });
  if (k.lod === 2) k.box([4, 0.95, 0.02], [0, 0.5, 0], P('siding', '#d5d2c8', { u: 0.4, t: true }));
  else
    for (let i = 0; i < 27; i++) {
      const x = -1.93 + i * 0.1485;
      k.at(x, 0.06, 0.01, 0, () => k.slab([[-0.042, 0], [0.042, 0], [0.042, 0.92], [0, 1.02], [-0.042, 0.92]], 0.02, p));
    }
  k.box([0.11, 1.25, 0.11], [-2, 0.55, -0.06], p);
  k.cbox([4, 1.05, 0.12], [0, 0.52, 0]);
};
export const ironfence: Plan = (k) => {
  k.box([4, 0.42, 0.34], [0, 0.1, 0], P('blocks', '#d5cbb8'), { fix: true });
  k.cbox([4, 1.75, 0.2], [0, 0.87, 0]);
  if (k.lod === 2) return k.box([4, 1.2, 0.02], [0, 0.95, 0], P('flat', '#2f2f2e'), { cut: false });
  for (const y of [0.5, 1.45]) k.box([4, 0.035, 0.035], [0, y, 0], iron, { cut: false });
  for (let i = 0; i < 27; i++) {
    const x = -1.93 + i * 0.1485;
    k.box([0.02, 1.35, 0.02], [x, 0.98, 0], iron, { cut: false, skip: 'yY' });
    k.lathe([[0.012, 0], [0.03, 0.05], [0, 0.14]], [x, 1.64, 0], iron, 4);
  }
};
export const drystone: Plan = (k) => {
  const p = P('rubble', '#ded6c8', { u: 0.8 });
  for (const s of [0, 180]) k.at(0, 0, 0, s, () => k.poly([[-2.03, -0.4, 0.34], [2.03, -0.4, 0.34], [2.03, 1.0, 0.22], [-2.03, 1.0, 0.22]], p, { ux: [1, 0, 0], uy: [0, 1, 0] }));
  for (const s of [-1, 1]) k.poly((s > 0 ? [[2.03, -0.4, 0.34], [2.03, -0.4, -0.34], [2.03, 1.0, -0.22], [2.03, 1.0, 0.22]] : [[-2.03, -0.4, -0.34], [-2.03, -0.4, 0.34], [-2.03, 1.0, 0.22], [-2.03, 1.0, -0.22]]) as V3[], p);
  k.cbox([4.06, 1.6, 0.56], [0, 0.4, 0]);
  if (k.lod === 2) return k.box([4.06, 0.22, 0.4], [0, 1.08, 0], p);
  for (let i = 0; i < 17; i++) k.box([0.2 + k.rnd() * 0.07, 0.26 + k.rnd() * 0.1, 0.42], [-1.92 + i * 0.24, 1.1, 0], p, { rz: 8 + k.rnd() * 14, ry: k.rnd() * 10 - 5, cut: false });
};
export const gate: Plan = (k) => {
  for (const s of [-1, 1]) k.box([0.18, 1.7, 0.18], [s * 1.75, 0.7, 0], worn, { col: true });
  k.at(-1.66, 0, 0, -62, () => {
    for (const y of [0.3, 0.52, 0.76, 1.02, 1.28]) k.box([3.2, 0.1, 0.035], [1.62, y, 0], worn, { cut: false });
    for (const x of [0.06, 1.62, 3.18]) k.box([0.1, 1.12, 0.05], [x, 0.78, 0.03], worn, { cut: false });
    beam(k, [0.1, 0.32, -0.04], [3.1, 1.25, -0.04], 0.09, 0.03, worn);
    k.cbox([3.2, 1.2, 0.12], [1.62, 0.75, 0]);
  });
};
export const telegraph: Plan = (k) => {
  k.rod([0, -0.6, 0], [0, 7.6, 0], 0.13, P('bark', '#8d7a68'), k.lod ? 6 : 10, true);
  for (const y of [6.5, 7.2]) {
    k.box([1.9, 0.12, 0.1], [0, y, 0.12], worn, { cut: false });
    if (k.lod < 2) for (const x of [-0.82, -0.42, 0.42, 0.82]) k.lathe([[0.03, 0], [0.055, 0.05], [0.055, 0.09], [0.03, 0.11], [0.05, 0.14], [0, 0.18]], [x, y + 0.07, 0.12], P('marble', '#dfe8e4'), 6);
  }
};
// ------------------------------------------------------------------ farm
export const haybale: Plan = (k) => {
  const p = P('thatch', '#f2d79a', { u: 0.6 }),
    n = k.lod === 0 ? 24 : 12;
  k.lathe([[0.72, -0.6], [0.78, -0.5], [0.78, 0.5], [0.72, 0.6]], [0, 0.74, 0], p, n, { rz: 90, cut: true });
  for (const s of [-1, 1]) k.at(s * 0.6, 0.74, 0, s * 90, () => k.lathe([[0.72, 0], [0, 0.02]], [0, 0, 0], p, n, { rx: 90 }));
  k.cbox([1.2, 1.4, 1.35], [0, 0.72, 0]);
};
export const bale: Plan = (k) => {
  k.box([1.05, 0.46, 0.5], [0, 0.23, 0], P('thatch', '#f2d79a', { u: 0.5 }));
  if (k.lod < 2) for (const x of [-0.27, 0.27]) k.box([0.015, 0.475, 0.515], [x, 0.23, 0], P('flat', '#b38a4a'), { cut: false });
};
const wheel = (k: Kit, x: number, y: number, z: number, r: number, p: Paint) => {
  k.lathe([[r, -0.04], [r + 0.02, -0.04], [r + 0.02, 0.04], [r, 0.04], [r - 0.08, 0.04], [r - 0.08, -0.04], [r, -0.04]], [x, y, z], p, k.lod ? 12 : 22, { rx: 90 });
  k.cyl(0.09, 0.2, [x, y, z], p, 8, { rx: 90 });
  if (k.lod < 2) for (let i = 0; i < 10; i++) k.at(x, y, z, 0, () => k.box([0.045, r - 0.05, 0.035], [0, r / 2, 0], p, { cut: false }), 0, i * 36);
};
/** Two-wheeled hay cart. */
export const cart: Plan = (k) => {
  k.at(0, 0.66, 0, 0, () => {
    k.box([2.5, 0.08, 1.3], [0, 0.1, 0], worn, { cut: false });
    for (const s of [-1, 1]) {
      k.box([2.5, 0.34, 0.05], [0, 0.32, s * 0.66], worn, { rx: s * 14, cut: false });
      k.box([2.4, 0.1, 0.08], [1.9, 0.0, s * 0.42], worn, { cut: false });
      wheel(k, -0.1, 0.0, s * 0.86, 0.64, worn);
    }
    k.box([0.05, 0.34, 1.3], [-1.26, 0.3, 0], worn, { cut: false });
    k.rod([-0.1, 0, -0.9], [-0.1, 0, 0.9], 0.05, iron, 6);
    if (k.lod < 2) for (const x of [-0.7, 0.35]) k.box([1.02, 0.44, 1.1], [x, 0.36, 0], P('thatch', '#f2d79a', { u: 0.5 }), { cut: false });
    k.cbox([2.6, 1.2, 1.5], [0, 0.1, 0]);
  }, 0, -8);
};
export const wheelbarrow: Plan = (k) => {
  wheel(k, 0.75, 0.27, 0, 0.26, worn);
  for (const s of [-1, 1]) {
    k.rod([0.75, 0.27, s * 0.1], [-0.95, 0.62, s * 0.3], 0.028, worn, 5, true);
    k.box([0.05, 0.42, 0.05], [-0.35, 0.21, s * 0.24], worn, { cut: false });
  }
  const f: V3[] = [[-0.35, 0.5, 0.24], [0.42, 0.42, 0.2], [0.6, 0.78, 0.34], [-0.52, 0.78, 0.38]];
  for (const r of [1, -1]) {
    const g = f.map(([x, y, z]): V3 => [x, y, z * r]);
    k.poly(r > 0 ? g : [...g].reverse(), worn, { cut: false });
    k.poly(r > 0 ? [...g].reverse() : g, worn, { cut: false });
  }
  k.poly([[-0.35, 0.5, 0.24], [-0.35, 0.5, -0.24], [0.42, 0.42, -0.2], [0.42, 0.42, 0.2]].reverse() as V3[], worn, { cut: false });
  for (const q of [[0.42, 0.42, 0.2, 0.6, 0.78, 0.34], [-0.35, 0.5, 0.24, -0.52, 0.78, 0.38]]) {
    const g: V3[] = [[q[0], q[1], q[2]], [q[0], q[1], -q[2]], [q[3], q[4], -q[5]], [q[3], q[4], q[5]]];
    k.poly(g, worn, { cut: false });
    k.poly([...g].reverse(), worn, { cut: false });
  }
  if (k.lod < 2) k.lathe([[0.4, 0], [0.3, 0.1], [0, 0.16]], [0.05, 0.66, 0], P('soil', '#a08a78'), 8);
};
export const scarecrow: Plan = (k) => {
  k.box([0.07, 2.0, 0.07], [0, 1.0, 0], worn, { cut: false });
  k.box([1.7, 0.06, 0.06], [0, 1.45, 0], worn, { cut: false });
  const c = P('cloth', '#5d5548', { u: 1.5 });
  k.lathe([[0.36, 0.55], [0.3, 0.9], [0.26, 1.45], [0.12, 1.56]], [0, 0, 0], c, 10);
  for (const s of [-1, 1]) k.lathe([[0.13, 0], [0.09, 0.62]], [s * 0.18, 1.45, 0], c, 8, { rz: s * -92 });
  k.lathe([[0.06, 0], [0.15, 0.08], [0.17, 0.2], [0.13, 0.33], [0, 0.38]], [0, 1.52, 0], P('cloth', '#c9b48a', { u: 0.8 }), 10);
  k.lathe([[0.32, 0], [0.33, 0.02], [0.15, 0.05], [0.13, 0.22], [0, 0.25]], [0, 1.82, 0], P('thatch', '#c9a868', { u: 0.4 }), 12, { rz: 8 });
};
/** Archery butt: straw boss on an easel. */
export const target: Plan = (k) => {
  k.at(0, 0, 0, 0, () => {
    for (const s of [-1, 1]) beam(k, [s * 0.62, 0, 0.12], [s * 0.12, 1.95, -0.2], 0.08, 0.08, worn);
    beam(k, [0, 0, -0.95], [0, 1.8, -0.22], 0.08, 0.08, worn);
    k.at(0, 1.12, 0.06, 0, () => {
      const rs = ['#e9e4d6', '#22211f', '#2f5f8f', '#a8332a', '#d9b13c'];
      k.lathe([[0.62, -0.12], [0.62, 0]], [0, 0, 0], P('thatch', '#e0c07c', { u: 0.4 }), 24, { rx: 90 });
      rs.forEach((c, i) => k.lathe([[0.6 - i * 0.12, 0.004 + i * 0.002], [0, 0.004 + i * 0.002]], [0, 0, 0], P('cloth', c, { u: 0.6 }), 24, { rx: 90 }));
      k.lathe([[0, -0.12], [0.62, -0.12]], [0, 0, 0], P('thatch', '#e0c07c', { u: 0.4 }), 24, { rx: 90 });
      if (k.lod < 2) for (const [x, y] of [[0.05, 0.03], [-0.12, 0.1], [0.1, -0.16]]) {
        k.rod([x, y, 0], [x + 0.01, y + 0.03, 0.55], 0.005, P('timber', '#e3c396'), 4);
        k.box([0.004, 0.05, 0.1], [x + 0.01, y + 0.03, 0.5], P('flat', '#e9e4d6'), { cut: false });
        k.box([0.05, 0.004, 0.1], [x + 0.01, y + 0.03, 0.5], P('flat', '#b03a2c'), { cut: false });
      }
    }, -9);
  });
};

// ------------------------------------------------------------------ churchyard
const grave =
  (name: string, words: string, form: 'round' | 'gothic' | 'cross' | 'square'): Plan =>
  (k) => {
    const p = P('granite', '#c9c4b8'),
      moss = P('rubble', '#c4c3b0');
    k.at(0, 0, 0, 0, () => {
      if (form === 'cross') {
        k.box([0.62, 0.3, 0.4], [0, 0.12, 0], moss, { cut: false });
        k.box([0.5, 0.2, 0.32], [0, 0.35, 0], moss, { cut: false });
        k.at(0, 0.4, 0.07, 0, () => k.slab([[-0.09, 0], [0.09, 0], [0.09, 0.7], [0.34, 0.7], [0.34, 0.88], [0.09, 0.88], [0.09, 1.2], [-0.09, 1.2], [-0.09, 0.88], [-0.34, 0.88], [-0.34, 0.7], [-0.09, 0.7]], 0.14, p));
      } else {
        const o: [number, number][] = [[-0.36, -0.2], [0.36, -0.2]];
        if (form === 'square') o.push([0.36, 0.95], [0.26, 1.05], [-0.26, 1.05], [-0.36, 0.95]);
        else if (form === 'round') for (let i = 0; i <= 10; i++) o.push([Math.cos((i / 10) * Math.PI) * 0.36, 0.78 + Math.sin((i / 10) * Math.PI) * 0.32]);
        else o.push([0.36, 0.75], [0.3, 0.95], [0.18, 1.12], [0, 1.24], [-0.18, 1.12], [-0.3, 0.95], [-0.36, 0.75]);
        k.at(0, 0, 0.065, 0, () => k.slab(o, 0.13, p));
        if (k.lod < 2) {
          k.at(0, 0.72, 0.068, 0, () => text(k, name, 0.085, P('flat', '#55514a'), 'serif', 0.6));
          k.at(0, 0.57, 0.068, 0, () => text(k, words, 0.052, P('flat', '#5d5951'), 'serif', 0.6));
        }
      }
      k.box([0.62, 0.05, 1.7], [0, 0.01, 0.98], P('soil', '#9a8f7c'), { cut: false });
    }, -4 + hashOf(name) * 8, -4 + hashOf(words) * 8);
  };
const hashOf = (s: string) => ([...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7) / 997) as number;
export const grave1 = grave('YORICK', 'I KNEW HIM', 'round'),
  grave2 = grave('L. WESTENRA', 'BACK SOON', 'gothic'),
  grave3 = grave('E. BUNBURY', 'QUITE EXPLODED', 'square'),
  grave4 = grave('J. MARLEY', 'DEAD AS A DOORNAIL', 'round'),
  grave5 = grave('', '', 'cross');

// ------------------------------------------------------------------ guard posts of The Estate
export const floodlight: Plan = (k) => {
  for (let i = 0; i < 3; i++) k.rod([0, 0.9, 0], [Math.sin(i * 2.094) * 0.75, 0, Math.cos(i * 2.094) * 0.75], 0.024, P('paint', '#c9a03a'), 6, true);
  k.rod([0, 0.7, 0], [0, 2.5, 0], 0.028, P('paint', '#c9a03a'), 7);
  k.box([1.1, 0.05, 0.05], [0, 2.5, 0], P('paint', '#c9a03a'), { cut: false });
  for (const s of [-1, 1])
    k.at(s * 0.36, 2.62, 0.05, s * 6, () => {
      k.box([0.46, 0.34, 0.13], [0, 0, 0], iron, { cut: false });
      k.box([0.4, 0.28, 0.02], [0, 0, 0.066], P('flat', '#fff4dc', { g: 0.99 }), { cut: false });
    }, 16);
};
export const notice: Plan = (k) => {
  for (const s of [-1, 1]) k.box([0.07, 1.9, 0.07], [s * 0.5, 0.85, -0.05], P('plating', '#a7a5a0'), { cut: false });
  k.at(0, 1.42, 0, 0, () => sign(k, ['PRIVATE PROPERTY', 'OF THE ESTATE'], 1.25, 0.72, '#e9e6dc', '#8d2a22', { f: 'sans', size: 0.13 }));
};
export const reel: Plan = (k) => {
  for (const s of [-1, 1]) k.lathe([[0, -0.03], [0.62, -0.03], [0.62, 0.03], [0, 0.03]], [0, 0.62, s * 0.36], worn, 22, { rx: 90 });
  k.lathe([[0.36, -0.34], [0.36, 0.34]], [0, 0.62, 0], P('rust', '#8d8a86', { u: 0.4 }), 18, { rx: 90 });
  k.cbox([1.2, 1.24, 0.78], [0, 0.62, 0]);
};
export const sandbags: Plan = (k) => {
  const p = (i: number) => P('cloth', shadeOf('#b3a582', 0.85 + ((i * 37) % 10) * 0.03), { u: 0.5 });
  let i = 0;
  for (const [n, y] of [[4, 0.1], [3, 0.28], [4, 0.46]])
    for (let j = 0; j < n; j++) {
      const x = (j - (n - 1) / 2) * 0.56;
      k.lathe([[0.06, -0.29], [0.15, -0.24], [0.17, 0], [0.15, 0.24], [0.06, 0.29]], [x, y, k.rnd() * 0.04], p(i++), k.lod ? 6 : 10, { rz: 90, rx: k.rnd() * 6 });
    }
  k.cbox([2.2, 0.62, 0.36], [0, 0.31, 0]);
};
// ------------------------------------------------------------------ harbour
export const lobsterpots: Plan = (k) => {
  const pot = (x: number, y: number, z: number, r: number) =>
    k.at(x, y, z, r, () => {
      k.box([0.8, 0.03, 0.46], [0, 0.02, 0], worn, { cut: false });
      const m = P('cloth', '#4f5b52', { u: 0.3 });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI,
          b = ((i + 1) / 5) * Math.PI,
          q = (t: number, xx: number): V3 => [xx, 0.03 + Math.sin(t) * 0.36, Math.cos(t) * 0.22];
        k.poly([q(a, -0.4), q(a, 0.4), q(b, 0.4), q(b, -0.4)].reverse(), m, { cut: false });
      }
      if (k.lod < 2) for (const xx of [-0.4, 0, 0.4]) for (let i = 0; i < 5; i++) k.rod([xx, 0.03 + Math.sin((i / 5) * Math.PI) * 0.37, Math.cos((i / 5) * Math.PI) * 0.23], [xx, 0.03 + Math.sin(((i + 1) / 5) * Math.PI) * 0.37, Math.cos(((i + 1) / 5) * Math.PI) * 0.23], 0.016, worn, 4);
    });
  pot(-0.45, 0, 0, 6);
  pot(0.45, 0, 0.05, -4);
  pot(0.02, 0.4, 0, 12);
  k.scan('lifebuoy', 0.95, 0.4, 0.1, 70, { rx: -12, far: 2 });
  k.cbox([1.8, 0.8, 0.5], [0, 0.4, 0]);
};
export const netrack: Plan = (k) => {
  for (const s of [-1, 1]) {
    k.box([0.1, 2.1, 0.1], [s * 1.7, 1.05, 0], worn, { cut: false });
    beam(k, [s * 1.7, 0, 0.6], [s * 1.7, 1.4, 0], 0.07, 0.07, worn);
  }
  k.box([3.6, 0.08, 0.08], [0, 2.08, 0], worn, { cut: false });
  const n = 9,
    c = P('cloth', '#5d6f62', { u: 0.35 });
  for (let i = 0; i < n; i++) {
    const x0 = -1.6 + (3.2 * i) / n,
      x1 = -1.6 + (3.2 * (i + 1)) / n,
      y = (j: number) => 0.75 + 0.5 * Math.abs(Math.sin(j * 1.05)),
      z = (j: number) => Math.sin(j * 2.1) * 0.09;
    const f: V3[] = [[x0, y(i), z(i)], [x1, y(i + 1), z(i + 1)], [x1, 2.1, z(i + 1) * 0.3], [x0, 2.1, z(i) * 0.3]];
    k.poly(f, c, { cut: false });
    k.poly([...f].reverse(), c, { cut: false });
  }
};
void BRASS;
