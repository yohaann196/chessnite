import * as THREE from 'three';
import { newHit, type Physics } from '../world/physics';

const way = new THREE.Vector3(),
  hit = newHit(),
  WAYS = 7;

/** Eyes open up in a dim room. One ray at a time feels out how much sky the camera is cut off from. */
export class Eyes {
  /** 0 under the open sky, 1 in a closed room */
  dim = 0;
  /** which directions meet a roof or a wall, one bit each */
  private shut = 0;
  private turn = 0;
  private last = new THREE.Vector3(1e6, 0, 0);
  update(dt: number, at: THREE.Vector3, physics: Physics) {
    const jump = at.distanceToSquared(this.last) > 64;
    this.last.copy(at);
    for (let n = jump ? WAYS : 1; n > 0; n--) {
      const i = (this.turn = (this.turn + 1) % WAYS),
        k = i ? 0.77 : 0;
      way.set(Math.sin((i * Math.PI) / 3) * k, i ? 0.64 : 1, Math.cos((i * Math.PI) / 3) * k);
      if (physics.raycast(at, way, 16, hit)) this.shut |= 1 << i;
      else this.shut &= ~(1 << i);
    }
    let roof = this.shut & 1 ? 0.28 : 0;
    for (let i = 1; i < WAYS; i++) if (this.shut & (1 << i)) roof += 0.12;
    const to = THREE.MathUtils.smoothstep(roof, 0.4, 0.95);
    // they close faster than they open
    this.dim += (to - this.dim) * (jump ? 1 : 1 - Math.exp(-dt * (to < this.dim ? 4 : 1.6)));
  }
}
