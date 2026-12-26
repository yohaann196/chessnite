import * as THREE from 'three';
import type { Actor, ItemId, MatId } from '../actors/actor';
import { HOLDS } from '../actors/gear';
import { ITEMS } from '../combat/items';
import type { Sim } from '../combat/sim';
import { chestSpots, type Spot } from '../data/layout';
import { RARITIES, RARITY_COLOR, type Rarity } from '../data/types';
import { placeMatrix } from '../world/place';
import type { Shape } from '../world/physics';

export type Drop =
  | { kind: 'arms'; rarity: Rarity }
  | { kind: 'item'; id: ItemId; n: number }
  | { kind: 'mat'; id: MatId; n: number }
  | { kind: 'coins'; n: number }
  | { kind: 'key'; id: string };
export interface Pickup {
  drop: Drop;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rest: boolean;
  age: number;
  mesh: THREE.Object3D;
  color: string;
  dead: boolean;
  ground: number;
  beam: boolean;
}
export interface Chest {
  pos: THREE.Vector3;
  ry: number;
  opened: boolean;
  group: THREE.Group;
  lid: THREE.Object3D;
  shape: Shape;
  id: number;
  hum: number;
  openT: number;
  tier: number;
}
const v = new THREE.Vector3(),
  m4 = new THREE.Matrix4(),
  q0 = new THREE.Quaternion(),
  s3 = new THREE.Vector3(),
  BEAMS = 90;
export const dropName = (d: Drop) =>
  d.kind === 'arms'
    ? `${d.rarity[0].toUpperCase()}${d.rarity.slice(1)} arms`
    : d.kind === 'item'
      ? ITEMS[d.id].name
      : d.kind === 'mat'
        ? `${d.id[0].toUpperCase()}${d.id.slice(1)} ×${d.n}`
        : d.kind === 'coins'
          ? `${d.n} coins`
          : 'Key';
const rank = (r: Rarity) => RARITIES.indexOf(r);
/** Weighted rarity roll; `luck` shifts it upward. */
export function rollRarity(rnd = Math.random, luck = 0): Rarity {
  const r = rnd() * (1 - luck * 0.5);
  return r < 0.05 ? 'legendary' : r < 0.17 ? 'epic' : r < 0.42 ? 'rare' : 'uncommon';
}

