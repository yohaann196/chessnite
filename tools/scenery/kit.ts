/**
 * A small carpentry and masonry kit. Buildings are written as code in metres, y up, front towards +z, and come out as
 * triangles with a scanned surface, a tint and baked daylight per corner. Runs in Node (to write the asset files) and in
 * the browser (dev/kit.html, to look at the result while editing).
 */
import * as THREE from 'three';
import { gunzipSync } from 'three/addons/libs/fflate.module.js';
import { MeshBVH, SAH } from 'three-mesh-bvh';
import MEANS from '../../src/data/surfacemeans.json' with { type: 'json' };
import SURF from '../../src/data/surfaces.json' with { type: 'json' };
import { THIN } from '../../src/world/thin.ts';
import SCANS from './scans.json' with { type: 'json' };
import VEHICLES from './vehicles.json' with { type: 'json' };

export interface Paint {
  /** surface id from surfaces.json */
  s: string;
  /** tint */
  c: string;
  /** 0 to 1: shines by itself */
  g?: number;
  /** pattern size, 1 as scanned */
  u?: number;
  /** turn the pattern by 90 degrees */
  t?: boolean;
}
/** Scanned wood is dark in itself. Under a dark stain it would end up blacker than coal, which no wood is. */
const stain = (s: string, c: string) => {
  if (!/^(planks|timber|siding)$/.test(s)) return c;
  const q = new THREE.Color(c),
    [r, g, b] = (MEANS as unknown as Record<string, V3>)[s],
    all = q.r * r * 0.21 + q.g * g * 0.72 + q.b * b * 0.07;
  q.multiplyScalar(Math.hypot(all, s === 'timber' ? 0.02 : 0.05) / Math.max(all, 1e-3));
  return `#${q.setRGB(Math.min(1, q.r), Math.min(1, q.g), Math.min(1, q.b)).getHexString()}`;
};
export const P = (s: string, c = '#ffffff', o: Partial<Paint> = {}): Paint => ({ s, c: stain(s, c), ...o });
export type V3 = [number, number, number];
export interface Hole {
  /** centre along the wall, from its start */
  x: number;
  /** bottom */
  y: number;
  w: number;
  h: number;
  arch?: 'round' | 'gothic' | 'low';
  fill?: (k: Kit, h: Hole) => void;
  /** what the sides of the opening are made of */
  jamb?: Paint;
}
/** A lamp that also lights what is round it out of doors. */
export interface Glim {
  at: THREE.Vector3;
  /** strength */ p: number;
  /** metres it reaches */ r: number;
  /** colour */ c: string;
  /** where a floodlight points */ d: THREE.Vector3 | null;
  /** in a room, and so never switched off */ in?: boolean;
}
export interface Spot {
  at: V3;
  ry: number;
}
const LAYER = new Map(SURF.map((s, i) => [s.id, i])),
  SIZE = SURF.map((s) => s.m),
  /** smooth and pale enough to light up a room */
  PALE = new Set(
    ['flat', 'plaster', 'stucco', 'flaked', 'paint', 'marble', 'whitetile', 'floortile', 'concrete', 'slab', 'cloth'].map((s) =>
      LAYER.get(s)!,
    ),
  ),
  RAD = Math.PI / 180;
export const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * Pictures of boards laid side by side. A single board takes the middle of one of them, or it would show the joint to the
 * next. `up`: they stand upright in the picture; `mid`: where the middle of each lies; `wide`: how much of the picture one takes.
 */
const BOARDS: Record<string, { up: boolean; mid: number[]; wide: number }> = {
  planks: { up: true, mid: [0.114, 0.2237, 0.3365, 0.4488, 0.56, 0.6724, 0.7847, 0.8955], wide: 0.104 },
  timber: { up: false, mid: [0.049, 0.15, 0.252, 0.3633, 0.4751, 0.5772, 0.6885, 0.8062], wide: 0.096 },
  siding: { up: false, mid: [], wide: 0 },
};
/** The middle of one of the boards in a picture of wood, in metres across the grain. */
export const boardAt = (s: string, r: number) => BOARDS[s].mid[Math.floor(r * BOARDS[s].mid.length * 0.999)] * SIZE[LAYER.get(s)!];
/** Bars and ropes: the grain follows them. */
const grained = (p: Paint): Paint => (BOARDS[p.s]?.up === false ? { ...p, t: !p.t } : p);

export interface Mesh {
  pos: Float32Array;
  nor: Float32Array;
  uv: Float32Array;
  color: Float32Array;
  data: Float32Array;
  index: Uint32Array;
}
export interface Built {
  name: string;
  lods: Mesh[];
  /** faces given a second side and faces turned round, for each level of detail */ healed: number[][];
  /** strips of faces that lie inside the wall that parts them */ parted: number;
  /** slots closed after lifting, for each level of detail */ sealed: number[];
  /** what was put on what in the finest level because both shared a plane */ laid: Kit['laid'];
  col: { pos: Float32Array; index: Uint32Array } | null;
  /** the same for fences and railings, which can be shot through */
  net: { pos: Float32Array; index: Uint32Array } | null;
  spots: Spot[];
}

export class Kit {
  private p: number[] = [];
  private n: number[] = [];
  private uv: number[] = [];
  private c: number[] = [];
  private d: number[] = [];
  /** how thin the bar is that a corner belongs to: a place in THIN, 0 for everything else */
  private f: number[] = [];
  private fine = 0;
  /** a, b, c, whether it may be cut smaller for light */
  private tri: number[] = [];
  /** which piece each face came with, in the order of building; 0 for scanned things */
  private by: number[] = [];
  private piece = 0;
  /** pieces that are only a coat on something else */
  private thin = new Set<number>();
  /** pieces that are closed bodies */
  private closed = new Set<number>();
  /** what ended up on what where two pieces shared a plane */ readonly laid: { area: number; up: string; on: string; at: V3 }[] = [];
  readonly cp: number[] = [];
  readonly ci: number[] = [];
  /** the same for what stops people but neither shots nor eyes: fences, railings, wire */
  readonly np: number[] = [];
  readonly ni: number[] = [];
  readonly spots: Spot[] = [];
  readonly lamps: { at: THREE.Vector3; r: number }[] = [];
  readonly glims: Glim[] = [];
  private cores: Core[] = [];
  private m = new THREE.Matrix4();
  private nm = new THREE.Matrix3();
  private count = 0;
  /** colliders are only made once */
  solid = true;
  healed = [0, 0];
  parted = 0;
  sealed = 0;
  /** Mud thrown up from the road: everything below this height takes on its colour. */
  mud: { to: number; c: THREE.Color } | null = null;
  /** Walls of cloth: this share of the daylight comes through them. */
  canvas = 0;
  readonly lod: 0 | 1 | 2;
  private seed: number;
  constructor(lod: 0 | 1 | 2, seed = 1) {
    this.lod = lod;
    this.seed = seed;
  }
  rnd() {
    return hash(this.seed * 13.7 + this.count++ * 1.37);
  }
  pick<T>(a: readonly T[]) {
    return a[Math.floor(this.rnd() * a.length * 0.9999)];
  }

  /** From here on, things have been driven through the wet. */
  dirty(to: number, c = '#8d7a5f') {
    this.mud = { to, c: new THREE.Color(c).convertLinearToSRGB() };
  }

