import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { WEAPONS } from '../data/weapons';
import { Airway } from '../world/airway';
import { bladeless, dim, Whirl } from '../world/whirl';
import type { Sim } from './sim';

interface Craft {
  mesh: THREE.Object3D;
  blades?: Whirl[];
  t: number;
  /** false when it is gone */ fly: (c: Craft, dt: number) => boolean;
  /** what one hears while it is there, and how loud */ loop?: [string, number];
  key?: string;
}
let made = 0;
const v = new THREE.Vector3(),
  w = new THREE.Vector3(),
  d = new THREE.Vector3(),
  q = new THREE.Quaternion(),
  UP = new THREE.Vector3(0, 1, 0);
const WARN = '#e8d9a8',
  HOT = '#ff5b3d';

/** What comes from further away: shells, aircraft and drones. */
export class Support {
  private craft: Craft[] = [];
  constructor(private sim: Sim) {}
  clear() {
    for (const c of this.craft) c.mesh.removeFromParent();
    this.craft.length = 0;
  }
  private model(...names: string[]) {
    const W = this.sim.world,
      g = new THREE.Group();
    for (const n of names) {
      const shape = W.scenery.geometry(n).meshes[0],
        o = new THREE.Mesh(n === 'heli' ? bladeless(n, shape) : shape, W.solidMat);
      o.castShadow = true;
      g.add(o);
    }
    this.sim.root.add(g);
    return g;
  }
  private floor(x: number, z: number, y = 200) {
    return this.sim.world.physics.floor(x, y, z, 0, 400);
  }
  private color(a: Actor) {
    return this.sim.player && a.hostile(this.sim.player) ? HOT : WARN;
  }
  update(dt: number) {
    const sim = this.sim;
    for (let i = this.craft.length - 1; i >= 0; i--) {
      const c = this.craft[i];
      c.t += dt;
      if (c.blades) {
        dim(sim.world.sky.sun.intensity);
        c.blades.forEach((b, k) => (b.spin = -c.t * (k ? 30 : 20)));
      }
      if (c.fly(c, dt)) {
        if (c.loop) sim.on.emit('hum', (c.key ??= `craft${made++}`), c.loop[0], c.mesh.position, c.loop[1], 1);
        continue;
      }
      c.mesh.removeFromParent();
      this.craft.splice(i, 1);
    }
  }
  /** One shell comes down after `wait` seconds. */
  shell(a: Actor | null, x: number, z: number, r: number, dmg: number, wait: number, mark = true) {
    const sim = this.sim,
      y = this.floor(x, z),
      at = new THREE.Vector3(x, y + 0.1, z);
    sim.danger(at, r + 1.5, wait, a);
    if (mark)
      sim.fx.marks.add('target', x, z, r * 0.8, a ? this.color(a) : HOT, wait, {
        alpha: 0.5,
        y: y > sim.world.valley.field.at(x, z) + 0.3 ? y : undefined,
      });
    sim.shots.later(Math.max(0, wait - 0.9), () => sim.sfx('incoming', at, 0.8, 0.92 + Math.random() * 0.16));
    // what one sees of it: a dark streak in the last instant
    sim.shots.later(Math.max(0, wait - 0.12), () =>
      sim.fx.ribbons.add(v.set(x + 5, y + 46, z + 3), w.set(x + 0.6, y + 5, z + 0.4), 0.05, 0.09, '#2a2927', 0.12, 1, 0.8, true),
    );
    sim.shots.later(wait, () => sim.explode(a, at, r, dmg, { ability: 'x' }));
  }
  mortar(a: Actor, at: THREE.Vector3) {
    const sim = this.sim,
      R = 8;
    sim.fx.marks.add('ring', at.x, at.z, R + 2.5, this.color(a), 5.4, { alpha: 0.7 });
    sim.sfx('mortar_far', a.pos, 0.7);
    for (let i = 0; i < 8; i++) {
      const an = i * 2.4 + Math.random() * 0.5,
        r = i ? Math.sqrt(i / 8) * R : 0;
      this.shell(a, at.x + Math.sin(an) * r, at.z + Math.cos(an) * r, 4, 72 * a.dmgMul, 1.8 + i * 0.42, false);
    }
    sim.danger(at, R + 4, 5, a);
  }
  /** Shells walk forward from where one stands. */
  barrage(a: Actor, dir: THREE.Vector3) {
    const side = new THREE.Vector3(dir.z, 0, -dir.x);
    for (let i = 0; i < 13; i++)
      for (let k = -1; k <= 1; k++) {
        const f = 9 + i * 4.8 + (k ? 1.6 : 0),
          x = a.pos.x + dir.x * f + side.x * k * 5,
          z = a.pos.z + dir.z * f + side.z * k * 5;
        this.shell(a, x, z, 3.8, 66 * a.dmgMul, 1.5 + i * 0.3 + Math.random() * 0.12, i < 1);
      }
    const mid = v.copy(a.pos).addScaledVector(dir, 38);
    this.sim.fx.marks.add('lane', mid.x, mid.z, 31, this.color(a), 5.2, { rot: Math.atan2(dir.x, dir.z), wide: 0.24, alpha: 0.55 });
    this.sim.sfx('mortar_far', a.pos, 0.8);
  }
  /** A jet empties its cannon along a line through `at`. */
  strafe(a: Actor, at: THREE.Vector3, dir: THREE.Vector3) {
    const sim = this.sim,
      L = 46,
      n = 22,
      T = 1.7,
      side = new THREE.Vector3(dir.z, 0, -dir.x),
      g = this.floor(at.x, at.z),
      rot = Math.atan2(dir.x, dir.z);
    sim.fx.marks.add('lane', at.x, at.z, L / 2, this.color(a), T + 0.9, { rot, wide: 0.12, alpha: 0.65 });
    for (let i = 0; i < 5; i++)
      sim.danger(new THREE.Vector3(at.x + dir.x * (i / 4 - 0.5) * L, g, at.z + dir.z * (i / 4 - 0.5) * L), 5.5, T + 0.8, a);
    sim.sfx('jet', at, 1);
    const mesh = this.model('jet'),
      V = 118;
    // over the start of the line when the first rounds land there
    const pose = (t: number) => {
      const s = (t - T) * V - L / 2 - 95;
      mesh.position.set(at.x + dir.x * s, g + 58 + Math.max(0, s) * 0.22, at.z + dir.z * s);
      mesh.rotation.set(s < -20 ? 0.24 : Math.max(-0.35, 0.24 - (s + 20) * 0.006), rot, 0, 'YXZ');
    };
    pose(0);
    let shot = 0;
    this.craft.push({
      mesh,
      t: 0,
      fly: (c) => {
        pose(c.t);
        while (shot < n && c.t > T + (shot / n) * 0.75) {
          const f = (shot / (n - 1) - 0.5) * L,
            o = (Math.random() - 0.5) * 3.2,
            x = at.x + dir.x * f + side.x * o,
            z = at.z + dir.z * f + side.z * o,
            p = new THREE.Vector3(x, this.floor(x, z, g + 45) + 0.05, z);
          w.copy(mesh.position).addScaledVector(dir, 8);
          sim.fx.tracer(d.lerpVectors(w, p, 0.35).clone(), p, 2.2);
          sim.splash(a, p, 2.7, 46 * a.dmgMul, { kind: 'blast', ability: 'x', falloff: 0.4, props: 3 });
          sim.fx.impact(p, UP, 'ground', sim.world.valley.surface(x, z), 3.4);
          if (shot % 3 === 0) sim.fx.blast(p, 1.7, { scorch: shot % 6 === 0 });
          if (shot === 0) {
            sim.sfx('cannon', at, 1);
            sim.noise(at, 160, a);
          }
          shot++;
        }
        return c.t < T + 5;
      },
    });
  }
  /** One missile, three seconds later. */
  missile(a: Actor, at: THREE.Vector3) {
    const sim = this.sim,
      y = this.floor(at.x, at.z, at.y + 3),
      p = new THREE.Vector3(at.x, y + 0.2, at.z),
      T = 3;
    sim.fx.marks.add('target', at.x, at.z, 13, this.color(a), T, { alpha: 0.8 });
    sim.danger(p, 15, T, a);
    sim.sfx('missile_in', p, 1);
    const from = new THREE.Vector3(at.x - 120, y + 260, at.z - 70),
      mesh = sim.fx.flying.take('missile', 6),
      last = from.clone();
    let k = 0,
      puff = 0;
    const tick: Craft = {
      mesh: new THREE.Group(),
      t: 0,
      fly: (c, dt) => {
        k = Math.max(0, (c.t - T + 1.15) / 1.15);
        const now = v.lerpVectors(from, p, Math.min(1, k * (0.75 + 0.25 * k)));
        if (mesh) {
          mesh.visible = k > 0;
          mesh.position.copy(now);
          mesh.quaternion.setFromUnitVectors(w.set(0, 0, 1), d.subVectors(p, from).normalize());
        }
        if (k > 0) {
          puff -= dt;
          const l = last.distanceTo(now);
          for (let i = 0; i < Math.min(6, l / 5); i++) sim.fx.exhaust(w.lerpVectors(last, now, i / Math.max(1, l / 5)), d, 4.5);
          last.copy(now);
        }
        if (c.t < T) return true;
        sim.fx.flying.give(mesh);
        sim.explode(a, p, 14, 260 * a.dmgMul, { ability: 'x', props: 5 });
        sim.fx.blast(w.copy(p).setY(p.y + 2), 6, { air: true });
        return false;
      },
    };
    sim.root.add(tick.mesh);
    this.craft.push(tick);
  }
  /** Burning ground that runs away from one's feet. */
  firebreak(a: Actor, dir: THREE.Vector3) {
    const sim = this.sim,
      o = a.pos.clone(),
      L = 40,
      n = 10;
    sim.sfx('firebreak', a.pos, 1);
    for (let i = 0; i < n; i++)
      sim.shots.later(0.25 + i * 0.09, () => {
        const f = 4 + (i * L) / n,
          x = o.x + dir.x * f,
          z = o.z + dir.z * f,
          x2 = o.x + dir.x * (f + L / n),
          z2 = o.z + dir.z * (f + L / n);
        if (sim.world.valley.field.at(x, z) < 0.05) return;
        sim.zones.add({ kind: 'fire', x, z, x2, z2, r: 2.3, life: 9 - i * 0.05, src: a, dps: 24 * a.dmgMul });
        v.set(x, sim.world.valley.field.at(x, z) + 0.6, z);
        sim.fx.particles.emit({
          sprite: 'flame',
          n: 4,
          at: v,
          box: 1.4,
          up: 1.5,
          life: 0.5,
          size: 2.4,
          grow: 1.4,
          glow: 1.4,
          fadeOut: 0.8,
        });
        sim.fx.flash(v, '#ff8a3a', 90, 0.5, 14);
        sim.splash(a, v.clone(), 3, 30 * a.dmgMul, { kind: 'ability', ability: 'x', status: ['burn', 2, 7] });
        sim.danger(v.clone(), 4.5, 8.5, a);
      });
  }
  /** A drone that circles, picks somebody and dives. */
  hunter(a: Actor) {
    const sim = this.sim,
      mesh = this.model('hunter'),
      at = a.centre(new THREE.Vector3()).setY(a.pos.y + 1.9),
      vel = new THREE.Vector3(0, 5, 0);
    let aim: Actor | null = null,
      think = 0.9,
      beep = 0;
    mesh.position.copy(at);
    this.craft.push({
      mesh,
      t: 0,
      loop: ['drone', 0.8],
      fly: (c, dt) => {
        think -= dt;
        if (aim && !aim.alive) aim = null;
        if (!aim && think <= 0) {
          think = 0.25;
          let best = 1e9;
          for (const t of sim.enemies(a, a.pos, 48)) {
            if (t.has('ghost') || t.kind === 'npc') continue;
            const k = a.dist(t.pos) * (t === a.intent.target ? 0.3 : 1);
            if (k < best && sim.world.physics.clear(at, t.centre(v))) {
              best = k;
              aim = t;
            }
          }
          if (aim) {
            sim.sfx('drone_dive', at, 0.9);
            sim.danger(aim.pos.clone(), 4, 1.2, a);
          }
        }
        if (aim) {
          aim.centre(w);
          d.subVectors(w, at);
          const l = d.length();
          vel.lerp(d.setLength(27), Math.min(1, dt * 4.5));
          beep -= dt;
          if (l < 1.3) {
            sim.explode(a, at.clone(), 3.6, 88 * a.dmgMul, { ability: 'f' });
            return false;
          }
        } else {
          const an = c.t * 0.9;
          w.set(a.pos.x + Math.sin(an) * 6, a.pos.y + 8.5, a.pos.z + Math.cos(an) * 6);
          vel.lerp(d.subVectors(w, at).multiplyScalar(1.6).clampLength(0, 13), Math.min(1, dt * 3));
        }
        // it does not fly through walls
        const l = vel.length() * dt,
          h = sim.world.physics.raycast(at, d.copy(vel).normalize(), l + 0.3);
        if (h) {
          if (aim || c.t > 11) {
            sim.explode(a, h.point.clone().addScaledVector(h.normal, 0.2), 3.6, 88 * a.dmgMul, { ability: 'f' });
            return false;
          }
          vel.reflect(h.normal).multiplyScalar(0.4);
          vel.y += 3;
        } else at.addScaledVector(vel, dt);
        mesh.position.copy(at);
        q.setFromUnitVectors(UP, v.set(vel.x * 0.045, 1, vel.z * 0.045).normalize());
        mesh.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(vel.x, vel.z)));
        if (c.t > 12 && !aim) {
          sim.fx.shatter(at, 0.4, 'metal');
          return false;
        }
        return true;
      },
    });
  }
  /** Carries somebody up and flies off without them. */
  lift(a: Actor, dur: number) {
    const mesh = this.model('lifter');
    let gone = 0;
    const vel = new THREE.Vector3();
    this.craft.push({
      mesh,
      t: 0,
      loop: ['drone_heavy', 0.9],
      fly: (c, dt) => {
        if (a.alive && a.motion?.kind === 'lift') {
          mesh.position.set(a.pos.x, a.pos.y + a.height * 1.12, a.pos.z);
          mesh.rotation.y = a.yaw;
          vel.copy(a.vel);
        } else {
          gone += dt;
          vel.x += Math.sin(a.yaw + 2.4) * 16 * dt;
          vel.z += Math.cos(a.yaw + 2.4) * 16 * dt;
          vel.y += (4 - vel.y) * dt;
          mesh.position.addScaledVector(vel, dt);
          mesh.rotation.z = Math.min(0.3, gone);
        }
        return c.t < dur + 3.2;
      },
    });
  }
  /** A helicopter that circles overhead and shoots what it sees. */
  gunship(a: Actor, dur = 15) {
    const sim = this.sim,
      mesh = this.model('heli'),
      blades = [new Whirl('rotor', [0, 3.78, -0.1]), new Whirl('tail', [-0.42, 3.62, -10.5])],
      R = 24,
      gun = WEAPONS.mg,
      sky = new Airway(sim.world),
      from = sky.way(a.pos, a.yaw + Math.PI * 0.8),
      at = new THREE.Vector3(a.pos.x + Math.sin(from) * 190, 0, a.pos.z + Math.cos(from) * 190),
      mid = a.pos.clone();
    mesh.add(...blades);
    at.y = Math.max(sim.world.valley.field.at(at.x, at.z), a.pos.y) + 45;
    const vel = new THREE.Vector3();
    let ang = from,
      high = at.y,
      out: number | null = null,
      look = 0,
      aim: Actor | null = null,
      wait = 0,
      burst = 0,
      yaw = from + Math.PI;
    this.craft.push({
      mesh,
      blades,
      t: 0,
      loop: ['heli', 1],
      fly: (c, dt) => {
        const leave = c.t > dur + 2.5 || !a.alive;
        if (!leave) mid.lerp(a.pos, Math.min(1, dt * 0.6));
        ang += dt * 0.34;
        const round = !leave && d.subVectors(mid, at).setY(0).length() < R * 1.9;
        sky.look(dt, (s, side, o) => {
          const an = ang + s * 0.34;
          if (round) o.set(mid.x + Math.sin(an) * (R + side), 0, mid.z + Math.cos(an) * (R + side));
          else o.set(at.x + vel.x * s + Math.cos(yaw) * side, 0, at.z + vel.z * s - Math.sin(yaw) * side);
        });
        high = THREE.MathUtils.damp(high, Math.max(a.pos.y + 27, sky.roof + 7, sim.world.valley.field.at(at.x, at.z) + 25), 1.5, dt);
        if (leave) {
          out ??= sky.way(at, Math.atan2(vel.x, vel.z));
          w.set(at.x + Math.sin(out) * 300, high + 40, at.z + Math.cos(out) * 300);
        } else w.set(mid.x + Math.sin(ang) * R, high, mid.z + Math.cos(ang) * R);
        d.subVectors(w, at);
        const sp = leave ? 42 : Math.min(58, 9 + d.length() * 0.8);
        vel.lerp(d.setLength(sp), Math.min(1, dt * 1.7));
        at.addScaledVector(vel, dt);
        // side on, so that the door gunner sees the middle
        const face = round ? Math.atan2(mid.x - at.x, mid.z - at.z) + Math.PI / 2 : Math.atan2(vel.x, vel.z);
        yaw += Math.atan2(Math.sin(face - yaw), Math.cos(face - yaw)) * Math.min(1, dt * 1.8);
        mesh.position.copy(at);
        const f = vel.x * Math.sin(yaw) + vel.z * Math.cos(yaw),
          s = vel.x * Math.cos(yaw) - vel.z * Math.sin(yaw);
        mesh.rotation.set(Math.min(0.24, f * 0.008), yaw, -s * 0.012, 'YXZ');
        look -= dt;
        wait -= dt;
        if (look <= 0 && !leave) {
          look = 0.5;
          if (aim && (!aim.alive || !sim.world.physics.clear(at, aim.centre(v)))) aim = null;
          if (!aim) {
            let best = 1e9;
            for (const t of sim.enemies(a, mid, 62)) {
              if (t.kind === 'npc' || t.has('ghost') || sim.zones.veiled(at, t.centre(v))) continue;
              const k = t.dist(mid);
              if (k < best && sim.world.physics.clear(at, v)) {
                best = k;
                aim = t;
              }
            }
          }
        }
        if (aim && aim.alive && !leave && wait <= 0 && at.distanceTo(mid) < 75) {
          wait = burst++ % 9 === 8 ? 0.7 : 0.075;
          // from the open door
          const muzzle = new THREE.Vector3(1.45, 1.5, 0.3).applyEuler(mesh.rotation).add(at),
            to = aim.centre(new THREE.Vector3()).addScaledVector(aim.vel, muzzle.distanceTo(aim.pos) / gun.speed);
          to.x += (Math.random() - 0.5) * 2.3;
          to.z += (Math.random() - 0.5) * 2.3;
          to.y += (Math.random() - 0.5) * 1.2;
          const dir = to.sub(muzzle).normalize(),
            shot = sim.shots.launch(a, gun, muzzle, dir.clone().multiplyScalar(gun.speed), 13 * a.dmgMul);
          shot.ability = 'x';
          sim.fx.muzzle(muzzle, dir, { size: 1.3 });
          if (burst % 3 === 1) sim.sfx('gun_lmg', muzzle, 0.8);
          if (burst % 9 === 1) sim.noise(muzzle, 120, a);
        }
        return !(leave && at.distanceTo(mid) > 330) && c.t < dur + 16;
      },
    });
  }
}
