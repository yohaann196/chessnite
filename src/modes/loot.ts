import * as THREE from 'three';
import { newGun, type Actor, type Gun, type ItemId, type MatId } from '../actors/actor';
import { ITEMS } from '../combat/items';
import type { Sim } from '../combat/sim';
import { chestSpots, type Spot } from '../data/layout';
import { GRADES, type Grade } from '../data/types';
import { FOUND, weapon } from '../data/weapons';
import type { Shape } from '../world/physics';
import { placeMatrix } from '../world/place';

export type Drop =
  | { kind: 'gun'; id: string; grade: Grade; mag?: number }
  /** an armourer's kit: one grade up for the weapon in hand */
  | { kind: 'kit' }
  | { kind: 'item'; id: ItemId; n: number }
  | { kind: 'mat'; id: MatId; n: number }
  | { kind: 'cash'; n: number }
  /** something a mission is about */
  | { kind: 'thing'; id: string; name: string; model: string };
export interface Pickup {
  drop: Drop;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rest: boolean;
  age: number;
  mesh: THREE.Object3D | null;
  yaw: number;
  dead: boolean;
  ground: number;
}
export interface Chest {
  id: number;
  kind: 'case' | 'supply';
  pos: THREE.Vector3;
  ry: number;
  opened: boolean;
  openT: number;
  tier: number;
  group: THREE.Group;
  lid: THREE.Object3D | null;
  /** hanging under a parachute */ chute: THREE.Object3D | null;
  fall: number;
  shapes: Shape[];
  smoke: number;
}
export const MAT_NAME: Record<MatId, string> = { wood: 'Timber', stone: 'Concrete', metal: 'Steel' };
const MAT_MODEL: Record<MatId, string> = { wood: 'timber', stone: 'cement', metal: 'iron' },
  ITEM_MODEL: Record<ItemId, string> = { mini: 'plates', big: 'vest', med: 'aidkit', bomb: 'frag' },
  GEAR = new Set(['frag', 'satchel', 'claymore', 'smoke']),
  LYING = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)),
  UP = new THREE.Vector3(0, 1, 0),
  v = new THREE.Vector3(),
  q = new THREE.Quaternion(),
  q2 = new THREE.Quaternion(),
  CUT = 0.232,
  R = Math.random;
export const dropName = (d: Drop) =>
  d.kind === 'gun'
    ? weapon(d.id).name
    : d.kind === 'kit'
      ? 'Armourer’s kit'
      : d.kind === 'item'
        ? ITEMS[d.id].name + (d.n > 1 ? ` ×${d.n}` : '')
        : d.kind === 'mat'
          ? `${MAT_NAME[d.id]} ×${d.n}`
          : d.kind === 'cash'
            ? `Cash ${d.n}`
            : d.name;

/** A weapon by weight. */
export function anyGun(rnd = R): string {
  let k = rnd() * FOUND.reduce((s, f) => s + f[1], 0);
  for (const [id, w] of FOUND) if ((k -= w) <= 0) return id;
  return 'm4';
}
/** `luck` 0–1 shifts everything upwards. */
export function anyGrade(luck = 0, rnd = R): Grade {
  const r = rnd() * (1 - luck * 0.55);
  return (r < 0.04 ? 4 : r < 0.14 ? 3 : r < 0.36 ? 2 : r < 0.7 ? 1 : 0) as Grade;
}

