import * as THREE from 'three';
import type { Actor, ItemId } from '../actors/actor';
import { newHit } from '../world/physics';
import type { Sim } from './sim';

export interface ItemInfo {
  name: string;
  text: string;
  time: number;
  color: string;
  model: string;
  max: number;
  rarity: 'common' | 'uncommon' | 'rare' | 'epic';
}
export const ITEMS: Record<ItemId, ItemInfo> = {
  mini: {
    name: 'Small Shield Potion',
    text: '+25 shield, up to 50',
    time: 1.8,
    color: '#6fd3ff',
    model: 'potion_mini',
    max: 6,
    rarity: 'uncommon',
  },
  big: { name: 'Shield Potion', text: '+50 shield', time: 3.6, color: '#3f8cff', model: 'potion_big', max: 3, rarity: 'rare' },
  med: { name: 'Endgame Elixir', text: 'Restores 100 health', time: 4, color: '#7dffb0', model: 'potion_red', max: 3, rarity: 'uncommon' },
  bomb: { name: 'Blunder Bomb', text: 'A terrible move, for them', time: 0, color: '#ff5a4a', model: 'bomb', max: 6, rarity: 'rare' },
};
export const ITEM_IDS: ItemId[] = ['mini', 'big', 'med', 'bomb'];
interface Bomb {
  owner: Actor;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  t: number;
  mesh: THREE.Mesh;
  spark: number;
}
const hit = newHit(),
  d = new THREE.Vector3();

/** Potions and thrown bombs. */
export class Items {
  private bombs: Bomb[] = [];
  private geo = new THREE.SphereGeometry(0.2, 16, 12);
  private mat = new THREE.MeshStandardMaterial({
    color: '#24202c',
    roughness: 0.3,
    metalness: 0.4,
    emissive: '#ff3a2a',
    emissiveIntensity: 0.25,
  });
  constructor(private sim: Sim) {}
  why(a: Actor, id: ItemId): string | null {
    if (a.inv[id] <= 0) return `No ${ITEMS[id].name} left`;
    if (id === 'mini' && a.shield >= 50) return 'Small potions only go up to 50 shield';
    if (id === 'big' && a.shield >= a.maxShield) return 'Shield is already full';
    if (id === 'med' && a.hp >= a.maxHp) return 'Health is already full';
    return null;
  }
  use(a: Actor, id: ItemId): boolean {
    if (!a.alive || a.helpless || a.using || a.moveMode === 'glide' || a.moveMode === 'dive' || a.moveMode === 'swim') return false;
    const w = this.why(a, id);
    if (w) {
      if (a === this.sim.player) this.sim.on.emit('blocked', a, w);
      return false;
    }
    if (id === 'bomb') {
      a.inv.bomb--;
      this.throw(a);
      return true;
    }
    a.using = { id, t: 0, dur: ITEMS[id].time };
    a.reloadT = 0;
    a.emote = null;
    a.view?.gesture('drink', (1.33 / Math.min(1.33, ITEMS[id].time)) * 0.8);
    this.sim.sfx('drink', a.pos, 0.5);
    return true;
  }
  cancel(a: Actor) {
    if (a.using) {
      a.using = null;
      a.view?.anim.stopUpper(0.15);
    }
  }
  private throw(a: Actor) {
    a.view?.gesture('throw', 2.4);
    const from = a.eye(new THREE.Vector3()).addScaledVector(a.facing(new THREE.Vector3()), 0.5),
      to = a.intent.aim,
      dx = to.x - from.x,
      dz = to.z - from.z,
      dist = Math.min(34, Math.hypot(dx, dz)),
      t = 0.35 + dist / 26,
      dy = Math.max(-12, Math.min(12, to.y - from.y));
    const y = Math.atan2(dx, dz);
    const m = new THREE.Mesh(this.geo, this.mat);
    m.castShadow = true;
    m.position.copy(from);
    this.sim.root.add(m);
    this.bombs.push({
      owner: a,
      pos: from,
      vel: new THREE.Vector3((Math.sin(y) * dist) / t, dy / t + 9 * t, (Math.cos(y) * dist) / t),
      t: 2.3,
      mesh: m,
      spark: 0,
    });
    this.sim.sfx('throw', a.pos, 0.6);
  }
  update(dt: number) {
    const s = this.sim;
    for (const a of s.actors) {
      const u = a.using;
      if (!u) continue;
      if (!a.alive || a.helpless || a.motion || a.moveMode !== 'ground') {
        this.cancel(a);
        continue;
      }
      a.busy = Math.max(a.busy, dt * 2);
      u.t += dt;
      if (u.t < u.dur) continue;
      a.using = null;
      a.inv[u.id]--;
      if (u.id === 'mini') s.addShield(a, 25, 50);
      else if (u.id === 'big') s.addShield(a, 50);
      else s.heal(a, 100);
      s.sfx('powerup', a.pos, 0.6);
    }
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.t -= dt;
      b.vel.y -= 18 * dt;
      const l = b.vel.length() * dt;
      d.copy(b.vel).normalize();
      const h = s.world.physics.raycast(b.pos, d, l + 0.2, hit);
      if (h) {
        const n = h.normal;
        b.pos.copy(h.point).addScaledVector(n, 0.21);
        b.vel.addScaledVector(n, -1.55 * b.vel.dot(n)).multiplyScalar(0.62);
        if (b.vel.length() > 2) s.sfx('bounce', b.pos, 0.3);
        b.t = Math.min(b.t, 0.75);
      } else b.pos.addScaledVector(b.vel, dt);
      let boom = b.t <= 0;
      for (const e of s.actors)
        if (e.alive && b.owner.hostile(e) && e.centre(new THREE.Vector3()).distanceTo(b.pos) < e.body.r + 0.75) boom = true;
      b.mesh.position.copy(b.pos);
      b.mesh.rotation.x += dt * 9;
      b.spark -= dt;
      if (b.spark <= 0) {
        b.spark = 0.03;
        s.fx.particles.emit({
          sprite: 'spark',
          at: b.pos,
          box: 0.1,
          up: 1.2,
          life: 0.3,
          size: 0.35,
          color: '#ffe08a',
          color2: '#ff5a2a',
          bright: 2,
        });
      }
      if (boom) {
        b.mesh.removeFromParent();
        this.bombs.splice(i, 1);
        s.splash(b.owner, b.pos, 5.2, 72 * b.owner.dmgMul, {
          kind: 'ability',
          falloff: 0.55,
          knock: new THREE.Vector3(9, 6, 0),
          props: 2.2,
        });
        s.fx.explosion(b.pos, 4.4, '#ff6a2a', '#ffe08a');
        s.fx.marks.add('scorch', b.pos.x, b.pos.z, 3.4, '#000', 12, { fade: 3 });
        s.fx.particles.emit({
          sprite: 'blunder',
          at: b.pos.clone().setY(b.pos.y + 1.4),
          vel: new THREE.Vector3(0, 1.4, 0),
          life: 1.1,
          size: 2.4,
          color: '#ff3a3a',
          bright: 1.8,
          rot: 0,
          vary: 0,
        });
        s.sfx('explode', b.pos, 1);
      }
    }
  }
  clear() {
    for (const b of this.bombs) b.mesh.removeFromParent();
    this.bombs.length = 0;
    for (const a of this.sim.actors) a.using = null;
  }
}
