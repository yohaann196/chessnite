import * as THREE from 'three';
import { MeshBVH, CENTER } from 'three-mesh-bvh';
import type { Heightfield } from './heightfield.ts';
import type { Mat } from '../data/props.ts';
import { dry } from '../data/world.ts';

/** Movable, breakable collider: an upright cylinder or a rotated box. */
export interface Shape {
  kind: 'cyl' | 'box';
  x: number;
  y: number;
  z: number; // centre
  r: number;
  hh: number; // cylinder radius and half height
  half?: THREE.Vector3;
  quat?: THREE.Quaternion; // box
  mat: Mat;
  ref: unknown;
  stamp: number;
  cells: number[];
  off?: boolean;
  /** stops people, but can be seen and shot through */ open?: boolean;
}
export interface Hit {
  dist: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  kind: 'ground' | 'static' | 'shape';
  shape: Shape | null;
  owner: number;
}
export interface Body {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  r: number;
  h: number;
  grounded: boolean;
  /** seconds spent hanging between two edges */ wedge: number;
  steep: boolean;
  swim: boolean;
  normal: THREE.Vector3;
  floor: 'ground' | 'static' | 'shape';
  floorShape: Shape | null;
  owner: number;
  hitWall: boolean;
  wallN: THREE.Vector3;
}
export const newBody = (r = 0.42, h = 1.8): Body => ({
  pos: new THREE.Vector3(),
  vel: new THREE.Vector3(),
  r,
  h,
  grounded: false,
  wedge: 0,
  steep: false,
  swim: false,
  normal: new THREE.Vector3(0, 1, 0),
  floor: 'ground',
  floorShape: null,
  owner: -1,
  hitWall: false,
  wallN: new THREE.Vector3(),
});

/** Something that never moves: its solid shape and where it stands. */
type Fixed = { geo: THREE.BufferGeometry; m: THREE.Matrix4; owner: number };
const CELL = 8,
  GRID = 128,
  HALF = (CELL * GRID) / 2,
  STEP = 0.46;
const cellOf = (v: number) => Math.max(0, Math.min(GRID - 1, Math.floor((v + HALF) / CELL)));
const seg = new THREE.Line3(),
  box = new THREE.Box3(),
  tp = new THREE.Vector3(),
  cp = new THREE.Vector3(),
  n0 = new THREE.Vector3(),
  a0 = new THREE.Vector3(),
  b0 = new THREE.Vector3(),
  c0 = new THREE.Vector3(),
  iq = new THREE.Quaternion(),
  ray = new THREE.Ray(),
  DOWN = new THREE.Vector3(0, -1, 0);
export const SWIM_DEPTH = 1.12;

export class Physics {
  bvh: MeshBVH | null = null;
  /** fences and railings: they stop people, but neither shots nor eyes */ nets: MeshBVH | null = null;
  /** first triangle of every static owner, for looking up what was hit */
  private starts: number[] = [];
  private owners: number[] = [];
  private grid: Shape[][] = Array.from({ length: GRID * GRID }, () => []);
  private stamp = 1;
  readonly field: Heightfield;
  constructor(field: Heightfield) {
    this.field = field;
  }

