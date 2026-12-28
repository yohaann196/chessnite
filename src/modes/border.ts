import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { Game } from '../core/game';
import { kept } from '../data/world';
import { ui } from '../ui/state';

/** Metres into the mountains: from here one is warned, and here it is over at once. */
const WARN = 26,
  WALL = 78,
  TIME = 9;
/** Nobody walks out of the valley: first a warning with a countdown, then back to where one left it. */
export class Border {
  private left = TIME;
  private back = 0;
  private note = 0;
  private good = new THREE.Vector3(0, NaN, 0);
  constructor(private g: Game) {}
  private clear() {
    this.left = TIME;
    if (ui.border.value !== null) ui.border.value = null;
  }
  update(dt: number, me: Actor) {
    if (this.back > 0) {
      this.back -= dt;
      if (this.back <= 0) this.home(me);
      return;
    }
    if (!me.alive || me.hidden || me.seat || ui.film.value) {
      this.clear();
      return;
    }
    const d = kept(me.pos.x, me.pos.z);
    if (d < WARN) {
      this.clear();
      this.note -= dt;
      if (this.note <= 0 && d < 8 && me.body.grounded && me.moveMode === 'ground') {
        this.note = 0.6;
        this.good.copy(me.pos);
      }
      return;
    }
    const was = Math.ceil(this.left);
    if (this.left === TIME) this.g.audio.play('warn', null, 0.8);
    this.left -= dt;
    const now = Math.ceil(this.left);
    if (now !== was && now < 4) this.g.audio.play('tick', null, 0.7);
    if (ui.border.value !== now) ui.border.value = Math.max(0, now);
    if (this.left > 0 && d < WALL) return;
    ui.fade.value = 1;
    this.back = 0.5;
  }
  private home(me: Actor) {
    const { world, nav, rig } = this.g,
      f = world.island.field,
      g = Number.isNaN(this.good.y) ? null : this.good,
      p = nav.nearest(g?.x ?? me.pos.x, g?.z ?? me.pos.z, g ? 8 : 120) ?? { x: 52, z: 236 };
    me.pos.set(p.x, world.physics.floor(p.x, f.at(p.x, p.z) + 1.2, p.z, 1, 4), p.z);
    me.vel.set(0, 0, 0);
    me.fallFrom = me.pos.y;
    if (me.moveMode === 'glide') me.moveMode = 'ground';
    // looking back into the valley
    me.yaw = rig.yaw = Math.atan2(-p.x, -p.z);
    rig.snap(me);
    ui.fade.value = 0;
    this.clear();
  }
}
