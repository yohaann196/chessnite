import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { ULT_COST } from '../data/pieces';
import type { PieceId } from '../data/types';
import type { Shape } from '../world/physics';
import { EIGHT, FOUR } from './patterns';
import type { Sim, Structure } from './sim';

interface Timed {
  t: number;
  dur: number;
  tick: (dt: number, t: number) => void;
  end?: () => void;
}
interface Conjured extends Structure {
  mesh: THREE.Object3D;
  shapes: Shape[];
  life: number;
  age: number;
  rise: number;
}
const v = new THREE.Vector3(),
  q = new THREE.Quaternion(),
  UP = new THREE.Vector3(0, 1, 0);
const STORM_CAP = 24;

/** Q, F, X and the dodge roll for every piece. */
export class Abilities {
  private timed: Timed[] = [];
  readonly conjured: Conjured[] = [];
  private ghosts: { m: THREE.InstancedMesh; c: THREE.Color } | null = null;
  private ghostN = 0;
  constructor(private sim: Sim) {}
  clear() {
    this.timed.length = 0;
    for (const c of [...this.conjured]) this.drop(c, false);
    if (this.ghosts) this.ghosts.m.count = 0;
  }
  private run(dur: number, tick: Timed['tick'], end?: () => void) {
    this.timed.push({ t: 0, dur, tick, end });
  }
  ready(a: Actor, s: 'q' | 'f' | 'x') {
    if (s === 'x') return a.ult >= ULT_COST;
    if (s === 'q' && (a.info.q.charges ?? 1) > 1) return a.charges > 0;
    return a.cool[s] <= 0;
  }
  roll(a: Actor) {
    if (a.rollCd > 0 || a.motion || !a.body.grounded) return false;
    const d = this.dir(a);
    a.motion = {
      kind: 'roll',
      t: 0,
      dur: 0.52,
      vel: d.multiplyScalar(9.4 * Math.max(0.85, a.info.run / 5.3)),
      ghost: false,
      tick: () => {
        if (a.motion) a.motion.ghost = a.motion.t > 0.05 && a.motion.t < 0.34;
      },
    };
    a.rollCd = 0.95;
    a.busy = 0;
    a.chargeT = 0;
    this.sim.sfx('roll', a.pos, a === this.sim.player ? 0.5 : 0.3);
    return true;
  }
  /** Where the feet want to go, or straight ahead. */
  private dir(a: Actor) {
    const i = a.intent;
    return Math.hypot(i.mx, i.mz) > 0.2 ? new THREE.Vector3(i.mx, 0, i.mz).normalize() : a.facing(new THREE.Vector3());
  }
  /** Snap a direction to one of the board's own directions. */
  private snap(d: THREE.Vector3, set: { x: number; z: number }[]) {
    let b = set[0],
      s = -9;
    for (const e of set) {
      const l = Math.hypot(e.x, e.z),
        k = (d.x * e.x + d.z * e.z) / l;
      if (k > s) {
        s = k;
        b = e;
      }
    }
    const l = Math.hypot(b.x, b.z);
    return new THREE.Vector3(b.x / l, 0, b.z / l);
  }
  cast(a: Actor, s: 'q' | 'f' | 'x'): boolean {
    const sim = this.sim;
    if (
      !a.alive ||
      a.helpless ||
      a.moveMode === 'glide' ||
      a.moveMode === 'dive' ||
      a.moveMode === 'swim' ||
      (a.motion && a.motion.kind !== 'hover')
    )
      return false;
    if (!this.ready(a, s)) {
      if (a === sim.player) sim.on.emit('blocked', a, s === 'x' ? 'Ultimate is still charging' : 'Not ready yet');
      return false;
    }
    const ok = this[s === 'q' ? 'castQ' : s === 'f' ? 'castF' : 'castX'](a);
    if (ok === false) return false;
    a.emote = null;
    if (s !== 'q') a.status.delete('invis');
    if (s === 'x') a.ult = 0;
    else if (s === 'q' && (a.info.q.charges ?? 1) > 1) {
      if (a.charges === a.info.q.charges) a.cool.q = a.info.q.cd;
      a.charges--;
    } else a.cool[s] = a.info[s].cd;
    sim.on.emit('ability', a, s);
    if (s === 'x' && sim.heard(a)) sim.sfx('ult', a.pos, a === sim.player ? 0.9 : 0.6);
    return true;
  }
  private puff(a: Actor, at = a.pos) {
    const c = a.skin.shot;
    this.sim.fx.particles.emit({
      sprite: ['aura', 'orb'],
      n: 10,
      at: v.copy(at).setY(at.y + 1),
      box: 0.5,
      spray: 2.2,
      life: 0.4,
      size: 0.5,
      grow: 0.3,
      color: c.color2,
      color2: c.color,
      bright: 1.8,
      drag: 3,
    });
  }
  private dash(a: Actor, d: THREE.Vector3, dist: number, dur: number, ghost: boolean, end?: () => void, tick?: (dt: number) => void) {
    const c = a.skin.shot.color,
      last = a.centre(new THREE.Vector3());
    a.motion = {
      kind: 'dash',
      t: 0,
      dur,
      vel: d.clone().multiplyScalar(dist / dur),
      ghost,
      end,
      tick: (dt) => {
        const p = a.centre(new THREE.Vector3());
        this.sim.fx.ribbons.add(last, p, 0.5, 0.5, c, 0.3, 0.7, 1.1);
        this.sim.fx.particles.emit({ sprite: 'orb', n: 2, at: p, box: 0.5, spray: 0.6, life: 0.4, size: 0.2, color: c, bright: 1.8 });
        last.copy(p);
        tick?.(dt);
      },
    };
    a.vel.y = Math.max(0, a.vel.y);
    this.puff(a);
    if (this.sim.heard(a)) this.sim.sfx('dash', a.pos, 0.6);
  }

