import * as THREE from 'three';
import { BLOW, type Actor } from '../actors/actor';
import type { Mat } from '../data/props';
import { WEAPONS } from '../data/weapons';
import type { Shape } from '../world/physics';
import { SUPPORT_COST, type Sim, type Structure } from './sim';

interface Timed {
  t: number;
  dur: number;
  tick: (dt: number, t: number) => void;
  end?: () => void;
}
/** Cover, guns and mines that somebody put there for a while. */
export interface Placed extends Structure {
  what: 'barricade' | 'sandbags' | 'post' | 'claymore';
  mesh: THREE.Object3D;
  shapes: Shape[];
  life: number;
  age: number;
  /** resting height, and how deep it starts */ y: number;
  rise: number;
  tick?: (dt: number) => void;
  hurt(amount: number, by: Actor | null, at: THREE.Vector3): void;
}
const v = new THREE.Vector3(),
  w = new THREE.Vector3(),
  q = new THREE.Quaternion(),
  UP = new THREE.Vector3(0, 1, 0);
const HOOK = 34;

/** Everything on Q, F and X, and the moves anybody can do. */
export class Abilities {
  private timed: Timed[] = [];
  readonly placed: Placed[] = [];
  constructor(private sim: Sim) {}
  clear() {
    this.timed.length = 0;
    for (const c of [...this.placed]) this.drop(c, false);
  }
  run(dur: number, tick: Timed['tick'], end?: () => void) {
    this.timed.push({ t: 0, dur, tick, end });
  }
  ready(a: Actor, s: 'q' | 'f' | 'x') {
    if (!a.hero) return false;
    if (s === 'x') return a.ult >= SUPPORT_COST;
    if (s === 'q' && (a.hero.q.charges ?? 1) > 1) return a.charges > 0;
    return a.cool[s] <= 0;
  }

  // ---------------------------------------------------------------- moves anybody can do
  roll(a: Actor) {
    if (a.rollCd > 0 || a.motion || !a.body.grounded) return false;
    const d = this.dir(a);
    a.motion = {
      kind: 'roll',
      t: 0,
      dur: 0.56,
      vel: d.multiplyScalar(8.6 * Math.max(0.85, a.info.run / 5.3)),
      ghost: false,
      tick: () => {
        if (a.motion) a.motion.ghost = a.motion.t > 0.05 && a.motion.t < 0.34;
      },
    };
    a.rollCd = 1.05;
    a.busy = a.drawT = 0;
    if (this.sim.heard(a, 30)) this.sim.sfx('roll', a.pos, a === this.sim.player ? 0.5 : 0.35);
    return true;
  }
  /** Out of a sprint, feet first. */
  slide(a: Actor) {
    if (a.motion || !a.body.grounded || a.rollCd > 0.4) return false;
    const s = Math.hypot(a.vel.x, a.vel.z);
    if (s < a.info.run * 1.02) return false;
    v.set(a.vel.x / s, 0, a.vel.z / s);
    a.motion = { kind: 'slide', t: 0, dur: 0.72, vel: v.clone().multiplyScalar(Math.max(9.4, s * 1.22)), ghost: false };
    a.rollCd = 0.9;
    if (this.sim.heard(a, 35)) {
      const g = this.sim.world.island.surface(a.pos.x, a.pos.z);
      this.sim.sfx('slide', a.pos, 0.55);
      this.sim.fx.dust(a.pos, g, 4, 1.1);
    }
    return true;
  }
  /** The butt of the weapon, or worse if they have not noticed. */
  melee(a: Actor) {
    if (a.meleeT > 0 || (a.motion && a.motion.kind !== 'slide') || a.moveMode === 'swim' || a.moveMode === 'glide' || a.moveMode === 'dive')
      return false;
    const sim = this.sim;
    a.meleeT = BLOW;
    a.reloadT = a.drawT = a.burst = 0;
    a.emote = null;
    if (a.tool === 'spade') a.view?.gesture('swing', 1.1, 0.05);
    if (sim.heard(a, 25)) sim.sfx('swing', a.pos, 0.55);
    // a short step towards whoever it is meant for
    const t = this.reach(a, 3);
    if (t && a.body.grounded) {
      w.subVectors(t.pos, a.pos).setY(0).normalize();
      a.vel.x += w.x * 3.4;
      a.vel.z += w.z * 3.4;
    }
    this.run(
      0.2,
      () => {},
      () => {
        if (!a.alive || a.helpless) return;
        const t = this.reach(a, 2.2);
        if (t) {
          const back = t.facing(v).dot(w.subVectors(t.pos, a.pos).setY(0).normalize()) > 0.35,
            quiet = back && !t.alert && t.kind !== 'boss',
            at = t.centre(new THREE.Vector3());
          sim.damage(t, quiet ? 400 : back ? 90 : 55, {
            src: a,
            kind: 'melee',
            at,
            knock: w.clone().multiplyScalar(3.4).setY(0.6),
            pierceShield: quiet,
          });
          sim.fx.hit(at, w, t.shield > 0);
          sim.sfx('melee', at, 0.8);
          return;
        }
        // or a wall, or a thing
        const e = a.eye(new THREE.Vector3()),
          h = sim.world.physics.raycast(e, a.facing(w), 1.7);
        if (h?.shape) sim.hitShape(h.shape, 30, a, h.point.clone());
        if (h) sim.sfx(h.shape?.mat === 'wood' ? 'impact_wood' : 'impact_stone', h.point, 0.5);
      },
    );
    return true;
  }
  private reach(a: Actor, r: number) {
    let b: Actor | null = null,
      best = 9;
    const f = a.facing(new THREE.Vector3());
    for (const t of this.sim.enemies(a, a.pos, r)) {
      if (t.untouchable || Math.abs(t.pos.y - a.pos.y) > 1.5) continue;
      const d = a.dist(t.pos),
        k = ((t.pos.x - a.pos.x) * f.x + (t.pos.z - a.pos.z) * f.z) / (d || 1);
      if ((k > 0.45 || d < 0.9) && d < best) {
        best = d;
        b = t;
      }
    }
    return b;
  }
  /** Where the feet want to go, or straight ahead. */
  private dir(a: Actor) {
    const i = a.intent;
    return Math.hypot(i.mx, i.mz) > 0.2 ? new THREE.Vector3(i.mx, 0, i.mz).normalize() : a.facing(new THREE.Vector3());
  }

