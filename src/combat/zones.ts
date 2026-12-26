import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { Mark } from '../fx/marks';
import type { Sim } from './sim';

export type ZoneKind = 'ice' | 'fire' | 'toxin' | 'hole' | 'bless';
export interface Zone {
  kind: ZoneKind;
  x: number;
  y: number;
  z: number;
  r: number;
  /** second end of a line-shaped zone */ x2: number;
  z2: number;
  line: boolean;
  life: number;
  age: number;
  src: Actor;
  team: number;
  dps: number;
  tick: number;
  fxT: number;
  /** counts effect ticks */ beat?: number;
  marks: Mark[];
  dead: boolean;
  flat: boolean;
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
  q = new THREE.Vector3();

/** Areas that stay behind: ice, fire, gas, black holes and blessed squares. */
export class Zones {
  readonly list: Zone[] = [];
  constructor(private sim: Sim) {}
  clear() {
    this.list.length = 0;
  }
  add(o: ZoneSpec): Zone {
    const s = this.sim,
      g = s.world.physics.floor(o.x, (o.y ?? s.world.island.field.at(o.x, o.z)) + 0.3, o.z, 0.6, 20);
    const ground = s.world.island.field.at(o.x, o.z),
      flat = g > ground + 0.12;
    const y = o.kind === 'hole' ? Math.max(g + 0.9, o.y ?? g + 1) : g;
    const z: Zone = {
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
      team: o.src.team,
      dps: o.dps ?? 0,
      tick: 0,
      fxT: 0,
      marks: [],
      dead: false,
      flat,
    };
    const M = s.fx.marks,
      my = flat ? { y: g } : {};
    if (o.kind === 'ice') z.marks.push(M.add('ice', o.x, o.z, o.r, '#bff0ff', o.life, { ...my, rot: Math.random() * 6, fade: 0.8 }));
    else if (o.kind === 'toxin') z.marks.push(M.add('cloud', o.x, o.z, o.r * 1.15, '#8fe83a', o.life, { ...my, alpha: 0.8, fade: 0.8 }));
    else if (o.kind === 'hole') z.marks.push(M.add('hole', o.x, o.z, o.r, '#a34bff', o.life, { ...my, rot: 0 }));
    else if (o.kind === 'bless')
      z.marks.push(
        M.add('tile', o.x, o.z, o.r, '#ffe08a', o.life, { ...my }),
        M.add('rune', o.x, o.z, o.r * 0.92, '#fff0b8', o.life, { ...my, rot: 0.4 }),
      );
    else if (z.line) {
      const l = Math.hypot(z.x2 - z.x, z.z2 - z.z),
        n = Math.max(1, Math.round(l / (o.r * 1.7)));
      for (let i = 0; i <= n; i++) {
        const x = z.x + ((z.x2 - z.x) * i) / n,
          w = z.z + ((z.z2 - z.z) * i) / n;
        if (i % 2 === 0 || n < 8)
          M.add('fire', x, w, o.r * 1.35, '#ff5a14', o.life * (0.85 + Math.random() * 0.15), {
            rot: Math.random() * 6,
            alpha: 0.95,
            fade: 0.8,
          });
      }
    } else z.marks.push(M.add('fire', o.x, o.z, o.r * 1.2, '#ff5a14', o.life, { ...my, fade: 0.8 }));
    this.list.push(z);
    return z;
  }
  line(kind: ZoneKind, a: THREE.Vector3, b: THREE.Vector3, r: number, life: number, src: Actor, dps: number) {
    return this.add({ kind, x: a.x, y: a.y, z: a.z, x2: b.x, z2: b.z, r, life, src, dps: dps * src.dmgMul });
  }
  /** Distance outside the zone's edge, on the ground plane. */
  private inside(z: Zone, a: Actor) {
    let dx = a.pos.x - z.x,
      dz = a.pos.z - z.z;
    if (z.line) {
      const lx = z.x2 - z.x,
        lz = z.z2 - z.z,
        l = lx * lx + lz * lz,
        t = l > 0 ? Math.max(0, Math.min(1, (dx * lx + dz * lz) / l)) : 0;
      dx -= lx * t;
      dz -= lz * t;
    }
    const r = z.r + a.body.r * 0.6;
    if (dx * dx + dz * dz > r * r) return false;
    const y = z.line ? this.sim.world.island.field.at(a.pos.x, a.pos.z) : z.y;
    return a.pos.y - y < (z.kind === 'toxin' || z.kind === 'hole' ? 3 : 1.3) && y - a.pos.y < 3;
  }
  update(dt: number) {
    const s = this.sim,
      P = s.fx.particles;
    for (const z of this.list) {
      z.age += dt;
      z.tick -= dt;
      z.fxT -= dt;
      const tick = z.tick <= 0;
      if (tick) z.tick = 0.4;
      for (const a of s.actors) {
        if (!a.alive || !this.inside(z, a) || a.untouchable) continue;
        const foe = z.src.hostile(a),
          ally = a.team === z.team;
        if (z.kind === 'bless') {
          if (ally && tick) {
            s.heal(a, 10 * 0.4, true);
            if (a.hp >= a.maxHp) s.addShield(a, 2, 40);
            P.emit({ sprite: 'plus', n: 1, at: a.centre(p), box: 0.5, up: 1.4, life: 0.8, size: 0.2, color: '#ffe9a0', rot: 0 });
          } else if (foe && tick) {
            s.damage(a, 8 * 0.4 * z.src.dmgMul, { src: z.src, kind: 'dot', ability: 'f' });
            s.status(a, 'burn', 0.7, 2, z.src);
          }
          continue;
        }
        if (!foe) continue;
        if (z.kind === 'ice') {
          if (tick) s.status(a, 'slow', 0.6, 0.4, z.src);
          a.vel.x *= 1 + dt * 0.4;
        } else if (z.kind === 'hole') {
          const dx = z.x - a.pos.x,
            dz = z.z - a.pos.z,
            d = Math.hypot(dx, dz) || 1;
          if (a.kind !== 'boss' && a.piece !== 'rook') {
            const k = (1 - d / (z.r + 1)) * 34 + 9;
            a.vel.x += (dx / d) * k * dt;
            a.vel.z += (dz / d) * k * dt;
          }
          if (tick) s.status(a, 'slow', 0.6, 0.35, z.src);
        } else if (tick) s.damage(a, z.dps * 0.4, { src: z.src, kind: 'dot', pierceShield: z.kind === 'toxin' });
      }
      if (z.kind === 'hole') {
        const k = z.age / z.life;
        if (z.fxT <= 0) {
          z.fxT = 0.02;
          const a = Math.random() * 6.283,
            r = z.r * (0.5 + Math.random() * 0.5);
          q.set(z.x + Math.sin(a) * r, z.y + (Math.random() - 0.4) * 2, z.z + Math.cos(a) * r);
          p.set(z.x - q.x, (z.y - q.y) * 1.2, z.z - q.z).multiplyScalar(2.1);
          p.x += Math.cos(a) * 5;
          p.z -= Math.sin(a) * 5;
          P.emit({
            sprite: ['orb', 'streak'],
            at: q,
            vel: p,
            life: 0.42,
            size: 0.3,
            grow: 0.1,
            color: '#c98bff',
            color2: '#5a1fd0',
            bright: 2.4,
            stretch: 0.06,
          });
          P.emit({ sprite: 'disc', at: q.set(z.x, z.y, z.z), life: 0.07, size: 0.7 + k * 1.1, color: '#050008', glow: 0, vary: 0 });
          z.beat = ((z.beat ?? 0) + 1) % 3;
          if (!z.beat)
            P.emit({
              sprite: 'twirl',
              at: q,
              life: 0.22,
              size: 2.4 + k * 1.3,
              grow: 0.8,
              color: '#a34bff',
              bright: 1.5,
              alpha: 0.7,
              spin: 14,
            });
        }
        if (z.age >= z.life) {
          q.set(z.x, z.y, z.z);
          s.splash(z.src, q, 4, z.dps, { knock: new THREE.Vector3(6, 4, 0), falloff: 0.2 });
          s.fx.explosion(q, 3, '#a34bff', '#d9b0ff', false);
          s.sfx('implode', q, 0.9);
        }
      } else if (z.fxT <= 0) {
        const l = z.line ? Math.hypot(z.x2 - z.x, z.z2 - z.z) : 0;
        z.fxT = z.line ? Math.max(0.014, 0.11 / Math.max(1, l / 3)) : 0.09;
        const t = Math.random(),
          a = Math.random() * 6.283,
          r = Math.sqrt(Math.random()) * z.r;
        q.set(z.x + (z.x2 - z.x) * t + Math.sin(a) * r, 0, z.z + (z.z2 - z.z) * t + Math.cos(a) * r);
        q.y = z.line ? s.world.physics.floor(q.x, s.world.island.field.at(q.x, q.z) + 1, q.z, 1, 3) : z.y;
        if (z.kind === 'fire') {
          q.y += 0.25;
          P.emit({
            sprite: ['flame', 'flame2', 'fire'],
            at: q,
            vel: p.set(0, 1.5, 0),
            life: 0.6,
            size: 0.85,
            grow: 0.4,
            color: '#ffc05a',
            color2: '#ff3a0a',
            bright: 1.9,
            rot: 0,
            spin: 0.6,
          });
          if (Math.random() < 0.25)
            P.emit({ sprite: 'smoke', at: q, vel: p, life: 1.2, size: 0.5, grow: 2.4, color: '#2a2226', alpha: 0.28, glow: 0 });
        } else if (z.kind === 'toxin') {
          q.y += 0.3 + Math.random() * 1.1;
          P.emit({
            sprite: ['smoke', 'smoke2', 'puff'],
            at: q,
            vel: p.set(0, 0.25, 0),
            spray: 0.4,
            life: 1.5,
            size: 1.4,
            grow: 1.6,
            color: '#a6ff4a',
            color2: '#3f7a1c',
            alpha: 0.3,
            glow: 0.12,
            spin: 0.7,
            fadeIn: 0.25,
          });
          if (Math.random() < 0.4) P.emit({ sprite: 'bubble', at: q, up: 0.9, life: 0.8, size: 0.2, color: '#d8ff7a' });
        } else if (z.kind === 'ice') {
          q.y += 0.1;
          P.emit({ sprite: 'flake', at: q, vel: p.set(0, 0.5, 0), life: 1, size: 0.17, color: '#ffffff', bright: 1.2, spin: 2 });
        } else if (z.kind === 'bless') {
          q.y += 0.1;
          P.emit({ sprite: ['streak', 'spark'], at: q, vel: p.set(0, 1.6, 0), life: 1, size: 0.3, color: '#ffe9a0', bright: 1.5, rot: 0 });
        }
      }
      if (z.age >= z.life) z.dead = true;
    }
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].dead) this.list.splice(i, 1);
  }
}