  /** Merge every permanent building into one tree, and what one can look through into another. */
  *setStatic(solid: Fixed[], open: Fixed[] = []) {
    this.bvh = yield* this.merge(solid, true);
    this.nets = open.length ? yield* this.merge(open, false) : null;
  }
  private *merge(items: Fixed[], known: boolean) {
    let nv = 0,
      ni = 0;
    for (const i of items) {
      nv += i.geo.attributes.position.count;
      ni += i.geo.index!.count;
    }
    const pos = new Float32Array(nv * 3),
      ix = new Uint32Array(ni);
    let v = 0,
      k = 0;
    const p = new THREE.Vector3();
    // three-mesh-bvh reorders the index, so owners are looked up through the vertex they came from
    for (const it of items) {
      const a = it.geo.attributes.position as THREE.BufferAttribute,
        I = it.geo.index!;
      if (known) {
        this.starts.push(v);
        this.owners.push(it.owner);
      }
      for (let i = 0; i < I.count; i++) ix[k++] = I.getX(i) + v;
      for (let i = 0; i < a.count; i++) {
        p.fromBufferAttribute(a, i).applyMatrix4(it.m);
        pos[v * 3] = p.x;
        pos[v * 3 + 1] = p.y;
        pos[v * 3 + 2] = p.z;
        v++;
      }
      yield;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    return new MeshBVH(g, { strategy: CENTER, targetLeafSize: 6 } as never);
  }
  private ownerOf(face: { a: number } | null | undefined) {
    if (!face) return -1;
    let lo = 0,
      hi = this.starts.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.starts[m] <= face.a) lo = m;
      else hi = m - 1;
    }
    return this.owners[lo] ?? -1;
  }

  // ---------------------------------------------------------------- shapes
  addCylinder(x: number, y0: number, z: number, r: number, h: number, mat: Mat, ref: unknown): Shape {
    return this.insert({ kind: 'cyl', x, y: y0 + h / 2, z, r, hh: h / 2, mat, ref, stamp: 0, cells: [] }, r, r);
  }
  addBox(centre: THREE.Vector3, half: THREE.Vector3, quat: THREE.Quaternion, mat: Mat, ref: unknown): Shape {
    const e = Math.hypot(half.x, half.y, half.z);
    return this.insert(
      {
        kind: 'box',
        x: centre.x,
        y: centre.y,
        z: centre.z,
        r: e,
        hh: e,
        half: half.clone(),
        quat: quat.clone(),
        mat,
        ref,
        stamp: 0,
        cells: [],
      },
      e,
      e,
    );
  }
  private insert(s: Shape, ex: number, ez: number) {
    for (let j = cellOf(s.z - ez); j <= cellOf(s.z + ez); j++)
      for (let i = cellOf(s.x - ex); i <= cellOf(s.x + ex); i++) {
        const c = j * GRID + i;
        this.grid[c].push(s);
        s.cells.push(c);
      }
    return s;
  }
  remove(s: Shape) {
    for (const c of s.cells) {
      const l = this.grid[c],
        i = l.indexOf(s);
      if (i >= 0) {
        l[i] = l[l.length - 1];
        l.pop();
      }
    }
    s.cells.length = 0;
    s.off = true;
  }
  /** Shapes whose bounds come near a point. */
  near(x: number, z: number, r: number, cb: (s: Shape) => void) {
    const st = ++this.stamp;
    for (let j = cellOf(z - r); j <= cellOf(z + r); j++)
      for (let i = cellOf(x - r); i <= cellOf(x + r); i++)
        for (const s of this.grid[j * GRID + i]) {
          if (s.stamp === st) continue;
          s.stamp = st;
          cb(s);
        }
  }

  // ---------------------------------------------------------------- rays
  /**
   * First thing a ray meets. `dir` must be unit length. Shots and eyes go through fences and railings; what a hand or a
   * thrown thing would touch as well is found with `nets`.
   */
  raycast(
    o: THREE.Vector3,
    dir: THREE.Vector3,
    max: number,
    out: Hit = newHit(),
    skip?: Shape | null,
    noGround = false,
    nets = false,
  ): Hit | null {
    let best = max;
    out.shape = null;
    out.owner = -1;
    let found = false;
    if (!noGround) {
      const t = this.rayGround(o, dir, best);
      if (t < best) {
        best = t;
        found = true;
        out.kind = 'ground';
        out.point.copy(dir).multiplyScalar(t).add(o);
        this.field.normal(out.point.x, out.point.z, out.normal);
      }
    }
    ray.origin.copy(o);
    ray.direction.copy(dir);
    for (const tree of nets ? [this.bvh, this.nets] : [this.bvh]) {
      const h = tree?.raycastFirst(ray, THREE.DoubleSide, 0, best) as THREE.Intersection | null | undefined;
      if (h && h.distance < best) {
        best = h.distance;
        found = true;
        out.kind = 'static';
        out.point.copy(h.point);
        out.normal.copy(h.face!.normal);
        if (out.normal.dot(dir) > 0) out.normal.negate();
        out.owner = tree === this.bvh ? this.ownerOf(h.face) : -1;
      }
    }
    const s = this.rayShapes(o, dir, best, nets, skip);
    if (s) {
      best = s.t;
      found = true;
      out.kind = 'shape';
      out.shape = s.s;
      out.point.copy(dir).multiplyScalar(best).add(o);
      out.normal.copy(s.n);
    }
    if (!found) return null;
    out.dist = best;
    return out;
  }
  /** True when nothing solid is between two points; with `nets`, nothing that would stop somebody walking either. */
  clear(a: THREE.Vector3, b: THREE.Vector3, skip?: Shape | null, nets = false) {
    const d = tp2.subVectors(b, a),
      l = d.length();
    if (l < 0.01) return true;
    d.multiplyScalar(1 / l);
    return this.raycast(a, d, l - 0.05, tmpHit, skip, false, nets) === null;
  }
  private rayGround(o: THREE.Vector3, d: THREE.Vector3, max: number) {
    let t = 0,
      pt = 0;
    const f = this.field;
    let gap = o.y - f.at(o.x, o.z);
    if (gap < 0) return d.y > 0 ? 1e9 : 0;
    if (d.y >= 0 && o.y > 125) return 1e9;
    for (let i = 0; i < 260 && t < max; i++) {
      pt = t;
      t = Math.min(max, t + Math.max(0.35, gap * (d.y < -0.6 ? 0.8 : 0.55)));
      gap = o.y + d.y * t - f.at(o.x + d.x * t, o.z + d.z * t);
      if (gap <= 0) {
        let a = pt,
          b = t;
        for (let k = 0; k < 9; k++) {
          const m = (a + b) / 2;
          if (o.y + d.y * m - f.at(o.x + d.x * m, o.z + d.z * m) > 0) a = m;
          else b = m;
        }
        return b;
      }
      if (d.y > 0 && o.y + d.y * t > 125) return 1e9;
    }
    return 1e9;
  }
  private res = { s: null as unknown as Shape, t: 0, n: new THREE.Vector3() };
  private rayShapes(o: THREE.Vector3, d: THREE.Vector3, max: number, nets: boolean, skip?: Shape | null) {
    const st = ++this.stamp;
    let best = max,
      hit = false;
    const R = this.res;
    let i = cellOf(o.x),
      j = cellOf(o.z);
    const si = d.x > 0 ? 1 : -1,
      sj = d.z > 0 ? 1 : -1;
    const ix = 1 / (Math.abs(d.x) < 1e-9 ? 1e-9 : Math.abs(d.x)),
      iz = 1 / (Math.abs(d.z) < 1e-9 ? 1e-9 : Math.abs(d.z));
    let tx = (d.x > 0 ? (i + 1) * CELL - HALF - o.x : o.x - (i * CELL - HALF)) * ix,
      tz = (d.z > 0 ? (j + 1) * CELL - HALF - o.z : o.z - (j * CELL - HALF)) * iz;
    let t0 = 0;
    for (let g = 0; g < 200 && t0 <= best; g++) {
      for (const s of this.grid[j * GRID + i]) {
        if (s.stamp === st || s === skip || (s.open && !nets)) continue;
        s.stamp = st;
        const t = s.kind === 'cyl' ? rayCyl(o, d, s, best) : rayBox(o, d, s, best);
        if (t < best) {
          best = t;
          hit = true;
          R.s = s;
          R.n.copy(rn);
        }
      }
      if (tx < tz) {
        t0 = tx;
        tx += CELL * ix;
        i += si;
        if (i < 0 || i >= GRID) break;
      } else {
        t0 = tz;
        tz += CELL * iz;
        j += sj;
        if (j < 0 || j >= GRID) break;
      }
    }
    R.t = best;
    return hit ? R : null;
  }

  // ---------------------------------------------------------------- characters
  /**
   * Puts somebody down: on the floor the walk grid means, so inside a tent and not on its roof, and beside whatever is in
   * the way. `near` is the height of somebody they belong to, who may be up on a bridge.
   */
  place(out: THREE.Vector3, x: number, z: number, near?: number): THREE.Vector3 {
    for (let r = 0; r < 2.6; r += 0.6)
      for (let k = 0; k < (r ? 8 : 1); k++) {
        const a = (k * Math.PI) / 4,
          px = x + Math.sin(a) * r,
          pz = z + Math.cos(a) * r,
          y = this.ground(px, pz, near);
        if (y !== null) return out.set(px, y, pz);
      }
    return out.set(x, this.floor(x, this.field.at(x, z) + 1, z, 2, 3), z);
  }
  /** The floor to stand on at a point, null where something is in the way. */
  private ground(x: number, z: number, near?: number): number | null {
    const h = this.field.at(x, z);
    if (near !== undefined && Math.abs(near - h) > 1.3) {
      const y = this.floor(x, near, z, 0.8, 1.2);
      if (y > h + 0.05) return y;
    }
    this.field.normal(x, z, tg1);
    // decks above water and ravines
    if (h < -0.85 || tg1.y < 0.757) return this.floor(x, 9, z, 0.5, 12);
    const y = this.floor(x, h, z, 0.8, 0.5);
    return this.clear(tg1.set(x, y + 0.35, z), tg2.set(x, y + 1.65, z), null, true) ? y : null;
  }
  /** Highest floor between y+up and y-down under a point. */
  floor(x: number, y: number, z: number, up: number, down: number, b?: Body): number {
    let g = this.field.at(x, z);
    let kind: Body['floor'] = 'ground',
      shape: Shape | null = null,
      owner = -1;
    if (b) this.field.normal(x, z, b.normal);
    if (g > y + up) {
      if (b) {
        b.floor = 'ground';
        b.floorShape = null;
        b.owner = -1;
      }
      return g;
    }
    const top = y + up;
    if (this.bvh) {
      ray.origin.set(x, top, z);
      ray.direction.copy(DOWN);
      const h = this.bvh.raycastFirst(ray, THREE.DoubleSide, 0, up + down) as THREE.Intersection | null;
      if (h && h.point.y > g) {
        const ny = Math.abs(h.face!.normal.y);
        if (ny > 0.35) {
          g = h.point.y;
          kind = 'static';
          if (b) {
            b.normal.copy(h.face!.normal);
            if (b.normal.y < 0) b.normal.negate();
            owner = this.ownerOf(h.face);
          }
        }
      }
    }
    for (const s of this.grid[cellOf(z) * GRID + cellOf(x)]) {
      if (s.open) continue;
      if (s.kind === 'cyl') {
        const t = s.y + s.hh;
        if (t > g && t <= top && Math.hypot(x - s.x, z - s.z) < s.r) {
          g = t;
          kind = 'shape';
          shape = s;
          if (b) b.normal.set(0, 1, 0);
        }
      } else {
        tp.set(x, top, z);
        const t = rayBox(tp, DOWN, s, up + down);
        if (t < up + down && top - t > g && rn.y > 0.35) {
          g = top - t;
          kind = 'shape';
          shape = s;
          if (b) b.normal.copy(rn);
        }
      }
    }
    if (b) {
      b.floor = kind;
      b.floorShape = shape;
      b.owner = owner;
    }
    return g;
  }

  /** Push an upright capsule out of everything solid; returns true on contact. */
  resolve(b: Body, slide = true) {
    const { r, h } = b;
    let touched = false;
    for (let it = 0; it < 3; it++) {
      let any = false;
      const y0 = b.pos.y + STEP + r,
        y1 = Math.max(y0 + 0.01, b.pos.y + h - r);
      for (const tree of [this.bvh, this.nets]) {
        if (!tree) continue;
        seg.start.set(b.pos.x, y0, b.pos.z);
        seg.end.set(b.pos.x, y1, b.pos.z);
        box.makeEmpty().expandByPoint(seg.start).expandByPoint(seg.end).expandByScalar(r);
        let px = 0,
          py = 0,
          pz = 0,
          deepest = 0;
        tree.shapecast({
          intersectsBounds: (q) => q.intersectsBox(box),
          intersectsTriangle: (tri) => {
            const d = (
              tri as unknown as { closestPointToSegment(s: THREE.Line3, a: THREE.Vector3, b: THREE.Vector3): number }
            ).closestPointToSegment(seg, tp, cp);
            if (d < r) {
              const depth = r - d;
              n0.subVectors(cp, tp);
              if (d < 1e-5) (tri as unknown as THREE.Triangle).getNormal(n0);
              else n0.multiplyScalar(1 / d);
              if (n0.y > 0.72 || (n0.y > 0 && b.grounded)) {
                n0.y = 0;
                if (n0.lengthSq() < 0.02) return false;
                n0.normalize();
              }
              seg.start.addScaledVector(n0, depth);
              seg.end.addScaledVector(n0, depth);
              px += n0.x * depth;
              py += n0.y * depth;
              pz += n0.z * depth;
              if (depth > deepest) {
                deepest = depth;
                b.wallN.copy(n0);
              }
            }
            return false;
          },
        });
        if (deepest > 1e-4) {
          b.pos.x += px;
          b.pos.y += py;
          b.pos.z += pz;
          any = true;
          if (slide) this.clip(b, b.wallN);
        }
      }
      this.near(b.pos.x, b.pos.z, r + 0.1, (s) => {
        if (s.kind === 'cyl') {
          if (b.pos.y + STEP > s.y + s.hh || b.pos.y + h < s.y - s.hh) return;
          const dx = b.pos.x - s.x,
            dz = b.pos.z - s.z,
            d = Math.hypot(dx, dz);
          if (d < r + s.r) {
            if (d < 1e-4) n0.set(1, 0, 0);
            else n0.set(dx / d, 0, dz / d);
            b.pos.addScaledVector(n0, r + s.r - d);
            b.wallN.copy(n0);
            any = true;
            if (slide) this.clip(b, n0);
          }
          return;
        }
        const depth = capsuleBox(b.pos.x, b.pos.z, b.pos.y + STEP + r, Math.max(b.pos.y + STEP + r, b.pos.y + h - r), r, s, n0);
        if (depth > 0) {
          if (n0.y > 0.72 || (n0.y > 0 && b.grounded)) {
            n0.y = 0;
            if (n0.lengthSq() < 0.02) return;
            n0.normalize();
          }
          b.pos.addScaledVector(n0, depth);
          b.wallN.copy(n0);
          any = true;
          if (slide) this.clip(b, n0);
        }
      });
      if (!any) break;
      touched = true;
    }
    return touched;
  }
  private clip(b: Body, n: THREE.Vector3) {
    const v = b.vel.dot(n);
    if (v < 0) b.vel.addScaledVector(n, -v);
  }

  /** Integrate one character step: slide along walls, climb steps and slopes, float in water. */
  move(b: Body, dt: number, precise = true) {
    const dist = b.vel.length() * dt,
      steps = Math.min(8, Math.max(1, Math.ceil(dist / 0.3))),
      h = dt / steps,
      { x: x0, y: y0, z: z0 } = b.pos;
    b.hitWall = false;
    for (let s = 0; s < steps; s++) {
      b.pos.addScaledVector(b.vel, h);
      if (this.resolve(b)) b.hitWall = true;
      const rising = b.vel.y > 0.5,
        snap = b.grounded && !rising ? 0.5 : 0.02;
      const up = STEP + 0.3;
      let g = this.floor(b.pos.x, b.pos.y, b.pos.z, up, up + 1.2, b);
      if (precise && g < b.pos.y - snap) {
        // standing on an edge
        const own = b.floor,
          ns = b.floorShape,
          oo = b.owner;
        a0.copy(b.normal);
        for (let k = 0; k < 4; k++) {
          const x = b.pos.x + [0.26, -0.26, 0, 0][k],
            z = b.pos.z + [0, 0, 0.26, -0.26][k],
            q = this.floor(x, b.pos.y, z, up, up + 0.4, b);
          if (q > g && q <= b.pos.y + 0.12) {
            g = q;
          } else {
            b.floor = own;
            b.floorShape = ns;
            b.owner = oo;
            b.normal.copy(a0);
          }
        }
      }
      const water = g < -SWIM_DEPTH && this.field.at(b.pos.x, b.pos.z) < -SWIM_DEPTH && !dry(b.pos.x, b.pos.z);
      b.swim = water && b.pos.y < -SWIM_DEPTH + 0.35 && !rising;
      if (b.swim) {
        b.pos.y += (-SWIM_DEPTH - b.pos.y) * Math.min(1, h * 9);
        b.vel.y *= Math.max(0, 1 - h * 9);
        b.grounded = false;
        continue;
      }
      if (g >= b.pos.y - snap && !rising) {
        b.steep = b.normal.y < 0.6 && b.floor === 'ground';
        b.pos.y = Math.max(g, b.floor === 'ground' ? g : b.pos.y - 1);
        if (b.pos.y > g + 1e-3) b.pos.y = g;
        if (b.steep) {
          b.grounded = false;
          b.vel.x += b.normal.x * 22 * h;
          b.vel.z += b.normal.z * 22 * h;
          const into = b.vel.dot(b.normal);
          if (into < 0) b.vel.addScaledVector(b.normal, -into);
        } else {
          if (b.vel.y < 0) b.vel.y = 0;
          b.grounded = true;
        }
      } else b.grounded = false;
      if (rising && b.pos.y < g) {
        if (b.floor !== 'ground') {
          if (g - b.pos.y < STEP) b.pos.y = g;
          continue;
        }
        // jumping into a hillside: a cliff pushes back, a slope lifts
        const n = b.normal,
          flat = Math.hypot(n.x, n.z);
        if (n.y < 0.6 && flat > 0.01) {
          const nx = n.x / flat,
            nz = n.z / flat,
            out = Math.min(0.5, ((g - b.pos.y) * n.y) / flat),
            into = b.vel.x * nx + b.vel.z * nz;
          b.pos.x += nx * out;
          b.pos.z += nz * out;
          if (into < 0) {
            b.vel.x -= nx * into;
            b.vel.z -= nz * into;
          }
          b.hitWall = true;
          g = this.field.at(b.pos.x, b.pos.z);
        }
        if (b.pos.y < g) b.pos.y = g;
      }
    }
    // held by two edges, nothing underfoot: that is a place to stand and to jump from as well
    if (b.grounded || b.swim || !b.hitWall || Math.hypot(b.pos.x - x0, b.pos.y - y0, b.pos.z - z0) > dt * 0.9) b.wedge = 0;
    else if ((b.wedge += dt) > 0.15) {
      b.grounded = true;
      b.vel.y = 0;
    }
  }
}
const newHit = (): Hit => ({ dist: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), kind: 'ground', shape: null, owner: -1 });
export { newHit };
const tmpHit = newHit(),
  tp2 = new THREE.Vector3(),
  tg1 = new THREE.Vector3(),
  tg2 = new THREE.Vector3(),
  rn = new THREE.Vector3(),
  lo = new THREE.Vector3(),
  ld = new THREE.Vector3();

