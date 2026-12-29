import * as THREE from 'three';
import { newHit } from './physics';
import type { World } from './world';

const DOWN = new THREE.Vector3(0, -1, 0),
  o = new THREE.Vector3(),
  p = new THREE.Vector3(),
  hit = newHit();

/** Eyes for whatever flies low: over roofs and towers instead of through them, and out between the hills. */
export class Airway {
  /** the tallest thing in the next seconds */ roof = -1e3;
  private n = 0;
  /** what the latest looks met */ private seen = new Float32Array(200).fill(-1e3);
  constructor(private world: World) {}
  /** How high whatever stands there reaches, trees not counted. */
  private top(x: number, z: number) {
    const { physics, valley } = this.world,
      ground = valley.field.at(x, z),
      h = physics.raycast(o.set(x, ground + 90, z), DOWN, 90, hit, null, true);
    return h ? h.point.y : ground;
  }
  /** A few looks ahead in every frame. `at` says where one will be in so many seconds, and what lies so far beside that. */
  look(at: (seconds: number, side: number, out: THREE.Vector3) => void) {
    for (let i = 0; i < 4; i++) {
      const n = ++this.n;
      at(((n * 0.7549) % 1) * 3.4, (((n * 0.5698) % 1) - 0.5) * 20, p);
      this.seen[n % this.seen.length] = this.top(p.x, p.z);
    }
    this.roof = Math.max(...this.seen);
  }
  /** Of all ways that lead roughly in one direction, `turn` radians to either side, the one over the lowest ground. */
  way(from: THREE.Vector3, yaw: number, turn = 1.4) {
    const f = this.world.valley.field;
    let best = 1e9,
      out = yaw;
    for (let i = -Math.round(turn / 0.2); i <= turn / 0.2; i++) {
      const an = yaw + i * 0.2;
      let h = 0;
      // it climbs meanwhile
      for (let l = 30; l < 330; l += 20) h = Math.max(h, f.at(from.x + Math.sin(an) * l, from.z + Math.cos(an) * l) - l * 0.12);
      h += Math.abs(i) * 2;
      if (h < best) {
        best = h;
        out = an;
      }
    }
    return out;
  }
}