  // ---------------------------------------------------------------- Q: movement
  private castQ(a: Actor): boolean | void {
    const sim = this.sim,
      fx = sim.fx;
    const d = this.dir(a);
    switch (a.piece) {
      case 'pawn':
        this.dash(a, d, 8, 0.24, false);
        break;
      case 'knight': {
        const f = d.multiplyScalar(11);
        a.motion = {
          kind: 'leap',
          t: 0,
          dur: 9,
          vel: f.clone(),
          ghost: false,
          tick: () => {
            if (a.motion) {
              a.vel.x = f.x;
              a.vel.z = f.z;
            }
          },
          end: () => {
            const p = a.pos.clone().setY(a.pos.y + 0.5);
            a.vel.x *= 0.3;
            a.vel.z *= 0.3;
            sim.splash(a, p, 4, 45 * a.dmgMul, { kind: 'ability', ability: 'q', knock: new THREE.Vector3(6, 5, 0), height: 2.4 });
            fx.tiles(a.pos.x, a.pos.z, 5, a.skin.shot.color);
            fx.marks.add('cracks', a.pos.x, a.pos.z, 3.2, a.skin.shot.color, 1.4, { alpha: 0.9, fade: 1 });
            fx.explosion(p, 2, a.skin.shot.color, a.skin.shot.color2, false);
            fx.dust(a.pos, sim.world.island.surface(a.pos.x, a.pos.z), 14, 2.2);
            sim.sfx('stomp', a.pos, 0.9);
            a.view?.act('flipland', 1.8, 0.05);
          },
        };
        a.vel.set(f.x, 11.6, f.z);
        a.body.grounded = false;
        a.fallFrom = -999;
        this.puff(a);
        sim.sfx('leap', a.pos, 0.7);
        break;
      }
      case 'bishop': {
        const b = this.snap(
          d,
          EIGHT.filter((e) => e.diagonal),
        );
        const w = sim.world.physics;
        let best = 0;
        const from = a.centre(new THREE.Vector3());
        for (let k = 10; k >= 2; k -= 1) {
          const x = a.pos.x + b.x * k,
            z = a.pos.z + b.z * k,
            y = w.floor(x, a.pos.y + 1.2, z, 2.6, 7);
          if (y < -0.8 && k > 3) continue;
          v.set(x, y + 1.05, z);
          const h = w.raycast(from, v.clone().sub(from).normalize(), from.distanceTo(v));
          if (!h || h.dist > from.distanceTo(v) - 0.2) {
            best = k;
            break;
          }
        }
        if (!best) {
          if (a === sim.player) sim.on.emit('blocked', a, 'That diagonal is blocked');
          return false;
        }
        const x = a.pos.x + b.x * best,
          z = a.pos.z + b.z * best,
          y = w.floor(x, a.pos.y + 1.2, z, 2.6, 7);
        this.puff(a);
        const p0 = a.centre(new THREE.Vector3());
        a.pos.set(x, y + 0.02, z);
        a.vel.set(b.x * 3, 0, b.z * 3);
        a.fallFrom = y;
        w.resolve(a.body);
        const p1 = a.centre(new THREE.Vector3());
        fx.ribbons.add(p0, p1, 0.9, 0.3, a.skin.shot.color, 0.4, 0.9, 1.4);
        for (let k = 0; k < 14; k++)
          fx.particles.emit({
            sprite: 'cross',
            at: v.lerpVectors(p0, p1, k / 13),
            box: 0.3,
            life: 0.6,
            size: 0.4,
            color: a.skin.shot.color,
            bright: 1.7,
          });
        this.puff(a);
        fx.marks.add('tile', x, z, 1.2, a.skin.shot.color, 0.5, { rot: Math.PI / 4 });
        sim.sfx('blink', a.pos, 0.7);
        break;
      }
      case 'rook': {
        const b = this.snap(d, FOUR),
          p = a.pos.clone();
        this.dash(a, b, 12, 0.34, false, () => {
          const at = p;
          this.tower(at.x, at.y, at.z, a, 10);
        });
        break;
      }
      case 'queen':
        this.dash(a, this.snap(d, EIGHT), 9.5, 0.22, true);
        break;
      case 'king': {
        const s = a.facing(new THREE.Vector3());
        for (const k of [-1, 1]) {
          const x = a.pos.x + s.z * k * 1.9 + s.x * 0.8,
            z = a.pos.z - s.x * k * 1.9 + s.z * 0.8;
          sim.on.emit('raise', a, new THREE.Vector3(x, -999, z));
        }
        fx.tiles(a.pos.x, a.pos.z, 4, a.skin.shot.color);
        sim.sfx('summon', a.pos, 0.8);
        a.view?.gesture('call', 1.8);
        break;
      }
    }
  }
  /** Stone tower left behind by castling. */
  tower(x: number, y: number, z: number, a: Actor, life: number) {
    const m = this.masonry('conj_tower');
    const c = this.conjure(m, a, 200 * a.dmgMul, life);
    m.position.set(x, y, z);
    m.userData.y = y;
    c.shapes.push(this.sim.world.physics.addCylinder(x, y - 0.2, z, 0.95, 3.2, 'stone', c));
    this.sim.fx.dust(v.set(x, y, z), 'rock', 10, 1.8);
    this.sim.sfx('castle', m.position, 0.9);
    return c;
  }
  private masonry(name: string) {
    const w = this.sim.world,
      m = new THREE.Mesh(w.scenery.geometry(name).meshes[0], w.solidMat);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  private conjure(mesh: THREE.Object3D, a: Actor, hp: number, life: number): Conjured {
    const c: Conjured = {
      structure: true,
      hp,
      maxHp: hp,
      mat: 'stone',
      team: a.team,
      owner: a,
      mesh,
      shapes: [],
      life,
      age: 0,
      rise: 0,
      hurt: (n, _by, at) => {
        c.hp -= n;
        this.sim.fx.chips(at, UP, 'stone');
        this.sim.sfx('hit_stone', at, 0.4);
        if (c.hp <= 0) this.drop(c, true);
      },
    };
    this.sim.root.add(mesh);
    this.conjured.push(c);
    return c;
  }
  private drop(c: Conjured, burst: boolean) {
    const i = this.conjured.indexOf(c);
    if (i < 0) return;
    this.conjured.splice(i, 1);
    for (const s of c.shapes) {
      if (burst) for (let k = 0; k < 2; k++) this.sim.fx.chips(v.set(s.x, s.y + (k - 0.5) * s.hh, s.z).clone(), UP, 'stone', 'rock', 2);
      this.sim.world.physics.remove(s);
    }
    if (burst) this.sim.sfx('break_stone', c.mesh.position, 0.8);
    c.mesh.removeFromParent();
  }

  // ---------------------------------------------------------------- F: tactics
  private castF(a: Actor): boolean | void {
    const sim = this.sim,
      fx = sim.fx,
      dm = a.dmgMul,
      col = a.skin.shot.color;
    switch (a.piece) {
      case 'pawn': {
        const d = this.dir(a),
          seen = new Set<number>();
        this.dash(a, d, 7.5, 0.24, true, undefined, () => {
          for (const t of [...sim.enemies(a, a.pos, 1.7)]) {
            if (seen.has(t.id) || Math.abs(t.pos.y - a.pos.y) > 2.2) continue;
            seen.add(t.id);
            const c = t.centre(new THREE.Vector3());
            sim.damage(t, 60 * dm, { src: a, kind: 'ability', ability: 'f', at: c });
            fx.particles.emit({ sprite: 'slash', n: 2, at: c, life: 0.24, size: 2.4, grow: 1.3, color: '#ffffff', color2: col, bright: 2 });
            sim.sfx('slash', c, 0.7);
          }
        });
        sim.sfx('slash', a.pos, 0.6);
        break;
      }
      case 'knight': {
        const c = a.centre(new THREE.Vector3()),
          l = [...sim.enemies(a, a.pos, 22)]
            .filter((t) => !t.untouchable && sim.world.physics.clear(c, t.centre(v)))
            .sort((x, y) => a.dist(x.pos) - a.dist(y.pos))
            .slice(0, 3);
        const goal = l.length
          ? l.map((t) => t.centre(new THREE.Vector3()))
          : [-0.45, 0, 0.45].map((k) => c.clone().add(new THREE.Vector3(Math.sin(a.yaw + k), 0, Math.cos(a.yaw + k)).multiplyScalar(16)));
        goal.forEach((g, i) => {
          const m = c.clone().lerp(g, 0.62);
          m.y += 3 + i * 0.4;
          const s = sim.shots.sub({
            owner: a,
            pts: [c.clone().setY(c.y + 0.6), m, g, g.clone().add(g.clone().sub(m).setLength(1))],
            dmg: 35 * dm,
            speed: 40,
            size: 1.1,
            ability: 'f',
            radius: 0.45,
          });
          if (l[i]) {
            s.track = l[i];
            s.trackAt.copy(g);
            s.trackSpeed = 9;
          }
        });
        for (const t of l)
          this.sim.shots.later.push({
            t: 0.35,
            go: () => {
              if (t.alive) sim.status(t, 'stun', 1, 0, a);
            },
          });
        a.view?.shoot();
        a.lastFire = 0;
        sim.sfx('fork', a.pos, 0.8);
        break;
      }
      case 'bishop': {
        const t = a.intent.aim,
          d = Math.min(9, Math.hypot(t.x - a.pos.x, t.z - a.pos.z)),
          y = Math.atan2(t.x - a.pos.x, t.z - a.pos.z);
        const x = a.pos.x + Math.sin(y) * d,
          z = a.pos.z + Math.cos(y) * d;
        sim.zones.add({ kind: 'bless', x, y: a.pos.y + 1, z, r: 4, life: 6, src: a });
        fx.tiles(x, z, 5, '#ffe08a');
        a.view?.gesture('call', 1.8);
        sim.sfx('bless', a.pos, 0.8);
        break;
      }
      case 'rook': {
        const f = this.snap(a.facing(new THREE.Vector3()), FOUR),
          ry = Math.atan2(f.x, f.z),
          x = a.pos.x + f.x * 2.6,
          z = a.pos.z + f.z * 2.6;
        this.rampart(x, z, ry, a);
        break;
      }
      case 'queen':
        this.starburst(a, a.centre(new THREE.Vector3()), 30 * dm, 'f');
        a.view?.gesture('slam', 2.2);
        a.lastFire = 0;
        break;
      case 'king': {
        const t = a.intent.target ?? this.inSight(a, 40, 0.94);
        if (!t) {
          if (a === sim.player) sim.on.emit('blocked', a, 'Aim at an enemy to put them in check');
          return false;
        }
        sim.status(t, 'mark', 5, 0.4, a);
        t.marks++;
        const c = t.centre(new THREE.Vector3());
        fx.ribbons.add(a.centre(new THREE.Vector3()), c, 0.12, 0.12, '#ff4a55', 0.4, 1, 2);
        fx.particles.emit({
          sprite: 'king',
          at: c.setY(c.y + 1.7),
          vel: new THREE.Vector3(0, 0.4, 0),
          life: 1.4,
          size: 1.3,
          color: '#ff4a55',
          bright: 1.8,
          rot: 0,
          vary: 0,
        });
        fx.marks.add('rune', t.pos.x, t.pos.z, 2.4, '#ff4a55', 1);
        a.view?.gesture('call', 2);
        sim.sfx('check', t.pos, 0.9);
        break;
      }
    }
  }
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
  starburst(a: Actor, at: THREE.Vector3, dmg: number, ability: string, down = 0) {
    const f = Math.atan2(this.snap(a.facing(new THREE.Vector3()), EIGHT).x, this.snap(a.facing(new THREE.Vector3()), EIGHT).z);
    for (let k = 0; k < 8; k++) {
      const y = f + (k * Math.PI) / 4,
        d = new THREE.Vector3(Math.sin(y), -down, Math.cos(y)).normalize();
      this.sim.shots.sub({
        owner: a,
        pts: [at.clone(), at.clone().addScaledVector(d, 17)],
        dmg,
        speed: 44,
        ability,
        size: 1,
        radius: 0.5,
        pierce: 1,
      });
    }
    const c = a.skin.shot;
    this.sim.fx.particles.emit({ sprite: 'ring2', at, life: 0.4, size: 0.8, grow: 7, color: c.color, bright: 1.6, vary: 0 });
    this.sim.fx.particles.emit({ sprite: 'flare', at, life: 0.25, size: 3.4, color: c.color2, color2: c.color, bright: 2 });
    this.sim.fx.tiles(at.x, at.z, 6, c.color, 0.45);
    this.sim.sfx('starburst', at, 0.8);
  }
  private rampart(x: number, z: number, ry: number, a: Actor) {
    const s = this.sim,
      g = this.masonry('conj_rampart'),
      y = s.world.physics.floor(x, a.pos.y + 0.6, z, 1.2, 4),
      c = this.conjure(g, a, 300 * a.dmgMul, 10);
    g.position.set(x, y, z);
    g.rotation.y = ry;
    g.userData.y = y;
    q.setFromAxisAngle(UP, ry);
    c.shapes.push(s.world.physics.addBox(new THREE.Vector3(x, y + 1.1, z), new THREE.Vector3(4.6, 1.75, 0.42), q, 'stone', c));
    s.fx.dust(v.set(x, y, z), 'rock', 16, 2.4);
    s.sfx('rampart', g.position, 0.9);
    if (a === s.player) s.fx.onShake?.(g.position, 0.25);
  }

  // ---------------------------------------------------------------- X: ultimates
  private castX(a: Actor): boolean | void {
    const sim = this.sim,
      fx = sim.fx,
      dm = a.dmgMul,
      c = a.skin.shot;
    fx.flash(a.centre(new THREE.Vector3()), c.color, 90, 0.5, 20);
    switch (a.piece) {
      case 'pawn':
        this.storm(a);
        break;
      case 'knight': {
        sim.status(a, 'gallop', 6, 0, a);
        const seen = new Map<number, number>();
        let st = 0;
        this.run(6, (dt, t) => {
          if (!a.alive) return;
          st -= dt;
          if (st <= 0) {
            st = 0.05;
            fx.particles.emit({
              sprite: ['flame', 'orb'],
              n: 2,
              at: v.copy(a.pos).setY(a.pos.y + 0.3),
              box: 0.4,
              up: 0.8,
              life: 0.5,
              size: 0.6,
              color: c.color2,
              color2: c.color,
              bright: 1.6,
            });
          }
          if (Math.hypot(a.vel.x, a.vel.z) > 4)
            for (const e of [...sim.enemies(a, a.pos, 1.9)]) {
              if ((seen.get(e.id) ?? -9) > t - 1 || Math.abs(e.pos.y - a.pos.y) > 2) continue;
              seen.set(e.id, t);
              sim.damage(e, 45 * dm, {
                src: a,
                kind: 'ability',
                ability: 'x',
                knock: new THREE.Vector3(a.vel.x, 0, a.vel.z).normalize().multiplyScalar(9).setY(6),
              });
              sim.status(e, 'stun', 0.7, 0, a);
              fx.impact(e.centre(new THREE.Vector3()), UP, c.color, c.color2, 1.4);
              sim.sfx('stomp', e.pos, 0.6);
            }
        });
        sim.sfx('neigh', a.pos, 0.9);
        break;
      }
      case 'bishop': {
        const o = a.centre(new THREE.Vector3());
        const b = Math.PI / 4;
        a.view?.gesture('slam', 1.6);
        fx.marks.add('rune', a.pos.x, a.pos.z, 5, c.color, 1.6);
        this.run(
          0.42,
          () => {},
          () => {
            if (!a.alive) return;
            for (let k = 0; k < 4; k++) {
              const y = b + (k * Math.PI) / 2,
                d = new THREE.Vector3(Math.sin(y), 0, Math.cos(y));
              let p = o.clone();
              for (let i = 1; i <= 6; i++) {
                const n = o.clone().addScaledVector(d, i * 5);
                n.y = Math.max(o.y - 3, Math.min(o.y + 5, sim.world.island.field.at(n.x, n.z) + 1.1));
                const e = sim.shots.beam(a, p, n, 90 * dm, c.color, c.color2, 0.55, { ability: 'x' });
                if (e.distanceTo(n) > 0.4) break;
                p = n;
              }
            }
            fx.onShake?.(a.pos, 0.5);
            sim.sfx('beam', a.pos, 1);
          },
        );
        break;
      }
      case 'rook': {
        let n = 0;
        a.busy = 0.2;
        this.run(1.5, (_dt, t) => {
          if (n < 3 && t >= n * 0.5 && a.alive) {
            n++;
            const o = a.centre(new THREE.Vector3());
            for (const d of FOUR)
              for (const k of [-0.6, 0.6]) {
                const s = o.clone().add(new THREE.Vector3(d.z * k, 0, -d.x * k));
                sim.shots.sub({
                  owner: a,
                  pts: [s, s.clone().add(new THREE.Vector3(d.x, 0, d.z).multiplyScalar(60))],
                  dmg: 38 * dm,
                  speed: 120,
                  pierce: 9,
                  ability: 'x',
                  size: 1.2,
                  radius: 0.5,
                });
              }
            for (const d of FOUR)
              fx.muzzle(o.clone().add(new THREE.Vector3(d.x, 0, d.z)), new THREE.Vector3(d.x, 0, d.z), c.color, c.color2, 2);
            fx.onShake?.(a.pos, 0.4);
            fx.dust(a.pos, 'rock', 8, 2);
            sim.sfx('cannonade', a.pos, 1);
          }
        });
        break;
      }
      case 'queen': {
        let n = 0;
        a.motion = { kind: 'hover', t: 0, dur: 4, vel: new THREE.Vector3(), ghost: false };
        this.run(4, (_dt, t) => {
          if (a.alive && a.motion?.kind === 'hover' && t >= 0.4 + n * 0.45) {
            n++;
            this.starburst(a, a.centre(new THREE.Vector3()), 26 * dm, 'x', n % 2 ? 0.42 : 0.75);
          }
          fx.particles.emit({
            sprite: 'star',
            at: a.centre(v),
            box: 1,
            up: -1.6,
            life: 0.7,
            size: 0.35,
            color: c.color2,
            color2: c.color,
            bright: 1.8,
          });
        });
        break;
      }
      case 'king': {
        a.view?.gesture('slam', 1.5);
        a.busy = 0.5;
        fx.marks.add('disc', a.pos.x, a.pos.z, 12, c.color, 0.42, { fill: 0.3 });
        this.run(
          0.4,
          () => {},
          () => {
            if (!a.alive) return;
            const p = a.pos.clone().setY(a.pos.y + 0.8);
            sim.splash(a, p, 12, 80 * dm, {
              kind: 'ability',
              ability: 'x',
              falloff: 0.25,
              knock: new THREE.Vector3(8, 6, 0),
              status: ['stun', 2],
              height: 5,
            });
            fx.tiles(p.x, p.z, 14, c.color, 0.9);
            fx.marks.add('cracks', p.x, p.z, 8, c.color, 2.2, { fade: 1.6 });
            fx.marks.add('ring', p.x, p.z, 2, c.color2, 0.5, { grow: 22 });
            fx.explosion(p, 3.4, c.color, c.color2);
            fx.onShake?.(p, 1);
            sim.sfx('checkmate', p, 1);
          },
        );
        break;
      }
    }
  }
  /** A rank of spectral pawns that marches forward. */
  private storm(a: Actor) {
    const sim = this.sim,
      g = sim.assets.gear.chessmen.pawn;
    if (!this.ghosts) {
      const m = new THREE.InstancedMesh(
        g,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: { uC: { value: new THREE.Color('#7fd8ff') } },
          vertexShader:
            'varying vec3 vN, vV; varying float vY; void main() { vec4 p = viewMatrix * instanceMatrix * vec4(position, 1.); vN = normalize(mat3(viewMatrix) * mat3(instanceMatrix) * normal); vV = -normalize(p.xyz); vY = position.y; gl_Position = projectionMatrix * p; }',
          fragmentShader:
            'uniform vec3 uC; varying vec3 vN, vV; varying float vY; void main() { float f = pow(1. - abs(dot(normalize(vN), normalize(vV))), 1.6); gl_FragColor = vec4(uC * (f * 2.4 + .22), 1.); }',
        }),
        STORM_CAP,
      );
      m.frustumCulled = false;
      m.count = 0;
      sim.root.add(m);
      this.ghosts = { m, c: new THREE.Color() };
      g.computeBoundingBox();
    }
    const G = this.ghosts,
      f = this.snap(a.facing(new THREE.Vector3()), EIGHT),
      side = new THREE.Vector3(f.z, 0, -f.x),
      o = a.pos.clone(),
      h = g.boundingBox!.max.y - g.boundingBox!.min.y,
      sc = 2.1 / h,
      m = new THREE.Matrix4();
    const seen = new Set<number>();
    (G.m.material as THREE.ShaderMaterial).uniforms.uC.value.set(a.skin.shot.color);
    let step = 0;
    const dur = 2.1;
    this.ghostN++;
    const slot = (this.ghostN % 3) * 8;
    q.setFromAxisAngle(UP, Math.atan2(f.x, f.z));
    const rot = q.clone();
    this.run(
      dur,
      (dt, t) => {
        const d = (t / dur) * 27;
        step -= dt;
        for (let k = 0; k < 8; k++) {
          const x = o.x + f.x * d + side.x * (k - 3.5) * 1.7,
            z = o.z + f.z * d + side.z * (k - 3.5) * 1.7,
            y = sim.world.physics.floor(x, o.y + 2, z, 2, 9) + Math.abs(Math.sin(t * 11 + k)) * 0.35;
          const s = sc * Math.min(1, t * 6, (dur - t) * 6);
          m.compose(v.set(x, y - g.boundingBox!.min.y * s, z), rot, new THREE.Vector3(s, s, s));
          G.m.setMatrixAt(slot + k, m);
          if (step <= 0) {
            sim.fx.dust(v.set(x, y, z), sim.world.island.surface(x, z), 1, 1);
          }
          for (const e of [...sim.enemies(a, { x, z }, 1.1)]) {
            if (seen.has(e.id) || Math.abs(e.pos.y - y) > 3) continue;
            seen.add(e.id);
            sim.damage(e, 55 * a.dmgMul, { src: a, kind: 'ability', ability: 'x', knock: f.clone().multiplyScalar(11).setY(6) });
            sim.fx.impact(e.centre(new THREE.Vector3()), UP, a.skin.shot.color, '#ffffff', 1.4);
          }
        }
        if (step <= 0) {
          step = 0.14;
          sim.sfx('march', v.set(o.x + f.x * d, o.y, o.z + f.z * d), 0.5);
        }
        G.m.count = STORM_CAP;
        G.m.instanceMatrix.needsUpdate = true;
      },
      () => {
        m.makeScale(0, 0, 0);
        for (let k = 0; k < 8; k++) G.m.setMatrixAt(slot + k, m);
        G.m.instanceMatrix.needsUpdate = true;
      },
    );
    if (this.ghostN === 1) {
      m.makeScale(0, 0, 0);
      for (let k = 0; k < STORM_CAP; k++) G.m.setMatrixAt(k, m);
    }
  }

  update(dt: number) {
    for (let i = this.timed.length - 1; i >= 0; i--) {
      const t = this.timed[i];
      t.t += dt;
      t.tick(dt, t.t);
      if (t.t >= t.dur) {
        this.timed.splice(i, 1);
        t.end?.();
      }
    }
    for (const c of [...this.conjured]) {
      c.age += dt;
      const k = Math.min(1, c.age / 0.22),
        out = Math.min(1, (c.life - c.age) / 0.35);
      const s = c.mesh as THREE.Object3D;
      if (s.userData.y !== undefined) s.position.y = s.userData.y - (1 - k * out) * 3.4;
      else {
        s.userData.k ??= s.position.y;
        s.position.y = s.userData.k - (1 - k * out) * 3;
      }
      if (c.age >= c.life) this.drop(c, false);
    }
  }
}
export const ABILITY_PIECES: PieceId[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
