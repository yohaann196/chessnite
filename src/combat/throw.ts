import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { newHit, type Shape } from '../world/physics';
import type { Sim } from './sim';

export type ThrownKind = 'frag' | 'smoke' | 'flash' | 'cold' | 'charge' | 'sensor';
interface Spec {
  /** which model */ model: string;
  scale: number;
  /** seconds until it goes off, counted from the throw */ fuse: number;
  /** or from the moment it first touches something */ touch?: number;
  /** stays where it lands */ sticks?: boolean;
  /** how much speed a bounce leaves */ bounce: number;
  speed: number;
  size: number;
}
const SPEC: Record<ThrownKind, Spec> = {
  frag: { model: 'frag', scale: 1.15, fuse: 3, bounce: 0.42, speed: 24, size: 0.05 },
  smoke: { model: 'smoke', scale: 1.15, fuse: 2.6, touch: 0.5, bounce: 0.34, speed: 23, size: 0.05 },
  flash: { model: 'smoke', scale: 0.9, fuse: 1.7, bounce: 0.4, speed: 24, size: 0.05 },
  cold: { model: 'smoke', scale: 1.4, fuse: 2.6, touch: 0.25, bounce: 0.2, speed: 22, size: 0.06 },
  charge: { model: 'satchel', scale: 1, fuse: 6, touch: 1.1, sticks: true, bounce: 0, speed: 19, size: 0.07 },
  sensor: { model: 'arrow', scale: 1, fuse: 9, touch: 6, sticks: true, bounce: 0, speed: 62, size: 0.03 },
};
export interface Thrown {
  kind: ThrownKind;
  owner: Actor;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  t: number;
  landed: boolean;
  still: boolean;
  spin: THREE.Vector3;
  mesh: THREE.Mesh | null;
  /** what it sticks to: gone with it */ on: Shape | null;
  who: Actor | null;
  off: THREE.Vector3;
  tick: number;
}
const G = 15,
  hit = newHit(),
  d = new THREE.Vector3(),
  v = new THREE.Vector3(),
  w = new THREE.Vector3(),
  q = new THREE.Quaternion(),
  Z = new THREE.Vector3(0, 0, 1);