  // ------------------------------------------------------------------ frames
  /** Work in a moved and turned frame. Degrees. */
  at(x: number, y: number, z: number, ry: number, f: () => void, rx = 0, rz = 0) {
    const old = this.m;
    this.m = old
      .clone()
      .multiply(new THREE.Matrix4().makeTranslation(x, y, z))
      .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx * RAD, ry * RAD, rz * RAD, 'YXZ')));
    this.nm.getNormalMatrix(this.m);
    f();
    this.m = old;
    this.nm.getNormalMatrix(old);
  }
  /** Stains and the like, a hand's breadth in front of a wall: they take no light away from it. */
  film(f: () => void) {
    const from = this.piece;
    f();
    for (let i = from + 1; i <= this.piece; i++) this.thin.add(i);
  }
  /** Closed bodies with rounded edges: none of their faces needs a second side, and none may be lifted off by itself. */
  whole(f: () => void) {
    const from = this.piece;
    f();
    for (let i = from + 1; i <= this.piece; i++) this.closed.add(i);
  }
  /** Mirror along x. */
  flip(f: () => void) {
    const old = this.m;
    this.m = old.clone().multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
    this.nm.getNormalMatrix(this.m);
    f();
    this.m = old;
    this.nm.getNormalMatrix(old);
  }
  /** what is made now comes out as its own mirror image */
  get mirrored() {
    return this.m.determinant() < 0;
  }
  point(x: number, y: number, z: number) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.m);
  }
  /** What has been made so far and reaches into this box, as triangles in the coordinates of the moment. */
  within(lo: V3, hi: V3): V3[][] {
    const back = this.m.clone().invert(),
      q = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
      out: V3[][] = [];
    for (let i = 0; i < this.tri.length; i += 4) {
      const t = q.map((v, h) =>
        v
          .fromArray(this.p, this.tri[i + h] * 3)
          .applyMatrix4(back)
          .toArray(),
      );
      if (![0, 1, 2].some((h) => t.every((v) => v[h] < lo[h]) || t.every((v) => v[h] > hi[h]))) out.push(t);
    }
    return out;
  }

  // ------------------------------------------------------------------ triangles
  private vert(p: V3, n: V3, u: number, v: number, paint: Paint, rgb: THREE.Color, l: number) {
    const q = _p.set(...p).applyMatrix4(this.m),
      m = _n
        .set(...n)
        .applyMatrix3(this.nm)
        .normalize();
    this.p.push(q.x, q.y, q.z);
    this.n.push(m.x, m.y, m.z);
    this.uv.push(u, v);
    if (this.mud && !paint.g) {
      const f = Math.max(0, 1 - Math.max(0, q.y) / this.mud.to) ** 1.3 * (0.75 + 0.25 * Math.sin(q.x * 7 + q.z * 9));
      rgb = _c.copy(rgb).lerp(this.mud.c, f * 0.8);
    }
    this.c.push(rgb.r, rgb.g, rgb.b);
    this.d.push(l, paint.g ?? 0);
    this.f.push(this.fine);
    return this.p.length / 3 - 1;
  }
  /**
   * A flat outline with one normal. The pattern runs in metres along `ux` and `uy`, starting at `o`.
   * `cut`: large faces are divided so that light can change across them.
   */
  poly(pts: V3[], paint: Paint, o: { ux?: V3; uy?: V3; o?: [number, number]; cut?: boolean; tris?: number[]; nor?: V3 } = {}) {
    const l = LAYER.get(paint.s);
    if (l === undefined) throw new Error(`no surface ${paint.s}`);
    this.piece++;
    let nor = o.nor;
    if (!nor) {
      const v = new THREE.Vector3();
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i],
          b = pts[(i + 1) % pts.length];
        v.x += (a[1] - b[1]) * (a[2] + b[2]);
        v.y += (a[2] - b[2]) * (a[0] + b[0]);
        v.z += (a[0] - b[0]) * (a[1] + b[1]);
      }
      v.normalize();
      nor = [v.x, v.y, v.z];
    }
    let { ux, uy } = o;
    if (!ux || !uy) {
      const ax = Math.abs(nor[0]),
        ay = Math.abs(nor[1]),
        az = Math.abs(nor[2]);
      if (ay > ax && ay > az)
        [ux, uy] = [
          [1, 0, 0],
          [0, 0, -1],
        ];
      else if (ax > az)
        [ux, uy] = [
          [0, 0, nor[0] > 0 ? -1 : 1],
          [0, 1, 0],
        ];
      else
        [ux, uy] = [
          [nor[2] > 0 ? 1 : -1, 0, 0],
          [0, 1, 0],
        ];
    }
    if (paint.t) [ux, uy] = [uy, ux];
    const s = 1 / (SIZE[l] * (paint.u ?? 1)),
      [ou, ov] = o.o ?? [0, 0],
      rgb = new THREE.Color(paint.c).convertLinearToSRGB(),
      base = pts.map((q) =>
        this.vert(
          q,
          nor,
          (q[0] * ux[0] + q[1] * ux[1] + q[2] * ux[2] + ou) * s,
          (q[0] * uy[0] + q[1] * uy[1] + q[2] * uy[2] + ov) * s,
          paint,
          rgb,
          l,
        ),
      ),
      cut = o.cut === false ? 0 : 1,
      flip = this.m.determinant() < 0;
    const t = o.tris;
    if (t) for (let i = 0; i < t.length; i += 3) this.push(base[t[i]], base[t[i + 1]], base[t[i + 2]], cut, flip);
    else for (let i = 1; i < pts.length - 1; i++) this.push(base[0], base[i], base[i + 1], cut, flip);
  }
  private push(a: number, b: number, c: number, cut: number, flip: boolean, by = this.piece) {
    this.by.push(by);
    if (flip) this.tri.push(a, c, b, cut);
    else this.tri.push(a, b, c, cut);
  }
  /** Curved surfaces: every corner has its own normal. */
  mesh(
    v: { p: V3; n: V3; u: number; v: number; /** its own colour, red to blue from 0 to 1 */ c?: V3 }[],
    tris: number[],
    paint: Paint,
    cut = false,
  ) {
    this.piece++;
    const l = LAYER.get(paint.s)!,
      s = 1 / (SIZE[l] * (paint.u ?? 1)),
      rgb = new THREE.Color(paint.c).convertLinearToSRGB(),
      own = new THREE.Color(),
      b = v.map((q) =>
        this.vert(
          q.p,
          q.n,
          (paint.t ? q.v : q.u) * s,
          (paint.t ? q.u : q.v) * s,
          paint,
          q.c ? own.setRGB(...q.c, THREE.LinearSRGBColorSpace) : rgb,
          l,
        ),
      ),
      flip = this.m.determinant() < 0;
    for (let i = 0; i < tris.length; i += 3) this.push(b[tris[i]], b[tris[i + 1]], b[tris[i + 2]], cut ? 1 : 0, flip);
  }

  /** A photo-scanned prop, standing at a point. `far`: leave it out from this level of detail on. */
  scan(
    id: string,
    x: number,
    y: number,
    z: number,
    ry = 0,
    o: { s?: number; c?: string; far?: number; col?: boolean; rx?: number; rz?: number } = {},
  ) {
    const q = scans.get(id) ?? unpack(id);
    if (this.lod >= (o.far ?? 3)) return;
    const { p, n, t, m, i } = q.lods[this.lod],
      l = LAYER.get(`scan${q.page}`)!,
      rgb = new THREE.Color(o.c ?? '#ffffff').convertLinearToSRGB(),
      k = o.s ?? 1;
    this.at(
      x,
      y,
      z,
      ry,
      () => {
        const base = this.p.length / 3,
          flip = this.m.determinant() < 0;
        for (let v = 0; v < m.length; v++) {
          this.vert(
            [(p[v * 3] / 2000) * k, (p[v * 3 + 1] / 2000) * k, (p[v * 3 + 2] / 2000) * k],
            [n[v * 3], n[v * 3 + 1], n[v * 3 + 2]],
            t[v * 2] / 65535,
            t[v * 2 + 1] / 65535,
            { s: '', c: '', g: m[v] / 255 },
            rgb,
            l,
          );
        }
        for (let v = 0; v < i.length; v += 3) this.push(base + i[v], base + i[v + 1], base + i[v + 2], 0, flip, 0);
        if (o.col) {
          const a = q.lo,
            b = q.hi;
          this.cbox(
            [(b[0] - a[0]) * k, (b[1] - a[1]) * k, (b[2] - a[2]) * k],
            [((a[0] + b[0]) / 2) * k, ((a[1] + b[1]) / 2) * k, ((a[2] + b[2]) / 2) * k],
          );
        }
      },
      o.rx,
      o.rz,
    );
  }

  /**
   * A finished body from tools/vehicles, dressed by the part each surface plays (body, dark, glass …). The pattern lies on it
   * from the side each triangle faces.
   */
  body(id: string, paint: Record<string, Paint>) {
    const lod = vehicle(id)[this.lod],
      flip = this.m.determinant() < 0;
    for (const [role, { p, n, i: ix }] of Object.entries(lod)) {
      const w = paint[role];
      if (!w) throw new Error(`${id}: no paint for ${role}`);
      this.piece++;
      const l = LAYER.get(w.s)!,
        s = 1 / (SIZE[l] * (w.u ?? 1) * 1000),
        rgb = new THREE.Color(w.c).convertLinearToSRGB(),
        made = new Map<number, number>();
      for (let i = 0; i < ix.length; i += 3) {
        const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3],
          e = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]],
          f = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]],
          g = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]],
          h = g.map(Math.abs),
          side = h[1] > h[0] && h[1] > h[2] ? 1 : h[0] > h[2] ? 0 : 2,
          key = side * 2 + (g[side] > 0 ? 1 : 0);
        const v = [ix[i], ix[i + 1], ix[i + 2]].map((k) => {
          let t = made.get(k * 6 + key);
          if (t === undefined) {
            const [x, y, z] = [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]],
              d = key & 1 ? 1 : -1,
              [u, o] = side === 1 ? [x, -z] : side === 0 ? [-z * d, y] : [x * d, y];
            t = this.vert(
              [x / 1000, y / 1000, z / 1000],
              [n[k * 3], n[k * 3 + 1], n[k * 3 + 2]],
              (w.t ? o : u) * s,
              (w.t ? u : o) * s,
              w,
              rgb,
              l,
            );
            made.set(k * 6 + key, t);
          }
          return t;
        });
        this.push(v[0], v[1], v[2], 1, flip);
      }
    }
  }

  /**
   * Paint flat shapes (convex, counter-clockwise, in metres) on whatever stands there already. They are thrown from x, y, z against
   * the direction `ry` looks in and follow the surface with every corner.
   */
  stamp(shapes: [number, number][][], x: number, y: number, z: number, ry: number, paint: Paint) {
    const a = ry * RAD,
      dir = new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a)),
      side = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)),
      ray = new THREE.Ray(new THREE.Vector3(), dir),
      t = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
      hit = new THREE.Vector3(),
      far = Math.max(...shapes.flat().map(([u, v]) => Math.hypot(u, v))) + 0.1,
      near: number[] = [];
    for (let i = 0; i < this.tri.length; i += 4) {
      t.forEach((q, k) => q.fromArray(this.p, this.tri[i + k] * 3));
      if (Math.min(t[0].y, t[1].y, t[2].y) < y + far && Math.max(t[0].y, t[1].y, t[2].y) > y - far) near.push(i);
    }
    for (const shape of shapes) {
      const v: { p: V3; n: V3; u: number; v: number }[] = [];
      for (const [u, w] of shape) {
        ray.origin.set(x, y + w, z).addScaledVector(side, u);
        let best = 1.5,
          n: THREE.Vector3 | null = null;
        for (const i of near) {
          t.forEach((q, k) => q.fromArray(this.p, this.tri[i + k] * 3));
          if (!ray.intersectTriangle(t[0], t[1], t[2], true, hit)) continue;
          const d = hit.distanceTo(ray.origin);
          if (d < best) {
            best = d;
            n = new THREE.Vector3().subVectors(t[1], t[0]).cross(t[2].sub(t[0])).normalize();
          }
        }
        if (!n) break;
        const q = ray.origin.clone().addScaledVector(dir, best).addScaledVector(n, 0.004);
        v.push({ p: [q.x, q.y, q.z], n: [n.x, n.y, n.z], u, v: w });
      }
      if (v.length === shape.length) this.mesh(v, Array.from({ length: v.length - 2 }, (_, i) => [0, i + 1, i + 2]).flat(), paint);
    }
  }

  // ------------------------------------------------------------------ solids
  /**
   * A box by size and centre. `skip` names faces nobody sees: x X y Y z Z (small letter: the negative side).
   * Each one takes its pattern from a different place, along its longest side; `from` says which.
   */
  box(
    [sx, sy, sz]: V3,
    [cx, cy, cz]: V3,
    paint: Paint,
    o: { skip?: string; col?: boolean; ry?: number; rx?: number; rz?: number; cut?: boolean; fix?: boolean; from?: [number, number] } = {},
  ) {
    const go = () => {
      const x = sx / 2,
        y = sy / 2,
        z = sz / 2,
        k = o.skip ?? '',
        long = sx >= sy && sx >= sz ? 0 : sy >= sz ? 1 : 2,
        off: [number, number] = o.fix ? [0, 0] : (o.from ?? [this.rnd() * 7, this.rnd() * 7]),
        wood = o.fix || o.from || paint.t ? undefined : BOARDS[paint.s],
        size = [sx, sy, sz],
        scale = wood ? SIZE[LAYER.get(paint.s)!] * (paint.u ?? 1) : 1,
        cut = o.cut ?? Math.max(sx, sy, sz) > 1.6;
      const f = (id: string, pts: V3[], a: number, b: number) => {
        if (k.includes(id)) return;
        // the pattern's own upright goes along the longest side
        const ax = (i: number): V3 => [i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0];
        let [u, v] = o.fix ? [a, b] : b === long ? [a, b] : a === long ? [b, a] : [a, b],
          at = off;
        if (wood) {
          const across = size[u] <= wood.wide * scale * 1.04,
            mid = wood.mid[Math.floor((off[0] / 7) * wood.mid.length * 0.999)] * scale,
            // the ends of a board stay out of sight where it is short enough
            on = size[v] < scale * 0.96 ? scale / 2 + (off[1] / 7 - 0.5) * (scale * 0.96 - size[v]) : off[1];
          if (wood.mid.length) at = [across ? mid : off[0], on];
          if (!wood.up) {
            [u, v] = [v, u];
            at = [at[1], at[0]];
          }
        }
        this.poly(pts, paint, { ux: ax(u), uy: ax(v), o: at, cut });
      };
      f(
        'Z',
        [
          [-x, -y, z],
          [x, -y, z],
          [x, y, z],
          [-x, y, z],
        ],
        0,
        1,
      );
      f(
        'z',
        [
          [x, -y, -z],
          [-x, -y, -z],
          [-x, y, -z],
          [x, y, -z],
        ],
        0,
        1,
      );
      f(
        'X',
        [
          [x, -y, z],
          [x, -y, -z],
          [x, y, -z],
          [x, y, z],
        ],
        2,
        1,
      );
      f(
        'x',
        [
          [-x, -y, -z],
          [-x, -y, z],
          [-x, y, z],
          [-x, y, -z],
        ],
        2,
        1,
      );
      f(
        'Y',
        [
          [-x, y, z],
          [x, y, z],
          [x, y, -z],
          [-x, y, -z],
        ],
        0,
        2,
      );
      f(
        'y',
        [
          [-x, -y, -z],
          [x, -y, -z],
          [x, -y, z],
          [-x, -y, z],
        ],
        0,
        2,
      );
      if (o.col) this.cbox([sx, sy, sz], [0, 0, 0]);
    };
    this.at(cx, cy, cz, o.ry ?? 0, go, o.rx, o.rz);
  }
  /**
   * Round things: cylinders, cones, pots. `prof` is (radius, height) from the bottom up, `paint` one for everything or one for
   * each stretch between two points of it. Coarser levels get fewer sides by themselves.
   */
  lathe(
    prof: [number, number][],
    [x, y, z]: V3,
    paint: Paint | Paint[],
    seg = 16,
    o: {
      col?: boolean;
      rx?: number;
      rz?: number;
      ry?: number;
      arc?: [number, number];
      cut?: boolean;
      /** round in both directions, like a ball: no edges between one stretch and the next */ smooth?: boolean;
    } = {},
  ) {
    const wide = Math.max(0.02, ...prof.map((q) => q[0])),
      part = o.arc ? Math.abs(o.arc[1] - o.arc[0]) / 360 : 1;
    // more than eight sides are meant to look round: then no side may lie further than 6 mm from the curve
    if (seg > 8) seg = Math.max(seg, Math.min(40, Math.ceil((Math.PI / Math.acos(1 - 0.006 / wide)) * part)));
    if (this.lod) seg = Math.max(5, Math.round(seg * (this.lod === 1 ? 0.6 : 0.4)));
    this.at(
      x,
      y,
      z,
      o.ry ?? 0,
      () => {
        const [a0, a1] = (o.arc ?? [0, 360]).map((v) => v * RAD),
          R = Math.max(...prof.map((q) => q[0])),
          out = (i: number): [number, number] => {
            const [r0, h0] = prof[i],
              [r1, h1] = prof[i + 1],
              l = Math.hypot(r1 - r0, h1 - h0) || 1;
            return [(h1 - h0) / l, -(r1 - r0) / l];
          },
          /** the normal at a point of the outline: halfway between its two stretches */
          round = (i: number): [number, number] => {
            if (prof[i][0] < 1e-5) return [0, i ? 1 : -1];
            const a = out(Math.max(0, i - 1)),
              b = out(Math.min(prof.length - 2, i)),
              l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
            return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
          };
        let v0 = 0;
        for (let i = 0; i < prof.length - 1; i++) {
          const [r0, h0] = prof[i],
            [r1, h1] = prof[i + 1],
            len = Math.hypot(r1 - r0, h1 - h0);
          if (len < 1e-5) continue;
          const [n0, n1] = o.smooth ? [round(i), round(i + 1)] : [out(i), out(i)],
            // a round floor is laid straight, not in a ring
            level = Math.abs(h1 - h0) < Math.abs(r1 - r0) * 0.15,
            vs: { p: V3; n: V3; u: number; v: number }[] = [],
            t: number[] = [];
          for (let s = 0; s <= seg; s++) {
            const a = a0 + ((a1 - a0) * s) / seg,
              sn = Math.sin(a),
              cs = Math.cos(a);
            vs.push(
              { p: [sn * r0, h0, cs * r0], n: [sn * n0[0], n0[1], cs * n0[0]], u: level ? sn * r0 : a * R, v: level ? -cs * r0 : v0 },
              { p: [sn * r1, h1, cs * r1], n: [sn * n1[0], n1[1], cs * n1[0]], u: level ? sn * r1 : a * R, v: level ? -cs * r1 : v0 + len },
            );
            if (s) {
              const b = (s - 1) * 2;
              if (r0 > 1e-5) t.push(b, b + 2, b + 3);
              if (r1 > 1e-5) t.push(b, b + 3, b + 1);
            }
          }
          this.mesh(vs, t, Array.isArray(paint) ? paint[i] : paint, o.cut);
          v0 += len;
        }
        if (o.col) {
          const h0 = Math.min(...prof.map((q) => q[1])),
            h1 = Math.max(...prof.map((q) => q[1]));
          this.ccyl(R, h1 - h0, [0, (h0 + h1) / 2, 0]);
        }
      },
      o.rx,
      o.rz,
    );
  }
  cyl(r: number, h: number, c: V3, paint: Paint, seg = 12, o: Parameters<Kit['lathe']>[4] & { r1?: number; caps?: boolean } = {}) {
    const r1 = o.r1 ?? r,
      b: [number, number][] = [
        [r, -h / 2],
        [r1, h / 2],
      ];
    this.lathe(o.caps === false ? b : [[0, -h / 2], ...b, [0, h / 2]], c, paint, seg, o);
  }
  private mesh3 = false;
  /** Made of something this thin, in metres from the middle to the outside. */
  slim(r: number, f: () => void) {
    const old = this.fine,
      step = THIN.findLastIndex((mm) => mm <= r * 1000 + 0.01);
    // 1 to 3 are the same
    if (!this.mesh3) this.fine = r > 0.032 ? 0 : step === 3 ? 1 : Math.max(0, step);
    f();
    this.fine = old;
  }
  /** The wires of a mesh, one after the other: which of them go first when it is seen from farther and farther away. */
  woven(i: number, f: () => void) {
    const old = this.fine;
    this.fine = i % 2 ? 3 : i % 4 ? 2 : 1;
    this.mesh3 = true;
    f();
    this.mesh3 = false;
    this.fine = old;
  }
  /** A round bar from one point to another. */
  rod(a: V3, b: V3, r: number, paint: Paint, seg = 6, caps = false) {
    const va = new THREE.Vector3(...a),
      d = new THREE.Vector3(...b).sub(va),
      l = d.length(),
      old = this.m;
    this.m = old
      .clone()
      .multiply(
        new THREE.Matrix4().compose(
          va.addScaledVector(d, 0.5),
          new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()),
          new THREE.Vector3(1, 1, 1),
        ),
      );
    this.nm.getNormalMatrix(this.m);
    this.slim(l > r * 5 ? r : 1, () => this.cyl(r, l, [0, 0, 0], grained(paint), seg, { caps }));
    this.m = old;
    this.nm.getNormalMatrix(old);
  }
  /**
   * A bent bar, pipe, rope or handle along these points, whole at every bend. `soft` rounds the way: so many steps from one
   * point to the next at the finest level. `r` may be a number for each point, to let it taper.
   */
  tube(
    pts: V3[],
    r: number | number[],
    paint: Paint,
    seg = 6,
    o: { soft?: number; closed?: boolean; caps?: boolean; /** keep the number of sides at coarser levels */ same?: boolean } = {},
  ) {
    const steps = Math.max(1, Math.round((o.soft ?? 1) * [1, 0.5, 0.34][this.lod])),
      given = pts.map((q) => new THREE.Vector3(...q)),
      thick = (t: number) => {
        if (typeof r === 'number') return r;
        const i = Math.min(r.length - 2, Math.floor(t));
        return r[i] + (r[i + 1] - r[i]) * (t - i);
      },
      way: THREE.Vector3[] = [],
      wide: number[] = [];
    if (this.lod && !o.same) seg = Math.max(3, Math.round(seg * (this.lod === 1 ? 0.7 : 0.5)));
    const spans = given.length - (o.closed ? 0 : 1),
      curve = steps > 1 ? new THREE.CatmullRomCurve3(given, o.closed, 'centripetal') : null;
    for (let i = 0; i <= spans * steps; i++) {
      if (o.closed && i === spans * steps) break;
      way.push(curve ? curve.getPoint(i / (spans * steps)) : given[i].clone());
      wide.push(thick(i / steps));
    }
    const n = way.length,
      along: THREE.Vector3[] = [];
    for (let i = 0; i < n - (o.closed ? 0 : 1); i++) along.push(way[(i + 1) % n].clone().sub(way[i]).normalize());
    // one frame for each stretch, carried on from the last without turning about the bar
    const first = along[0],
      side = Math.abs(first.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0),
      U: THREE.Vector3[] = [side.addScaledVector(first, -side.dot(first)).normalize()],
      q = new THREE.Quaternion();
    for (let i = 1; i < along.length; i++) U.push(U[i - 1].clone().applyQuaternion(q.setFromUnitVectors(along[i - 1], along[i])));
    let twist = 0;
    if (o.closed) {
      const end = U[n - 1].clone().applyQuaternion(q.setFromUnitVectors(along[n - 1], first));
      twist = Math.atan2(end.clone().cross(U[0]).dot(first), end.dot(U[0]));
    }
    const vs: { p: V3; n: V3; u: number; v: number }[] = [],
      tris: number[] = [],
      last = o.closed ? n : n - 1,
      e0 = new THREE.Vector3(),
      e1 = new THREE.Vector3(),
      W = new THREE.Vector3();
    let long = 0;
    for (let i = 0; i <= last; i++) {
      const k = i % n,
        a = o.closed ? (i + n - 1) % n : Math.max(0, i - 1),
        b = o.closed ? k : Math.min(along.length - 1, i),
        mid = along[a].clone().add(along[b]).normalize(),
        lean = Math.max(0.45, along[a].dot(mid));
      if (i) long += way[k].distanceTo(way[(i - 1) % n]);
      for (let s = 0; s <= seg; s++) {
        const w = (s / seg) * 2 * Math.PI,
          spin = (f: number) => w + (o.closed ? (twist * f) / n : 0),
          dir = (e: THREE.Vector3, h: number, f: number) => {
            W.crossVectors(along[h], U[h]);
            return e
              .copy(U[h])
              .multiplyScalar(Math.cos(spin(f)))
              .addScaledVector(W, Math.sin(spin(f)));
          };
        dir(e0, a, i);
        dir(e1, b, i);
        // where both stretches meet: slide along the first until the ring lies in the plane between them
        const at = way[k]
            .clone()
            .addScaledVector(e0, wide[k])
            .addScaledVector(along[a], (-wide[k] * e0.dot(mid)) / lean),
          nn = e0.add(e1).normalize();
        vs.push({ p: [at.x, at.y, at.z], n: [nn.x, nn.y, nn.z], u: w * wide[k], v: long });
        if (i && s) {
          const m = seg + 1,
            c = (i - 1) * m + s - 1;
          tris.push(c, c + 1, c + m + 1, c, c + m + 1, c + m);
        }
      }
    }
    const body = o.caps || o.closed ? (f: () => void) => this.whole(f) : (f: () => void) => f();
    this.slim(Math.max(...wide), () =>
      body(() => {
        this.mesh(vs, tris, grained(paint));
        if (!o.caps || o.closed) return;
        for (const [k, d] of [
          [0, first.clone().negate()],
          [n - 1, along[along.length - 1]],
        ] as const) {
          const ring = vs.slice(k * (seg + 1), k * (seg + 1) + seg).map((v) => v.p);
          this.poly(k ? ring : ring.reverse(), paint, { nor: [d.x, d.y, d.z], cut: false });
        }
      }),
    );
  }
  /** Push an outline (x right, y up, counter-clockwise) backwards from z = 0 by `depth`. */
  slab(
    out: [number, number][],
    depth: number,
    paint: Paint,
    o: { back?: boolean; edge?: Paint; holes?: [number, number][][]; col?: boolean } = {},
  ) {
    const holes = o.holes ?? [],
      v2 = (q: [number, number][]) => q.map(([x, y]) => new THREE.Vector2(x, y)),
      faces = THREE.ShapeUtils.triangulateShape(v2(out), holes.map(v2)).flat(),
      all = [...out, ...holes.flat()];
    const area = THREE.ShapeUtils.area(v2(out)) > 0;
    const tri = area ? faces : faces;
    this.poly(
      all.map(([x, y]): V3 => [x, y, 0]),
      paint,
      { tris: tri, nor: [0, 0, 1], ux: [1, 0, 0], uy: [0, 1, 0] },
    );
    if (o.back !== false) {
      const r = [...tri];
      for (let i = 0; i < r.length; i += 3) [r[i + 1], r[i + 2]] = [r[i + 2], r[i + 1]];
      this.poly(
        all.map(([x, y]): V3 => [x, y, -depth]),
        paint,
        { tris: r, nor: [0, 0, -1], ux: [1, 0, 0], uy: [0, 1, 0] },
      );
    }
    const rim = (loop: [number, number][], inner: boolean) => {
      for (let i = 0; i < loop.length; i++) {
        const [ax, ay] = loop[i],
          [bx, by] = loop[(i + 1) % loop.length],
          q: V3[] = [
            [ax, ay, 0],
            [ax, ay, -depth],
            [bx, by, -depth],
            [bx, by, 0],
          ];
        this.poly(inner ? q.reverse() : q, o.edge ?? paint);
      }
    };
    rim(out, false);
    for (const h of holes) rim(THREE.ShapeUtils.area(v2(h)) > 0 ? h : [...h].reverse(), true);
    if (o.col) this.cslab(out, depth);
  }

  // ------------------------------------------------------------------ colliders
  /**
   * Floors of a house where nobody ever gets in, from corner to corner of the outer walls. Those need no inner side; a dark
   * block keeps the sky from shining through the finest cracks between them. `t` is as deep as the windows go.
   */
  core([x0, y0, z0]: V3, [x1, y1, z1]: V3, t: number) {
    this.cores.push({ back: this.m.clone().invert(), box: new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)) });
    const d = t + 0.04;
    this.box([x1 - x0 - d * 2, y1 - y0 - 0.1, z1 - z0 - d * 2], [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], P('flat', '#121315'), {
      cut: false,
    });
  }
  /** A solid box; an `open` one stops people, but can be seen and shot through. */
  cbox([sx, sy, sz]: V3, [cx, cy, cz]: V3, open = false) {
    if (!this.solid) return;
    const cp = open ? this.np : this.cp,
      ci = open ? this.ni : this.ci,
      b = cp.length / 3;
    for (let i = 0; i < 8; i++) {
      const q = this.point(cx + ((i & 1) - 0.5) * sx, cy + (((i >> 1) & 1) - 0.5) * sy, cz + (((i >> 2) & 1) - 0.5) * sz);
      cp.push(q.x, q.y, q.z);
    }
    for (const [a, c, d, e] of [
      [0, 2, 3, 1],
      [4, 5, 7, 6],
      [0, 1, 5, 4],
      [2, 6, 7, 3],
      [0, 4, 6, 2],
      [1, 3, 7, 5],
    ])
      ci.push(b + a, b + c, b + d, b + a, b + d, b + e);
  }
  ccyl(r: number, h: number, [x, y, z]: V3, n = 10) {
    if (!this.solid) return;
    const b = this.cp.length / 3;
    for (let i = 0; i < n; i++)
      for (const s of [-0.5, 0.5]) {
        const a = (i / n) * Math.PI * 2,
          q = this.point(x + Math.sin(a) * r, y + s * h, z + Math.cos(a) * r);
        this.cp.push(q.x, q.y, q.z);
      }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.ci.push(b + i * 2, b + j * 2, b + j * 2 + 1, b + i * 2, b + j * 2 + 1, b + i * 2 + 1);
      if (i > 1) this.ci.push(b, b + i * 2, b + (i - 1) * 2, b + 1, b + (i - 1) * 2 + 1, b + i * 2 + 1);
    }
  }
  cpoly(pts: V3[]) {
    if (!this.solid) return;
    const b = this.cp.length / 3;
    for (const q of pts) {
      const w = this.point(...q);
      this.cp.push(w.x, w.y, w.z);
    }
    for (let i = 1; i < pts.length - 1; i++) this.ci.push(b, b + i, b + i + 1);
  }
  cslab(out: [number, number][], depth: number) {
    this.cpoly(out.map(([x, y]): V3 => [x, y, 0]));
    this.cpoly(out.map(([x, y]): V3 => [x, y, -depth]));
    for (let i = 0; i < out.length; i++) {
      const [ax, ay] = out[i],
        [bx, by] = out[(i + 1) % out.length];
      this.cpoly([
        [ax, ay, 0],
        [ax, ay, -depth],
        [bx, by, -depth],
        [bx, by, 0],
      ]);
    }
  }
  /** Where a chest or a crate of supplies may stand. */
  spot(x: number, y: number, z: number, ry = 0) {
    if (!this.solid) return;
    const q = this.point(x, y, z),
      f = new THREE.Vector3(Math.sin(ry * RAD), 0, Math.cos(ry * RAD)).transformDirection(this.m);
    this.spots.push({ at: [q.x, q.y, q.z], ry: Math.atan2(f.x, f.z) / RAD });
  }
  lamp(x: number, y: number, z: number, r = 5) {
    this.lamps.push({ at: this.point(x, y, z), r });
  }
  /** Light for the ground, walls and people near a lamp in the open. */
  glim(x: number, y: number, z: number, p: number, r: number, c = '#ffb56b', dir?: V3) {
    this.glims.push({ at: this.point(x, y, z), p, r, c, d: dir ? new THREE.Vector3(...dir).transformDirection(this.m) : null });
  }

  // ------------------------------------------------------------------ walls
  /**
   * A straight wall from a to b; its front looks to the right-hand side of the way from a to b seen from above
   * (walk around a house with the house on your left: front left, front right, back right, back left).
   */
  wall(
    a: [number, number],
    b: [number, number],
    y0: number,
    y1: number,
    t: number,
    out: Paint,
    inn: Paint | null,
    holes: Hole[] = [],
    o: { col?: boolean; top?: boolean; ends?: boolean; /** metres of the picture that lie before its start */ from?: number } = {},
  ) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      L = Math.hypot(dx, dz);
    this.at(a[0], 0, a[1], Math.atan2(-dz, dx) / RAD, () => {
      const xs = [...new Set([0, L, ...holes.flatMap((h) => [h.x - h.w / 2, h.x + h.w / 2])])].sort((p, q) => p - q),
        ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h.y, h.y + h.h])])].sort((p, q) => p - q).filter((y) => y >= y0 && y <= y1),
        inside = (x: number, y: number) => holes.find((h) => Math.abs(x - h.x) < h.w / 2 && y > h.y && y < h.y + h.h);
      for (let i = 0; i < xs.length - 1; i++) {
        const x0 = xs[i],
          x1 = xs[i + 1];
        let from = -1;
        for (let j = 0; j < ys.length - 1; j++) {
          const full = !inside((x0 + x1) / 2, (ys[j] + ys[j + 1]) / 2);
          if (full) {
            if (from < 0) from = ys[j];
            this.poly(
              [
                [x0, ys[j], 0],
                [x1, ys[j], 0],
                [x1, ys[j + 1], 0],
                [x0, ys[j + 1], 0],
              ],
              out,
              { o: [o.from ?? 0, 0] },
            );
            if (inn)
              this.poly(
                [
                  [x1, ys[j], -t],
                  [x0, ys[j], -t],
                  [x0, ys[j + 1], -t],
                  [x1, ys[j + 1], -t],
                ],
                inn,
              );
          }
          if (from >= 0 && (!full || j === ys.length - 2)) {
            const to = full ? ys[j + 1] : ys[j];
            if (o.col !== false) this.cbox([x1 - x0, to - from, t], [(x0 + x1) / 2, (from + to) / 2, -t / 2]);
            from = -1;
          }
        }
      }
      if (o.top)
        this.poly(
          [
            [0, y1, 0],
            [L, y1, 0],
            [L, y1, -t],
            [0, y1, -t],
          ],
          out,
        );
      if (o.ends) {
        this.poly(
          [
            [0, y0, -t],
            [0, y0, 0],
            [0, y1, 0],
            [0, y1, -t],
          ],
          out,
        );
        this.poly(
          [
            [L, y0, 0],
            [L, y0, -t],
            [L, y1, -t],
            [L, y1, 0],
          ],
          out,
        );
      }
      for (const h of holes)
        this.at(h.x, h.y, 0, 0, () => {
          this.reveal(h, t, h.jamb ?? out, out, inn);
          h.fill?.(this, h);
        });
    });
  }
  /** The sides of an opening, and the masonry above an arch. */
  private reveal(h: Hole, t: number, jamb: Paint, out: Paint, inn: Paint | null) {
    const w = h.w / 2,
      H = h.h;
    const top = arch(h);
    // below the spring of the arch
    const s = top[0][1];
    this.poly(
      [
        [-w, 0, 0],
        [-w, 0, -t],
        [-w, s, -t],
        [-w, s, 0],
      ].reverse() as V3[],
      jamb,
      { nor: [1, 0, 0] },
    );
    this.poly(
      [
        [w, 0, 0],
        [w, 0, -t],
        [w, s, -t],
        [w, s, 0],
      ] as V3[],
      jamb,
      { nor: [-1, 0, 0] },
    );
    if (h.y > 0.01)
      this.poly(
        [
          [-w, 0, 0],
          [w, 0, 0],
          [w, 0, -t],
          [-w, 0, -t],
        ],
        jamb,
      );
    for (let i = 0; i < top.length - 1; i++) {
      const [ax, ay] = top[i],
        [bx, by] = top[i + 1],
        l = Math.hypot(bx - ax, by - ay);
      if (l < 1e-4) continue;
      const nx = (by - ay) / l,
        ny = -(bx - ax) / l;
      this.poly(
        [
          [ax, ay, -t],
          [bx, by, -t],
          [bx, by, 0],
          [ax, ay, 0],
        ],
        jamb,
        { nor: [nx, ny, 0], ux: [bx > ax ? 1 : -1, 0, 0], uy: [0, 0, 1], cut: false },
      );
      if (H - ay > 1e-3 || H - by > 1e-3) {
        this.poly(
          [
            [ax, ay, 0],
            [bx, by, 0],
            [bx, H, 0],
            [ax, H, 0],
          ],
          out,
          { nor: [0, 0, 1], ux: [1, 0, 0], uy: [0, 1, 0] },
        );
        if (inn)
          this.poly(
            [
              [bx, by, -t],
              [ax, ay, -t],
              [ax, H, -t],
              [bx, H, -t],
            ],
            inn,
            { nor: [0, 0, -1], ux: [-1, 0, 0], uy: [0, 1, 0] },
          );
      }
    }
  }
  /** The triangle of wall under a roof. `w` wide at y, rising to `h` above it. */
  gable(w: number, y: number, h: number, t: number, out: Paint, inn: Paint | null, holes: [number, number][][] = [], top = 0) {
    const o: [number, number][] = top
        ? [
            [-w / 2, y],
            [w / 2, y],
            [top / 2, y + h],
            [-top / 2, y + h],
          ]
        : [
            [-w / 2, y],
            [w / 2, y],
            [0, y + h],
          ],
      v2 = (q: [number, number][]) => q.map(([x, yy]) => new THREE.Vector2(x, yy)),
      f = THREE.ShapeUtils.triangulateShape(v2(o), holes.map(v2)).flat(),
      all = [...o, ...holes.flat()];
    this.poly(
      all.map(([x, yy]): V3 => [x, yy, 0]),
      out,
      { tris: f, nor: [0, 0, 1], ux: [1, 0, 0], uy: [0, 1, 0] },
    );
    if (inn) {
      const r = [...f];
      for (let i = 0; i < r.length; i += 3) [r[i + 1], r[i + 2]] = [r[i + 2], r[i + 1]];
      this.poly(
        all.map(([x, yy]): V3 => [x, yy, -t]),
        inn,
        { tris: r, nor: [0, 0, -1], ux: [-1, 0, 0], uy: [0, 1, 0] },
      );
    }
    this.cslab(o, t);
    for (const hole of holes) {
      const loop = THREE.ShapeUtils.area(v2(hole)) > 0 ? hole : [...hole].reverse();
      for (let i = 0; i < loop.length; i++) {
        const [ax, ay] = loop[i],
          [bx, by] = loop[(i + 1) % loop.length];
        this.poly(
          [
            [bx, by, 0],
            [bx, by, -t],
            [ax, ay, -t],
            [ax, ay, 0],
          ],
          out,
        );
      }
    }
  }

  // ------------------------------------------------------------------ finish
  /** Divide long faces, so that baked light has corners to live on. */
  private refine(limit: number) {
    const { p, n, uv, c, d } = this,
      L2 = limit * limit;
    for (let pass = 0; pass < 9; pass++) {
      const out: number[] = [],
        mid = new Map<number, number>();
      let any = false;
      const len = (a: number, b: number) =>
        (p[a * 3] - p[b * 3]) ** 2 + (p[a * 3 + 1] - p[b * 3 + 1]) ** 2 + (p[a * 3 + 2] - p[b * 3 + 2]) ** 2;
      const half = (a: number, b: number) => {
        const k = a < b ? a * 1e7 + b : b * 1e7 + a;
        let m = mid.get(k);
        if (m === undefined) {
          m = p.length / 3;
          for (let i = 0; i < 3; i++) p.push((p[a * 3 + i] + p[b * 3 + i]) / 2);
          for (let i = 0; i < 3; i++) n.push(n[a * 3 + i] + n[b * 3 + i]);
          const l = Math.hypot(n[m * 3], n[m * 3 + 1], n[m * 3 + 2]) || 1;
          for (let i = 0; i < 3; i++) n[m * 3 + i] /= l;
          for (let i = 0; i < 2; i++) uv.push((uv[a * 2 + i] + uv[b * 2 + i]) / 2);
          for (let i = 0; i < 3; i++) c.push((c[a * 3 + i] + c[b * 3 + i]) / 2);
          for (let i = 0; i < 2; i++) d.push(d[a * 2 + i]);
          this.f.push(this.f[a]);
          mid.set(k, m);
        }
        return m;
      };
      for (let i = 0; i < this.tri.length; i += 4) {
        const [x, y, z, cut] = [this.tri[i], this.tri[i + 1], this.tri[i + 2], this.tri[i + 3]];
        if (!cut) {
          out.push(x, y, z, cut);
          continue;
        }
        const a = len(x, y) > L2,
          b = len(y, z) > L2,
          e = len(z, x) > L2,
          k = (a ? 1 : 0) + (b ? 1 : 0) + (e ? 1 : 0);
        if (!k) {
          out.push(x, y, z, 1);
          continue;
        }
        any = true;
        const ab = a ? half(x, y) : -1,
          bc = b ? half(y, z) : -1,
          ca = e ? half(z, x) : -1;
        if (k === 3) out.push(x, ab, ca, 1, ab, y, bc, 1, ca, bc, z, 1, ab, bc, ca, 1);
        else if (k === 1) {
          if (a) out.push(x, ab, z, 1, ab, y, z, 1);
          else if (b) out.push(x, y, bc, 1, x, bc, z, 1);
          else out.push(x, y, ca, 1, ca, y, z, 1);
        } else if (!a) {
          out.push(ca, bc, z, 1);
          if (len(x, bc) < len(y, ca)) out.push(x, y, bc, 1, x, bc, ca, 1);
          else out.push(x, y, ca, 1, y, bc, ca, 1);
        } else if (!b) {
          out.push(x, ab, ca, 1);
          if (len(y, ca) < len(z, ab)) out.push(ab, y, ca, 1, y, z, ca, 1);
          else out.push(ab, y, z, 1, ab, z, ca, 1);
        } else {
          out.push(ab, y, bc, 1);
          if (len(x, bc) < len(z, ab)) out.push(x, ab, bc, 1, x, bc, z, 1);
          else out.push(x, ab, z, 1, ab, bc, z, 1);
        }
      }
      this.tri = out;
      if (!any) break;
    }
  }
  /**
   * A face that runs on behind a wall gets corners where the wall begins and where it ends. Without them the light of one room
   * would creep along it into the next.
   */
  private part(shade: Shade, rays: number) {
    const { p, n, uv, c, d } = this,
      cuts = new Map<number, number[]>(),
      out: number[] = [],
      inside: number[] = [],
      from = new THREE.Vector3(),
      to = new THREE.Vector3(),
      up = new THREE.Vector3(),
      corner = (a: number, b: number, t: number) => {
        const m = p.length / 3;
        for (const [list, w] of [
          [p, 3],
          [n, 3],
          [uv, 2],
          [c, 3],
        ] as const)
          for (let i = 0; i < w; i++) list.push(list[a * w + i] + (list[b * w + i] - list[a * w + i]) * t);
        d.push(d[a * 2], d[a * 2 + 1]);
        this.f.push(this.f[a]);
        return m;
      },
      edge = (a: number, b: number) => {
        const [lo, hi] = a < b ? [a, b] : [b, a],
          k = lo * 1e7 + hi;
        let m = cuts.get(k);
        if (!m) {
          const w = shade.between(from.fromArray(p, lo * 3), to.fromArray(p, hi * 3), up.fromArray(n, lo * 3), rays);
          cuts.set(k, (m = w ? w.map((t) => corner(lo, hi, t)) : []));
        }
        return a < b ? m : [...m].reverse();
      },
      near = (a: number, b: number) => (p[a * 3] - p[b * 3]) ** 2 + (p[a * 3 + 1] - p[b * 3 + 1]) ** 2 + (p[a * 3 + 2] - p[b * 3 + 2]) ** 2,
      four = (list: number[], x: number, y: number, z: number, w: number) =>
        near(x, z) < near(y, w) ? list.push(x, y, z, 1, x, z, w, 1) : list.push(x, y, w, 1, y, z, w, 1);
    for (let i = 0; i < this.tri.length; i += 4) {
      const v = [this.tri[i], this.tri[i + 1], this.tri[i + 2]];
      if (!this.tri[i + 3]) {
        out.push(...v, 0);
        continue;
      }
      const e = [0, 1, 2].map((k) => edge(v[k], v[(k + 1) % 3])),
        many = e.filter((q) => q.length).length;
      if (!many) out.push(...v, 1);
      else if (many === 1) {
        const k = e.findIndex((q) => q.length),
          [x, y, z] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]],
          [a, b] = e[k];
        out.push(x, a, z, 1, b, y, z, 1);
        inside.push(a, b, z, 1);
      } else if (many === 2) {
        // x is the corner that the wall cuts off
        const k = (e.findIndex((q) => !q.length) + 2) % 3,
          [x, y, z] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]],
          [a, b] = e[k],
          [f, g] = e[(k + 2) % 3];
        out.push(x, a, g, 1);
        four(out, b, y, z, f);
        four(inside, a, b, f, g);
      } else {
        const [[a, b], [f, g], [h, j]] = e;
        out.push(v[0], a, j, 1, v[1], f, b, 1, v[2], h, g, 1);
        four(inside, a, b, f, g);
        four(inside, a, g, h, j);
      }
    }
    // these come last, so that every corner asks for its light on the side that can be seen
    this.tri = [...out, ...inside];
    return inside.length / 4;
  }
  get triangles() {
    return this.tri.length / 4;
  }
  geometry(films = true) {
    const g = new THREE.BufferGeometry(),
      ix: number[] = [];
    for (let i = 0; i < this.tri.length; i += 4)
      if (films || !this.thin.has(Math.abs(this.by[i / 4]))) ix.push(this.tri[i], this.tri[i + 1], this.tri[i + 2]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setIndex(ix);
    return g;
  }
  /** How much of the light that falls on it every corner sends back into the room, all further reflections included. */
  echo() {
    const c = new THREE.Color();
    return Float32Array.from({ length: this.p.length / 3 }, (_, q) => {
      c.setRGB(this.c[q * 3], this.c[q * 3 + 1], this.c[q * 3 + 2], THREE.SRGBColorSpace);
      const own = (c.r * 0.21 + c.g * 0.72 + c.b * 0.07) * (PALE.has(this.d[q * 2]) ? 0.75 : 0.35);
      return 0.45 + 1.1 * own;
    });
  }
  /**
   * Faces have one side only. Where somebody can look at the back of one, it gets a second side; where only its back can be
   * seen, it was made inside out and is turned round.
   */
  heal(ground: boolean) {
    const crossed = this.uncross();
    const eye = new Backs(this.geometry(), ground, this.cores),
      { p, tri } = this,
      t = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
      n = new THREE.Vector3(),
      m = new THREE.Vector3(),
      q = new THREE.Vector3(),
      twin = new Map<number, number>(),
      other = (i: number) => {
        let k = twin.get(i);
        if (k === undefined) {
          k = this.p.length / 3;
          for (let c = 0; c < 3; c++) {
            this.p.push(this.p[i * 3 + c]);
            this.n.push(-this.n[i * 3 + c]);
            this.c.push(this.c[i * 3 + c]);
          }
          this.uv.push(this.uv[i * 2], this.uv[i * 2 + 1]);
          this.d.push(this.d[i * 2], this.d[i * 2 + 1]);
          this.f.push(this.f[i]);
          twin.set(i, k);
        }
        return k;
      },
      end = tri.length;
    let two = 0,
      turned = 0;
    for (let i = 0; i < end; i += 4) {
      if (this.closed.has(this.by[i / 4])) continue;
      t.forEach((v, k) => v.fromArray(p, tri[i + k] * 3));
      n.subVectors(t[1], t[0]).cross(m.subVectors(t[2], t[0]));
      const area = n.length() / 2;
      if (area < 2e-5) continue;
      n.normalize();
      m.copy(n).negate();
      let back = 0,
        front = 0,
        seen = 0;
      const at = area > 0.5 ? CORNERS : CORNERS.slice(0, 1);
      for (const w of at) {
        q.set(0, 0, 0);
        t.forEach((v, k) => q.addScaledVector(v, w[k]));
        if (eye.covered(q, n)) continue;
        seen++;
        back = Math.max(back, eye.open(q, m));
        if (back >= 0.16) front = Math.max(front, eye.open(q, n));
        if (front > 0) break;
      }
      if (!seen || back < 0.16) continue;
      // before a face is turned round, no spot on it may be in view from the front
      for (let u = 1; !front && u < 9; u++)
        for (let w = 1; !front && u + w < 10; w++) {
          q.set(0, 0, 0)
            .addScaledVector(t[0], u / 10)
            .addScaledVector(t[1], w / 10)
            .addScaledVector(t[2], 1 - (u + w) / 10);
          front = eye.open(q, n);
        }
      const [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]].map(other);
      if (front === 0) {
        tri[i] = a;
        tri[i + 1] = c;
        tri[i + 2] = b;
        turned++;
      } else {
        // the minus marks it as the back of its piece
        tri.push(a, c, b, tri[i + 3]);
        this.by.push(-this.by[i / 4]);
        two++;
      }
    }
    return [two, turned, crossed];
  }
  /**
   * Where the corners go round one way and the normals point the other, the normals are what was meant; unless both sides
   * are there already, like the strips of a net that are lit from above on either side.
   */
  private uncross() {
    const { p, n, tri } = this,
      mid = (i: number) =>
        [0, 1, 2].map((c) => Math.round((p[tri[i] * 3 + c] + p[tri[i + 1] * 3 + c] + p[tri[i + 2] * 3 + c]) * 2000)).join(),
      many = new Map<string, number>();
    for (let i = 0; i < tri.length; i += 4) many.set(mid(i), (many.get(mid(i)) ?? 0) + 1);
    let k = 0;
    for (let i = 0; i < tri.length; i += 4) {
      const [a, b, c] = [tri[i] * 3, tri[i + 1] * 3, tri[i + 2] * 3],
        [ux, uy, uz, vx, vy, vz] = [
          p[b] - p[a],
          p[b + 1] - p[a + 1],
          p[b + 2] - p[a + 2],
          p[c] - p[a],
          p[c + 1] - p[a + 1],
          p[c + 2] - p[a + 2],
        ],
        [gx, gy, gz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx],
        l = Math.hypot(gx, gy, gz);
      if (l < 4e-5) continue;
      const d = gx * (n[a] + n[b] + n[c]) + gy * (n[a + 1] + n[b + 1] + n[c + 1]) + gz * (n[a + 2] + n[b + 2] + n[c + 2]);
      if (d / l > -0.9 || many.get(mid(i))! > 1) continue;
      [tri[i + 1], tri[i + 2]] = [tri[i + 2], tri[i + 1]];
      k++;
    }
    return k;
  }
  /**
   * A rug on a floor, paint on a wall, glass in its frame: where two pieces share a plane, the graphics card cannot tell which
   * one is in front, and from far away not even when there are millimetres between them. The upper one is lifted until it
   * can; of two at the same height that is the one built later.
   */
  settle(ground: boolean) {
    let size = 0;
    for (let h = 0; h < 3; h++) {
      let [lo, hi] = [1e9, -1e9];
      for (let i = h; i < this.p.length; i += 3) [lo, hi] = [Math.min(lo, this.p[i]), Math.max(hi, this.p[i])];
      size = Math.max(size, hi - lo);
    }
    // small things are only seen in detail from close by, and what fits into a hand only from very close
    const AIR = [0.008, 0.026, 0.07][this.lod] * (size < 0.8 ? 0.2 : size < 3 ? 0.5 : 1),
      // what is lifted must not come too close to the next one above it
      REACH = AIR * 5,
      LEAST = [2e-4, 1e-3, 6e-3][this.lod],
      { p, uv, c, d, tri, by } = this;
    interface Face {
      g: number;
      n: V3;
      /** distance of the plane from the middle */ o: number;
      /** the axis it looks along most */ ax: number;
      q: [number, number][];
      lo: number;
      hi: number;
      v: number[];
    }
    const faces: Face[] = [],
      groups: { by: number; n: V3; lift: number; v: Set<number>; area: number }[] = [],
      flat: { g: number; n: V3; o: number; v: number[]; l: number }[] = [],
      known = new Map<string, number>(),
      cells = new Map<string, number[]>();
    for (let i = 0; i < tri.length; i += 4) {
      const part = by[i / 4],
        v = [tri[i], tri[i + 1], tri[i + 2]];
      if (!part) continue;
      const [a, b, e] = v.map((k) => [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]]),
        u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        w = [e[0] - a[0], e[1] - a[1], e[2] - a[2]],
        m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
        l = Math.hypot(...m);
      if (l < 1e-9) continue;
      const f = m.map((x) => x / l) as V3,
        o = f[0] * a[0] + f[1] * a[1] + f[2] * a[2],
        key = `${part},${f.map((x) => Math.round(x * 60))},${Math.round(o * 200)}`;
      let g = known.get(key);
      if (g === undefined) {
        known.set(key, (g = groups.length));
        groups.push({ by: part, n: f, lift: 0, v: new Set(), area: 0 });
      }
      groups[g].area += l;
      for (const k of v) groups[g].v.add(k);
      flat.push({ g, n: f, o, v, l });
    }
    for (const { g, n: f, o, v, l } of flat) {
      // small triangles count where many of them make up something larger, such as writing
      if (l < LEAST && groups[g].area < LEAST / 2) continue;
      const [a, b, e] = v.map((k) => [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]]),
        ax = Math.abs(f[0]) > 0.6 ? 0 : Math.abs(f[1]) > 0.6 ? 1 : 2,
        [s, t] = OTHER[ax];
      let q = [a, b, e].map((x): [number, number] => [x[s], x[t]]);
      if ((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) < (q[1][1] - q[0][1]) * (q[2][0] - q[0][0])) q = [q[0], q[2], q[1]];
      const me = faces.length;
      faces.push({ g, n: f, o, ax, q, lo: Math.min(q[0][0], q[1][0], q[2][0]), hi: Math.max(q[0][0], q[1][0], q[2][0]), v });
      // Four grids, so that a pair is not parted by the edge of a cell in all of them. Round numbers never lie on an edge.
      for (const y of [0.23, -0.27])
        for (const z of [0.13, 0.63]) {
          const cell = `${y},${z},${f.map((x) => Math.round(x * 16 + y))},${Math.floor(o / Math.max(0.1, REACH * 2) + z)}`,
            list = cells.get(cell);
          if (list) list.push(me);
          else cells.set(cell, [me]);
        }
    }
    // who lies on whom
    const pairs = new Map<string, { a: number; b: number; area: number; gap: number; at: V3; odd: boolean }>(),
      tried = new Set<number>(),
      pattern = (f: Face, x: V3) => {
        // where on its picture a face is at this point
        const [i, j, k] = f.v,
          [s, t] = OTHER[f.ax],
          P = (q: number) => [p[q * 3 + s], p[q * 3 + t]],
          [A, B, C] = [P(i), P(j), P(k)],
          D = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]),
          r = ((B[1] - C[1]) * (x[s] - C[0]) + (C[0] - B[0]) * (x[t] - C[1])) / D,
          w = ((C[1] - A[1]) * (x[s] - C[0]) + (A[0] - C[0]) * (x[t] - C[1])) / D;
        return [0, 1].map((h) => r * uv[i * 2 + h] + w * uv[j * 2 + h] + (1 - r - w) * uv[k * 2 + h]);
      };
    for (const list of cells.values()) {
      list.sort((a, b) => faces[a].lo - faces[b].lo);
      for (let i = 0; i < list.length; i++) {
        const a = faces[list[i]];
        for (let j = i + 1; j < list.length; j++) {
          const b = faces[list[j]];
          if (b.lo >= a.hi) break;
          if (Math.abs(groups[a.g].by) === Math.abs(groups[b.g].by) || a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2] < 0.9994)
            continue;
          const id = list[i] < list[j] ? list[i] * 1e6 + list[j] : list[j] * 1e6 + list[i];
          if (tried.has(id)) continue;
          tried.add(id);
          const over = overlap(a.q, b.q);
          if (over.length < 3) continue;
          let area = 0,
            x = 0,
            y = 0;
          for (let k = 0; k < over.length; k++) {
            const [q, r] = [over[k], over[(k + 1) % over.length]];
            area += q[0] * r[1] - r[0] * q[1];
            x += q[0] / over.length;
            y += q[1] / over.length;
          }
          area = Math.abs(area) / 2 / Math.abs(a.n[a.ax]);
          if (area < 1e-9) continue;
          const [s, t] = OTHER[a.ax],
            at = (f: Face) => (f.o - f.n[s] * x - f.n[t] * y) / f.n[a.ax],
            gap = (at(b) - at(a)) * a.n[a.ax];
          if (Math.abs(gap) >= REACH) continue;
          const [u, w] = a.g < b.g ? [a, b] : [b, a],
            key = `${u.g},${w.g}`,
            e = pairs.get(key),
            pt: V3 = [0, 0, 0];
          if (e) {
            e.area += area;
            continue;
          }
          pt[s] = x;
          pt[t] = y;
          pt[a.ax] = at(a);
          const [i0, j0] = [a.v[0], b.v[0]],
            pa = pattern(a, pt),
            pb = pattern(b, pt),
            odd =
              d[i0 * 2] !== d[j0 * 2] ||
              Math.abs(c[i0 * 3] - c[j0 * 3]) + Math.abs(c[i0 * 3 + 1] - c[j0 * 3 + 1]) + Math.abs(c[i0 * 3 + 2] - c[j0 * 3 + 2]) > 0.03,
            off = [0, 1].some((h) => Math.abs(pa[h] - pb[h] - Math.round(pa[h] - pb[h])) > 0.012);
          if (odd || off) pairs.set(key, { a: u.g, b: w.g, area, gap: u === a ? gap : -gap, at: pt, odd });
        }
      }
    }
    const lies: [number, number, number][] = [];
    for (const { a, b, area, gap, at, odd } of pairs.values()) {
      if (area < LEAST / 5) continue;
      const same = Math.abs(gap) < 0.0022,
        // the back of a sheet gives way to a face that was made to be seen
        [i, j] = [groups[a].by, groups[b].by],
        later = i < 0 && j < 0 ? j < i : j > i,
        top = same ? later : gap > 0;
      if (this.closed.has(Math.abs(top ? j : i))) continue;
      lies.push(top ? [a, b, gap] : [b, a, -gap]);
      if (same && odd) {
        const look = (g: number) => {
          const [k] = groups[g].v;
          return `${SURF[d[k * 2]].id} #${[0, 1, 2]
            .map((h) =>
              Math.round(c[k * 3 + h] * 255)
                .toString(16)
                .padStart(2, '0'),
            )
            .join('')}`;
        };
        this.laid.push({ area, up: look(top ? b : a), on: look(top ? a : b), at });
      }
    }
    for (let k = 0; k < 8; k++)
      for (const [lo, up, gap] of lies) groups[up].lift = Math.min(AIR * 5, Math.max(groups[up].lift, groups[lo].lift + AIR - gap));
    // A corner goes along with every face it belongs to. At an edge, and where the pattern has a seam, there are several
    // corners in one spot; the piece must not tear there.
    const moves = new Map<number, { n: V3; by: number }[]>(),
      twins = new Map<string, number[]>(),
      spot = (part: number, k: number) => `${part},${[0, 1, 2].map((h) => Math.round(p[k * 3 + h] * 2e4))}`;
    for (const g of groups)
      for (const k of g.v) {
        const l = twins.get(spot(g.by, k));
        if (!l) twins.set(spot(g.by, k), [k]);
        else if (!l.includes(k)) l.push(k);
      }
    for (const g of groups)
      if (g.lift)
        for (const k of g.v)
          for (const t of twins.get(spot(g.by, k))!) {
            const l = moves.get(t),
              m = { n: g.n, by: g.lift };
            if (l) l.push(m);
            else moves.set(t, [m]);
          }
    const was = p.slice();
    for (const [k, l] of moves) {
      const m: V3 = [0, 0, 0];
      for (let r = 0; r < 4; r++)
        for (const { n: q, by: h } of l) {
          const lack = h - (m[0] * q[0] + m[1] * q[1] + m[2] * q[2]);
          if (lack > 0) for (let i = 0; i < 3; i++) m[i] += q[i] * lack;
        }
      for (let i = 0; i < 3; i++) p[k * 3 + i] += m[i];
    }
    this.sealed = this.seal(was, ground);
    return moves.size;
  }
  /**
   * A piece that was lifted has parted from the ones it was joined to along an edge: the ground floor of a wall from the floor
   * above it, a sheet from its own back. Through the slot one would see right through a house. A narrow strip closes it, unless
   * nobody can look there or there is something else right behind.
   */
  private seal(was: number[], ground: boolean) {
    interface Edge {
      part: number;
      /** of the triangle: where it starts in the list */ i: number;
      a: number;
      b: number;
      /** along the line, from … to; the second is less than the first for one that runs the other way */ s: number;
      e: number;
      done: [number, number][];
    }
    const { p, n, uv, c, d, tri, by } = this,
      spot = (k: number) => [0, 1, 2].map((h) => Math.round(was[k * 3 + h] * 2e4)).join(),
      names = new Map<number, string>(),
      name = (k: number) => names.get(k) ?? names.set(k, spot(k)).get(k)!,
      edges = new Map<string, [number, number, number, number]>(),
      lines = new Map<string, Edge[]>(),
      shift = (k: number) => Math.hypot(p[k * 3] - was[k * 3], p[k * 3 + 1] - was[k * 3 + 1], p[k * 3 + 2] - was[k * 3 + 2]),
      LEAST = [6e-4, 2e-3, 6e-3][this.lod],
      SHORT = [0.06, 0.3, 0.9][this.lod],
      DEEP = [0.05, 0.12, 0.4][this.lod],
      end = tri.length;
    for (let i = 0; i < end; i += 4)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [tri[i + k], tri[i + ((k + 1) % 3)]],
          part = by[i / 4],
          back = `${part}:${name(b)}>${name(a)}`;
        // an edge that a piece has twice is inside it
        if (edges.has(back)) edges.delete(back);
        else edges.set(`${part}:${name(a)}>${name(b)}`, [part, i, a, b]);
      }
    for (const [part, i, a, b] of edges.values()) {
      const u = [0, 1, 2].map((h) => was[b * 3 + h] - was[a * 3 + h]),
        l = Math.hypot(...u);
      if (l < SHORT) continue;
      const lead = u.find((x) => Math.abs(x) > l * 1e-3)!,
        w = u.map((x) => x / (lead < 0 ? -l : l)),
        at = (k: number) => w[0] * was[k * 3] + w[1] * was[k * 3 + 1] + w[2] * was[k * 3 + 2],
        [s, e] = [at(a), at(b)],
        key = `${w.map((x) => Math.round(x * 100 + 0.23))},${[0, 1, 2].map((h) => Math.round((was[a * 3 + h] - w[h] * s) * 40 + 0.31))}`,
        list = lines.get(key),
        me: Edge = { part, i, a, b, s, e, done: [] };
      if (list) list.push(me);
      else lines.set(key, [me]);
    }
    let strips = 0,
      eye: Backs | null = null;
    const on = (g: Edge, x: number, h: number, q: number[]) => {
      const t = (x - g.s) / (g.e - g.s);
      return q[g.a * 3 + h] * (1 - t) + q[g.b * 3 + h] * t;
    };
    for (const list of lines.values()) {
      if (list.length < 2 || !list.some((g) => shift(g.a) > LEAST || shift(g.b) > LEAST)) continue;
      for (let x = 0; x < list.length; x++)
        for (let y = x + 1; y < list.length; y++) {
          const [f, g] = [list[x], list[y]];
          if (f.part === g.part || f.e > f.s === g.e > g.s) continue;
          let spans: [number, number][] = [
            [Math.max(Math.min(f.s, f.e), Math.min(g.s, g.e)), Math.min(Math.max(f.s, f.e), Math.max(g.s, g.e))],
          ];
          for (const [lo, hi] of [...f.done, ...g.done])
            spans = spans.flatMap(([u, v]): [number, number][] =>
              hi <= u || lo >= v
                ? [[u, v]]
                : [
                    [u, lo],
                    [hi, v],
                  ],
            );
          for (const [lo, hi] of spans) {
            if (hi - lo < SHORT) continue;
            const far = (q: number[]) =>
              Math.max(...[lo, hi].map((v) => Math.hypot(...[0, 1, 2].map((h) => on(f, v, h, q) - on(g, v, h, q)))));
            if (far(was) > 6e-4 || far(p) < LEAST) continue;
            // round the slot the way that continues both faces
            const [from, to] = f.e > f.s ? [lo, hi] : [hi, lo],
              q = [
                [f, to],
                [f, from],
                [g, from],
                [g, to],
              ] as [Edge, number][],
              v = q.map(([r, t]) => [0, 1, 2].map((h) => on(r, t, h, p))),
              [i, j] = [[0, 1, 2].map((h) => v[1][h] - v[0][h]), [0, 1, 2].map((h) => v[2][h] - v[1][h] + v[3][h] - v[0][h])],
              m = [i[1] * j[2] - i[2] * j[1], i[2] * j[0] - i[0] * j[2], i[0] * j[1] - i[1] * j[0]],
              l = Math.hypot(...m);
            f.done.push([lo, hi]);
            g.done.push([lo, hi]);
            if (l < 1e-9) continue;
            eye ??= new Backs(this.geometry(), ground, this.cores);
            const up = new THREE.Vector3(m[0] / l, m[1] / l, m[2] / l),
              seen = [0.5, 0.1, 0.9, 0.3, 0.7].some((x) =>
                [0.5, 0.2, 0.8].some((y) => {
                  const w = [(1 - x) * (1 - y), x * (1 - y), x * y, (1 - x) * y],
                    [a, b, c] = [0, 1, 2].map((h) => v.reduce((s, r, i) => s + r[h] * w[i], 0)),
                    at = new THREE.Vector3(a, b, c);
                  return eye!.hollow(at, up, DEEP) && eye!.open(at, up) > 0;
                }),
              );
            if (!seen) continue;
            const k = p.length / 3,
              t = (x: number) => (x - f.s) / (f.e - f.s);
            for (let r = 0; r < 4; r++) {
              const z = t(q[r][1]);
              p.push(...v[r]);
              n.push(m[0] / l, m[1] / l, m[2] / l);
              c.push(c[f.a * 3], c[f.a * 3 + 1], c[f.a * 3 + 2]);
              uv.push(uv[f.a * 2] * (1 - z) + uv[f.b * 2] * z, uv[f.a * 2 + 1] * (1 - z) + uv[f.b * 2 + 1] * z);
              d.push(d[f.a * 2], d[f.a * 2 + 1]);
              this.f.push(this.f[f.a]);
            }
            const cut = hi - lo > 1.2 ? tri[f.i + 3] : 0;
            tri.push(k, k + 1, k + 2, cut, k, k + 2, k + 3, cut);
            by.push(f.part, f.part);
            strips++;
          }
        }
    }
    return strips;
  }
  /** Bake how much sky every corner sees and how much lamp light reaches it, then weld. */
  finish(limit: number, shade: Shade, rays: number): Mesh {
    if (limit < 1e3) this.refine(limit);
    if (!this.lod) this.parted = this.part(shade, rays);
    const { p, n, tri } = this,
      V = p.length / 3,
      sky = new Float32Array(V),
      wgt = new Float32Array(V),
      warm = new Float32Array(V),
      tries = new Uint8Array(V),
      // corners of one material that touch and face the same way share their light, or the seams of a wall would show
      same = new Map<string, number>(),
      one = Int32Array.from({ length: V }, (_, q) => {
        const k = `${[0, 1, 2].map((i) => Math.round(p[q * 3 + i] * 400))},${[0, 1, 2].map((i) => Math.round(n[q * 3 + i] * 12))},${this.d[q * 2]},${[0, 1, 2].map((i) => Math.round(this.c[q * 3 + i] * 50))}`,
          first = same.get(k);
        if (first === undefined) same.set(k, q);
        return first ?? q;
      }),
      a = new THREE.Vector3(),
      nn = new THREE.Vector3(),
      cen = new THREE.Vector3(),
      at = (q: number) => new THREE.Vector3().fromArray(p, q * 3),
      way = (q: number) => new THREE.Vector3().fromArray(n, q * 3);
    for (let i = 0; i < tri.length; i += 4) {
      const v = [tri[i], tri[i + 1], tri[i + 2]];
      cen.set(0, 0, 0);
      for (const q of v) cen.add(a.fromArray(p, q * 3));
      cen.multiplyScalar(1 / 3);
      // the flat faces of a coarse round thing lie this far under the skin of the fine one
      const under = this.lod
        ? Math.max(...v.map((q, k) => (at(q).distanceTo(at(v[(k + 1) % 3])) / 2) * Math.tan(way(q).angleTo(way(v[(k + 1) % 3])) / 4)))
        : 0;
      for (const q of v) {
        if (tries[q] >= 3) continue;
        tries[q]++;
        nn.fromArray(n, q * 3);
        // What a corner says holds for the whole way to the middle. On a large face it is asked about in several places,
        // or a ledge a few centimetres high would throw its shade across half a wall.
        const wide = a.fromArray(p, q * 3).distanceTo(cen) > 0.34;
        for (const [in_, much] of wide ? WIDE : NEAR) {
          a.fromArray(p, q * 3).lerp(cen, in_);
          let s = shade.sky(a, nn, rays);
          for (let k = 0; k < 3 && under > 0.003; k++) s = Math.max(s, shade.sky(a.addScaledVector(nn, under * 0.6), nn, rays));
          if (s < 0) continue;
          sky[one[q]] += s * much;
          warm[one[q]] += (shade.warm(a, nn) * 0.85 + shade.bounce) * much;
          wgt[one[q]] += much;
        }
      }
    }
    // corners that lie inside something take over what the next ones have, or they would throw a shadow into the open
    for (let pass = 0; pass < 4; pass++) {
      const more = new Map<number, [number, number, number]>();
      for (let i = 0; i < tri.length; i += 4)
        for (let k = 0; k < 3; k++) {
          const q = one[tri[i + k]];
          if (wgt[q]) continue;
          for (const o of [one[tri[i + ((k + 1) % 3)]], one[tri[i + ((k + 2) % 3)]]]) {
            if (!wgt[o]) continue;
            const m = more.get(q) ?? [0, 0, 0];
            more.set(q, [m[0] + sky[o] / wgt[o], m[1] + warm[o] / wgt[o], m[2] + 1]);
          }
        }
      if (!more.size) break;
      for (const [q, m] of more) [sky[q], warm[q], wgt[q]] = m;
    }
    // identical corners become one
    const map = new Map<string, number>(),
      to = new Int32Array(V),
      keep: number[] = [];
    for (let i = 0; i < V; i++)
      if (one[i] === i) {
        const w = wgt[i] || 1,
          s = wgt[i] ? sky[i] / w : 0.35;
        sky[i] = Math.round(Math.min(1, s + (1 - s) * this.canvas) * 63) / 63;
        warm[i] = Math.round(Math.min(1, warm[i] / w) * 31) / 31;
      }
    for (let i = 0; i < V; i++) {
      sky[i] = sky[one[i]];
      warm[i] = warm[one[i]];
      const k = `${Math.round(p[i * 3] * 500)},${Math.round(p[i * 3 + 1] * 500)},${Math.round(p[i * 3 + 2] * 500)},${Math.round(n[i * 3] * 60)},${Math.round(n[i * 3 + 1] * 60)},${Math.round(n[i * 3 + 2] * 60)},${Math.round(this.uv[i * 2] * 512)},${Math.round(this.uv[i * 2 + 1] * 512)},${Math.round(this.c[i * 3] * 99)},${Math.round(this.c[i * 3 + 1] * 99)},${this.d[i * 2]},${this.d[i * 2 + 1]},${this.f[i]},${Math.round(sky[i] * 20)}`;
      let t = map.get(k);
      if (t === undefined) {
        t = keep.length;
        map.set(k, t);
        keep.push(i);
      }
      to[i] = t;
    }
    const m: Mesh = {
      pos: new Float32Array(keep.length * 3),
      nor: new Float32Array(keep.length * 3),
      uv: new Float32Array(keep.length * 2),
      color: new Float32Array(keep.length * 3),
      data: new Float32Array(keep.length * 4),
      index: new Uint32Array((tri.length / 4) * 3),
    };
    keep.forEach((i, k) => {
      for (let q = 0; q < 3; q++) {
        m.pos[k * 3 + q] = p[i * 3 + q];
        m.nor[k * 3 + q] = n[i * 3 + q];
        m.color[k * 3 + q] = this.c[i * 3 + q];
      }
      m.uv[k * 2] = this.uv[i * 2];
      m.uv[k * 2 + 1] = this.uv[i * 2 + 1];
      // the last number holds two: lamp light from 0 to 31, and 32 for each step in THIN
      m.data.set([this.d[i * 2], this.d[i * 2 + 1] * 255, sky[i] * 255, Math.round(warm[i] * 31) + this.f[i] * 32], k * 4);
    });
    let w = 0;
    for (let i = 0; i < tri.length; i += 4) {
      const x = to[tri[i]],
        y = to[tri[i + 1]],
        z = to[tri[i + 2]];
      if (x === y || y === z || z === x) continue;
      m.index[w++] = x;
      m.index[w++] = y;
      m.index[w++] = z;
    }
    m.index = m.index.slice(0, w);
    // one number that is none turns a whole wall black
    for (const [what, list] of Object.entries(m)) if (!list.every(Number.isFinite)) throw new Error(`broken corners: ${what}`);
    if (this.f.length !== p.length / 3 || this.d.length !== (p.length / 3) * 2) throw new Error('corners without all of their numbers');
    return m;
  }
}
const _p = new THREE.Vector3(),
  _q = new THREE.Vector3(),
  _n = new THREE.Vector3(),
  _c = new THREE.Color(),
  OTHER = [
    [1, 2],
    [0, 2],
    [0, 1],
  ];