/** Weapon cases, supply drops, and everything that lies about waiting to be picked up. */
export class Loot {
  readonly pickups: Pickup[] = [];
  readonly chests: Chest[] = [];
  private group = new THREE.Group();
  private halves = new Map<string, { body: THREE.BufferGeometry; lid: THREE.BufferGeometry; back: number }>();
  onPick: ((a: Actor, d: Drop) => void) | null = null;
  onOpen: ((c: Chest, by: Actor) => void) | null = null;
  constructor(private sim: Sim) {
    sim.root.add(this.group);
  }
  /** Not everything has been downloaded the first time it is dropped: then this gives nothing, and one asks again. */
  private model(d: Drop): THREE.Object3D | null {
    const id =
        d.kind === 'gun'
          ? d.id
          : d.kind === 'kit'
            ? 'toolchest'
            : d.kind === 'item'
              ? ITEM_MODEL[d.id]
              : d.kind === 'mat'
                ? MAT_MODEL[d.id]
                : d.kind === 'cash'
                  ? 'cash'
                  : d.model,
      g = new THREE.Group();
    if (d.kind === 'gun' || GEAR.has(id)) {
      const m = this.sim.fx.flying.take(id);
      if (!m) return null;
      const b = this.sim.fx.flying.gear.get(id).box;
      m.quaternion.copy(LYING);
      m.position.set((b.min.y + b.max.y) / 2, -b.min.x + 0.01, -(b.min.z + b.max.z) / 2);
      g.add(m);
      return g;
    }
    const e = this.sim.world.scenery.geometry(id);
    if (!e) return null;
    const m = new THREE.Mesh(e.meshes[0], this.sim.world.solidMat);
    m.castShadow = true;
    if (d.kind === 'kit') m.scale.setScalar(0.62);
    g.add(m);
    return g;
  }
  drop(d: Drop, at: THREE.Vector3, toss = 1, yaw?: number) {
    const a = yaw ?? R() * 6.283,
      p: Pickup = {
        drop: d,
        pos: at.clone(),
        vel: new THREE.Vector3(Math.sin(a) * (1.2 + R() * 1.2) * toss, toss ? 2.6 + R() * 1.2 : 0, Math.cos(a) * (1.2 + R() * 1.2) * toss),
        rest: toss === 0,
        age: 0,
        mesh: null,
        yaw: yaw !== undefined && toss === 0 ? yaw : R() * 6.283,
        dead: false,
        ground: at.y,
      };
    this.pickups.push(p);
    if (toss === 0) p.pos.y = p.ground = Math.max(at.y - 0.02, this.sim.world.physics.floor(at.x, at.y + 0.5, at.z, 0.6, 3));
    return p;
  }
  /** Everything at once, spread around, or towards one side. */
  burst(at: THREE.Vector3, list: Drop[], yaw?: number) {
    list.forEach((d, i) =>
      this.drop(d, v.copy(at).setY(at.y + 0.6), 1, yaw === undefined ? undefined : yaw + (i - (list.length - 1) / 2) * 0.55),
    );
  }

