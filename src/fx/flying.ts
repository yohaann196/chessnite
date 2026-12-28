import * as THREE from 'three';
import { BodyMaterial } from '../actors/bodyMaterial';
import type { GearLibrary } from '../actors/gear';

const Z = new THREE.Vector3(0, 0, 1),
  v = new THREE.Vector3();

/** Arrows, shells, grenades and whatever else leaves somebody's hands, used over and over. */
export class Flying {
  readonly group = new THREE.Group();
  private free = new Map<string, THREE.Mesh[]>();
  private mats = new Map<string, BodyMaterial>();
  constructor(readonly gear: GearLibrary) {}
  /** Nothing, if the model has not arrived yet. */
  take(id: string, scale = 1): THREE.Mesh | null {
    if (!this.gear.has(id)) {
      void this.gear.load(id).catch(() => 0);
      return null;
    }
    let m = this.free.get(id)?.pop();
    if (!m) {
      m = new THREE.Mesh(this.gear.get(id).lods[1], this.material(id));
      m.castShadow = true;
      m.name = id;
    }
    m.scale.setScalar(scale);
    m.visible = true;
    this.group.add(m);
    return m;
  }
  /** One material for every copy of a thing. */
  material(id: string) {
    let mat = this.mats.get(id);
    if (!mat) this.mats.set(id, (mat = new BodyMaterial(this.gear.get(id).tex, 'gear')));
    return mat;
  }
  give(m: THREE.Mesh | null) {
    if (!m) return;
    m.removeFromParent();
    let l = this.free.get(m.name);
    if (!l) this.free.set(m.name, (l = []));
    if (l.length < 24) l.push(m);
  }
  static point(m: THREE.Object3D, dir: THREE.Vector3) {
    m.quaternion.setFromUnitVectors(Z, v.copy(dir).normalize());
  }
}

const N = 56,
  G = 9.8,
  m4 = new THREE.Matrix4(),
  q = new THREE.Quaternion(),
  e = new THREE.Euler(),
  s = new THREE.Vector3(),
  c = new THREE.Color();
interface Case {
  p: THREE.Vector3;
  v: THREE.Vector3;
  r: THREE.Vector3;
  w: THREE.Vector3;
  size: THREE.Vector3;
  floor: number;
  hard: number;
  t: number;
  hits: number;
}
/** Empty cases: thrown out to the side, one or two bounces, then they lie there for a while. */
export class Cases {
  readonly mesh: THREE.InstancedMesh;
  private list: (Case | null)[] = Array.from({ length: N }, () => null);
  private next = 0;
  onLand: ((at: THREE.Vector3, long: number, hard: number) => void) | null = null;
  constructor() {
    // along z, one metre long and one thick: scaled to the calibre
    const pts = [
        [0, -0.5],
        [0.5, -0.5],
        [0.5, -0.46],
        [0.42, -0.44],
        [0.42, -0.42],
        [0.5, -0.4],
        [0.48, 0.18],
        [0.32, 0.28],
        [0.32, 0.5],
        [0.24, 0.5],
        [0.24, 0.3],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      g = new THREE.LatheGeometry(pts, 9).rotateX(Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.92, roughness: 0.34 }), N);
    this.mesh.setColorAt(0, c.set('#b08a45'));
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }
  /** `hard`: how well one can hear it land, 0 on grass to 1 on stone. */
  add(at: THREE.Vector3, vel: THREE.Vector3, long: number, thick: number, floor: number, hard: number, plastic = false) {
    const i = this.next;
    this.next = (i + 1) % N;
    this.list[i] = {
      p: at.clone(),
      v: vel.clone(),
      r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, 0),
      w: new THREE.Vector3((Math.random() - 0.5) * 34, (Math.random() - 0.5) * 34, 0),
      size: new THREE.Vector3(thick, thick, long),
      floor: floor + thick * 0.5,
      hard,
      t: 0,
      hits: 0,
    };
    this.mesh.setColorAt(i, c.set(plastic ? '#7d1f19' : '#b08a45'));
    this.mesh.instanceColor!.needsUpdate = true;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    this.mesh.visible = true;
  }
  update(dt: number) {
    if (!this.mesh.visible) return;
    let any = false;
    for (let i = 0; i < this.mesh.count; i++) {
      const k = this.list[i];
      if (!k) continue;
      any = true;
      k.t += dt;
      if (k.hits < 4) {
        k.v.y -= G * dt;
        k.p.addScaledVector(k.v, dt);
        k.r.addScaledVector(k.w, dt);
        if (k.p.y < k.floor && k.v.y < 0) {
          k.p.y = k.floor;
          k.hits++;
          if (k.hits === 1) this.onLand?.(k.p, k.size.z, k.hard);
          k.v.y *= -0.34;
          k.v.x *= 0.5;
          k.v.z *= 0.5;
          k.w.multiplyScalar(0.45);
          if (k.hits >= 3 || k.v.y < 0.35) {
            k.hits = 4;
            k.r.x = 0;
          }
        }
      }
      const gone = k.t > 14 ? Math.max(0, 1 - (k.t - 14) * 2) : 1;
      m4.compose(k.p, q.setFromEuler(e.set(k.r.x, k.r.y, 0, 'YXZ')), s.copy(k.size).multiplyScalar(gone));
      this.mesh.setMatrixAt(i, m4);
      if (gone <= 0) this.list[i] = null;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!any) {
      this.mesh.count = 0;
      this.mesh.visible = false;
      this.next = 0;
    }
  }
  clear() {
    this.list.fill(null);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.next = 0;
  }
}
