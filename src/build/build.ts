import * as THREE from 'three';
import type { Actor, MatId } from '../actors/actor';
import type { Sim, Structure } from '../combat/sim';
import type { Shape } from '../world/physics';

/** `low` is a chest-high position to shoot over. */
export type BuildKind = 'low' | 'wall' | 'floor' | 'ramp';
export const BUILD_KINDS: BuildKind[] = ['low', 'wall', 'floor', 'ramp'];
export const CELL = 4,
  FLOOR = 3.2,
  COST = 10;
export const BUILD_HP: Record<MatId, number> = { wood: 150, stone: 250, metal: 400 };
const LOW = 1.12;
/** Position on a build grid. Walls sit on the edge of a cell facing `rot`; `rot` counts quarter turns from +z. */
export interface Spot {
  kind: BuildKind;
  i: number;
  j: number;
  k: number;
  rot: number;
  base: number;
  x: number;
  y: number;
  z: number;
  ok: boolean;
  why: string;
}
interface Piece extends Structure {
  spot: Spot;
  material: MatId;
  id: number;
  /** scaffold underneath */ legs: { id: number; y: number; h: number }[];
  age: number;
  shape: Shape;
  edges: string[];
  grounded: boolean;
  doomed: number;
  crack: number;
  /** grass was cut to make room */ mown: boolean;
}
const DIR = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];
const m4 = new THREE.Matrix4(),
  q = new THREE.Quaternion(),
  qx = new THREE.Quaternion(),
  UP = new THREE.Vector3(0, 1, 0),
  v = new THREE.Vector3(),
  s3 = new THREE.Vector3();
const SLOPE = Math.atan2(FLOOR, CELL);
export const quarter = (yaw: number) => ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4;

/** Edges a piece occupies; pieces that share one hold each other up. */
export function edgesOf(s: Pick<Spot, 'kind' | 'i' | 'j' | 'k' | 'rot'>): string[] {
  const { i, j, k, rot } = s;
  const E = (i: number, j: number, r: number, k: number) => {
    const [dx, dz] = DIR[r];
    return dx ? `x${dx > 0 ? i + 1 : i},${j},${k}` : `z${i},${dz > 0 ? j + 1 : j},${k}`;
  };
  const all = (k: number) => [0, 1, 2, 3].map((r) => E(i, j, r, k));
  if (s.kind === 'floor') return all(k);
  if (s.kind === 'ramp') return [E(i, j, (rot + 2) % 4, k), E(i, j, rot, k + 1), E(i, j, (rot + 1) % 4, k), E(i, j, (rot + 3) % 4, k)];
  if (s.kind === 'low') return [E(i, j, rot, k)];
  const [dx, dz] = DIR[rot];
  const post = (n: number) => (dx ? `p${dx > 0 ? i + 1 : i},${j + n},${k}` : `p${i + n},${dz > 0 ? j + 1 : j},${k}`);
  return [E(i, j, rot, k), E(i, j, rot, k + 1), post(0), post(1)];
}