/** Chests, and everything lying around waiting to be picked up. */
export class Loot {
  readonly pickups: Pickup[] = [];
  readonly chests: Chest[] = [];
  private beams: THREE.InstancedMesh;
  private beamC: THREE.InstancedBufferAttribute;
  private group = new THREE.Group();
  onPick: ((a: Actor, d: Drop) => void) | null = null;
  onOpen: ((c: Chest, by: Actor) => void) | null = null;
  piece: Actor['piece'] = 'pawn';
  constructor(private sim: Sim) {
    const g = new THREE.CylinderGeometry(0.34, 0.42, 1, 12, 1, true).translate(0, 0.5, 0);
    this.beamC = new THREE.InstancedBufferAttribute(new Float32Array(BEAMS * 3), 3);
    g.setAttribute('aC', this.beamC);
    this.beams = new THREE.InstancedMesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader:
          'attribute vec3 aC; varying vec3 c; varying float h; varying vec3 n, w; void main() { c = aC; h = uv.y; vec4 p = viewMatrix * instanceMatrix * vec4(position, 1.); n = normalize(mat3(viewMatrix) * normal); w = -normalize(p.xyz); gl_Position = projectionMatrix * p; }',
        fragmentShader:
          'varying vec3 c; varying float h; varying vec3 n, w; void main() { float f = abs(dot(normalize(n), normalize(w))); gl_FragColor = vec4(c * pow(1. - h, 2.2) * f * f * 1.1, 1.);\n#include <colorspace_fragment>\n }',
      }),
      BEAMS,
    );
    this.beams.frustumCulled = false;
    this.beams.count = 0;
    this.beams.renderOrder = 15;
    this.group.add(this.beams);
    sim.root.add(this.group);
  }
  private model(d: Drop): THREE.Object3D {
    const sc = this.sim.world.scenery,
      mat = this.sim.world.solidMat;
    const pack = (n: string, s: number, y = 0) => {
      const m = new THREE.Mesh(sc.geometry(n).meshes[0], mat);
      m.scale.setScalar(s);
      m.position.y = y;
      m.castShadow = true;
      const g = new THREE.Group();
      g.add(m);
      return g;
    };
    if (d.kind === 'item') {
      if (d.id === 'bomb') {
        const g = new THREE.Group();
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 16, 12),
          new THREE.MeshStandardMaterial({
            color: '#2a2433',
            roughness: 0.35,
            metalness: 0.3,
            emissive: '#ff3a2a',
            emissiveIntensity: 0.5,
          }),
        );
        m.position.y = 0.26;
        m.castShadow = true;
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.12, 10), new THREE.MeshStandardMaterial({ color: '#ffb84a' }));
        c.position.y = 0.52;
        g.add(m, c);
        return g;
      }
      return pack(ITEMS[d.id].model, 1);
    }
    if (d.kind === 'mat') return pack(`bwall_${d.id[0]}`, 0.17);
    if (d.kind === 'coins') return pack('coinpile', 1);
    if (d.kind === 'key') return pack('key', 1);
    const p = this.piece,
      g = new THREE.Group();
    const w = new THREE.Mesh(this.sim.assets.gear.weapons[p], this.armsMat(d.rarity));
    w.castShadow = true;
    const h = HOLDS[p].kind;
    if (h === 'gun') {
      w.rotation.y = Math.PI / 2;
      w.position.y = 0.35;
      w.scale.setScalar(1.15);
    } else {
      w.rotation.z = 0.9;
      w.position.set(0.35, 0.35, 0);
      w.scale.setScalar(h === 'caster' && p === 'bishop' ? 0.72 : 1);
    }
    g.add(w);
    return g;
  }
  private arms = new Map<Rarity, THREE.Material>();
  private armsMat(r: Rarity) {
    let m = this.arms.get(r);
    if (!m) {
      const c = new THREE.Color(RARITY_COLOR[r]);
      m = new THREE.MeshStandardMaterial({
        color: c.clone().lerp(new THREE.Color('#fff'), 0.25),
        roughness: 0.3,
        metalness: 0.55,
        emissive: c,
        emissiveIntensity: 0.35,
      });
      this.arms.set(r, m);
    }
    return m;
  }
  color(d: Drop) {
    return d.kind === 'arms'
      ? RARITY_COLOR[d.rarity]
      : d.kind === 'item'
        ? RARITY_COLOR[ITEMS[d.id].rarity]
        : d.kind === 'coins'
          ? '#ffd23f'
          : d.kind === 'key'
            ? '#ffd23f'
            : '#cfd8e0';
  }
  drop(d: Drop, at: THREE.Vector3, toss = 1) {
    const mesh = this.model(d);
    mesh.position.copy(at);
    this.group.add(mesh);
    const a = Math.random() * 6.283;
    const p: Pickup = {
      drop: d,
      pos: at.clone(),
      vel: new THREE.Vector3(Math.sin(a) * 2.6 * toss, toss ? 4.4 + Math.random() * 1.4 : 0, Math.cos(a) * 2.6 * toss),
      rest: toss === 0,
      age: Math.random() * 3,
      mesh,
      color: this.color(d),
      dead: false,
      ground: at.y,
      beam: d.kind === 'arms' || d.kind === 'item' || d.kind === 'key',
    };
    this.pickups.push(p);
    if (toss === 0) p.ground = this.sim.world.physics.floor(at.x, at.y + 0.5, at.z, 0.6, 3);
    return p;
  }
  /** Drop a table of loot in a burst. */
  burst(at: THREE.Vector3, list: Drop[]) {
    for (const d of list) this.drop(d, at.clone().setY(at.y + 0.6));
  }
  addChests(pick: (s: Spot, i: number) => number | false) {
    const sc = this.sim.world.scenery,
      e = sc.geometry('chestbase'),
      g = e.meshes[0];
    const cut = 0.52;
    const { body, lid } = splitLid(g, cut);
    chestSpots().forEach((s, i) => {
      const tier = pick(s, i);
      if (tier === false) return;
      const grp = new THREE.Group();
      const b = new THREE.Mesh(body, this.sim.world.solidMat),
        l = new THREE.Mesh(lid.geo, this.sim.world.solidMat);
      b.castShadow = l.castShadow = b.receiveShadow = true;
      const hinge = new THREE.Group();
      hinge.position.set(0, cut, lid.back);
      l.position.set(0, -cut, -lid.back);
      hinge.add(l);
      grp.add(b, hinge);
      const at = (x: number, z: number) => this.sim.world.island.field.at(x, z);
      grp.applyMatrix4(placeMatrix({ p: 'chestbase', x: s.x, z: s.z, ry: s.ry, y: s.y } as never, at));
      const y = this.sim.world.physics.floor(s.x, grp.position.y + 0.4, s.z, 0.8, 2.2);
      grp.position.y = y;
      this.group.add(grp);
      const shape = this.sim.world.physics.addCylinder(s.x, y, s.z, 0.72, 0.95, 'metal', null);
      this.chests.push({
        pos: new THREE.Vector3(s.x, y, s.z),
        ry: s.ry,
        opened: false,
        group: grp,
        lid: hinge,
        shape,
        id: i,
        hum: Math.random(),
        openT: 0,
        tier,
      });
    });
  }
  open(c: Chest, by: Actor, table: Drop[]) {
    if (c.opened) return;
    c.opened = true;
    c.openT = 0.001;
    by.view?.act('openchest', 1.6);
    this.sim.sfx('chest', c.pos, 0.9);
    this.sim.fx.particles.emit({
      sprite: ['star', 'spark'],
      n: 26,
      at: v.copy(c.pos).setY(c.pos.y + 0.8),
      box: 0.3,
      spray: 2.2,
      up: 4,
      life: 1,
      size: 0.35,
      color: '#fff0b0',
      color2: '#ffb52a',
      bright: 2,
      gravity: 5,
    });
    this.sim.fx.flash(v.clone().setY(c.pos.y + 1), '#ffd76a', 60, 0.5, 12);
    this.sim.shots.later.push({ t: 0.32, go: () => this.burst(c.pos, table) });
    this.onOpen?.(c, by);
  }
  nearestChest(p: THREE.Vector3, r: number) {
    let b: Chest | null = null,
      d = r;
    for (const c of this.chests) {
      if (c.opened) continue;
      const e = Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
      if (e < d && Math.abs(c.pos.y - p.y) < 2.4) {
        d = e;
        b = c;
      }
    }
    return b;
  }
  /** Can `a` use this right now? */
  wants(a: Actor, d: Drop) {
    if (d.kind === 'arms') return rank(d.rarity) > rank(a.rarity);
    if (d.kind === 'item') return a.inv[d.id] < ITEMS[d.id].max;
    if (d.kind === 'mat') return a.inv[d.id] < 500;
    return a.kind === 'player' || d.kind === 'coins';
  }
  give(a: Actor, d: Drop) {
    if (d.kind === 'arms') {
      a.rarity = d.rarity;
    } else if (d.kind === 'item') a.inv[d.id] = Math.min(ITEMS[d.id].max, a.inv[d.id] + d.n);
    else if (d.kind === 'mat') a.inv[d.id] = Math.min(500, a.inv[d.id] + d.n);
    else if (d.kind === 'coins') a.inv.coins += d.n;
    if (a === this.sim.player) this.sim.sfx(d.kind === 'coins' ? 'coins' : d.kind === 'arms' ? 'equip' : 'pickup', a.pos, 0.6);
    this.onPick?.(a, d);
  }
  update(dt: number, cam: THREE.Vector3) {
    let n = 0;
    const ph = this.sim.world.physics;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.dead) {
        p.mesh.removeFromParent();
        this.pickups.splice(i, 1);
        continue;
      }
      p.age += dt;
      if (!p.rest) {
        p.vel.y -= 16 * dt;
        p.pos.addScaledVector(p.vel, dt);
        const g = ph.floor(p.pos.x, p.pos.y, p.pos.z, 0.6, 4);
        p.ground = Math.max(g, 0.05);
        if (p.pos.y <= p.ground && p.vel.y < 0) {
          p.pos.y = p.ground;
          p.rest = true;
        }
      }
      const d = Math.hypot(p.pos.x - cam.x, p.pos.z - cam.z);
      p.mesh.visible = d < 75;
      if (d > 130) continue;
      p.mesh.position.set(p.pos.x, p.pos.y + (p.rest ? 0.28 + Math.sin(p.age * 2.4) * 0.09 : 0), p.pos.z);
      p.mesh.rotation.y = p.age * 1.4;
      if (p.beam && n < BEAMS) {
        const c = new THREE.Color(p.color);
        this.beamC.setXYZ(n, c.r, c.g, c.b);
        const h = p.drop.kind === 'arms' ? 3 + rank(p.drop.rarity) * 0.9 : 2.2;
        m4.compose(v.set(p.pos.x, p.ground, p.pos.z), q0, s3.set(1, h, 1));
        this.beams.setMatrixAt(n++, m4);
      }
      if (p.age < 0.4 && !p.rest) continue;
      for (const a of this.sim.actors) {
        if (!a.alive || (a.kind !== 'player' && a.kind !== 'bot')) continue;
        const e = Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z);
        if (e > 2.6 || Math.abs(a.pos.y - p.pos.y) > 2.2 || !this.wants(a, p.drop)) continue;
        if (e < 1.35) {
          this.give(a, p.drop);
          p.dead = true;
          if (a === this.sim.player)
            this.sim.fx.particles.emit({
              sprite: 'spark',
              n: 6,
              at: v.copy(p.pos).setY(p.pos.y + 0.6),
              spray: 1.6,
              up: 1,
              life: 0.5,
              size: 0.3,
              color: p.color,
              bright: 1.8,
            });
          break;
        }
        if (a.kind === 'player') {
          p.pos.x += ((a.pos.x - p.pos.x) / e) * dt * 5;
          p.pos.z += ((a.pos.z - p.pos.z) / e) * dt * 5;
        }
      }
    }
    for (const c of this.chests) {
      const d = Math.hypot(c.pos.x - cam.x, c.pos.z - cam.z);
      c.group.visible = d < 170;
      if (c.openT > 0 && c.openT < 1) {
        c.openT = Math.min(1, c.openT + dt * 2.2);
        const k = 1 - Math.pow(1 - c.openT, 3);
        c.lid.rotation.x = -1.9 * k;
      }
      if (!c.opened && d < 26) {
        c.hum -= dt;
        if (c.hum <= 0) {
          c.hum = 0.16;
          this.sim.fx.particles.emit({
            sprite: 'spark',
            at: v.copy(c.pos).setY(c.pos.y + 0.9),
            box: 0.6,
            up: 0.7,
            life: 0.9,
            size: 0.3,
            color: '#ffe08a',
            bright: 1.8,
          });
        }
        if (n < BEAMS) {
          this.beamC.setXYZ(n, 0.9, 0.55, 0.12);
          m4.compose(v.copy(c.pos), q0, s3.set(1.7, 2.6, 1.7));
          this.beams.setMatrixAt(n++, m4);
        }
      }
    }
    this.beams.count = n;
    if (n) {
      this.beams.instanceMatrix.needsUpdate = true;
      this.beamC.needsUpdate = true;
    }
  }
  clear() {
    for (const p of this.pickups) p.mesh.removeFromParent();
    this.pickups.length = 0;
    for (const c of this.chests) {
      c.group.removeFromParent();
      this.sim.world.physics.remove(c.shape);
    }
    this.chests.length = 0;
    this.beams.count = 0;
  }
}
/** Cut the kit's one-piece chest into a base and a lid that can swing open. */
let cutCache: { body: THREE.BufferGeometry; lid: { geo: THREE.BufferGeometry; back: number } } | null = null;
function splitLid(g: THREE.BufferGeometry, y: number) {
  if (cutCache) return cutCache;
  const I = g.index!,
    P = g.attributes.position as THREE.BufferAttribute,
    a: number[] = [],
    b: number[] = [];
  let back = 0;
  for (let i = 0; i < I.count; i += 3) {
    const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)],
      c = (P.getY(t[0]) + P.getY(t[1]) + P.getY(t[2])) / 3;
    (c > y ? b : a).push(...t);
    if (c > y) for (const k of t) back = Math.min(back, P.getZ(k));
  }
  const mk = (ix: number[]) => {
    const q = new THREE.BufferGeometry();
    for (const k of Object.keys(g.attributes)) q.setAttribute(k, g.attributes[k]);
    q.setIndex(ix);
    q.boundingSphere = g.boundingSphere;
    q.boundingBox = g.boundingBox;
    return q;
  };
  cutCache = { body: mk(a), lid: { geo: mk(b), back } };
  return cutCache;
}