/** Grenades, canisters and charges, from the hand to the bang. */
export class Throwing {
  readonly list: Thrown[] = [];
  constructor(private sim: Sim) {}
  clear() {
    for (const o of this.list) this.sim.fx.flying.give(o.mesh);
    this.list.length = 0;
  }
  /** Speed and direction that bring it to where one points, or as far that way as an arm can throw. */
  static aim(from: THREE.Vector3, to: THREE.Vector3, speed: number, out: THREE.Vector3) {
    d.subVectors(to, from);
    const x = Math.hypot(d.x, d.z),
      y = d.y,
      s2 = speed * speed,
      root = s2 * s2 - G * (G * x * x + 2 * y * s2),
      // the flat one of the two arcs that get there
      a = root >= 0 ? Math.atan2(s2 - Math.sqrt(root), G * x) : Math.PI / 4;
    return out.set((d.x / (x || 1)) * Math.cos(a), Math.sin(a), (d.z / (x || 1)) * Math.cos(a)).multiplyScalar(speed);
  }
  throw(a: Actor, kind: ThrownKind): Thrown {
    const s = SPEC[kind],
      sim = this.sim,
      from = a.eye(new THREE.Vector3()).addScaledVector(a.facing(v), 0.35);
    from.y -= 0.05;
    if (!sim.world.physics.clear(a.eye(w), from, null, true)) a.eye(from);
    const vel = Throwing.aim(from, a.intent.aim, s.speed, new THREE.Vector3());
    vel.x += a.vel.x * 0.4;
    vel.z += a.vel.z * 0.4;
    const o: Thrown = {
      kind,
      owner: a,
      pos: from,
      vel,
      t: s.fuse,
      landed: false,
      still: false,
      spin: new THREE.Vector3(6 + Math.random() * 6, Math.random() * 4, Math.random() * 4),
      mesh: null,
      on: null,
      who: null,
      off: new THREE.Vector3(),
      tick: 0,
    };
    this.list.push(o);
    a.emote = null;
    a.reloadT = a.drawT = 0;
    a.lastFire = Math.max(a.lastFire, 0.3);
    if (kind === 'sensor') {
      a.view?.shoot(0.4);
      sim.sfx('dart', a.pos, 0.6);
    } else {
      a.view?.left('throw_l', 1.9);
      sim.sfx('pin', a.pos, 0.5);
    }
    return o;
  }
  update(dt: number) {
    const sim = this.sim,
      ph = sim.world.physics;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const o = this.list[i],
        s = SPEC[o.kind];
      o.mesh ??= sim.fx.flying.take(s.model, s.scale);
      o.t -= dt;
      if (o.who) {
        // stuck to somebody
        if (o.who.alive) o.pos.copy(o.who.pos).add(o.off);
      } else if (o.on && o.on.off) {
        o.on = null;
        o.still = false;
        o.vel.set(0, 0, 0);
      }
      if (!o.still) {
        o.vel.y -= G * dt * (o.kind === 'sensor' ? 0.4 : 1);
        const l = o.vel.length() * dt;
        d.copy(o.vel).normalize();
        if (s.sticks && !o.landed)
          for (const t of sim.actors)
            if (t.alive && t !== o.owner && o.owner.hostile(t) && t.kind !== 'npc' && t.centre(v).distanceTo(o.pos) < t.body.r + 0.45) {
              o.who = t;
              o.off.copy(o.pos).sub(t.pos).multiplyScalar(0.8);
              this.land(o, s);
            }
        const h = o.still ? null : ph.raycast(o.pos, d, l + s.size, hit, null, false, true);
        if (h) {
          const n = w.copy(h.normal),
            fast = o.vel.length();
          o.pos.copy(h.point).addScaledVector(n, s.size);
          if (s.sticks) {
            o.on = h.shape;
            this.land(o, s);
            if (o.mesh) {
              if (o.kind === 'sensor') q.setFromUnitVectors(Z, d);
              else q.setFromUnitVectors(v.set(0, 1, 0), n);
              o.mesh.quaternion.copy(q);
            }
          } else {
            const into = o.vel.dot(n);
            o.vel.addScaledVector(n, -(1 + s.bounce) * into);
            // along the surface it loses some speed as well
            v.copy(n).multiplyScalar(o.vel.dot(n));
            o.vel.sub(v).multiplyScalar(0.72).add(v);
            if (fast > 2.5 && sim.near(o.pos, 35)) {
              const mat = h.kind === 'ground' ? sim.world.valley.surface(o.pos.x, o.pos.z) : 'stone';
              sim.sfx(['rock', 'cobble', 'stone', 'path'].includes(mat) ? 'clank' : 'thud', o.pos, Math.min(0.6, fast * 0.05));
            }
            if (!o.landed) {
              o.landed = true;
              if (s.touch !== undefined) o.t = Math.min(o.t, s.touch);
              if (o.kind === 'frag') sim.danger(o.pos, 6, o.t, o.owner);
            }
            if (n.y > 0.6 && fast < 1.6) {
              o.still = true;
              o.vel.set(0, 0, 0);
            }
            o.spin.multiplyScalar(0.6);
          }
        } else o.pos.addScaledVector(o.vel, dt);
        if (o.mesh && !o.still) {
          if (o.kind === 'sensor') o.mesh.quaternion.setFromUnitVectors(Z, d);
          else {
            o.mesh.rotation.x += o.spin.x * dt;
            o.mesh.rotation.y += o.spin.y * dt;
            o.mesh.rotation.z += o.spin.z * dt;
          }
        }
        if (o.pos.y < -30) o.t = Math.min(o.t, 0);
      }
      if (o.kind === 'sensor' && o.landed) this.sense(o, dt);
      if (o.mesh) o.mesh.position.copy(o.pos);
      if (o.t > 0) continue;
      sim.fx.flying.give(o.mesh);
      this.list.splice(i, 1);
      this.bang(o);
    }
  }
  private land(o: Thrown, s: Spec) {
    o.landed = o.still = true;
    o.t = s.touch!;
    this.sim.sfx(o.kind === 'sensor' ? 'sensor' : 'stick', o.pos, 0.6);
    if (o.kind === 'charge') this.sim.danger(o.pos, 5, o.t, o.owner);
  }
  /** Shows whoever is near, once a second. */
  private sense(o: Thrown, dt: number) {
    o.tick -= dt;
    if (o.tick > 0) return;
    o.tick = 1;
    const sim = this.sim;
    let n = 0;
    for (const t of sim.enemies(o.owner, o.pos, 20)) {
      sim.status(t, 'mark', 1.3, 0, o.owner);
      n++;
    }
    if (o.owner === sim.player) {
      sim.fx.marks.add('ring', o.pos.x, o.pos.z, 1, '#cfd8cc', 0.9, { grow: 21, alpha: 0.4, fade: 0.7 });
      sim.sfx(n ? 'ping' : 'ping_low', o.pos, 0.45);
    }
  }
  private bang(o: Thrown) {
    const sim = this.sim,
      a = o.owner,
      at = o.pos.clone();
    if (o.pos.y < -25) return;
    if (o.kind === 'frag') sim.explode(a, at, 5, 105 * a.dmgMul, { ability: 'f' });
    else if (o.kind === 'charge') sim.explode(a, at, 4.2, 95 * a.dmgMul, { ability: 'q', props: 5 });
    else if (o.kind === 'smoke') {
      sim.zones.add({ kind: 'smoke', x: at.x, y: at.y, z: at.z, r: 5.4, life: 8.5, src: a });
      sim.sfx('hiss', at, 0.9);
    } else if (o.kind === 'cold') {
      sim.zones.add({ kind: 'cold', x: at.x, y: at.y, z: at.z, r: 4.8, life: 7, src: a, dps: 5 * a.dmgMul });
      sim.fx.particles.emit({
        sprite: 'puff',
        n: 8,
        at,
        box: 0.4,
        spray: 4.2,
        up: 0.8,
        life: 1.6,
        size: 1.3,
        grow: 2,
        color: '#e6edf1',
        alpha: 0.6,
        drag: 3.4,
        fadeOut: 0.9,
        soft: 0.4,
      });
      sim.sfx('frost', at, 0.9);
    } else if (o.kind === 'flash') this.flash(a, at);
  }
  private flash(a: Actor, at: THREE.Vector3) {
    const sim = this.sim;
    sim.fx.flash(v.copy(at).setY(at.y + 0.5), '#eef4ff', 900, 0.22, 40);
    sim.fx.particles.emit({ sprite: 'glow', at, life: 0.16, size: 7, glow: 6, color: '#eef4ff', vary: 0, soft: 0.6 });
    sim.fx.particles.emit({
      sprite: 'puff',
      n: 3,
      at,
      box: 0.2,
      spray: 1.4,
      life: 1.6,
      size: 0.6,
      grow: 2.8,
      color: '#d4d6d4',
      alpha: 0.45,
      drag: 3,
      fadeOut: 0.9,
    });
    sim.sfx('flashbang', at, 1);
    sim.noise(at, 70, a);
    for (const t of sim.actors) {
      if (!t.alive || t.kind === 'npc' || (!a.hostile(t) && t !== a)) continue;
      const e = t.eye(new THREE.Vector3()),
        far = e.distanceTo(at);
      if (far > 18 || !sim.world.physics.clear(e, v.copy(at).setY(at.y + 0.15))) continue;
      const facing = far < 2.5 ? 1 : t.facing(w).dot(d.subVectors(at, e).setY(0).normalize()),
        k = (facing > 0.2 ? 1 : facing > -0.4 ? 0.45 : 0.15) * (1 - 0.5 * (far / 18)) * (t === a ? 0.7 : 1);
      sim.status(t, 'blind', 3.2 * k, 0, a);
      if (far < 4 && t !== a) sim.damage(t, 15, { src: a, kind: 'ability', ability: 'f' });
    }
  }
}