/** What two triangles, both counter-clockwise, have in common. */
function overlap(s: [number, number][], c: [number, number][]) {
  let out = s;
  for (let i = 0; i < 3 && out.length; i++) {
    const [ax, ay] = c[i],
      [bx, by] = c[(i + 1) % 3],
      from = out,
      side = (q: [number, number]) => (bx - ax) * (q[1] - ay) - (by - ay) * (q[0] - ax);
    out = [];
    for (let k = 0; k < from.length; k++) {
      const q = from[k],
        r = from[(k + 1) % from.length],
        d = side(q),
        e = side(r);
      if (d >= 0) out.push(q);
      if (d >= 0 !== e >= 0) out.push([q[0] + ((r[0] - q[0]) * d) / (d - e), q[1] + ((r[1] - q[1]) * d) / (d - e)]);
    }
  }
  return out;
}
interface Scan {
  page: number;
  lo: number[];
  hi: number[];
  lods: { p: Int16Array; n: Int8Array; t: Uint16Array; m: Uint8Array; i: Uint16Array }[];
}
const scans = new Map<string, Scan>();
const bytes = (q: string) => Uint8Array.from(atob(q), (c) => c.charCodeAt(0)).buffer;
type Part = { p: Int16Array; n: Int8Array; i: Uint16Array };
const vehicles = new Map<string, Record<string, Part>[]>();
/** Reads what tools/vehicles/shop.py has packed; x, y and z are stored one after the other. */
function vehicle(id: string) {
  const have = vehicles.get(id);
  if (have) return have;
  const s = (VEHICLES as unknown as Record<string, { lods: Record<string, [number, number]>[]; z: string }>)[id];
  if (!s) throw new Error(`no vehicle ${id}`);
  const raw = gunzipSync(new Uint8Array(bytes(s.z))),
    buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
  let at = 0;
  const made = s.lods.map((h) =>
    Object.fromEntries(
      Object.entries(h).map(([role, [v, t]]) => {
        const p = new Int16Array(buf, at, v * 3),
          n = new Int8Array(buf, (at += v * 6), v * 3),
          i = new Uint16Array(buf, (at += v * 3 + (v & 1)), t * 3),
          weave = <T extends Int16Array | Int8Array>(a: T, o: T) => {
            for (let k = 0; k < v; k++) for (let c = 0; c < 3; c++) o[k * 3 + c] = a[c * v + k];
            return o;
          };
        at += t * 6;
        return [role, { p: weave(p, new Int16Array(v * 3)), n: weave(n, new Int8Array(v * 3)), i }];
      }),
    ),
  );
  vehicles.set(id, made);
  return made;
}
function unpack(id: string): Scan {
  const s = (
    SCANS as unknown as Record<string, { page: number; lo: number[]; hi: number[]; lods: Record<'p' | 'n' | 't' | 'm' | 'i', string>[] }>
  )[id];
  if (!s) throw new Error(`no scan ${id}`);
  const b = bytes,
    o: Scan = {
      ...s,
      lods: s.lods.map((l) => ({
        p: new Int16Array(b(l.p)),
        n: new Int8Array(b(l.n)),
        t: new Uint16Array(b(l.t)),
        m: new Uint8Array(b(l.m)),
        i: new Uint16Array(b(l.i)),
      })),
    };
  scans.set(id, o);
  return o;
}

