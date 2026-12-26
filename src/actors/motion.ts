import * as THREE from 'three';
import type { Physics } from '../world/physics';
import type { Island, Surface } from '../world/island';
import type { Actor } from './actor';

export interface MoveEvents {
  land(a: Actor, speed: number, height: number): void;
  step(a: Actor, s: Surface): void;
  jump(a: Actor, second: boolean): void;
  splash(a: Actor, speed: number): void;
  glide(a: Actor, on: boolean): void;
}
export interface MoveWorld {
  physics: Physics;
  island: Island;
  events: MoveEvents;
  /** surface name of a building or prop under a body */ surfaceOf(a: Actor): Surface;
}
export const GRAVITY = 21;
const DIVE = 30,
  SINK = 4.6,
  GLIDE = 13.5;
const want = new THREE.Vector3();

/** Advance one actor's body by dt from its intent. */
export function stepActor(a: Actor, dt: number, w: MoveWorld) {
  const b = a.body,
    i = a.intent,
    v = b.vel,
    ev = w.events;
  const wasGround = b.grounded,
    wasSwim = b.swim;
  a.coyote -= dt;
  a.jumpBuf -= dt;
  a.rollCd -= dt;
  if (i.jump) a.jumpBuf = 0.13;
  if (b.grounded) {
    a.coyote = 0.12;
    a.airJumps = a.piece === 'knight' ? 1 : 0;
    a.fallFrom = b.pos.y;
  } else a.fallFrom = Math.max(a.fallFrom, b.pos.y);
  const stuck = a.helpless || !a.alive || a.frozenInput;
  let mx = stuck ? 0 : i.mx,
    mz = stuck ? 0 : i.mz;
  const ml = Math.hypot(mx, mz);
  if (ml > 1) {
    mx /= ml;
    mz /= ml;
  }
  const m = a.motion;
  if (m) {
    m.t += dt;
    m.tick?.(dt);
    if (m.kind === 'hover') {
      v.x += (mx * 5 - v.x) * Math.min(1, dt * 6);
      v.z += (mz * 5 - v.z) * Math.min(1, dt * 6);
      const g = w.physics.floor(b.pos.x, b.pos.y, b.pos.z, 0.5, 30);
      v.y = (g + 4.2 - b.pos.y) * 4;
    } else if (m.kind === 'leap') {
      v.y -= GRAVITY * dt;
    } else {
      v.x = m.vel.x;
      v.z = m.vel.z;
      if (m.kind === 'roll') {
        v.y = b.grounded ? Math.min(v.y, 0) : v.y - GRAVITY * dt;
        const k = Math.min(1, m.t / m.dur);
        v.x *= 1 - k * k * 0.55;
        v.z *= 1 - k * k * 0.55;
      } else v.y = m.vel.y;
    }
    const over = m.kind === 'leap' ? m.t > 0.18 && (b.grounded || b.swim || m.t > 4) : m.t >= m.dur;
    if (over) {
      a.motion = null;
      if (m.kind === 'dash') {
        v.x *= 0.45;
        v.z *= 0.45;
        if (v.y > 0) v.y *= 0.3;
      }
      m.end?.();
    }
  } else if (a.moveMode === 'dive' || a.moveMode === 'glide') {
    const dive = a.moveMode === 'dive',
      sp = dive ? 15 : GLIDE;
    v.x += (mx * sp - v.x) * Math.min(1, dt * (dive ? 1.6 : 2.4));
    v.z += (mz * sp - v.z) * Math.min(1, dt * (dive ? 1.6 : 2.4));
    const fast = dive && i.sprint ? 1.5 : 1;
    v.y += ((dive ? -DIVE * fast : -SINK) - v.y) * Math.min(1, dt * (dive ? 1.4 : 5));
    const g = w.physics.floor(b.pos.x, b.pos.y, b.pos.z, 1, 60, undefined);
    if ((dive && b.pos.y - Math.max(g, 0) < 38 && !(i.jumpHeld && b.pos.y - Math.max(g, 0) > 18)) || (dive && i.jump)) {
      a.moveMode = 'glide';
      ev.glide(a, true);
    }
  } else if (b.swim) {
    const sp = 3.5 * a.speed * (i.sprint ? 1.25 : 1);
    v.x += (mx * sp - v.x) * Math.min(1, dt * 5);
    v.z += (mz * sp - v.z) * Math.min(1, dt * 5);
    if (a.jumpBuf > 0 && !stuck) {
      v.y = 8.6;
      b.swim = false;
      b.pos.y += 0.3;
      a.jumpBuf = 0;
      ev.jump(a, false);
    }
  } else {
    const dot = ml > 0.01 ? (mx * Math.sin(a.yaw) + mz * Math.cos(a.yaw)) / Math.max(ml, 0.01) : 1;
    const sprinting = i.sprint && !i.ads && !i.fire && a.reloadT <= 0 && dot > 0.3;
    let sp = (sprinting ? a.info.sprint : a.info.run) * a.speed * (i.ads ? 0.62 : 1) * (i.crouch ? 0.5 : 1) * (dot < -0.2 ? 0.86 : 1);
    if (a.busy > 0) sp *= 0.55;
    if (a.chargeT > 0) sp *= 0.7;
    want.set(mx * sp, 0, mz * sp);
    const acc = b.grounded ? (ml > 0.01 ? 11 : 13) : 2.6;
    const k = Math.min(1, dt * acc);
    v.x += (want.x - v.x) * k;
    v.z += (want.z - v.z) * k;
    v.y -= GRAVITY * (v.y < 0 ? 1.15 : 1) * dt;
    if (v.y < -42) v.y = -42;
    if (b.grounded && v.y < -2) v.y = -2;
    if (a.jumpBuf > 0 && !stuck) {
      if (a.coyote > 0) {
        v.y = a.info.jump;
        b.grounded = false;
        a.coyote = 0;
        a.jumpBuf = 0;
        ev.jump(a, false);
      } else if (a.airJumps > 0) {
        a.airJumps--;
        v.y = a.info.jump * 0.92;
        if (ml > 0.1) {
          v.x = mx * sp;
          v.z = mz * sp;
        }
        a.jumpBuf = 0;
        a.fallFrom = b.pos.y;
        ev.jump(a, true);
      }
    } else if (!b.grounded && i.jump && a.airJumps <= 0 && v.y < 3) {
      const g = w.physics.floor(b.pos.x, b.pos.y, b.pos.z, 0.4, 40);
      if (b.pos.y - g > 4.5) {
        a.moveMode = 'glide';
        ev.glide(a, true);
      }
    }
  }
  const fall = -v.y,
    before = b.pos.y;
  w.physics.move(b, dt, a.kind === 'player');
  void before;
  if (b.pos.x > 506) b.pos.x = 506;
  if (b.pos.x < -506) b.pos.x = -506;
  if (b.pos.z > 506) b.pos.z = 506;
  if (b.pos.z < -506) b.pos.z = -506;
  if ((b.grounded || b.swim) && !(wasGround || wasSwim)) {
    const g = a.moveMode === 'glide' || a.moveMode === 'dive';
    if (g) {
      a.moveMode = 'ground';
      ev.glide(a, false);
    }
    if (b.swim) ev.splash(a, fall);
    else if (fall > 4.5) ev.land(a, fall, g ? 0 : a.fallFrom - b.pos.y);
    a.fallFrom = b.pos.y;
  }
  if (a.moveMode !== 'glide' && a.moveMode !== 'dive') a.moveMode = b.swim ? 'swim' : b.grounded || a.coyote > 0 ? 'ground' : 'air';
  const hs = Math.hypot(v.x, v.z);
  if (b.grounded && hs > 0.8 && !m) {
    a.stepAcc += hs * dt;
    const stride = hs > 6.4 ? 2.5 : hs > 3 ? 1.95 : 1.15;
    if (a.stepAcc > stride) {
      a.stepAcc = 0;
      ev.step(a, b.floor === 'ground' ? w.island.surface(b.pos.x, b.pos.z) : w.surfaceOf(a));
    }
  } else if (b.swim && hs > 0.5) {
    a.stepAcc += hs * dt;
    if (a.stepAcc > 2.4) {
      a.stepAcc = 0;
      ev.step(a, 'water');
    }
  }
}

/** Keep characters from standing inside each other. */
export function separate(list: Actor[]) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a.alive || a.motion?.ghost) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (!b.alive || b.motion?.ghost) continue;
      const dx = b.pos.x - a.pos.x,
        dz = b.pos.z - a.pos.z,
        r = a.body.r + b.body.r;
      if (Math.abs(dx) > r || Math.abs(dz) > r || Math.abs(b.pos.y - a.pos.y) > 1.6) continue;
      const d = Math.hypot(dx, dz);
      if (d >= r || d < 1e-4) continue;
      const push = (r - d) * 0.5,
        wa = a.kind === 'boss' || a.kind === 'npc' ? 0 : b.kind === 'boss' || b.kind === 'npc' ? 2 : 1,
        wb = 2 - wa;
      a.pos.x -= (dx / d) * push * wa;
      a.pos.z -= (dz / d) * push * wa;
      b.pos.x += (dx / d) * push * wb;
      b.pos.z += (dz / d) * push * wb;
    }
  }
}
