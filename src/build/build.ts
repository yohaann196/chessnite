import * as THREE from 'three';
import type { Actor, MatId } from '../actors/actor';
import type { Sim, Structure } from '../combat/sim';
import type { Mat } from '../data/props';
import type { Shape } from '../world/physics';

export type BuildKind = 'wall' | 'floor' | 'ramp';
export const CELL = 4,
  FLOOR = 3.2,
  COST = 10;
export const BUILD_HP: Record<MatId, number> = { wood: 150, stone: 250, marble: 400 };
const MATS: Record<MatId, Mat> = { wood: 'wood', stone: 'stone', marble: 'stone' };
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
  const [dx, dz] = DIR[rot];
  const post = (n: number) => (dx ? `p${dx > 0 ? i + 1 : i},${j + n},${k}` : `p${i + n},${dz > 0 ? j + 1 : j},${k}`);
  return [E(i, j, rot, k), E(i, j, rot, k + 1), post(0), post(1)];
}

/** Player-built walls, floors and ramps on a four-metre grid. */
export class BuildSystem {
  readonly pieces: Piece[] = [];
  private batch: THREE.BatchedMesh;
  private geo: Record<string, number> = {};
  private ghost = new THREE.Mesh();
  private ghostMat: THREE.ShaderMaterial;
  private byEdge = new Map<string, Set<Piece>>();
  onChange: (() => void) | null = null;
  onPlace: ((a: Actor) => void) | null = null;
  constructor(private sim: Sim) {
    const sc = sim.world.scenery,
      names = (['wall', 'floor', 'ramp'] as BuildKind[]).flatMap((k) => ['w', 's', 'm'].map((c) => `b${k}_${c}`));
    let nv = 0,
      ni = 0;
    for (const n of names) {
      const g = sc.geometry(n).meshes[0];
      nv += g.attributes.position.count;
      ni += g.index!.count;
    }
    this.batch = new THREE.BatchedMesh(420, nv, ni, sim.world.solidMat);
    for (const n of names) this.geo[n] = this.batch.addGeometry(sc.geometry(n).meshes[0]);
    this.batch.castShadow = this.batch.receiveShadow = true;
    this.batch.frustumCulled = false;
    this.batch.sortObjects = false;
    sim.root.add(this.batch);
    this.ghostMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uC: { value: new THREE.Color('#4fc3ff') }, uT: { value: 0 } },
      vertexShader:
        'varying vec3 p; varying vec3 n; void main() { p = position; n = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader:
        'uniform vec3 uC; uniform float uT; varying vec3 p, n; void main() { float s = .5 + .5 * sin(p.y * 9. - uT * 6.); gl_FragColor = vec4(uC * (.20 + s * .16 + .3 * step(.5, abs(n.y))), 1.); }',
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
    if (kind === 'wall') {
      const [dx, dz] = DIR[rot];
      const o = this.byEdge.get(edgesOf({ kind, i: i + dx, j: j + dz, k, rot: (rot + 2) % 4 })[0] + '|' + base);
      if (o) for (const p of o) if (p.spot.kind === 'wall' && p.spot.k === k) return p;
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
    if (kind === 'wall') {
      if (own) {
        k = own.spot.k + 1;
      } else if (pitch > 0.62) k++;
      if (this.at('wall', i, j, k, rot, base)) {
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
    const x = (i + 0.5) * CELL + (kind === 'wall' ? DIR[rot][0] * CELL * 0.5 : 0),
      z = (j + 0.5) * CELL + (kind === 'wall' ? DIR[rot][1] * CELL * 0.5 : 0),
      y = base + k * FLOOR;
    const s: Spot = { kind, i, j, k, rot, base, x, y, z, ok: true, why: '' };
    const dup = this.at(kind, i, j, k, rot, base);
    if (dup) {
      s.ok = false;
      s.why = 'Already built';
    } else if (!this.grounded(s) && !this.linked(s)) {
      s.ok = false;
      s.why = 'Needs support';
    } else if (this.buried(s)) {
      s.ok = false;
      s.why = 'Blocked';
    }
    return s;
  }
  private corners(s: Spot): [number, number][] {
    const h = CELL / 2;
    if (s.kind === 'wall') {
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
    const c = this.corners(s).at(s.kind === 'wall' ? 1 : -1)!;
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
    for (const [x, z] of c) if (this.sim.world.physics.field.at(x, z) > s.y + (s.kind === 'floor' ? 1.2 : FLOOR * 0.75)) n++;
    return n === c.length;
  }
  private matrix(s: Spot, k = 1) {
    q.setFromAxisAngle(UP, (s.rot * Math.PI) / 2 + (s.kind === 'ramp' ? Math.PI : 0));
    return m4.compose(v.set(s.x, s.y + (s.kind === 'floor' ? 0.12 : 0), s.z), q, s3.set(k, s.kind === 'floor' ? 1 : k, k));
  }
  preview(s: Spot | null, mat: MatId) {
    this.ghost.visible = !!s;
    if (!s) return;
    this.ghost.geometry = this.sim.world.scenery.geometry(`b${s.kind}_${mat[0] === 'm' ? 'm' : mat[0]}`).meshes[0];
    this.ghostMat.uniforms.uC.value.set(s.ok ? '#4fc3ff' : '#ff4a4a');
    this.ghostMat.uniforms.uT.value = this.sim.time;
    this.ghost.matrixAutoUpdate = false;
    this.ghost.matrix.copy(this.matrix(s, 1.004));
    this.ghost.matrixWorldNeedsUpdate = true;
  }
  place(a: Actor, s: Spot, mat: MatId, free = false): boolean {
    if (!s.ok || this.pieces.length >= 400 || (!free && a.inv[mat] < COST)) return false;
    if (!free) a.inv[mat] -= COST;
    const ph = this.sim.world.physics,
      id = this.batch.addInstance(this.geo[`b${s.kind}_${mat[0]}`]);
    this.batch.setMatrixAt(id, this.matrix(s, 0.6));
    this.batch.setColorAt(id, new THREE.Vector4(1, 1, 1, 1) as unknown as THREE.Color);
    q.setFromAxisAngle(UP, (s.rot * Math.PI) / 2 + (s.kind === 'ramp' ? Math.PI : 0));
    let shape: Shape;
    const p = {
      structure: true,
      hp: BUILD_HP[mat],
      maxHp: BUILD_HP[mat],
      mat: MATS[mat],
      team: a.team,
      owner: a,
      spot: s,
      material: mat,
      id,
      age: 0,
      edges: edgesOf(s).map((e) => e + '|' + s.base),
      grounded: this.grounded(s),
      doomed: 0,
      crack: 0,
      mown: s.kind !== 'wall' && s.y - this.sim.world.physics.field.at(s.x, s.z) < 0.8,
    } as unknown as Piece;
    if (p.mown) this.sim.world.mown.add(s.i, s.j, 1);
    p.hurt = (n, by, at) => this.hurt(p, n, by, at);
    if (s.kind === 'wall') shape = ph.addBox(v.set(s.x, s.y + FLOOR / 2, s.z), s3.set(CELL / 2 + 0.05, FLOOR / 2, 0.16), q, p.mat, p);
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
      this.sim.fx.dust(v.set(s.x, s.y + 0.1, s.z), mat === 'wood' ? 'wood' : 'rock', 5, 1.3);
    }
    // lift anyone the new floor would trap
    for (const o of this.sim.actors) {
      if (!o.alive || Math.abs(o.pos.x - s.x) > 2.3 || Math.abs(o.pos.z - s.z) > 2.3 || s.kind === 'wall') continue;
      const g = ph.floor(o.pos.x, o.pos.y, o.pos.z, 1.9, 0.2);
      if (g > o.pos.y + 0.05 && g < o.pos.y + 1.9) o.pos.y = g;
    }
    this.onChange?.();
    this.onPlace?.(a);
    return true;
  }
  private hurt(p: Piece, n: number, _by: Actor | null, at: THREE.Vector3) {
    if (p.hp <= 0) return;
    p.hp -= n;
    p.crack = 1;
    if (p.hp <= 0) {
      this.remove(p, true);
      this.sim.sfx(p.mat === 'wood' ? 'break_wood' : 'break_stone', at, 0.7);
      this.settle();
    } else {
      const k = 0.55 + 0.45 * (p.hp / p.maxHp);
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
    this.sim.world.physics.remove(p.shape);
    if (p.mown) this.sim.world.mown.add(p.spot.i, p.spot.j, -1);
    for (const e of p.edges) {
      const l = this.byEdge.get(e);
      l?.delete(p);
      if (l && !l.size) this.byEdge.delete(e);
    }
    if (burst)
      for (let k = 0; k < 7; k++)
        this.sim.fx.chips(
          new THREE.Vector3(
            p.spot.x + (Math.random() - 0.5) * 3,
            p.spot.y + Math.random() * (p.spot.kind === 'floor' ? 0.3 : 3),
            p.spot.z + (Math.random() - 0.5) * 3,
          ),
          UP,
          p.mat,
          'rock',
          1.8,
        );
    this.onChange?.();
  }
  update(dt: number) {
    for (const p of [...this.pieces]) {
      if (p.doomed) {
        p.doomed -= dt;
        if (p.doomed <= 0) {
          this.remove(p, true);
          this.sim.sfx('break_wood', v.set(p.spot.x, p.spot.y, p.spot.z), 0.4);
          continue;
        }
      }
      if (p.age < 0.25) {
        p.age += dt;
        const t = Math.min(1, p.age / 0.2),
          k = 0.6 + 0.4 * (1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2));
        this.batch.setMatrixAt(p.id, this.matrix(p.spot, Math.min(1.04, p.age >= 0.2 ? 1 : k)));
      }
    }
  }
  clear() {
    for (const p of [...this.pieces]) this.remove(p, false);
    this.ghost.visible = false;
  }
}
const DOWN = new THREE.Vector3(0, -1, 0);