  // ------------------------------------------------------------------ cases and supply drops
  private split(kind: Chest['kind']) {
    let h = this.halves.get(kind);
    if (!h) {
      const g = kind === 'case' ? this.sim.fx.flying.gear.get('case').lods[0] : this.sim.world.scenery.geometry('supply').meshes[0];
      this.halves.set(kind, (h = halve(g, kind === 'case' ? CUT : 0.92)));
    }
    return h;
  }
  private box(kind: Chest['kind'], at: THREE.Vector3, ry: number, tier: number, id: number): Chest {
    const h = this.split(kind),
      cut = kind === 'case' ? CUT : 0.92,
      mat = kind === 'case' ? this.sim.fx.flying.material('case') : this.sim.world.solidMat,
      group = new THREE.Group(),
      b = new THREE.Mesh(h.body, mat),
      l = new THREE.Mesh(h.lid, mat),
      hinge = new THREE.Group();
    b.castShadow = l.castShadow = b.receiveShadow = true;
    hinge.position.set(0, cut, h.back);
    l.position.set(0, -cut, -h.back);
    hinge.add(l);
    group.add(b, hinge);
    group.position.copy(at);
    group.rotation.y = (ry * Math.PI) / 180;
    this.group.add(group);
    const c: Chest = {
      id,
      kind,
      pos: at.clone(),
      ry,
      opened: false,
      openT: 0,
      tier,
      group,
      lid: hinge,
      chute: null,
      fall: 0,
      shapes: [],
      smoke: 0,
    };
    this.chests.push(c);
    return c;
  }
  private solid(c: Chest) {
    const [w, h, d] = c.kind === 'case' ? [1.16, 0.37, 0.5] : [1.6, 1.08, 1.2];
    q.setFromAxisAngle(UP, (c.ry * Math.PI) / 180);
    c.shapes.push(
      this.sim.world.physics.addBox(v.copy(c.pos).setY(c.pos.y + h / 2), new THREE.Vector3(w / 2, h / 2, d / 2), q, 'metal', null),
    );
  }
  /** A case in every place that `pick` gives a tier to. */
  addCases(pick: (s: Spot, i: number) => number | false) {
    const w = this.sim.world;
    chestSpots(w.assets.spots).forEach((s, i) => {
      const tier = pick(s, i);
      if (tier === false) return;
      const m = placeMatrix({ p: 'case', x: s.x, z: s.z, ry: s.ry, y: s.y, abs: s.abs }, (x, z) => w.island.field.at(x, z)),
        y = w.physics.floor(s.x, m.elements[13] + 0.4, s.z, 0.8, 2.2);
      this.solid(this.box('case', new THREE.Vector3(s.x, y, s.z), s.ry, tier, i));
    });
  }
  /** A crate under a parachute; orange smoke shows where it came down. */
  supply(x: number, z: number, high: number, tier: number) {
    const g = this.sim.world.physics.floor(x, 400, z, 0, 800),
      c = this.box('supply', new THREE.Vector3(x, g, z), R() * 360, tier, -1),
      ch = new THREE.Mesh(this.sim.world.scenery.geometry('cargochute').meshes[0], this.sim.world.solidMat);
    ch.position.y = 1.05;
    ch.castShadow = true;
    c.chute = ch;
    c.group.add(ch);
    c.fall = high;
    c.group.position.y = g + high;
    return c;
  }
  open(c: Chest, by: Actor, table: Drop[]) {
    if (c.opened || c.fall > 0) return;
    c.opened = true;
    c.openT = 0.001;
    by.view?.act('openchest', 1.6);
    this.sim.sfx('case', c.pos, 0.8);
    this.sim.shots.later(0.4, () => {
      const y = (c.ry * Math.PI) / 180,
        gun = c.kind === 'case' ? table.find((d) => d.kind === 'gun') : undefined;
      // the weapon stays in its foam, the rest is lifted out
      if (gun) {
        const p = this.drop(gun, v.copy(c.pos).setY(c.pos.y + CUT + 0.012), 0, y + Math.PI / 2);
        p.pos.y = p.ground = c.pos.y + CUT + 0.012;
      }
      this.burst(
        v.set(c.pos.x + Math.sin(y) * 0.35, c.pos.y + (c.kind === 'case' ? 0 : 0.5), c.pos.z + Math.cos(y) * 0.35),
        table.filter((d) => d !== gun),
        y,
      );
    });
    this.onOpen?.(c, by);
  }
  nearestChest(p: THREE.Vector3, r: number) {
    let b: Chest | null = null,
      d = r;
    for (const c of this.chests) {
      if (c.opened || c.fall > 0) continue;
      const e = Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
      if (e < d && Math.abs(c.pos.y - p.y) < 2.4) {
        d = e;
        b = c;
      }
    }
    return b;
  }