/** The upper edge of an opening, left to right, relative to its bottom centre. */
export function arch(h: { w: number; h: number; arch?: Hole['arch'] }, n = 10): [number, number][] {
  const w = h.w / 2;
  if (!h.arch)
    return [
      [-w, h.h],
      [w, h.h],
    ];
  const o: [number, number][] = [];
  if (h.arch === 'round')
    for (let i = 0; i <= n; i++) o.push([-Math.cos((i / n) * Math.PI) * w, h.h - w + Math.sin((i / n) * Math.PI) * w]);
  else if (h.arch === 'low') {
    const r = h.w * 0.72,
      a = Math.asin(w / r),
      c = h.h - r;
    for (let i = 0; i <= n; i++) {
      const q = -a + (2 * a * i) / n;
      o.push([Math.sin(q) * r, c + Math.cos(q) * r]);
    }
  } else {
    // two arcs around the opposite springing points
    const r = h.w,
      s = h.h - Math.sqrt(r * r - w * w);
    for (let i = 0; i <= n; i++) {
      const left = i <= n / 2,
        t = left ? i / (n / 2) : (n - i) / (n / 2),
        a = t * Math.acos(w / r);
      o.push([left ? w - Math.cos(a) * r : -w + Math.cos(a) * r, s + Math.sin(a) * r]);
    }
  }
  return o;
}