/** Field works on a four-metre grid: cover, walls, platforms and ramps. */
export class BuildSystem {
  readonly pieces: Piece[] = [];
  private batch: THREE.BatchedMesh;
  private geo: Record<string, number> = {};
  private ghost = new THREE.Mesh();
  private ghostMat: THREE.ShaderMaterial;
  private byEdge = new Map<string, Set<Piece>>();
  /** something was put up or came down here */ onChange: ((x: number, z: number) => void) | null = null;
  onPlace: ((a: Actor) => void) | null = null;
  constructor(private sim: Sim) {
    const sc = sim.world.scenery,
      names = [...BUILD_KINDS.flatMap((k) => ['w', 's', 'm'].map((c) => `b${k}_${c}`)), 'blegs'];
    let nv = 0,
      ni = 0;
    for (const n of names) {
      const g = sc.geometry(n).meshes[0];
      nv += g.attributes.position.count;
      ni += g.index!.count;
    }
    this.batch = new THREE.BatchedMesh(760, nv, ni, sim.world.solidMat);
    for (const n of names) this.geo[n] = this.batch.addGeometry(sc.geometry(n).meshes[0]);
    this.batch.castShadow = this.batch.receiveShadow = true;
    this.batch.frustumCulled = false;
    this.batch.sortObjects = false;
    sim.root.add(this.batch);
    // a pale outline of the thing, its edges a little stronger
    this.ghostMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uC: { value: new THREE.Color(PLAN) } },
      vertexShader:
        'varying vec3 n, w; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); w = -normalize(p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader:
        'uniform vec3 uC; varying vec3 n, w; void main() { float f = 1. - abs(dot(normalize(n), normalize(w))); gl_FragColor = vec4(uC, .22 + .5 * f * f); }',
    });
    this.ghost.material = this.ghostMat;
    this.ghost.visible = false;
    this.ghost.renderOrder = 18;
    sim.root.add(this.ghost);
  }
  private baseNear(a: Actor) {
    let b: number | null = null,
      d = 9;
    for (const p of this.pieces) {
      const e = Math.hypot(p.spot.x - a.pos.x, p.spot.z - a.pos.z) + Math.abs(p.spot.y - a.pos.y) * 0.4;
      if (e < d) {
        d = e;
        b = p.spot.base;
      }
    }
    return b ?? Math.round((a.body.grounded ? a.pos.y : this.sim.world.physics.floor(a.pos.x, a.pos.y, a.pos.z, 0.4, 8)) * 20) / 20;
  }
  private at(kind: BuildKind, i: number, j: number, k: number, rot: number, base: number) {
    const e = edgesOf({ kind, i, j, k, rot });
    const s = this.byEdge.get(e[0] + '|' + base);
    if (s) for (const p of s) if (p.spot.kind === kind && p.edges.every((x, n) => x === e[n] + '|' + base)) return p;
    // two sides of the same edge
    if (kind === 'wall' || kind === 'low') {
      const [dx, dz] = DIR[rot];
      for (const f of [e[0], edgesOf({ kind, i: i + dx, j: j + dz, k, rot: (rot + 2) % 4 })[0]])
        for (const p of this.byEdge.get(f + '|' + base) ?? [])
          if ((p.spot.kind === 'wall' || p.spot.kind === 'low') && p.spot.k === k) return p;
    }
    return null;
  }
  /** Where the next piece would go for someone standing at `a` and looking along yaw/pitch. */
  spot(a: Actor, kind: BuildKind, yaw: number, pitch: number, turn = 0): Spot {
    const base = this.baseNear(a),
      r = quarter(yaw),
      [dx, dz] = DIR[r];
    /* the crosshair sits right of the body */ const px = a.pos.x - Math.cos(yaw) * 0.6,
      pz = a.pos.z + Math.sin(yaw) * 0.6;
    let i = Math.floor(px / CELL),
      j = Math.floor(pz / CELL),
      k = Math.floor((a.pos.y - base + 0.9) / FLOOR),
      rot = r;
    const own = this.at('ramp', i, j, k, r, base) ?? this.at('ramp', i, j, k - 1, r, base);
    if (kind === 'wall' || kind === 'low') {
      if (own) {
        k = own.spot.k + 1;
      } else if (pitch > 0.62 && kind === 'wall') k++;
      if (this.at(kind, i, j, k, rot, base)) {
        i += dx;
        j += dz;
      }
    } else if (kind === 'ramp') {
      const fx = (px / CELL - i - 0.5) * dx + (pz / CELL - j - 0.5) * dz;
      if (own) {
        i += dx;
        j += dz;
        k = own.spot.k + 1;
      } else if (fx > -0.2 || this.at('ramp', i, j, k, rot, base)) {
        i += dx;
        j += dz;
      }
      rot = (rot + turn) % 4;
    } else if (pitch > 0.45) {
      k++;
    } else {
      if (own) {
        k = own.spot.k + 1;
        i += dx;
        j += dz;
      } else if (this.at('floor', i, j, k, 0, base) || pitch > -0.75) {
        i += dx;
        j += dz;
      }
      rot = 0;
    }
    const edge = kind === 'wall' || kind === 'low' ? CELL * 0.5 : 0,
      x = (i + 0.5) * CELL + DIR[rot][0] * edge,
      z = (j + 0.5) * CELL + DIR[rot][1] * edge,
      y = base + k * FLOOR;
    const s: Spot = { kind, i, j, k, rot, base, x, y, z, ok: true, why: '' };
    const dup = this.at(kind, i, j, k, rot, base);
    if (dup) {
      s.ok = false;
      s.why = 'Something stands here already';
    } else if (!this.grounded(s) && !this.linked(s)) {
      s.ok = false;
      s.why = 'Nothing to stand on';
    } else if (this.buried(s)) {
      s.ok = false;
      s.why = 'No room here';
    }
    return s;
  }
  private corners(s: Spot): [number, number][] {
    const h = CELL / 2;
    if (s.kind === 'wall' || s.kind === 'low') {
      const [dx, dz] = DIR[s.rot];
      return [
        [s.x - dz * h, s.z - dx * h],
        [s.x, s.z],
        [s.x + dz * h, s.z + dx * h],
      ];
    }
    return [
      [s.x - h, s.z - h],
      [s.x + h, s.z - h],
      [s.x + h, s.z + h],
      [s.x - h, s.z + h],
      [s.x, s.z],
    ];
  }
  private grounded(s: Spot) {
    for (const [x, z] of this.corners(s)) {
      const g = this.sim.world.physics.field.at(x, z);
      if (s.y - g < 0.9 && g > -1.5) return true;
    }
    const c = this.corners(s).at(s.kind === 'wall' || s.kind === 'low' ? 1 : -1)!;
    v.set(c[0], s.y + 0.6, c[1]);
    const h = this.sim.world.physics.raycast(v, DOWN, 1.5);
    return !!h && h.kind === 'static';
  }
  private linked(s: Spot) {
    return edgesOf(s).some((e) => (this.byEdge.get(e + '|' + s.base)?.size ?? 0) > 0);
  }
  private buried(s: Spot) {
    let n = 0;
    const c = this.corners(s);
    for (const [x, z] of c)
      if (this.sim.world.physics.field.at(x, z) > s.y + (s.kind === 'floor' ? 1.2 : s.kind === 'low' ? 0.7 : FLOOR * 0.75)) n++;
    return n === c.length;
  }
  private matrix(s: Spot, up = 0, k = 1) {
    q.setFromAxisAngle(UP, (s.rot * Math.PI) / 2 + (s.kind === 'ramp' ? Math.PI : 0));
    return m4.compose(v.set(s.x, s.y + up + (s.kind === 'floor' ? 0.12 : 0), s.z), q, s3.setScalar(k));
  }
  /** Scaffold from a platform down to whatever is below it. */
  private legs(s: Spot) {
    const l: Piece['legs'] = [];
    if (s.kind !== 'floor') return l;
    const under = this.at('floor', s.i, s.j, s.k - 1, 0, s.base);
    let g = Infinity;
    for (const [x, z] of this.corners(s)) g = Math.min(g, this.sim.world.physics.field.at(x, z));
    const to = under ? s.y - FLOOR + 0.12 : Math.max(g, this.sim.world.physics.floor(s.x, s.y - 0.5, s.z, 0, 12));
    let h = s.y - to;
    if (h < 0.7 || h > 10) return l;
    const n = Math.ceil(h / 3.4);
    h /= n;
    for (let i = 0; i < n; i++) l.push({ id: this.batch.addInstance(this.geo.blegs), y: to + i * h, h });
    return l;
  }
  preview(s: Spot | null, mat: MatId) {
    this.ghost.visible = !!s;
    if (!s) return;
    this.ghost.geometry = this.sim.world.scenery.geometry(`b${s.kind}_${mat[0]}`).meshes[0];
    this.ghostMat.uniforms.uC.value.set(s.ok ? PLAN : '#a8322a');
    this.ghost.matrixAutoUpdate = false;
    this.ghost.matrix.copy(this.matrix(s, 0, 1.003));
    this.ghost.matrixWorldNeedsUpdate = true;
  }
  place(a: Actor, s: Spot, mat: MatId, free = false): boolean {
    if (!s.ok || this.pieces.length >= 400 || (!free && a.inv[mat] < COST)) return false;
    if (!free) a.inv[mat] -= COST;
    const ph = this.sim.world.physics,
      id = this.batch.addInstance(this.geo[`b${s.kind}_${mat[0]}`]),
      hp = BUILD_HP[mat] * (s.kind === 'low' ? 0.8 : 1) * (a.hero?.id === 'bunyan' ? 2 : 1);
    this.batch.setMatrixAt(id, this.matrix(s, DROP));
    this.batch.setColorAt(id, new THREE.Vector4(1, 1, 1, 1) as unknown as THREE.Color);
    q.setFromAxisAngle(UP, (s.rot * Math.PI) / 2 + (s.kind === 'ramp' ? Math.PI : 0));
    let shape: Shape;
    const p = {
      structure: true,
      hp,
      maxHp: hp,
      mat,
      team: a.team,
      owner: a,
      spot: s,
      material: mat,
      id,
      legs: this.legs(s),
      age: 0,
      edges: edgesOf(s).map((e) => e + '|' + s.base),
      grounded: this.grounded(s),
      doomed: 0,
      crack: 0,
      mown: (s.kind === 'floor' || s.kind === 'ramp') && s.y - this.sim.world.physics.field.at(s.x, s.z) < 0.8,
    } as unknown as Piece;
    for (const l of p.legs) {
      this.batch.setMatrixAt(l.id, m4.compose(v.set(s.x, l.y, s.z), q.identity(), s3.set(0.97, l.h / 3.1, 0.97)));
      this.batch.setColorAt(l.id, new THREE.Vector4(1, 1, 1, 1) as unknown as THREE.Color);
    }
    q.setFromAxisAngle(UP, (s.rot * Math.PI) / 2 + (s.kind === 'ramp' ? Math.PI : 0));
    if (p.mown) this.sim.world.mown.add(s.i, s.j, 1);
    p.hurt = (n, by, at) => this.hurt(p, n, by, at);
    if (s.kind === 'wall') shape = ph.addBox(v.set(s.x, s.y + FLOOR / 2, s.z), s3.set(CELL / 2 + 0.05, FLOOR / 2, 0.16), q, p.mat, p);
    else if (s.kind === 'low')
      shape = ph.addBox(v.set(s.x, s.y + LOW / 2 - 0.15, s.z), s3.set(CELL / 2 - 0.08, LOW / 2 + 0.15, 0.24), q, p.mat, p);
    else if (s.kind === 'floor') shape = ph.addBox(v.set(s.x, s.y, s.z), s3.set(CELL / 2, 0.12, CELL / 2), q, p.mat, p);
    else {
      qx.setFromAxisAngle(new THREE.Vector3(1, 0, 0), SLOPE);
      q.multiply(qx);
      shape = ph.addBox(v.set(s.x, s.y + FLOOR / 2 - 0.1, s.z), s3.set(CELL / 2, 0.11, Math.hypot(CELL, FLOOR) / 2), q, p.mat, p);
    }
    p.shape = shape;
    this.pieces.push(p);
    for (const e of p.edges) {
      let l = this.byEdge.get(e);
      if (!l) this.byEdge.set(e, (l = new Set()));
      l.add(p);
    }
    if (this.sim.heard(a)) {
      this.sim.sfx(`build_${mat}`, v.set(s.x, s.y + 1, s.z), a.kind === 'player' ? 0.6 : 0.4, 0.95 + Math.random() * 0.1);
    }
    // lift anyone the new floor would trap
    for (const o of this.sim.actors) {
      if (!o.alive || Math.abs(o.pos.x - s.x) > 2.3 || Math.abs(o.pos.z - s.z) > 2.3 || s.kind === 'wall' || s.kind === 'low') continue;
      const g = ph.floor(o.pos.x, o.pos.y, o.pos.z, 1.9, 0.2);
      if (g > o.pos.y + 0.05 && g < o.pos.y + 1.9) o.pos.y = g;
    }
    this.onChange?.(s.x, s.z);
    this.onPlace?.(a);
    return true;
  }
  private hurt(p: Piece, n: number, _by: Actor | null, at: THREE.Vector3) {
    if (p.hp <= 0) return;
    p.hp -= n;
    p.crack = 1;
    if (p.hp <= 0) {
      this.remove(p, true);
      this.sim.sfx(`break_${p.material}`, at, 0.7);
      this.settle();
    } else {
      const k = 0.6 + 0.4 * (p.hp / p.maxHp);
      this.batch.setColorAt(p.id, new THREE.Vector4(k, k, k, 1) as unknown as THREE.Color);
    }
  }
  /** Drop everything that no longer connects to the ground. */
  private settle() {
    const ok = new Set<Piece>(),
      todo = this.pieces.filter((p) => p.grounded);
    for (const p of todo) ok.add(p);
    while (todo.length) {
      const p = todo.pop()!;
      for (const e of p.edges)
        for (const o of this.byEdge.get(e) ?? [])
          if (!ok.has(o)) {
            ok.add(o);
            todo.push(o);
          }
    }
    for (const p of this.pieces) if (!ok.has(p) && !p.doomed) p.doomed = 0.12 + Math.random() * 0.25;
  }
  private remove(p: Piece, burst: boolean) {
    const i = this.pieces.indexOf(p);
    if (i < 0) return;
    this.pieces.splice(i, 1);
    p.hp = 0;
    this.batch.deleteInstance(p.id);
    for (const l of p.legs) this.batch.deleteInstance(l.id);
    this.sim.world.physics.remove(p.shape);
    if (p.mown) this.sim.world.mown.add(p.spot.i, p.spot.j, -1);
    for (const e of p.edges) {
      const l = this.byEdge.get(e);
      l?.delete(p);
      if (l && !l.size) this.byEdge.delete(e);
    }
    if (burst)
      this.sim.fx.shatter(
        new THREE.Vector3(p.spot.x, p.spot.y + (p.spot.kind === 'floor' ? 0.1 : p.spot.kind === 'low' ? 0.5 : 1.4), p.spot.z),
        p.spot.kind === 'low' ? 1.5 : 2.2,
        p.mat,
      );
    this.onChange?.(p.spot.x, p.spot.z);
  }
  update(dt: number) {
    for (const p of [...this.pieces]) {
      if (p.doomed) {
        p.doomed -= dt;
        if (p.doomed <= 0) {
          this.remove(p, true);
          this.sim.sfx(`break_${p.material}`, v.set(p.spot.x, p.spot.y, p.spot.z), 0.4);
          continue;
        }
      }
      // set down from half a metre up, and dust where it lands
      if (p.age < FALL) {
        p.age += dt;
        const t = Math.min(1, p.age / FALL);
        this.batch.setMatrixAt(p.id, this.matrix(p.spot, DROP * (1 - t * t)));
        if (t >= 1 && p.grounded && this.sim.heard(p.owner as Actor))
          this.sim.fx.dust(v.set(p.spot.x, p.spot.y + 0.1, p.spot.z), this.sim.world.island.surface(p.spot.x, p.spot.z), 6, 1.1);
      }
    }
  }
  clear() {
    for (const p of [...this.pieces]) this.remove(p, false);
    this.ghost.visible = false;
  }
}
const DOWN = new THREE.Vector3(0, -1, 0),
  PLAN = '#dfe3d8',
  DROP = 0.55,
  FALL = 0.17;
