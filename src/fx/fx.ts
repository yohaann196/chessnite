import * as THREE from 'three';
import { BASE } from '../core/assets';
import type { Mat } from '../data/props';
import type { ShotStyle } from '../data/skins';
import { Marks } from './marks';
import { Particles, type SpriteId } from './particles';
import { Ribbons } from './ribbons';

const v = new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);
export const DUST: Record<string, string> = {
  grass: '#8fae5a',
  path: '#c9a878',
  cobble: '#b8b0a8',
  sand: '#e8d2a0',
  rock: '#a8a49c',
  snow: '#ffffff',
  soil: '#8a6446',
  litter: '#c0703a',
  ash: '#8a7fa6',
  wood: '#c09060',
  stone: '#c8c4bc',
  water: '#bfe9ff',
};

/** All visual effects in one place, with named recipes the game code can call. */
export class Fx {
  particles!: Particles;
  ribbons = new Ribbons();
  marks!: Marks;
  readonly group = new THREE.Group();
  private lights: THREE.PointLight[] = [];
  private lt: { l: THREE.PointLight; t: number; life: number; i: number }[] = [];
  shake = 0;
  onShake: ((at: THREE.Vector3, power: number) => void) | null = null;
  async load(height16: THREE.Texture, noise: THREE.Texture) {
    const t = await new THREE.TextureLoader().loadAsync(`${BASE}fx/sprites.webp`);
    t.colorSpace = THREE.NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 2;
    this.particles = new Particles(t);
    this.marks = new Marks(height16, noise);
    this.group.add(this.particles.mesh, this.ribbons.mesh, this.marks.mesh);
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight('#fff', 0, 14, 1.6);
      this.lights.push(l);
      this.group.add(l);
      this.lt.push({ l, t: 1, life: 1, i: 0 });
    }
  }
  flash(at: THREE.Vector3, color: THREE.ColorRepresentation, intensity = 40, life = 0.14, dist = 13) {
    const o = this.lt.reduce((a, b) => (a.life - a.t < b.life - b.t ? a : b));
    o.l.position.copy(at);
    o.l.color.set(color);
    o.l.distance = dist;
    o.t = 0;
    o.life = life;
    o.i = intensity;
  }
  update(dt: number) {
    for (const o of this.lt) {
      o.t += dt;
      o.l.intensity = o.t < o.life ? o.i * (1 - o.t / o.life) ** 2 : 0;
    }
    this.particles.update(dt);
    this.ribbons.flush();
    this.marks.update(dt);
  }
  clear() {
    this.particles.clear();
    this.ribbons.clear();
    this.marks.clear();
  }

  // ---------------------------------------------------------------- recipes
  muzzle(at: THREE.Vector3, dir: THREE.Vector3, color: string, color2: string, size = 1) {
    const p = this.particles;
    v.copy(dir).multiplyScalar(2);
    p.emit({ sprite: 'flare', at, life: 0.09, size: 1.1 * size, grow: 0.4, color: color2, color2: color, bright: 2.4, vary: 0.1 });
    p.emit({ sprite: 'glow', at, life: 0.12, size: 1.8 * size, grow: 0.6, color, bright: 1.6 });
    p.emit({
      sprite: 'streak',
      n: 5,
      at,
      vel: v.clone().multiplyScalar(3),
      spray: 3.2,
      life: 0.16,
      size: 0.12 * size,
      color: color2,
      color2: color,
      bright: 2.5,
      stretch: 0.5,
      drag: 5,
    });
    p.emit({
      sprite: 'smoke',
      n: 2,
      at,
      vel: v,
      spray: 0.5,
      life: 0.5,
      size: 0.25 * size,
      grow: 3,
      color: '#ffffff',
      alpha: 0.16,
      glow: 0,
      drag: 3,
    });
    this.flash(at, color, 26 * size, 0.1, 9);
  }
  impact(at: THREE.Vector3, n: THREE.Vector3, color: string, color2: string, size = 1) {
    const p = this.particles;
    const u = n.clone().multiplyScalar(3.4);
    p.emit({ sprite: 'flare', at, life: 0.14, size: 1.3 * size, grow: 0.3, color: color2, color2: color, bright: 2.2 });
    p.emit({ sprite: 'ring', at, life: 0.24, size: 0.3 * size, grow: 4.6, color, bright: 1.4, alpha: 0.8, vary: 0 });
    p.emit({
      sprite: 'streak',
      n: 9,
      at,
      vel: u,
      spray: 5.5,
      life: 0.32,
      size: 0.1 * size,
      color: color2,
      color2: color,
      bright: 2.4,
      stretch: 0.34,
      gravity: 9,
      drag: 2.4,
    });
    p.emit({ sprite: 'orb', n: 5, at, vel: u, spray: 2.8, life: 0.45, size: 0.16 * size, grow: 0.1, color, bright: 2, gravity: 7 });
  }
  /** Dust and chips off whatever was hit. */
  chips(at: THREE.Vector3, n: THREE.Vector3, mat: Mat | 'ground', surface = 'grass', size = 1) {
    const p = this.particles,
      u = n.clone().multiplyScalar(2.6),
      c =
        mat === 'ground'
          ? (DUST[surface] ?? '#b0a080')
          : ({ wood: '#b07a44', stone: '#cfc8bc', metal: '#ffd890', cloth: '#e8dcc8', plant: '#7fb648', crystal: '#c88bff' } as const)[mat];
    if (mat === 'metal') {
      p.emit({
        sprite: 'streak',
        n: 10,
        at,
        vel: u,
        spray: 6,
        life: 0.4,
        size: 0.07,
        color: '#ffe9a8',
        color2: '#ff8a3a',
        bright: 3,
        stretch: 0.3,
        gravity: 14,
      });
      return;
    }
    p.emit({
      sprite: mat === 'plant' ? 'leaf' : mat === 'crystal' ? 'shard' : ['chip', 'shard'],
      n: 6,
      at,
      vel: u,
      spray: 2.8,
      life: 0.8,
      size: 0.13 * size,
      color: c,
      glow: mat === 'crystal' ? 0.6 : 0,
      gravity: 13,
      spin: 9,
    });
    p.emit({
      sprite: ['smoke2', 'puff'],
      n: 3,
      at,
      vel: u.multiplyScalar(0.4),
      spray: 0.8,
      life: 0.8,
      size: 0.4 * size,
      grow: 2.4,
      color: c,
      alpha: 0.42,
      glow: 0,
      drag: 2.5,
      spin: 1,
    });
  }
  explosion(at: THREE.Vector3, r: number, color: string, color2: string, smoke = true) {
    const p = this.particles;
    p.emit({ sprite: 'orb', at, life: 0.2, size: r * 1.6, grow: 1.4, color: color2, color2: color, bright: 2.3, vary: 0 });
    p.emit({ sprite: 'burst', at, life: 0.26, size: r * 1.5, grow: 1.6, color: color2, color2: color, bright: 2.6, vary: 0.1 });
    p.emit({ sprite: 'ring2', at, life: 0.36, size: r * 0.5, grow: 4.4, color, bright: 1.6, vary: 0 });
    p.emit({
      sprite: ['fire', 'aura'],
      n: 8,
      at,
      box: r * 0.2,
      spray: r * 2.8,
      life: 0.45,
      size: r * 0.6,
      grow: 1.7,
      color: color2,
      color2: color,
      bright: 1.35,
      drag: 4,
      spin: 2,
    });
    p.emit({
      sprite: 'streak',
      n: 18,
      at,
      spray: r * 6,
      up: r,
      life: 0.5,
      size: 0.13,
      color: color2,
      color2: color,
      bright: 3,
      stretch: 0.22,
      gravity: 11,
      drag: 1.6,
    });
    if (smoke)
      p.emit({
        sprite: ['smoke', 'smoke2', 'smoke3'],
        n: 9,
        at,
        box: r * 0.3,
        spray: r * 1.2,
        up: 1.4,
        life: 1.3,
        size: r * 0.7,
        grow: 2,
        color: '#5a5262',
        color2: '#9a93a4',
        alpha: 0.4,
        glow: 0,
        drag: 2,
        spin: 0.7,
      });
    this.flash(at, color, 60 * Math.min(2, r / 2), 0.26, r * 5);
    this.onShake?.(at, Math.min(1, r * 0.13));
  }
  /** Ring of tiles lighting up, the game's signature flourish. */
  tiles(x: number, z: number, r: number, color: string, life = 0.7) {
    this.marks.add('board', x, z, r * 0.3, color, life, { grow: r / life, alpha: 0.9, fade: life });
  }
  dust(at: THREE.Vector3, surface: string, n = 4, power = 1) {
    this.particles.emit({
      sprite: ['puff', 'smoke2'],
      n,
      at,
      box: 0.2,
      spray: 1.3 * power,
      up: 0.7,
      life: 0.7,
      size: 0.35 * power,
      grow: 2.2,
      color: DUST[surface] ?? '#c0b090',
      alpha: 0.45,
      glow: 0,
      drag: 3.2,
      spin: 1.4,
    });
  }
  splash(at: THREE.Vector3, power = 1) {
    const p = this.particles;
    p.emit({
      sprite: 'drop',
      n: 12 * power,
      at,
      spray: 2.4 * power,
      up: 4.2 * power,
      life: 0.6,
      size: 0.13,
      color: '#dff6ff',
      alpha: 0.9,
      glow: 0.35,
      gravity: 15,
      stretch: 0.12,
    });
    p.emit({ sprite: 'ring', at, life: 0.7, size: 0.5, grow: 4, color: '#e8fbff', alpha: 0.35, glow: 0.4 });
  }
  /** Pieces crumble into their own colour when captured. */
  shatter(at: THREE.Vector3, color: string, piece: SpriteId, glow = '#9fe8ff') {
    const p = this.particles;
    p.emit({
      sprite: ['chip', 'shard', 'square'],
      n: 26,
      at,
      box: 0.45,
      spray: 5,
      up: 3,
      life: 1.1,
      size: 0.2,
      color,
      glow: 0,
      gravity: 14,
      spin: 9,
      drag: 0.6,
    });
    p.emit({
      sprite: piece,
      at: v.copy(at).addScaledVector(UP, 0.5),
      vel: new THREE.Vector3(0, 1.6, 0),
      life: 1.2,
      size: 1.1,
      grow: 1.5,
      color: glow,
      bright: 1.8,
      rot: 0,
      vary: 0,
    });
    p.emit({
      sprite: 'orb',
      n: 14,
      at,
      box: 0.4,
      spray: 2.2,
      up: 2.4,
      life: 1.2,
      size: 0.14,
      grow: 0.2,
      color: glow,
      bright: 2.2,
      drag: 1.2,
    });
    p.emit({ sprite: 'puff', n: 6, at, box: 0.3, spray: 1.6, life: 0.8, size: 0.6, grow: 2, color, alpha: 0.35, glow: 0, drag: 3 });
  }
  heal(at: THREE.Vector3, color = '#7dffb0') {
    this.particles.emit({ sprite: 'plus', n: 6, at, box: 0.5, up: 1.6, life: 0.9, size: 0.22, color, bright: 1.5, rot: 0, drag: 1 });
    this.particles.emit({ sprite: 'glow', n: 2, at, life: 0.5, size: 1.6, color, bright: 0.6 });
  }
  /** Small bits that hang around a projectile in flight, by skin style. */
  tail(style: ShotStyle, at: THREE.Vector3, color: string, color2: string) {
    const p = this.particles;
    const e = (sprite: SpriteId | SpriteId[], o: Partial<Parameters<Particles['emit']>[0]> = {}) =>
      p.emit({
        sprite,
        at,
        box: 0.08,
        spray: 0.5,
        life: 0.4,
        size: 0.2,
        grow: 0.2,
        color: color2,
        color2: color,
        bright: 1.8,
        drag: 2,
        ...o,
      });
    switch (style) {
      case 'fire':
      case 'magma':
        e(['flame', 'fire'], { size: 0.42, life: 0.38, up: 0.9 });
        e('smoke', { size: 0.3, grow: 2.4, life: 0.7, color: '#3a3038', color2: '#5a5058', glow: 0, alpha: 0.3 });
        break;
      case 'ice':
      case 'icicle':
        e('flake', { size: 0.17, life: 0.7, gravity: 1.2, spin: 3 });
        break;
      case 'spark':
        e('zap2', { size: 0.6, life: 0.12, spin: 0 });
        break;
      case 'toxin':
        e('bubble', { size: 0.17, life: 0.8, up: 0.7 });
        e('wisp', { size: 0.42, grow: 1.6, alpha: 0.35, glow: 0.2 });
        break;
      case 'void':
        e('wisp', { size: 0.5, grow: 0.3, life: 0.5, color: '#2a0f4a', color2: '#7a2be0', bright: 1.2, glow: 0.3 });
        e('orb', { size: 0.1 });
        break;
      case 'glass':
        e('tri', { size: 0.13, spin: 6, life: 0.5, gravity: 3 });
        break;
      case 'star':
        e(['star', 'spark'], { size: 0.28, life: 0.55 });
        break;
      case 'coin':
        e('spark', { size: 0.2 });
        break;
      case 'bee':
        e('orb', { size: 0.08, life: 0.3 });
        break;
      case 'sand':
        e('chip', { size: 0.08, glow: 0, color: '#f4dca4', color2: '#d8b070', gravity: 5, life: 0.5 });
        break;
      case 'royal':
        e('spark', { size: 0.22, life: 0.35 });
        break;
      case 'light':
        e('cross', { size: 0.22, life: 0.35 });
        break;
      case 'shuriken':
        e('wisp', { size: 0.3, color: '#3a1a5a', color2: color, glow: 0.4, alpha: 0.6 });
        break;
      default:
        e('orb', { size: 0.1, life: 0.28 });
    }
  }
}