  // ------------------------------------------------------------------ taking things
  /** Better than what they carry now? */
  private better(a: Actor, d: { id: string; grade: Grade }) {
    const s = a.slots[1];
    if (!s) return true;
    const worth = (id: string, g: number) => (FOUND.findIndex((f) => f[0] === id) < 2 ? 0 : 2) + g;
    return worth(d.id, d.grade) > worth(s.w.id, s.grade);
  }
  /** Does it make sense to walk over there for this? */
  wants(a: Actor, d: Drop) {
    if (d.kind === 'gun') return this.better(a, d);
    if (d.kind === 'kit') return a.slots.some((g) => g.grade < 4);
    if (d.kind === 'item') return a.inv[d.id] < ITEMS[d.id].max;
    if (d.kind === 'mat') return a.inv[d.id] < 500;
    return a.kind === 'player';
  }
  /** Is it taken by walking over it? A player decides about weapons themselves. */
  private auto(a: Actor, d: Drop) {
    if (a.kind === 'player' && (d.kind === 'kit' || d.kind === 'thing' || (d.kind === 'gun' && a.slots[1]))) return false;
    return this.wants(a, d);
  }
  /** Take a weapon; the one it replaces stays behind. */
  equip(a: Actor, d: Extract<Drop, { kind: 'gun' }>) {
    const old: Gun | undefined = a.slots[1],
      g = newGun(d.id, d.grade);
    if (d.mag !== undefined) g.mag = d.mag;
    a.slots[1] = g;
    if (old) {
      this.drop({ kind: 'gun', id: old.w.id, grade: old.grade, mag: old.mag }, a.centre(v), 0.6, a.yaw + Math.PI * 0.5);
      if (a.slot === 1) a.reloadT = a.drawT = 0;
    }
    a.swap(1);
  }
  give(a: Actor, d: Drop) {
    if (d.kind === 'gun') this.equip(a, d);
    else if (d.kind === 'kit') {
      const g = a.gun.grade < 4 ? a.gun : a.slots.find((s) => s.grade < 4);
      if (g) g.grade = (g.grade + 1) as Grade;
    } else if (d.kind === 'item') a.inv[d.id] = Math.min(ITEMS[d.id].max, a.inv[d.id] + d.n);
    else if (d.kind === 'mat') a.inv[d.id] = Math.min(500, a.inv[d.id] + d.n);
    else if (d.kind === 'cash') a.inv.coins += d.n;
    if (a === this.sim.player)
      this.sim.sfx(
        d.kind === 'gun' ? 'take_gun' : d.kind === 'cash' ? 'coins' : d.kind === 'thing' ? 'paper' : d.kind === 'kit' ? 'ui_equip' : 'take',
        a.pos,
        0.6,
      );
    this.onPick?.(a, d);
  }
  take(a: Actor, p: Pickup) {
    if (p.dead) return;
    p.dead = true;
    this.give(a, p.drop);
  }
  /** What lies near somebody and is worth a line on the screen. */
  near(at: THREE.Vector3, r: number) {
    return this.pickups.filter(
      (p) => !p.dead && p.rest && Math.abs(p.pos.y - at.y) < 2.6 && Math.hypot(p.pos.x - at.x, p.pos.z - at.z) < r,
    );
  }

  update(dt: number, cam: THREE.Vector3) {
    const ph = this.sim.world.physics;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.dead) {
        this.forget(p);
        this.pickups.splice(i, 1);
        continue;
      }
      p.age += dt;
      if (!p.rest) {
        p.vel.y -= 13 * dt;
        p.pos.addScaledVector(p.vel, dt);
        p.ground = Math.max(ph.floor(p.pos.x, p.pos.y, p.pos.z, 0.6, 4), 0.05);
        if (p.pos.y <= p.ground && p.vel.y < 0) {
          p.pos.y = p.ground;
          p.rest = true;
          if (p.drop.kind === 'gun') this.sim.sfx('clank', p.pos, 0.35);
          else if (p.drop.kind !== 'cash') this.sim.sfx('thud', p.pos, 0.25);
        }
      }
      const d = Math.hypot(p.pos.x - cam.x, p.pos.z - cam.z);
      if (!p.mesh && d < 70) {
        p.mesh = this.model(p.drop);
        if (p.mesh) this.group.add(p.mesh);
      }
      if (p.mesh) {
        p.mesh.visible = d < 75;
        if (p.mesh.visible) {
          p.mesh.position.copy(p.pos);
          q.setFromAxisAngle(UP, p.yaw);
          if (p.rest && Math.abs(p.ground - this.sim.world.island.field.at(p.pos.x, p.pos.z)) < 0.04) {
            this.sim.world.island.field.normal(p.pos.x, p.pos.z, v);
            q.premultiply(q2.setFromUnitVectors(UP, v));
          }
          p.mesh.quaternion.copy(q);
        }
      }
      if (d > 130 || (p.age < 0.5 && !p.rest)) continue;
      for (const a of this.sim.actors) {
        if (!a.alive || (a.kind !== 'player' && a.kind !== 'bot') || a.moveMode !== 'ground') continue;
        const e = Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z);
        if (e > 1.15 || Math.abs(a.pos.y - p.pos.y) > 1.7 || !this.auto(a, p.drop)) continue;
        this.take(a, p);
        break;
      }
    }
    for (const c of this.chests) {
      const d = Math.hypot(c.pos.x - cam.x, c.pos.z - cam.z);
      c.group.visible = c.kind === 'supply' || d < 95;
      if (c.fall > 0) {
        c.fall = Math.max(0, c.fall - dt * 7.5);
        c.group.position.y = c.pos.y + c.fall;
        c.group.rotation.x = Math.sin(performance.now() / 900) * 0.05;
        c.group.rotation.z = Math.cos(performance.now() / 1100) * 0.05;
        if (c.fall === 0) {
          c.group.rotation.x = c.group.rotation.z = 0;
          this.solid(c);
          this.sim.fx.dust(c.pos, this.sim.world.island.surface(c.pos.x, c.pos.z), 14, 1.4);
          this.sim.sfx('thud', c.pos, 1, 0.7);
          c.smoke = 45;
        }
      } else if (c.chute) {
        // the canopy goes on a little, then lies down
        const k = c.chute;
        k.position.z -= dt * 2.4;
        k.position.y = Math.max(0, k.position.y - dt * 0.8);
        k.scale.y = Math.max(0.05, k.scale.y - dt * 0.9);
        if (k.scale.y <= 0.05) {
          k.removeFromParent();
          c.chute = null;
        }
      }
      if (c.smoke > 0 && d < 420) {
        c.smoke -= dt;
        if (R() < dt * 10) this.sim.fx.signal(v.set(c.pos.x + 0.6, c.pos.y + 1.1, c.pos.z + 0.2), '#b5532f');
      }
      if (c.openT > 0 && c.openT < 1) {
        c.openT = Math.min(1, c.openT + dt * 1.7);
        const k = c.openT * c.openT * (3 - 2 * c.openT);
        if (c.lid) c.lid.rotation.x = -1.95 * k;
      }
    }
  }
  private forget(p: Pickup) {
    if (!p.mesh) return;
    p.mesh.removeFromParent();
    const m = p.mesh.children[0] as THREE.Mesh | undefined;
    if (m && (p.drop.kind === 'gun' || GEAR.has(m.name))) {
      m.position.set(0, 0, 0);
      m.quaternion.identity();
      this.sim.fx.flying.give(m);
    }
    p.mesh = null;
  }
  clear() {
    for (const p of this.pickups) this.forget(p);
    this.pickups.length = 0;
    for (const c of this.chests) {
      c.group.removeFromParent();
      for (const s of c.shapes) this.sim.world.physics.remove(s);
    }
    this.chests.length = 0;
  }
}
/** Cut a closed box into its lower part and a lid that can swing open. */
function halve(g: THREE.BufferGeometry, y: number) {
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
    const n = new THREE.BufferGeometry();
    for (const k of Object.keys(g.attributes)) n.setAttribute(k, g.attributes[k]);
    n.setIndex(ix);
    n.boundingSphere = g.boundingSphere;
    n.boundingBox = g.boundingBox;
    return n;
  };
  return { body: mk(a), lid: mk(b), back };
}