/** How far from a corner towards the middle of its triangle daylight is measured, and how much each place counts. */
const NEAR = [[0.14, 1]],
  WIDE = [
    [0.14, 0.8],
    [0.36, 0.8],
    [0.64, 0.6],
  ];
/** Where on a triangle to look from. */
const CORNERS = [
  [1 / 3, 1 / 3, 1 / 3],
  [0.7, 0.15, 0.15],
  [0.15, 0.7, 0.15],
  [0.15, 0.15, 0.7],
];
/** Tells from which side the faces of one shape can be looked at. */
/** A space that nobody can look into, in the frame it was made in. */
interface Core {
  back: THREE.Matrix4;
  box: THREE.Box3;
}
class Backs {
  private bvh: MeshBVH;
  private ray = new THREE.Ray();
  private q = new THREE.Quaternion();
  private dirs: THREE.Vector3[] = [];
  private floor: number;
  /** a gap as wide as this counts in full */ private room: number;
  private cores: Core[];
  constructor(g: THREE.BufferGeometry, ground: boolean, cores: Core[]) {
    this.cores = cores;
    this.bvh = new MeshBVH(g, { strategy: SAH, targetLeafSize: 6 } as never);
    g.computeBoundingBox();
    this.room = THREE.MathUtils.clamp(g.boundingBox!.getSize(new THREE.Vector3()).length() * 0.2, 0.2, 1.2);
    this.floor = ground ? Math.min(0, g.boundingBox!.min.y) : -1e9;
    for (let i = 0; i < 24; i++) {
      const u = (i + 0.5) / 24,
        a = i * 2.399963,
        r = Math.sqrt(1 - (1 - u) ** 2);
      this.dirs.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 1 - u));
    }
  }
  private hit(far: number) {
    return this.bvh.raycastFirst(this.ray, THREE.DoubleSide, 0, far) as THREE.Intersection | null;
  }
  /** Another face lies right behind this one and looks the other way. */
  covered(p: THREE.Vector3, n: THREE.Vector3) {
    this.ray.origin.copy(p).addScaledVector(n, -0.02);
    this.ray.direction.copy(n);
    return (this.bvh.raycast(this.ray, THREE.DoubleSide, 0, 0.0205) as THREE.Intersection[]).some((h) => h.face!.normal.dot(n) < -0.5);
  }
  /** Whether a point is in there, give or take so many metres. */
  private within(c: Core, p: THREE.Vector3, more: number) {
    const { min, max } = c.box,
      q = _q.copy(p).applyMatrix4(c.back);
    return q.x > min.x - more && q.x < max.x + more && q.y > min.y - more && q.y < max.y + more && q.z > min.z - more && q.z < max.z + more;
  }
  /** Whether one who looks in at this spot, against its normal, sees nothing nearer than that. */
  hollow(p: THREE.Vector3, n: THREE.Vector3, deep: number) {
    this.q.setFromUnitVectors(Z, n);
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI) / 2,
        r = i ? 0.75 : 0;
      this.ray.direction.set(Math.cos(a) * r, Math.sin(a) * r, -Math.sqrt(1 - r * r)).applyQuaternion(this.q);
      this.ray.origin.copy(p).addScaledVector(this.ray.direction, 2e-4);
      if (!this.bvh.raycastFirst(this.ray, THREE.FrontSide, 0, deep)) return true;
    }
    return false;
  }
  /** How much of the half space above a point is room where somebody could be: 0 inside something solid. */
  open(p: THREE.Vector3, n: THREE.Vector3) {
    this.q.setFromUnitVectors(Z, n);
    this.ray.origin.copy(p).addScaledVector(n, 0.004);
    const y = this.ray.origin.y,
      shut = this.cores.find((c) => this.within(c, this.ray.origin, -0.002));
    let s = 0;
    for (const v of this.dirs) {
      const d = this.ray.direction.copy(v).applyQuaternion(this.q),
        g = d.y < -1e-3 ? (y - this.floor) / -d.y : 1e9,
        h = this.hit(400);
      if (h && h.distance < g) {
        if (shut && this.within(shut, h.point, 0.01)) continue;
        if (h.face!.normal.dot(d) < 0 && h.distance > this.room * 0.1) s += Math.min(1, h.distance / this.room);
      } else if (g > 1e8) s++;
      else if (y - this.floor > 1.2 && g > 1) s++;
    }
    return s / this.dirs.length;
  }
}
/** Ray tests against the finished building standing on level ground. */
export class Shade {
  private bvh: MeshBVH;
  private ray = new THREE.Ray();
  private dirs: THREE.Vector3[] = [];
  private lamps: { at: THREE.Vector3; r: number }[];
  private ground: boolean;
  private echo: Float32Array;
  constructor(g: THREE.BufferGeometry, echo: Float32Array, lamps: { at: THREE.Vector3; r: number }[], ground = true) {
    this.lamps = lamps;
    this.ground = ground;
    this.echo = echo;
    this.bvh = new MeshBVH(g, { strategy: SAH, targetLeafSize: 6 } as never);
    // even spread over a hemisphere, more towards the middle
    const N = 256;
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N,
        a = i * 2.399963,
        r = Math.sqrt(u);
      this.dirs.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - u)));
    }
  }
  private q = new THREE.Quaternion();
  private i = 0;
  /** lamp light that comes back from everything round the point `sky` was asked about last */ bounce = 0;
  private lit = new Map<string, number>();
  private m = new THREE.Vector3();
  /** Lamp light on a surface that a ray has met; asked about often, so it is remembered for each half metre. */
  private glow(h: THREE.Intersection, d: THREE.Vector3) {
    const back = h.face!.normal.dot(d) > 0,
      k = `${h.faceIndex},${back},${Math.round(h.point.x * 2)},${Math.round(h.point.y * 2)},${Math.round(h.point.z * 2)}`;
    let v = this.lit.get(k);
    if (v === undefined)
      this.lit.set(k, (v = this.warm(h.point, this.m.copy(h.face!.normal).multiplyScalar(back ? -1 : 1)) * this.echo[h.face!.a]));
    return v;
  }
  /** 1 in the open, about 0.2 inside a room, 0 in a corner. Below 0: this point is inside something. */
  sky(p: THREE.Vector3, n: THREE.Vector3, rays: number) {
    this.q.setFromUnitVectors(Z, n);
    let s = 0,
      back = 0,
      glow = 0;
    const step = Math.floor(256 / rays);
    this.i = (this.i + 1) % step;
    this.ray.origin.copy(p).addScaledVector(n, 0.012);
    for (let k = 0; k < rays; k++) {
      const d = this.ray.direction.copy(this.dirs[(k * step + this.i) % 256]).applyQuaternion(this.q),
        h = this.bvh.raycastFirst(this.ray, THREE.DoubleSide, 0, 14) as THREE.Intersection | null,
        g = this.ground && d.y < -1e-3 && this.ray.origin.y > 0 ? this.ray.origin.y / -d.y : 1e9;
      if (h && h.distance < g) {
        if (h.face!.normal.dot(d) > 0) back++;
        else if (this.lamps.length) glow += this.glow(h, d);
        s += 0.3 * Math.min(1, h.distance / 3.4);
      } else if (g < 1e8) s += 0.42 + 0.58 * Math.min(1, g / 1.3);
      else s += 1;
    }
    this.bounce = glow / rays;
    return back > rays * 0.6 ? -1 : s / rays;
  }
  /**
   * Where between two corners of a face a wall stands that keeps the light of one side from the other: how far along it begins
   * and how far along it ends.
   */
  between(a: THREE.Vector3, b: THREE.Vector3, n: THREE.Vector3, rays: number): [number, number] | null {
    const long = a.distanceTo(b);
    if (long < 0.15) return null;
    const way = new THREE.Vector3().subVectors(b, a).divideScalar(long),
      met: number[] = [];
    this.beam.origin.copy(a).addScaledVector(n, 0.03);
    this.beam.direction.copy(way);
    for (const h of (this.bvh.raycast(this.beam, THREE.DoubleSide, 0.02, long - 0.02) as THREE.Intersection[]).sort(
      (x, y) => x.distance - y.distance,
    ))
      if (!met.length || h.distance - met.at(-1)! > 0.002) met.push(h.distance);
    if (!met.length) return null;
    const p = new THREE.Vector3(),
      light = (t: number): [number, number] | null => {
        if (t < 0.004 || t > long - 0.004 || met.some((m) => Math.abs(m - t) < 0.004)) return null;
        const s = this.sky(p.copy(a).addScaledVector(way, t), n, rays);
        return s < 0 ? null : [s, Math.min(1, this.bounce + this.warm(p, n) * 0.85)];
      };
    let most = 0.13,
      best: [number, number] | null = null;
    for (let i = 0; i < met.length; i++) {
      const before = light(met[i] - Math.min(0.04, (met[i] - (met[i - 1] ?? 0)) / 2));
      if (!before) continue;
      for (let j = i; j < met.length && met[j] - met[i] < 0.9; j++) {
        const after = light(met[j] + Math.min(0.04, ((met[j + 1] ?? long) - met[j]) / 2));
        if (!after) continue;
        const jump = Math.max(Math.abs(after[0] - before[0]), Math.abs(after[1] - before[1]));
        if (jump > most) {
          most = jump;
          best = [met[i], met[j]];
        }
        break;
      }
    }
    if (!best) return null;
    // a wall as thin as a sheet still needs a corner on either side
    const thin = Math.max(0, 0.006 - (best[1] - best[0])) / 2;
    return [Math.max(0.004, best[0] - thin) / long, Math.min(long - 0.004, best[1] + thin) / long];
  }
  private beam = new THREE.Ray();
  warm(p: THREE.Vector3, n: THREE.Vector3) {
    let s = 0;
    for (const l of this.lamps) {
      const d = this.beam.direction.subVectors(l.at, p),
        r = d.length();
      if (r > l.r * 2.2) continue;
      d.multiplyScalar(1 / r);
      const c = d.dot(n) * 0.85 + 0.15;
      if (c <= 0) continue;
      this.beam.origin.copy(p).addScaledVector(n, 0.012);
      const h = this.bvh.raycastFirst(this.beam, THREE.DoubleSide, 0, Math.max(0, r - 0.32));
      if (h) continue;
      s += (c * (1 - Math.min(1, r / (l.r * 2.2))) ** 1.4) / (0.35 + (r / l.r) ** 2 * 2.2);
    }
    return s;
  }
}
const Z = new THREE.Vector3(0, 0, 1);

