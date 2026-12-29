import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { Mark } from '../fx/marks';
import type { Sim } from './sim';

export type ZoneKind = 'fire' | 'cold' | 'gas' | 'smoke';
export interface Zone {
  kind: ZoneKind;
  x: number;
  y: number;
  z: number;
  r: number;
  /** second end of a line */ x2: number;
  z2: number;
  line: boolean;
  life: number;
  age: number;
  src: Actor;
  dps: number;
  tick: number;
  puffT: number;
  marks: Mark[];
}
export interface ZoneSpec {
  kind: ZoneKind;
  x: number;
  y?: number;
  z: number;
  r: number;
  life: number;
  src: Actor;
  dps?: number;
  x2?: number;
  z2?: number;
}
const p = new THREE.Vector3(),
  q = new THREE.Vector3(),
  d = new THREE.Vector3();
/** how high it stands */
const HIGH: Record<ZoneKind, number> = { fire: 1.4, cold: 1.3, gas: 2.6, smoke: 4 };

/** Areas that stay behind: burning and frozen ground, gas, and smoke that nobody sees through. */
export class Zones {
  readonly list: Zone[] = [];
  constructor(private sim: Sim) {}
  clear() {
    this.list.length = 0;
  }
  add(o: ZoneSpec): Zone {
    const s = this.sim,
      ground = s.world.valley.field.at(o.x, o.z),
      y = s.world.physics.floor(o.x, (o.y ?? ground) + 0.3, o.z, 0.6, 20),
      flat = y > ground + 0.12,
      z: Zone = {
        kind: o.kind,
        x: o.x,
        y,
        z: o.z,
        r: o.r,
        x2: o.x2 ?? o.x,
        z2: o.z2 ?? o.z,
        line: o.x2 !== undefined,
        life: o.life,
        age: 0,
        src: o.src,
        dps: o.dps ?? 0,
        tick: 0,
        puffT: 0,
        marks: [],
      },
      M = s.fx.marks,
      my = flat ? { y } : {};
    if (o.kind === 'cold') z.marks.push(M.add('frost', o.x, o.z, o.r * 1.1, '#fff', o.life, { ...my, rot: Math.random() * 6, fade: 1.6 }));
    if (o.kind === 'fire') {
      const n = z.line ? Math.max(1, Math.round(Math.hypot(z.x2 - z.x, z.z2 - z.z) / (o.r * 1.6))) : 0;
      for (let i = 0; i <= n; i++) {
        const k = n ? i / n : 0;
        z.marks.push(
          M.add('fire', z.x + (z.x2 - z.x) * k, z.z + (z.z2 - z.z) * k, o.r * 1.3, '#fff', o.life * (0.9 + Math.random() * 0.1) + 1.5, {
            ...(z.line ? {} : my),
            rot: Math.random() * 6,
            fade: 1.5,
          }),
        );
      }
    }
    this.list.push(z);
    return z;
  }
  /** Metres from the middle of it, on the ground. */
  private off(z: Zone, x: number, w: number) {
    let dx = x - z.x,
      dz = w - z.z;
    if (z.line) {
      const lx = z.x2 - z.x,
        lz = z.z2 - z.z,
        l = lx * lx + lz * lz,
        t = l > 0 ? Math.max(0, Math.min(1, (dx * lx + dz * lz) / l)) : 0;
      dx -= lx * t;
      dz -= lz * t;
    }
    return Math.hypot(dx, dz);
  }
  private inside(z: Zone, a: Actor) {
    if (this.off(z, a.pos.x, a.pos.z) > z.r + a.body.r * 0.6) return false;
    const y = z.line ? this.sim.world.valley.field.at(a.pos.x, a.pos.z) : z.y;
    return a.pos.y - y < HIGH[z.kind] && y - a.pos.y < 3;
  }
  /** Does smoke stand between these two points? */
  veiled(a: THREE.Vector3, b: THREE.Vector3) {
    for (const z of this.list) {
      if (z.kind !== 'smoke' || z.age < 0.7) continue;
      d.subVectors(b, a);
      const l = d.length() || 1,
        r = z.r * 0.85;
      d.divideScalar(l);
      const k = Math.max(0, Math.min(l, (z.x - a.x) * d.x + (z.y + 1.4 - a.y) * d.y + (z.z - a.z) * d.z));
      if ((a.x + d.x * k - z.x) ** 2 + (a.y + d.y * k - z.y - 1.4) ** 2 + (a.z + d.z * k - z.z) ** 2 < r * r) return true;
    }
    return false;
  }
  update(dt: number) {
    const s = this.sim,
      P = s.fx.particles;
    for (const z of this.list) {
      z.age += dt;
      z.tick -= dt;
      z.puffT -= dt;
      if (z.tick <= 0 && z.kind !== 'smoke') {
        z.tick = 0.4;
        for (const a of s.actors) {
          if (!a.alive || a.untouchable || !z.src.hostile(a) || !this.inside(z, a)) continue;
          if (z.kind === 'cold') {
            s.status(a, 'cold', 0.8, 0.5, z.src);
            if (z.dps) s.damage(a, z.dps * 0.4, { src: z.src, kind: 'dot' });
          } else if (z.kind === 'gas') {
            if (a.hero?.id !== 'nemo') s.damage(a, z.dps * 0.4, { src: z.src, kind: 'dot', pierceShield: true });
          } else {
            s.damage(a, z.dps * 0.4, { src: z.src, kind: 'dot' });
            s.status(a, 'burn', 1.2, 5, z.src);
          }
        }
      }
      if (z.puffT > 0 || z.age > z.life - 0.4 || !s.near(z, 170)) continue;
      const l = z.line ? Math.hypot(z.x2 - z.x, z.z2 - z.z) : 0,
        t = Math.random(),
        a = Math.random() * 6.283,
        r = Math.sqrt(Math.random()) * z.r * 0.85;
      q.set(z.x + (z.x2 - z.x) * t + Math.sin(a) * r, z.y, z.z + (z.z2 - z.z) * t + Math.cos(a) * r);
      if (z.line) q.y = s.world.physics.floor(q.x, s.world.valley.field.at(q.x, q.z) + 1, q.z, 1, 3);
      if (z.kind === 'fire') {
        z.puffT = Math.max(0.016, 0.24 / Math.max(1, (z.r * z.r + l * z.r) / 3)) / P.budget;
        // high in the middle, low at the edge
        s.fx.burn(q, 0.6 + Math.random() * Math.random() * 2.1 * (1 - (r / z.r) ** 2 * 0.75));
      } else if (z.kind === 'smoke') {
        // thick at once, and kept that way
        const early = z.age < 1.6;
        z.puffT = early ? 0.05 : 0.17;
        q.y += 0.5 + Math.random() * (early ? 1.2 : 2);
        P.emit({
          sprite: 'puff',
          at: early ? p.set(z.x + (q.x - z.x) * 0.35, q.y, z.z + (q.z - z.z) * 0.35) : q,
          vel: d.set((q.x - z.x) * (early ? 0.7 : 0.1), 0.25, (q.z - z.z) * (early ? 0.7 : 0.1)),
          life: early ? 4.4 : 3.6,
          size: z.r * 0.6,
          grow: 1.9,
          color: '#c3c5c4',
          color2: '#d3d5d4',
          alpha: 0.85,
          drag: 0.9,
          spin: 0.15,
          fadeIn: 0.12,
          fadeOut: 0.55,
          from: 0.1,
          to: 0.85,
          vary: 0.25,
          soft: 1,
        });
      } else if (z.kind === 'gas') {
        z.puffT = 0.13;
        q.y += 0.3 + Math.random() * 1.1;
        P.emit({
          sprite: 'puff',
          at: q,
          vel: d.set(0.2, 0.15, 0.1),
          life: 2.8,
          size: z.r * 0.45,
          grow: 1.9,
          color: '#a5a167',
          color2: '#8f8d64',
          alpha: 0.42,
          drag: 0.6,
          spin: 0.2,
          fadeIn: 0.25,
          fadeOut: 0.7,
          from: 0.15,
          soft: 0.7,
        });
      } else {
        z.puffT = 0.1;
        q.y += 0.12 + Math.random() * 0.25;
        P.emit({
          sprite: 'puff',
          at: q,
          vel: d.set((q.x - z.x) * 0.14, 0.05, (q.z - z.z) * 0.14),
          life: 2.6,
          size: z.r * 0.4,
          grow: 1.7,
          color: '#e4ebef',
          alpha: 0.34,
          drag: 0.8,
          fadeIn: 0.2,
          fadeOut: 0.8,
          from: 0.2,
          soft: 0.5,
        });
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].age >= this.list[i].life) this.list.splice(i, 1);
  }
}