/** What a weapon case holds. `tier` 1 at the edge of the valley, 5 at the airfield. */
export function caseTable(tier: number, luck = 0, cash = true): Drop[] {
  const out: Drop[] = [],
    l = Math.min(0.9, luck + (tier - 1) * 0.15);
  if (R() < 0.2 + tier * 0.03) out.push({ kind: 'kit' });
  else if (R() < 0.8) out.push({ kind: 'gun', id: anyGun(), grade: anyGrade(l) });
  const n = 1 + (R() < 0.55 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const k = R();
    out.push({
      kind: 'item',
      ...(k < 0.4 ? { id: 'mini', n: 2 } : k < 0.58 ? { id: 'big', n: 1 } : k < 0.8 ? { id: 'med', n: 1 } : { id: 'bomb', n: 2 }),
    } as Drop);
  }
  const m = R();
  out.push({ kind: 'mat', id: m < 0.45 ? 'wood' : m < 0.75 ? 'stone' : 'metal', n: 30 });
  if (cash) out.push({ kind: 'cash', n: Math.round(18 + tier * 14 + R() * 20) });
  return out;
}
/** What came down under a parachute. */
export function supplyTable(tier: number): Drop[] {
  return [
    {
      kind: 'gun',
      id: ['sniper', 'lmg', 'launcher', 'flamer', 'akm', 'm4'][Math.floor(R() * 6)],
      grade: (3 + (R() < 0.4 ? 1 : 0)) as Grade,
    },
    { kind: 'kit' },
    { kind: 'item', id: 'big', n: 2 },
    { kind: 'item', id: 'med', n: 1 },
    { kind: 'item', id: 'bomb', n: 2 },
    { kind: 'mat', id: 'metal', n: 40 + tier * 10 },
  ];
}
export const gradeName = (g: Grade) => GRADES[g].name;