export type Plan = (k: Kit) => void;
/** Build one thing at three levels of detail. */
export function build(
  name: string,
  plan: Plan,
  o: { seed?: number; cell?: number; rays?: number; ground?: boolean; lods?: number } = {},
): Built {
  const kits = ([0, 1, 2] as const).slice(0, o.lods ?? 3).map((l) => {
    const k = new Kit(l, o.seed ?? 1);
    k.solid = l === 0;
    plan(k);
    k.healed = k.heal(o.ground !== false);
    k.settle(o.ground !== false);
    return k;
  });
  const shade = new Shade(kits[0].geometry(false), kits[0].echo(), kits[0].lamps, o.ground !== false),
    cell = o.cell ?? 1.15,
    rays = o.rays ?? 32,
    lods = kits.map((k, i) => k.finish([cell, cell * 2.6, 1e4][i], shade, rays));
  const k = kits[0];
  return {
    name,
    lods,
    healed: kits.map((q) => q.healed),
    parted: k.parted,
    laid: k.laid,
    sealed: kits.map((q) => q.sealed),
    col: k.ci.length ? { pos: Float32Array.from(k.cp), index: Uint32Array.from(k.ci) } : null,
    net: k.ni.length ? { pos: Float32Array.from(k.np), index: Uint32Array.from(k.ni) } : null,
    spots: k.spots,
  };
}
