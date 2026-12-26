import * as THREE from 'three';
import type { Fx } from './fx';

export const PAPER = ['#ffd23f', '#ff5f8f', '#3fc7b5', '#5a9bff', '#ff8a3c', '#f7f0df'];
const pick = <T>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)];
const at = new THREE.Vector3(),
  vel = new THREE.Vector3();

/** A paper cannon: a puff of smoke and a fan of confetti that slows down, turns over and drifts to the ground. */
export function cannon(fx: Fx, from: THREE.Vector3, dir: THREE.Vector3, n = 90) {
  for (const c of PAPER)
    fx.particles.emit({
      sprite: 'square',
      n: Math.ceil(n / PAPER.length),
      at: from,
      box: 0.12,
      vel: vel.copy(dir).multiplyScalar(11),
      spray: 5.5,
      life: 4.2,
      size: 0.15,
      color: c,
      spin: 14,
      glow: 0,
      gravity: 3.4,
      drag: 1.9,
    });
  fx.particles.emit({
    sprite: 'smoke2',
    n: 5,
    at: from,
    vel: vel.copy(dir).multiplyScalar(3),
    spray: 1,
    life: 0.7,
    size: 0.7,
    grow: 2.4,
    color: '#fff6e0',
    alpha: 0.5,
    glow: 0,
  });
  fx.particles.emit({ sprite: 'burst', at: from, life: 0.14, size: 1.5, color: '#ffe9a8', bright: 1.6 });
}

/** One helping of paper falling around a point. Call it again and again for a shower. */
export function confetti(fx: Fx, around: THREE.Vector3, n = 9, wide = 5) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283,
      r = Math.sqrt(Math.random()) * wide;
    fx.particles.emit({
      sprite: 'square',
      at: at.set(around.x + Math.sin(a) * r, around.y + 4 + Math.random() * 3, around.z + Math.cos(a) * r),
      vel: vel.set(0, -1, 0),
      spray: 0.8,
      life: 4.4,
      size: 0.15,
      color: pick(PAPER),
      spin: 9,
      glow: 0,
      gravity: 2.6,
      drag: 1.8,
      fadeIn: 0.05,
    });
  }
}

/** A rocket going off: flash, a round shell of stars, and glitter that hangs for a moment. */
export function firework(fx: Fx, p: THREE.Vector3, color = pick(PAPER), size = 1) {
  const s = Math.sqrt(size),
    second = pick(PAPER);
  fx.particles.emit({
    sprite: 'flare',
    at: p,
    life: 0.22,
    size: 2.8 * s,
    grow: 1.6,
    color: '#ffffff',
    color2: color,
    bright: 1.5,
    vary: 0,
  });
  // two shells, half paint so the colours hold against a bright sky
  for (let i = 0; i < 84; i++) {
    const u = Math.random() * 2 - 1,
      a = Math.random() * 6.283,
      r = Math.sqrt(1 - u * u),
      outer = i < 54;
    fx.particles.emit({
      sprite: outer ? 'glow' : 'star',
      at: p,
      vel: vel.set(r * Math.cos(a), u, r * Math.sin(a)).multiplyScalar((outer ? 12 + Math.random() * 2 : 6.5) * s),
      life: outer ? 1.5 : 1.9,
      size: outer ? 0.36 : 0.5,
      grow: outer ? 0.35 : 0.6,
      color: outer ? color : second,
      bright: outer ? 1.25 : 1.4,
      glow: outer ? 0.3 : 0.5,
      gravity: 2.2,
      drag: 2.8,
      stretch: outer ? 0.12 : 0,
      spin: 3,
      vary: 0.2,
    });
  }
  fx.particles.emit({
    sprite: 'star',
    n: 18,
    at: p,
    box: 1.7 * s,
    spray: 1.2,
    life: 2.4,
    size: 0.26,
    color: '#ffffff',
    color2: color,
    bright: 1.8,
    gravity: 1.2,
    drag: 1.5,
    fadeIn: 0.45,
  });
}