  // ---------------------------------------------------------------- casting
  cast(a: Actor, s: 'q' | 'f' | 'x'): boolean {
    const sim = this.sim;
    if (
      !a.hero ||
      !a.alive ||
      a.helpless ||
      (a.moveMode === 'glide' && (s === 'q' || a.hero.id !== 'icarus')) ||
      a.moveMode === 'dive' ||
      a.moveMode === 'swim' ||
      a.motion ||
      a.meleeT > 0
    )
      return false;
    const info = a.hero[s];
    if (!this.ready(a, s)) {
      if (a === sim.player) sim.on.emit('blocked', a, s === 'x' ? `${info.name}: not earned yet` : `${info.name}: not ready`);
      return false;
    }
    const why = this[s === 'q' ? 'castQ' : s === 'f' ? 'castF' : 'castX'](a);
    if (why) {
      if (a === sim.player) sim.on.emit('blocked', a, why);
      return false;
    }
    a.emote = null;
    if (!(s === 'q' && a.hero.id === 'drac') && s !== 'f') a.status.delete('ghost');
    if (s === 'x') a.ult = 0;
    else if (s === 'q' && (a.hero.q.charges ?? 1) > 1) {
      if (a.charges === a.hero.q.charges) a.cool.q = a.hero.q.cd;
      a.charges--;
    } else a.cool[s] = info.cd;
    sim.on.emit('ability', a, s);
    if (s === 'x') {
      a.view?.gesture('call', 1.5);
      if (sim.heard(a, 40)) sim.sfx('radio', a.pos, a === sim.player ? 0.8 : 0.5);
    }
    return true;
  }
  private castQ(a: Actor): string | void {
    const sim = this.sim;
    switch (a.hero!.id) {
      case 'mulan':
        return this.dash(a, 15, 0.34, 0.24);
      case 'hood':
        sim.thrown.throw(a, 'sensor');
        return;
      case 'red':
        sim.thrown.throw(a, 'charge');
        return;
      case 'nemo':
        return this.hook(a);
      case 'drac':
        sim.status(a, 'ghost', 4, 0, a);
        sim.sfx('ghost', a.pos, 0.6);
        return;
      case 'frost':
        return this.claymore(a);
      case 'henry':
        return this.ram(a);
      case 'bunyan':
        return this.cover(a, 'sandbags');
      case 'icarus':
        return this.lift(a);
    }
  }
  private castF(a: Actor): string | void {
    const sim = this.sim;
    switch (a.hero!.id) {
      case 'mulan':
        sim.thrown.throw(a, 'frag');
        return;
      case 'hood':
        sim.thrown.throw(a, 'smoke');
        return;
      case 'red':
        sim.thrown.throw(a, 'flash');
        return;
      case 'nemo':
        sim.status(a, 'brace', 6, 0, a);
        sim.sfx('brace', a.pos, 0.6);
        return;
      case 'drac': {
        if (a.hp >= a.maxHp) return 'Health is already full';
        a.view?.left('drink', 0.8);
        sim.sfx('medkit', a.pos, 0.6);
        let acc = 0;
        this.run(3, (dt) => {
          acc += (40 / 3) * dt;
          if (acc >= 2) {
            sim.heal(a, Math.floor(acc), true);
            acc -= Math.floor(acc);
          }
        });
        return;
      }
      case 'frost':
        sim.thrown.throw(a, 'cold');
        return;
      case 'henry':
        return this.cover(a, 'barricade');
      case 'bunyan':
        return this.post(a);
      case 'icarus':
        a.view?.left('throw_l', 1.6);
        sim.support.hunter(a);
        return;
    }
  }
  private castX(a: Actor): string | void {
    const sim = this.sim,
      up = sim.support,
      at = a.intent.aim.clone(),
      far = a.dist(at),
      dir = a.facing(new THREE.Vector3());
    // a call for support needs a place somewhere in front, not the sky
    const spot = (max: number) => {
      const d = Math.min(max, Math.max(6, far)),
        y = Math.atan2(at.x - a.pos.x, at.z - a.pos.z);
      return at.set(a.pos.x + Math.sin(y) * d, at.y, a.pos.z + Math.cos(y) * d);
    };
    switch (a.hero!.id) {
      case 'mulan':
        sim.on.emit('raise', a, a.pos.clone(), 2, 25);
        return;
      case 'hood':
        up.mortar(a, spot(130));
        return;
      case 'red':
        up.strafe(a, spot(130), dir);
        return;
      case 'nemo':
        up.missile(a, spot(170));
        return;
      case 'drac': {
        for (const t of sim.enemies(a, a.pos, 45)) sim.status(t, 'lost', 7, 0, a);
        sim.fx.marks.add('ring', a.pos.x, a.pos.z, 1, '#b9c6d6', 0.8, { grow: 56, alpha: 0.6, fade: 0.5 });
        sim.sfx('blackout', a.pos, 0.9);
        return;
      }
      case 'frost': {
        sim.status(a, 'watch', 10, 0, a);
        let t0 = 0;
        this.run(10, (dt) => {
          if ((t0 -= dt) > 0 || !a.alive) return;
          t0 = 0.4;
          const f = a.facing(v);
          for (const t of sim.enemies(a, a.pos, 110)) {
            const d = a.dist(t.pos);
            if (((t.pos.x - a.pos.x) * f.x + (t.pos.z - a.pos.z) * f.z) / (d || 1) > 0.55) sim.status(t, 'mark', 0.7, 0, a);
          }
        });
        return;
      }
      case 'henry':
        up.barrage(a, dir);
        return;
      case 'bunyan':
        up.firebreak(a, dir);
        return;
      case 'icarus':
        up.gunship(a);
        return;
    }
  }