function rayCyl(o: THREE.Vector3, d: THREE.Vector3, s: Shape, max: number) {
  const ox = o.x - s.x,
    oz = o.z - s.z,
    a = d.x * d.x + d.z * d.z,
    b = ox * d.x + oz * d.z,
    c = ox * ox + oz * oz - s.r * s.r,
    y0 = s.y - s.hh,
    y1 = s.y + s.hh;
  let best = 1e9;
  if (a > 1e-9) {
    const q = b * b - a * c;
    if (q >= 0) {
      const t = (-b - Math.sqrt(q)) / a;
      if (t >= 0 && t < max) {
        const y = o.y + d.y * t;
        if (y >= y0 && y <= y1) {
          best = t;
          rn.set((ox + d.x * t) / s.r, 0, (oz + d.z * t) / s.r);
        }
      }
    }
  }
  if (Math.abs(d.y) > 1e-6) {
    const cap = d.y < 0 ? y1 : y0,
      t = (cap - o.y) / d.y;
    if (t >= 0 && t < Math.min(best, max)) {
      const x = ox + d.x * t,
        z = oz + d.z * t;
      if (x * x + z * z <= s.r * s.r) {
        best = t;
        rn.set(0, d.y < 0 ? 1 : -1, 0);
      }
    }
  }
  return best;
}
function rayBox(o: THREE.Vector3, d: THREE.Vector3, s: Shape, max: number) {
  iq.copy(s.quat!).invert();
  lo.set(o.x - s.x, o.y - s.y, o.z - s.z).applyQuaternion(iq);
  ld.copy(d).applyQuaternion(iq);
  const H = s.half!;
  let t0 = -1e9,
    t1 = 1e9,
    ax = 0,
    sg = 1;
  for (let k = 0; k < 3; k++) {
    const p = lo.getComponent(k),
      v = ld.getComponent(k),
      e = H.getComponent(k);
    if (Math.abs(v) < 1e-9) {
      if (Math.abs(p) > e) return 1e9;
      continue;
    }
    let a = (-e - p) / v,
      b = (e - p) / v,
      g = -1;
    if (a > b) {
      const q = a;
      a = b;
      b = q;
      g = 1;
    }
    if (a > t0) {
      t0 = a;
      ax = k;
      sg = g;
    }
    if (b < t1) t1 = b;
    if (t0 > t1) return 1e9;
  }
  if (t0 < 0 || t0 >= max) return 1e9;
  rn.set(0, 0, 0).setComponent(ax, sg).applyQuaternion(s.quat!);
  return t0;
}
/** Overlap of a vertical capsule with a rotated box; writes the push direction. */
function capsuleBox(x: number, z: number, y0: number, y1: number, r: number, s: Shape, out: THREE.Vector3) {
  const dx = x - s.x,
    dz = z - s.z;
  if (dx * dx + dz * dz > (r + s.r) ** 2 || y0 - r > s.y + s.hh || y1 + r < s.y - s.hh) return 0;
  iq.copy(s.quat!).invert();
  a0.set(dx, y0 - s.y, dz).applyQuaternion(iq);
  b0.set(dx, y1 - s.y, dz).applyQuaternion(iq);
  const H = s.half!;
  c0.subVectors(b0, a0);
  const l2 = Math.max(1e-9, c0.lengthSq());
  let t = 0.5;
  for (let k = 0; k < 5; k++) {
    tp.copy(a0).addScaledVector(c0, t);
    cp.set(Math.max(-H.x, Math.min(H.x, tp.x)), Math.max(-H.y, Math.min(H.y, tp.y)), Math.max(-H.z, Math.min(H.z, tp.z)));
    t = Math.max(0, Math.min(1, cp.clone().sub(a0).dot(c0) / l2));
  }
  tp.copy(a0).addScaledVector(c0, t);
  cp.set(Math.max(-H.x, Math.min(H.x, tp.x)), Math.max(-H.y, Math.min(H.y, tp.y)), Math.max(-H.z, Math.min(H.z, tp.z)));
  out.subVectors(tp, cp);
  const d = out.length();
  if (d >= r) return 0;
  if (d > 1e-5) {
    out.multiplyScalar(1 / d).applyQuaternion(s.quat!);
    return r - d;
  }
  // centre line is inside: leave through the nearest side
  let bi = 0,
    bd = 1e9;
  for (let k = 0; k < 3; k++) {
    const e = H.getComponent(k) - Math.abs(tp.getComponent(k));
    const w = out.set(0, 0, 0).setComponent(k, 1).applyQuaternion(s.quat!).y;
    if (e + Math.abs(w) * 0.6 < bd) {
      bd = e + Math.abs(w) * 0.6;
      bi = k;
    }
  }
  const e = H.getComponent(bi) - Math.abs(tp.getComponent(bi));
  out
    .set(0, 0, 0)
    .setComponent(bi, tp.getComponent(bi) >= 0 ? 1 : -1)
    .applyQuaternion(s.quat!);
  return e + r;
}
