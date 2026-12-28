import * as THREE from 'three';
import type { Zone } from '../ai/bot';
import type { Game } from '../core/game';
import { banner, ui } from '../ui/state';
import { fogU } from '../world/fog';

/** Seconds of quiet, seconds of moving, radius reached, damage per second outside. */
const PHASES: [number, number, number, number][] = [
    [55, 48, 240, 2],
    [38, 40, 135, 3],
    [28, 32, 70, 5],
    [22, 26, 30, 8],
    [15, 24, 0.5, 12],
  ],
  R = Math.random,
  v = new THREE.Vector3();

/** The guns on both sides of the mountains fire at everything outside a circle. The circle gets smaller. */
export class Ring {
  readonly zone: Zone = { x: 0, z: 0, r: 640, nx: 0, nz: 0, nr: PHASES[0][2], shrink: false, t: 0, dps: 2, on: false };
  phase = -1;
  private from = { x: 0, z: 0, r: 640 };
  private dur = 1;
  private tick = 0;
  private shellT = 0;
  onPhase: ((n: number) => void) | null = null;
  constructor(
    private g: Game,
    /** seconds before the first one is counted */ lead: number,
  ) {
    this.next();
    this.zone.t += lead;
    fogU.uStormColor.value.set('#77706a');
  }
  private next() {
    const z = this.zone,
      p = PHASES[++this.phase];
    z.shrink = false;
    if (!p) {
      z.t = 1e9;
      return;
    }
    z.t = p[0];
    z.nr = p[2];
    const lim = this.phase === 0 ? 170 : Math.max(0, z.r - p[2]) * 0.92;
    for (let i = 0; i < 40; i++) {
      const q = R() * 6.283,
        r = Math.sqrt(R()) * lim,
        x = (this.phase ? z.x : 0) + Math.sin(q) * r,
        y = (this.phase ? z.z : 0) + Math.cos(q) * r;
      if (Math.hypot(x, y) < 330 && (this.g.nav.nearest(x, y, 10) || i > 30)) {
        z.nx = x;
        z.nz = y;
        break;
      }
    }
  }
  outside(p: { x: number; z: number }, by = 0) {
    const z = this.zone;
    return z.on && Math.hypot(p.x - z.x, p.z - z.z) > z.r + by;
  }
  update(dt: number) {
    const z = this.zone,
      p = PHASES[this.phase],
      { sim, audio } = this.g;
    z.t -= dt;
    if (z.shrink) {
      const k = Math.min(1, 1 - z.t / this.dur);
      z.x = this.from.x + (z.nx - this.from.x) * k;
      z.z = this.from.z + (z.nz - this.from.z) * k;
      z.r = this.from.r + (z.nr - this.from.r) * k;
      if (z.t <= 0) {
        z.x = z.nx;
        z.z = z.nz;
        z.r = z.nr;
        this.next();
      }
    } else if (z.t <= 0 && p) {
      if (!z.on) {
        z.on = true;
        z.x = z.nx;
        z.z = z.nz;
        z.r = z.nr + 240;
      }
      this.from = { x: z.x, z: z.z, r: z.r };
      z.shrink = true;
      z.t = this.dur = p[1];
      z.dps = p[3];
      banner('The barrage moves in', 'Get inside the circle', 2800);
      audio.play('warn', null, 0.6);
      this.onPhase?.(this.phase);
    }
    fogU.uStorm.value.set(z.x, z.z, z.r, z.on ? 1 : 0);
    if (z.on) this.shells(dt);
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 1;
      const me = sim.player;
      for (const a of [...sim.actors])
        if (a.alive && !a.hidden && a.kind !== 'npc' && a.moveMode !== 'dive' && a.moveMode !== 'glide' && this.outside(a.pos))
          sim.damage(a, z.dps, { kind: 'zone' });
      const t = Math.max(0, Math.ceil(z.t));
      ui.ring.value = { text: z.shrink ? 'Barrage closing in' : 'Quiet for', t: t > 9999 ? 0 : t, danger: z.shrink };
      ui.shelled.value = !!me?.alive && !me.hidden && this.outside(me.pos);
    }
    const h = ui.circle.value;
    if (!h || Math.abs(h.r - z.r) > 0.4 || h.nx !== z.nx)
      ui.circle.value = { x: z.x, z: z.z, r: z.on ? z.r : 0, nx: z.nx, nz: z.nz, nr: this.phase < PHASES.length ? z.nr : 0 };
  }
  /** What one sees of the barrage: shells beyond the edge, as near to the camera as the edge lets them. */
  private shells(dt: number) {
    const { sim, rig, world } = this.g,
      z = this.zone,
      c = rig.cam.position,
      off = Math.hypot(c.x - z.x, c.z - z.z),
      gap = z.r - off;
    this.shellT -= dt;
    if (this.shellT > 0 || gap > 230) return;
    this.shellT = (gap < 0 ? 0.45 : 0.5 + (gap / 230) * 1.4) * (0.6 + R() * 0.8);
    for (let i = 0; i < 8; i++) {
      const q = Math.atan2(c.x - z.x, c.z - z.z) + (R() - 0.5) * (gap < 0 ? 3 : 1.6),
        r = gap < 0 ? 0 : 1,
        x = r ? z.x + Math.sin(q) * (z.r + 6 + R() * 60) : c.x + Math.sin(q) * (14 + R() * 60),
        y = r ? z.z + Math.cos(q) * (z.r + 6 + R() * 60) : c.z + Math.cos(q) * (14 + R() * 60);
      if (Math.hypot(x - z.x, y - z.z) < z.r + 5 || Math.abs(x) > 480 || Math.abs(y) > 480) continue;
      const at = v.set(x, world.physics.floor(x, 400, y, 0, 800) + 0.1, y).clone(),
        d = at.distanceTo(c);
      if (d < 90) sim.sfx('incoming', at, 0.6, 0.9 + R() * 0.2);
      sim.shots.later(d < 90 ? 0.9 : 0, () => sim.explode(null, at, 3.4 + R() * 1.6, 90, { quiet: true, props: 1.6 }));
      return;
    }
  }
  stop() {
    fogU.uStorm.value.w = 0;
  }
}