  // ---------------------------------------------------------------- moving
  dash(a: Actor, speed: number, dur: number, ghost: number) {
    const d = this.dir(a);
    a.motion = {
      kind: 'dash',
      t: 0,
      dur,
      vel: d.multiplyScalar(speed),
      ghost: true,
      tick: () => {
        if (a.motion && a.motion.t > ghost) a.motion.ghost = false;
      },
    };
    a.vel.y = Math.max(0, a.vel.y);
    a.busy = a.drawT = 0;
    this.sim.fx.dust(a.pos, this.sim.world.island.surface(a.pos.x, a.pos.z), 4, 1.3);
    if (this.sim.heard(a, 40)) this.sim.sfx('rush', a.pos, 0.6);
  }
  ram(a: Actor) {
    const sim = this.sim,
      seen = new Set<number>(),
      d = this.dir(a);
    a.motion = {
      kind: 'dash',
      t: 0,
      dur: 0.62,
      vel: d.clone().multiplyScalar(14),
      ghost: false,
      tick: () => {
        for (const t of [...sim.enemies(a, w.copy(a.pos).addScaledVector(d, 0.6), 1.5)]) {
          if (seen.has(t.id) || Math.abs(t.pos.y - a.pos.y) > 1.8) continue;
          seen.add(t.id);
          const c = t.centre(new THREE.Vector3());
          sim.damage(t, 58 * a.dmgMul, { src: a, kind: 'ability', ability: 'q', at: c, knock: d.clone().multiplyScalar(11).setY(3.4) });
          sim.status(t, 'stun', 0.9, 0, a);
          sim.sfx('ram', c, 0.9);
          if (a === sim.player) sim.fx.onShake?.(c, 0.35);
        }
        sim.hitShapes(
          a,
          v
            .copy(a.pos)
            .addScaledVector(d, 0.9)
            .setY(a.pos.y + 0.9),
          0.9,
          12,
        );
      },
    };
    a.busy = a.drawT = 0;
    sim.fx.dust(a.pos, sim.world.island.surface(a.pos.x, a.pos.z), 6, 1.6);
    sim.sfx('rush', a.pos, 0.8, 0.8);
  }
  /** Pulls to wherever the hook holds. */
  private hook(a: Actor): string | void {
    const sim = this.sim,
      e = a.eye(new THREE.Vector3()),
      d = a.intent.aim.clone().sub(e).normalize(),
      h = sim.world.physics.raycast(e, d, HOOK);
    if (!h || h.dist < 4) return 'Nothing there for the hook to hold';
    const at = h.point.clone(),
      goal = at.clone().addScaledVector(h.normal, 0.75);
    if (h.normal.y < 0.5) goal.y -= 0.7;
    const hand = new THREE.Vector3(),
      len = goal.distanceTo(a.pos),
      wait = 0.14 + h.dist / 160;
    a.view?.left('hook', 1.2);
    sim.sfx('linegun', a.pos, 0.8);
    // the hook flies first
    this.run(
      wait,
      (_dt, t) => {
        a.centre(hand);
        sim.fx.ribbons.add(hand, w.lerpVectors(hand, at, Math.min(1, t / wait)), 0.012, 0.012, '#1b1d1c', 0.05, 1, 1, true);
      },
      () => {
        if (!a.alive || a.motion || a.helpless) return;
        sim.sfx('hookhit', at, 0.8);
        sim.fx.impact(
          at,
          h.normal.y > 0.5 ? UP : w.copy(d).negate(),
          h.kind === 'ground' ? 'ground' : 'stone',
          sim.world.island.surface(at.x, at.z),
          0.8,
        );
        const sp = 23;
        a.body.grounded = false;
        a.motion = {
          kind: 'pull',
          t: 0,
          dur: len / sp + 0.5,
          vel: new THREE.Vector3(),
          ghost: false,
          tick: () => {
            const m = a.motion;
            if (!m) return;
            w.subVectors(goal, a.pos);
            const l = w.length();
            m.vel.copy(w).setLength(Math.min(sp, 6 + m.t * 90));
            a.centre(hand);
            sim.fx.ribbons.add(hand, at, 0.012, 0.012, '#1b1d1c', 0.05, 1, 1, true);
            // there, or stuck on something
            if (l < 1.1 || (m.t > 0.25 && Math.hypot(a.vel.x, a.vel.y, a.vel.z) < 1)) m.dur = 0;
          },
          end: () => {
            a.vel.set(d.x * 3.4, 6.4, d.z * 3.4);
            a.fallFrom = a.pos.y;
            a.body.grounded = false;
          },
        };
      },
    );
  }
  private lift(a: Actor): string | void {
    const sim = this.sim,
      e = a.eye(new THREE.Vector3()),
      over = sim.world.physics.raycast(e, UP, 22),
      top = Math.min(17, (over?.dist ?? 22) - 1.6);
    if (top < 6) return 'No room overhead';
    const d = this.dir(a).multiplyScalar(4),
      dur = top / 13 + 0.2;
    a.body.grounded = false;
    a.motion = {
      kind: 'lift',
      t: 0,
      dur,
      vel: new THREE.Vector3(d.x, 0, d.z),
      ghost: false,
      tick: () => {
        const m = a.motion;
        if (m) m.vel.y = 13 * Math.min(1, m.t * 5);
      },
      end: () => {
        a.vel.set(d.x * 1.6, 4, d.z * 1.6);
        a.fallFrom = a.pos.y - 100;
        a.moveMode = 'glide';
        sim.sfx('canopy', a.pos, 0.7);
      },
    };
    sim.support.lift(a, dur);
    sim.fx.dust(a.pos, sim.world.island.surface(a.pos.x, a.pos.z), 10, 2.4);
  }

  // ---------------------------------------------------------------- putting things up
  private spotAhead(a: Actor, dist: number, over = false): THREE.Vector3 | null {
    const f = a.facing(new THREE.Vector3()),
      ph = this.sim.world.physics,
      e = over ? a.eye(new THREE.Vector3()) : a.centre(new THREE.Vector3());
    const p = a.pos.clone().addScaledVector(f, dist);
    if (!over && !ph.clear(e, v.copy(p).setY(e.y))) return null;
    const y = ph.floor(p.x, a.pos.y, p.z, 1.3, 2.4);
    if (Math.abs(y - a.pos.y) > 1.5 || y < -0.2) return null;
    // over the top of something low, down to the far side of it
    if (over && !(ph.clear(e, v.copy(p).setY(y + 1.25)) && ph.clear(v, w.copy(p).setY(y + 0.3)))) return null;
    return p.setY(y);
  }
  private put(
    a: Actor,
    what: Placed['what'],
    names: string[],
    at: THREE.Vector3,
    yaw: number,
    hp: number,
    life: number,
    mat: Mat,
    rise: number,
  ): Placed {
    const W = this.sim.world,
      g = new THREE.Group();
    for (const n of names) {
      const m = new THREE.Mesh(W.scenery.geometry(n).meshes[0], W.solidMat);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    g.position.copy(at);
    g.rotation.y = yaw;
    // it stands the way the ground does
    if (at.y < W.island.field.at(at.x, at.z) + 0.1) {
      W.island.field.normal(at.x, at.z, w);
      if (w.y > 0.75) g.quaternion.premultiply(q.setFromUnitVectors(UP, w));
    }
    const c: Placed = {
      structure: true,
      what,
      hp,
      maxHp: hp,
      mat,
      team: a.team,
      owner: a,
      mesh: g,
      shapes: [],
      life,
      age: 0,
      y: at.y,
      rise,
      hurt: (n) => {
        c.hp -= n;
        if (c.hp <= 0) this.drop(c, true);
      },
    };
    this.sim.root.add(g);
    this.placed.push(c);
    return c;
  }
  /** Low enough to shoot over. */
  cover(a: Actor, what: 'barricade' | 'sandbags'): string | void {
    const at = this.spotAhead(a, what === 'barricade' ? 1.35 : 1.6);
    if (!at) return 'No room for it here';
    const bags = what === 'sandbags',
      c = this.put(
        a,
        what,
        [bags ? 'blow_w' : 'barricade'],
        at,
        a.yaw,
        (bags ? 480 : 650) * (a.hero?.id === 'bunyan' ? 2 : 1),
        bags ? 45 : 20,
        bags ? 'cloth' : 'metal',
        bags ? 1.1 : 1.25,
      ),
      ph = this.sim.world.physics;
    q.setFromAxisAngle(UP, a.yaw);
    if (bags) c.shapes.push(ph.addBox(v.set(at.x, at.y + 0.56, at.z), new THREE.Vector3(2, 0.6, 0.26), q, 'cloth', c));
    else {
      const f = a.facing(new THREE.Vector3()),
        s = new THREE.Vector3(f.z, 0, -f.x);
      c.shapes.push(ph.addBox(v.set(at.x, at.y + 0.63, at.z), new THREE.Vector3(0.76, 0.64, 0.06), q, 'metal', c));
      for (const k of [-1, 1]) {
        q.setFromAxisAngle(UP, a.yaw + k * 0.489);
        c.shapes.push(
          ph.addBox(
            v
              .copy(at)
              .addScaledVector(s, k * 1.05)
              .addScaledVector(f, -0.155)
              .setY(at.y + 0.63),
            new THREE.Vector3(0.32, 0.64, 0.06),
            q,
            'metal',
            c,
          ),
        );
      }
    }
    this.sim.fx.dust(at, this.sim.world.island.surface(at.x, at.z), 7, 1.5);
    this.sim.sfx(bags ? 'sandbags' : 'barricade', at, 0.8);
    a.view?.left('push', 1.8);
  }
  /** A gun that looks for targets by itself. */
  post(a: Actor): string | void {
    const at = this.spotAhead(a, 1.5) ?? this.spotAhead(a, 2.5, true),
      sim = this.sim;
    if (!at) return 'No room for it here';
    const c = this.put(a, 'post', ['post_base', 'post_gun'], at, a.yaw, 260, 18, 'metal', 1.1),
      gun = c.mesh.children[1],
      w0 = WEAPONS.mg;
    gun.position.y = 0.68;
    c.shapes.push(sim.world.physics.addCylinder(at.x, at.y, at.z, 0.34, 1.05, 'metal', c));
    let aim: Actor | null = null,
      look = 0.7,
      wait = 0.8,
      n = 0,
      yaw = 0,
      pitch = 0;
    const eye = at.clone().setY(at.y + 1);
    c.tick = (dt) => {
      look -= dt;
      wait -= dt;
      if (look <= 0) {
        look = 0.3;
        if (
          aim &&
          (!aim.alive || aim.has('ghost') || sim.zones.veiled(eye, aim.centre(v)) || !sim.world.physics.clear(eye, v, c.shapes[0]))
        )
          aim = null;
        if (!aim) {
          let best = 1e9;
          for (const t of sim.enemies(a, at, 55)) {
            if (t.kind === 'npc' || t.has('ghost') || sim.zones.veiled(eye, t.centre(v)) || !sim.world.physics.clear(eye, v, c.shapes[0]))
              continue;
            const k = t.dist(at);
            if (k < best) {
              best = k;
              aim = t;
            }
          }
          if (aim) sim.sfx('post_lock', at, 0.5);
        }
      }
      let on = false;
      if (aim) {
        aim.centre(w).addScaledVector(aim.vel, aim.dist(at) / w0.speed);
        const dx = w.x - eye.x,
          dz = w.z - eye.z,
          y = Math.atan2(dx, dz) - c.mesh.rotation.y,
          p = -Math.atan2(w.y - eye.y, Math.hypot(dx, dz)),
          off = Math.atan2(Math.sin(y - yaw), Math.cos(y - yaw));
        yaw += THREE.MathUtils.clamp(off, -dt * 3.4, dt * 3.4);
        pitch += THREE.MathUtils.clamp(p - pitch, -dt * 2, dt * 2);
        on = Math.abs(off) < 0.07;
      } else yaw += Math.sin(c.age * 0.9) * dt * 0.3;
      gun.rotation.set(pitch, yaw, 0, 'YXZ');
      if (on && wait <= 0 && c.age > 0.7) {
        wait = ++n % 7 === 0 ? 0.55 : 1 / 11;
        const at0 = new THREE.Vector3(0, 0.24, 1.02),
          dir = new THREE.Vector3(0, 0, 1).applyEuler(gun.rotation).applyQuaternion(c.mesh.quaternion).normalize();
        c.mesh.updateMatrixWorld(true);
        gun.localToWorld(at0);
        dir.x += (Math.random() - 0.5) * 0.035;
        dir.y += (Math.random() - 0.5) * 0.02;
        dir.z += (Math.random() - 0.5) * 0.035;
        const s = sim.shots.launch(a, w0, at0, dir.normalize().multiplyScalar(w0.speed), w0.dmg * a.dmgMul);
        s.ability = 'f';
        sim.fx.muzzle(at0, dir, { size: 1.1 });
        if (n % 3 === 1) sim.sfx('gun_lmg', at0, 0.7);
        if (n % 7 === 1) sim.noise(at0, 90, a);
      }
    };
    sim.sfx('post_up', at, 0.8);
    sim.fx.dust(at, sim.world.island.surface(at.x, at.z), 5, 1.2);
    a.view?.left('push', 1.8);
  }
  claymore(a: Actor): string | void {
    const at = this.spotAhead(a, 0.85),
      sim = this.sim;
    if (!at) return 'No room for it here';
    const mine = this.placed.filter((p) => p.what === 'claymore' && p.owner === a);
    if (mine.length >= 3) this.drop(mine[0], false);
    const c = this.put(a, 'claymore', [], at, a.yaw, 1, 150, 'metal', 0),
      f = a.facing(new THREE.Vector3());
    let m: THREE.Mesh | null = null;
    c.tick = () => {
      if (!m) {
        m = sim.fx.flying.take('claymore', 1.1);
        if (m) c.mesh.add(m.removeFromParent());
      }
      if (c.age < 0.9) return;
      for (const t of sim.enemies(a, at, 3.4)) {
        if (Math.abs(t.pos.y - at.y) > 1.6 || t.kind === 'npc') continue;
        const d = Math.max(0.2, t.dist(at)),
          k = ((t.pos.x - at.x) * f.x + (t.pos.z - at.z) * f.z) / d;
        if (k < 0.35 && d > 1) continue;
        c.hp = 0;
        this.drop(c, false);
        const p = at.clone().setY(at.y + 0.3);
        sim.sfx('claymore', p, 1);
        sim.shots.later(0.12, () => {
          sim.explode(a, p, 2.6, 34 * a.dmgMul, { ability: 'q' });
          for (const o of [...sim.enemies(a, at, 6.5)]) {
            const e = o.dist(at),
              g = ((o.pos.x - at.x) * f.x + (o.pos.z - at.z) * f.z) / (e || 1);
            if (g > 0.4 && sim.world.physics.clear(p, o.centre(v)))
              sim.damage(o, 96 * a.dmgMul * (1 - e / 11), {
                src: a,
                kind: 'blast',
                ability: 'q',
                at: o.centre(new THREE.Vector3()),
                dir: f,
              });
          }
        });
        return;
      }
    };
    c.mesh.userData.give = () => {
      if (m) sim.fx.flying.give(m);
    };
    sim.sfx('claymore_set', at, 0.6);
    a.view?.left('interact', 2.2);
  }
  drop(c: Placed, burst: boolean) {
    const i = this.placed.indexOf(c);
    if (i < 0) return;
    this.placed.splice(i, 1);
    for (const s of c.shapes) {
      if (burst) this.sim.fx.shatter(new THREE.Vector3(s.x, s.y, s.z), 1, c.mat);
      this.sim.world.physics.remove(s);
    }
    if (burst) this.sim.sfx(c.mat === 'metal' ? 'break_metal' : 'break_stone', c.mesh.position, 0.8);
    (c.mesh.userData.give as (() => void) | undefined)?.();
    c.mesh.removeFromParent();
  }

  /** Whoever is nearest to the line of sight. */
  inSight(a: Actor, r: number, cos: number) {
    const e = a.eye(new THREE.Vector3()),
      d = a.intent.aim.clone().sub(e).normalize();
    let b: Actor | null = null,
      s = cos;
    for (const t of this.sim.enemies(a, a.pos, r)) {
      const c = t.centre(new THREE.Vector3()),
        k = c.clone().sub(e).normalize().dot(d);
      if (k > s && this.sim.world.physics.clear(e, c)) {
        s = k;
        b = t;
      }
    }
    return b;
  }
  update(dt: number) {
    for (let i = this.timed.length - 1; i >= 0; i--) {
      const t = this.timed[i];
      t.t += dt;
      t.tick(dt, t.t);
      if (t.t >= t.dur) {
        this.timed.splice(this.timed.indexOf(t), 1);
        t.end?.();
      }
    }
    for (const c of [...this.placed]) {
      c.age += dt;
      // up out of the ground in a moment, and down again at the end
      const k = Math.min(1, c.age / 0.28),
        up = 1 - (1 - k) ** 3,
        out = Math.min(1, Math.max(0, (c.life - c.age) / 0.5));
      c.mesh.position.y = c.y - (1 - up * out) * c.rise;
      c.tick?.(dt);
      if (c.age >= c.life) this.drop(c, false);
    }
  }
}
