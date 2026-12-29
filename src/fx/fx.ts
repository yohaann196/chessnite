import * as THREE from 'three';
import type { GearLibrary } from '../actors/gear';
import { BASE } from '../core/assets';
import type { Mat } from '../data/props';
import type { Sky } from '../world/sky';
import { Decals } from './decals';
import { Contact } from './contact';
import { Cases, Flying } from './flying';
import { Marks } from './marks';
import { Particles } from './particles';
import { Ribbons } from './ribbons';
import { airU, loadSheets } from './sheets';

const v = new THREE.Vector3(),
  w = new THREE.Vector3(),
  drift = new THREE.Vector3(),
  look = new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0),
  c = new THREE.Color();
/** What gets thrown up when something hits the ground or a wall. */
export const DUST: Record<string, string> = {
  grass: '#7b7565',
  path: '#a0957f',
  cobble: '#9d978c',
  sand: '#c2b69c',
  rock: '#9c968b',
  snow: '#e9eef2',
  soil: '#746a5b',
  litter: '#746957',
  needles: '#706554',
  wood: '#a0937d',
  stone: '#aca69a',
  metal: '#8d8a84',
  cloth: '#b0a489',
  plant: '#6b7355',
  crystal: '#aca69a',
  water: '#dbe6ea',
};
/** What one round throws up: size and density of the jet, then how many puffs, their size, density and seconds. */
const HIT = {
  wood: [0.15, 0.5, 1, 0.09, 0.2, 0.7],
  cloth: [0.19, 0.6, 1, 0.12, 0.26, 0.9],
  stone: [0.26, 0.85, 2, 0.17, 0.34, 1.2],
  soil: [0.42, 0.85, 2, 0.2, 0.4, 1.3],
} as const;
/** a place where it has smoked or dusted lately */
interface Cloud {
  at: THREE.Vector3;
  much: number;
  t: number;
}
/** a light breeze moves everything that hangs in the air */
const WIND = new THREE.Vector3(0.42, 0, 0.24);
export interface MuzzleLook {
  size: number;
  /** with a silencer there is only a little smoke */ quiet?: boolean;
}

/** All visual effects in one place, as things that happen rather than as drawings. */
export class Fx {
  particles!: Particles;
  ribbons = new Ribbons();
  marks!: Marks;
  decals!: Decals;
  /** the shade right below people */ contact!: Contact;
  readonly cases = new Cases();
  flying!: Flying;
  /** what floats in the air; drawn after everything solid */
  readonly air = new THREE.Scene();
  /** the shade right below people, when it is put together with that in corners */
  readonly shade = new THREE.Scene();
  /** what lies on the ground, and the light of shots and blasts */
  readonly ground = new THREE.Group();
  private airGroup = new THREE.Group();
  private lt: { l: THREE.PointLight; t: number; life: number; i: number }[] = [];
  readonly eye = new THREE.Vector3();
  onShake: ((at: THREE.Vector3, power: number) => void) | null = null;
  /** height of the floor below a point */
  floorAt: (p: THREE.Vector3) => number = () => -1e9;
  async load(height16: THREE.Texture, noise: THREE.Texture, gear: GearLibrary, detail: 1024 | 512 = 1024) {
    const [sheets, holes] = await Promise.all([loadSheets(detail), new THREE.TextureLoader().loadAsync(`${BASE}fx/holes.webp`)]);
    holes.colorSpace = THREE.NoColorSpace;
    holes.anisotropy = 4;
    this.particles = new Particles(sheets, height16, noise, detail === 1024);
    this.marks = new Marks(height16, noise);
    this.decals = new Decals(holes);
    this.contact = new Contact(height16);
    this.flying = new Flying(gear);
    this.airGroup.add(this.particles.mesh, this.ribbons.mesh);
    this.ground.add(this.marks.mesh, this.decals.mesh, this.cases.mesh, this.flying.group);
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight('#fff', 0, 14, 1.8);
      this.ground.add(l);
      this.lt.push({ l, t: 1, life: 1, i: 0 });
    }
    // the shaders expect some haze from the first picture on
    this.air.fog ??= new THREE.FogExp2('#999999', 0.001);
    this.soft(false);
  }
  /** With the picture's depth at hand, smoke fades out where it meets walls and is drawn after them; otherwise it is part of the world. */
  soft(on: boolean) {
    for (const m of [this.particles.mat, this.ribbons.mat]) {
      if (!!m.defines.SOFT === on && this.airGroup.parent) continue;
      if (on) m.defines.SOFT = 1;
      else delete m.defines.SOFT;
      m.needsUpdate = true;
    }
    if (!!this.contact.mat.defines.SOFT !== on || !this.contact.mesh.parent) this.contact.soft(on);
    (on ? this.air : this.ground).add(this.airGroup);
    (on ? this.shade : this.ground).add(this.contact.mesh);
  }
  /** Nothing hangs in the air. */
  idle() {
    return !this.particles.count && this.ribbons.idle;
  }
  /** Take over the light of the day. */
  sky(s: Sky) {
    const e = s.envIntensity;
    airU.uSun.value.copy(s.sun.color).multiplyScalar(s.sun.intensity / Math.PI);
    airU.uSkyLight.value.copy(s.u.uZenith.value).lerp(s.u.uHorizon.value, 0.45).multiplyScalar(e);
    airU.uGroundLight.value.set('#6f6a55').multiplyScalar(0.3 + (s.sun.intensity * Math.max(0, airU.uSunDir.value.y)) / Math.PI / 2);
    const { r, g, b } = airU.uSkyLight.value,
      sun = airU.uSun.value;
    this.contact.sky((sun.r * 0.21 + sun.g * 0.72 + sun.b * 0.07) * Math.max(0, airU.uSunDir.value.y), r * 0.21 + g * 0.72 + b * 0.07);
    this.air.fog = s.fog;
  }
  flash(at: THREE.Vector3, color: THREE.ColorRepresentation, intensity: number, life: number, dist: number) {
    const o = this.lt.reduce((a, b) => (a.life - a.t < b.life - b.t ? a : b));
    o.l.position.copy(at);
    o.l.color.set(color);
    o.l.distance = dist;
    o.t = 0;
    o.life = life;
    o.i = intensity;
  }
  private dt = 1 / 60;
  update(dt: number, cam: THREE.Camera) {
    if (dt > 0) this.dt = Math.min(dt, 0.05);
    this.clock += dt;
    this.eye.setFromMatrixPosition(cam.matrixWorld);
    cam.getWorldDirection(look);
    for (const o of this.lt) {
      o.t += dt;
      o.l.intensity = o.t < o.life ? o.i * (1 - o.t / o.life) ** 2 : 0;
    }
    this.particles.update(dt, this.eye, look);
    this.ribbons.flush();
    this.marks.update(dt);
    this.decals.update(dt);
    this.cases.update(dt);
  }
  clear() {
    this.particles.clear();
    this.ribbons.clear();
    this.marks.clear();
    this.decals.clear();
    this.cases.clear();
  }
  private far(at: THREE.Vector3) {
    return at.distanceTo(this.eye);
  }
  private clock = 0;
  private hazy: Cloud[] = [];
  private dusty: Cloud[] = [];
  /** The smoke of one gun and the dust of one wall grow denser with every round, but ever more slowly: what the next puff may add. */
  private thin(list: Cloud[], at: THREE.Vector3) {
    let c = list.find((q) => q.at.distanceToSquared(at) < 0.8);
    if (!c) {
      if (list.length < 16) list.push((c = { at: new THREE.Vector3(), much: 0, t: 0 }));
      else c = list.reduce((a, b) => (a.t < b.t ? a : b));
      c.much = 0;
    }
    c.at.copy(at);
    c.much *= Math.exp((c.t - this.clock) * 1.7);
    c.t = this.clock;
    return 1 / (1 + 0.55 * c.much++);
  }

  // ---------------------------------------------------------------- shots
  muzzle(at: THREE.Vector3, dir: THREE.Vector3, o: MuzzleLook) {
    const p = this.particles,
      d = this.far(at),
      k = o.size * Math.min(1.7, Math.max(1, d / 45));
    if (!o.quiet) {
      const long = 0.42 * k;
      p.emit({
        sprite: 'star',
        at: v.copy(at).addScaledVector(dir, 0.05),
        life: 0.045,
        size: 0.36 * k,
        grow: 1.15,
        glow: 1.7,
        fadeOut: 0.5,
        vary: 0.25,
        soft: 0.02,
      });
      p.emit({
        sprite: 'jet',
        at: v.copy(at).addScaledVector(dir, long * 0.8),
        vel: w.copy(dir).multiplyScalar(0.6),
        life: 0.05,
        size: 0.34 * k,
        grow: 1.2,
        glow: 2.8,
        stretch: long * 1.9,
        fadeOut: 0.5,
        vary: 0.2,
        soft: 0.02,
      });
      if (d < 60) this.flash(v.copy(at).addScaledVector(dir, 0.25), '#ffb163', 11 * o.size, 0.07, 9);
    }
    if (d < 70)
      p.emit({
        sprite: 'puff',
        at: v.copy(at).addScaledVector(dir, 0.15),
        vel: w
          .copy(dir)
          .multiplyScalar(1.5 * o.size)
          .add(WIND),
        up: 0.3,
        spray: 0.25,
        life: 0.85,
        size: 0.18 * k,
        grow: 3.9,
        color: '#c9c7c2',
        alpha: (o.quiet ? 0.08 : 0.15) * this.thin(this.hazy, at),
        drag: 2.6,
        fadeOut: 0.9,
        from: 0.12,
        to: 0.7,
      });
  }
  /** One round hits the ground, a wall or a thing. */
  impact(at: THREE.Vector3, n: THREE.Vector3, mat: Mat | 'ground', surface = 'grass', power = 1) {
    const p = this.particles,
      d = this.far(at);
    if (d > 260) return;
    const k = power * 1.5 * Math.min(2, Math.max(1, d / 45)),
      kind = mat === 'ground' ? surface : mat,
      dust = DUST[kind] ?? '#a39a88',
      out = w.copy(n).multiplyScalar(1.6).clone();
    if (kind === 'water') {
      this.splash(at, 0.35 * power);
      return;
    }
    if (mat === 'metal') {
      p.emit({
        sprite: 'spark',
        n: 8,
        at,
        vel: out.multiplyScalar(2.2),
        spray: 6.5,
        life: 0.34,
        size: 0.022 * k,
        glow: 5,
        color: '#ffd9a0',
        gravity: 12,
        drag: 1.4,
        stretch: 0.035,
        fadeOut: 0.5,
        soft: 0.01,
      });
      p.emit({
        sprite: 'glow',
        at: v.copy(at).addScaledVector(n, 0.03),
        life: 0.06,
        size: 0.26 * k,
        glow: 2.2,
        color: '#ffc27a',
        soft: 0.03,
      });
      p.emit({
        sprite: 'puff',
        at: v.copy(at).addScaledVector(n, 0.06),
        vel: WIND,
        life: 0.6,
        size: 0.12 * k,
        grow: 3,
        color: dust,
        alpha: 0.22,
        drag: 2,
        from: 0.2,
        to: 0.7,
      });
      return;
    }
    if (mat === 'plant') {
      p.emit({
        sprite: 'leaf',
        n: 4,
        at,
        box: 0.1,
        vel: out,
        spray: 1.4,
        up: 0.8,
        life: 1.3,
        size: 0.075 * k,
        color: '#46522f',
        color2: '#575333',
        gravity: 3.4,
        drag: 2.4,
        spin: 7,
      });
      return;
    }
    const soil = mat === 'ground' && !['rock', 'cobble', 'path'].includes(surface),
      m = mat === 'wood' || mat === 'cloth' ? mat : soil ? 'soil' : 'stone',
      [jet, dense, puffs, size, alpha, life] = HIT[m],
      thin = this.thin(this.dusty, at);
    // a jet of dust along the wall's normal, and a cloud that stays a little
    p.emit({
      sprite: 'spray',
      at: v.copy(at).addScaledVector(n, 0.16 * k),
      vel: w.copy(n).multiplyScalar(soil ? 2.4 : 1.6),
      life: soil ? 0.42 : 0.3,
      size: jet * k,
      grow: 1.9,
      color: dust,
      alpha: dense,
      drag: 5,
      stretch: 0.05,
      gravity: soil ? 4 : 1,
      fadeOut: 0.8,
      soft: 0.05,
    });
    p.emit({
      sprite: 'puff',
      n: d < 90 && thin > 0.5 ? puffs : 1,
      at: v.copy(at).addScaledVector(n, 0.1 * k),
      vel: w.copy(n).multiplyScalar(0.7).add(WIND),
      spray: 0.3,
      life,
      size: size * k,
      grow: 3.4,
      color: dust,
      alpha: alpha * thin,
      drag: 2.6,
      fadeOut: 0.85,
      from: 0.05,
      to: 0.75,
    });
    if (d < 60)
      p.emit({
        sprite: mat === 'wood' ? 'splinter' : soil ? 'clod' : 'stone',
        n: mat === 'cloth' ? 2 : 5,
        at: v.copy(at).addScaledVector(n, 0.04),
        vel: out,
        spray: 2.2,
        up: soil ? 1.6 : 0.4,
        life: 0.9,
        size: (mat === 'wood' ? 0.075 : 0.032) * power,
        color: dust,
        gravity: 9.8,
        spin: 14,
        fadeOut: 0.2,
        vary: 0.6,
        soft: 0.01,
        floor: n.y > 0.5 ? at.y + 0.01 : -1e9,
      });
    if (mat !== 'ground' && mat !== 'cloth' && d < 80)
      this.decals.add(mat === 'wood' ? 'wood' : 'stone', at, n, (mat === 'wood' ? 0.13 : 0.16) * (0.7 + power * 0.4));
  }
  hole(at: THREE.Vector3, n: THREE.Vector3, mat: Mat, power = 1) {
    if (this.far(at) < 80)
      this.decals.add(
        mat === 'metal' ? 'metal' : mat === 'wood' ? 'wood' : 'stone',
        at,
        n,
        (mat === 'metal' ? 0.075 : 0.14) * (0.7 + power * 0.4),
      );
  }
  /** A round goes into somebody: cloth dust and a little dark spray, nothing more. */
  hit(at: THREE.Vector3, dir: THREE.Vector3, plate: boolean) {
    const p = this.particles,
      k = Math.min(1.8, Math.max(1, this.far(at) / 40));
    w.copy(dir).multiplyScalar(0.9);
    if (plate)
      p.emit({
        sprite: 'spark',
        n: 4,
        at,
        vel: w.clone().multiplyScalar(-2),
        spray: 3.4,
        life: 0.2,
        size: 0.016 * k,
        glow: 3.5,
        color: '#ffe2b8',
        gravity: 9,
        stretch: 0.03,
        soft: 0.01,
      });
    p.emit({
      sprite: 'puff',
      at,
      vel: w,
      spray: 0.4,
      life: 0.5,
      size: 0.14 * k,
      grow: 2.6,
      color: plate ? '#8d877a' : '#571b17',
      alpha: plate ? 0.4 : 0.5,
      drag: 4,
      fadeOut: 0.8,
      from: 0.05,
      to: 0.6,
    });
    if (!plate)
      p.emit({ sprite: 'wisp', n: 2, at, vel: w, spray: 0.7, life: 0.35, size: 0.2 * k, grow: 1.8, color: '#4a1310', alpha: 0.6, drag: 3 });
  }
  /** A bright streak where a round is passing. */
  tracer(a: THREE.Vector3, b: THREE.Vector3, bright = 1) {
    this.ribbons.add(a, b, 0.004, 0.011, '#ffb877', 0.045, 5.5 * bright, Math.min(1, 0.35 + bright * 0.5));
  }

  // ---------------------------------------------------------------- blasts
  blast(at: THREE.Vector3, r: number, o: { air?: boolean; ground?: string; scorch?: boolean } = {}) {
    const p = this.particles,
      d = this.far(at),
      f = this.floorAt(at),
      high = o.air ?? at.y - f > r * 0.55,
      base = v.set(at.x, high ? at.y : Math.max(f, at.y - 0.4), at.z).clone(),
      dust = DUST[o.ground ?? 'soil'] ?? DUST.soil,
      wet = o.ground === 'water',
      k = Math.sqrt(r / 4);
    this.flash(w.copy(base).setY(base.y + r * 0.3), '#ffa552', 130 * r, 0.3 * k, r * 7);
    this.onShake?.(at, Math.min(1, r * 0.14));
    p.emit({
      sprite: 'glow',
      at: w.copy(base).setY(base.y + r * 0.25),
      life: 0.09,
      size: r * 2.6,
      glow: 3.2,
      color: '#ffca8a',
      vary: 0,
      soft: 0.5,
    });
    if (high) {
      p.emit({
        sprite: 'puff',
        n: 3,
        at: base,
        box: r * 0.12,
        spray: r * 0.9,
        life: 1.8 * k,
        size: r * 0.55,
        grow: 2.3,
        color: '#3c3833',
        color2: '#6f6a62',
        alpha: 0.75,
        drag: 3.4,
        spin: 0.4,
        fadeOut: 0.85,
        to: 0.8,
      });
      p.emit({ sprite: 'flame', n: 3, at: base, box: r * 0.1, life: 0.16, size: r * 0.8, grow: 1.4, glow: 1.6, fadeOut: 0.9 });
    } else {
      p.emit({
        sprite: 'blast',
        at: w.set(base.x, base.y + r * 1.06, base.z),
        life: 4.8 * k,
        size: r * 2.3,
        grow: 1.22,
        color: wet ? '#b9c3c6' : '#5d5349',
        color2: wet ? '#d5dde0' : '#857a6b',
        glow: wet ? 0.25 : 1.2,
        rot: (Math.random() - 0.5) * 0.24,
        vary: 0.12,
        fadeOut: 0.72,
        soft: r * 0.25,
      });
      // earth in the air
      if (d < 220)
        p.emit({
          sprite: 'spray',
          n: 4,
          at: w.set(base.x, base.y + r * 0.3, base.z),
          box: r * 0.34,
          vel: UP.clone().multiplyScalar(r * 1.7),
          spray: r * 1.5,
          life: 0.95 * k,
          size: r * 0.8,
          grow: 1.6,
          color: dust,
          alpha: 0.6,
          fadeIn: 0.25,
          drag: 2.4,
          gravity: 4,
          stretch: 0.03,
          fadeOut: 0.8,
        });
      // the ring of dust that runs outwards along the ground
      const n = Math.max(5, Math.round(13 * p.budget));
      for (let i = 0; i < n; i++) {
        const a = ((i + Math.random() * 0.7) / n) * 6.283;
        w.set(Math.sin(a), 0.05, Math.cos(a));
        p.emit({
          sprite: 'puff',
          at: v
            .copy(base)
            .addScaledVector(w, r * 0.35)
            .setY(base.y + r * 0.1),
          vel: w.clone().multiplyScalar(r * (2.6 + Math.random())),
          life: 2.2 * k,
          size: r * 0.5,
          grow: 2.7,
          color: dust,
          alpha: 0.36,
          drag: 3.4,
          fadeOut: 0.92,
          from: 0.1,
          to: 0.9,
        });
      }
    }
    if (d < 240) {
      p.emit({
        sprite: wet ? 'drop' : 'clod',
        n: 16,
        at: base,
        box: r * 0.1,
        vel: UP.clone().multiplyScalar(r * 1.5),
        spray: r * 2.4,
        up: r * 0.8,
        life: 1.9 * k,
        size: 0.1 * k,
        color: dust,
        gravity: 9.8,
        drag: 0.25,
        spin: 12,
        vary: 0.7,
        fadeOut: 0.15,
        soft: 0.02,
        floor: high ? -1e9 : base.y + 0.03,
      });
      p.emit({
        sprite: 'spark',
        n: wet ? 3 : 14,
        at: w.copy(base).setY(base.y + 0.2),
        spray: r * 4.6,
        up: r * 1.4,
        life: 0.7,
        size: 0.045,
        glow: 5.5,
        color: '#ffc583',
        gravity: 9,
        drag: 1.5,
        stretch: 0.05,
        fadeOut: 0.5,
        soft: 0.02,
      });
    }
    // what hangs about afterwards
    p.emit({
      sprite: 'puff',
      n: 2,
      at: w.copy(base).setY(base.y + (high ? 0 : r * 0.5)),
      box: r * 0.25,
      vel: v.copy(WIND).multiplyScalar(1.4).setY(0.55),
      life: 4.6 * k,
      size: r * 0.7,
      grow: 2.1,
      color: '#6a635a',
      color2: '#8f887d',
      alpha: 0.32,
      drag: 0.6,
      fadeIn: 0.12,
      fadeOut: 0.9,
      from: 0.15,
    });
    if (!high && !wet && o.scorch !== false)
      this.marks.add('scorch', base.x, base.z, r * 0.62, '#000', 26, { fade: 6, rot: Math.random() * 6 });
  }
  /** Smoke behind a rocket or a flare. */
  exhaust(at: THREE.Vector3, vel: THREE.Vector3, size = 1) {
    const p = this.particles,
      l = vel.length() || 1,
      // close enough together to make one trail, however fast it goes
      n = Math.min(6, Math.ceil((l * this.dt) / (0.24 * size)));
    w.copy(vel).divideScalar(-l);
    p.emit({
      sprite: 'glow',
      at: v.copy(at).addScaledVector(w, 0.1 * size),
      life: 0.04,
      size: 0.3 * size,
      glow: 1.9,
      color: '#ffc07a',
      vary: 0.1,
      soft: 0.02,
    });
    p.emit({
      sprite: 'jet',
      at: v.copy(at).addScaledVector(w, 0.42 * size),
      vel: w,
      life: 0.04,
      size: 0.15 * size,
      glow: 2.6,
      stretch: 0.6 * size,
      vary: 0.25,
      soft: 0.02,
    });
    for (let i = 0; i < n; i++)
      p.emit({
        sprite: 'puff',
        at: v.copy(at).addScaledVector(w, 0.7 * size + (l * this.dt * i) / n),
        vel: drift
          .copy(w)
          .multiplyScalar(l * 0.05)
          .add(WIND),
        spray: 0.22 * size,
        life: 2,
        size: 0.26 * size,
        grow: 3.6,
        color: '#b9b5ae',
        color2: '#c9c6c0',
        alpha: 0.3,
        drag: 1.8,
        spin: 0.4,
        fadeOut: 0.95,
        from: 0.25,
        to: 0.95,
      });
  }
  dust(at: THREE.Vector3, surface: string, n = 3, power = 1) {
    if (this.far(at) > 90) return;
    this.particles.emit({
      sprite: 'puff',
      n,
      at: v.copy(at).setY(at.y + 0.06),
      box: 0.14,
      vel: WIND,
      spray: 0.9 * power,
      up: 0.35,
      life: 1.1,
      size: 0.24 * power,
      grow: 3.1,
      color: DUST[surface] ?? DUST.soil,
      alpha: 0.26,
      drag: 3.2,
      fadeOut: 0.9,
      to: 0.7,
    });
  }
  splash(at: THREE.Vector3, power = 1) {
    if (this.far(at) > 160) return;
    const p = this.particles;
    p.emit({
      sprite: 'spray',
      n: 2,
      at: v.copy(at).setY(at.y + 0.3 * power),
      vel: UP.clone().multiplyScalar(2.6 * power),
      life: 0.55,
      size: 0.75 * power,
      grow: 1.6,
      color: '#dfe8eb',
      alpha: 0.7,
      drag: 2,
      gravity: 5,
      stretch: 0.05,
      fadeOut: 0.8,
    });
    p.emit({
      sprite: 'drop',
      n: 9 * power,
      at,
      spray: 1.9 * power,
      up: 3.6 * power,
      life: 0.7,
      size: 0.045,
      color: '#e6eef0',
      alpha: 0.8,
      gravity: 9.8,
      stretch: 0.02,
      fadeOut: 0.3,
      soft: 0.01,
    });
    p.emit({ sprite: 'wisp', at: v.copy(at).setY(at.y + 0.1), life: 0.8, size: 0.8 * power, grow: 1.8, color: '#e8eff1', alpha: 0.5 });
  }
  /** A thing falls to pieces. */
  shatter(at: THREE.Vector3, size: number, mat: Mat) {
    const p = this.particles,
      dust = DUST[mat] ?? DUST.wood,
      floor = this.floorAt(at) + 0.02;
    if (mat === 'plant') {
      p.emit({
        sprite: 'leaf',
        n: 16,
        at,
        box: size * 0.3,
        spray: 2,
        up: 1.4,
        life: 1.8,
        size: 0.085,
        color: '#46522f',
        color2: '#575333',
        gravity: 3,
        drag: 2.2,
        spin: 6,
        floor,
      });
      return;
    }
    p.emit({
      sprite: 'spray',
      n: 3,
      at: v.copy(at).setY(at.y + size * 0.2),
      box: size * 0.2,
      vel: UP.clone().multiplyScalar(1.6),
      spray: 1.6,
      life: 0.5,
      size: 0.6 + size * 0.35,
      grow: 1.7,
      color: dust,
      alpha: 0.5,
      drag: 3,
      gravity: 3,
      stretch: 0.04,
      fadeOut: 0.85,
      soft: 0.1,
    });
    p.emit({
      sprite: 'puff',
      n: 5,
      at,
      box: size * 0.3,
      vel: WIND,
      spray: 1.1,
      life: 2.2,
      size: 0.55 + size * 0.35,
      grow: 2.1,
      color: dust,
      alpha: 0.36,
      drag: 2.6,
      spin: 0.4,
      fadeOut: 0.95,
      from: 0.4,
      to: 1,
    });
    p.emit({
      sprite: mat === 'wood' ? 'splinter' : 'stone',
      n: 18,
      at,
      box: size * 0.3,
      spray: 3.4,
      up: 2.2,
      life: 1.9,
      size: mat === 'wood' ? 0.24 : mat === 'metal' ? 0.07 : 0.12,
      color: dust,
      gravity: 9.8,
      spin: 10,
      vary: 0.7,
      fadeOut: 0.2,
      soft: 0.02,
      floor,
    });
    if (mat === 'metal')
      p.emit({
        sprite: 'spark',
        n: 12,
        at,
        spray: 5,
        up: 1.5,
        life: 0.5,
        size: 0.025,
        glow: 5,
        color: '#ffd9a0',
        gravity: 10,
        stretch: 0.04,
        soft: 0.01,
      });
  }
  /** Small flames, wherever something burns. */
  burn(at: THREE.Vector3, size: number) {
    const p = this.particles,
      tongue = (x: number, z: number, s: number) =>
        p.emit({
          sprite: 'flame',
          at: v.set(at.x + x, at.y + s * 0.44, at.z + z),
          life: 1.1,
          size: s,
          grow: 1.06,
          glow: 1.15,
          color: '#4a4540',
          rot: (Math.random() - 0.5) * 0.24,
          fadeIn: 0.2,
          fadeOut: 0.45,
          vary: 0.3,
          soft: s * 0.1,
        });
    tongue(0, 0, size);
    // small ones at its foot, so that it never stands there like a candle
    const a = Math.random() * 6.283;
    tongue(Math.sin(a) * size * 0.34, Math.cos(a) * size * 0.34, size * 0.62);
    if (Math.random() < 0.6) tongue(-Math.sin(a) * size * 0.4, -Math.cos(a) * size * 0.4, size * 0.5);
    if (Math.random() < 0.18) this.smoke(v.copy(at).setY(at.y + size * 0.9), size * 0.7, '#3b3733', 0.34);
    // glowing bits that the heat carries away
    if (Math.random() < 0.5)
      p.emit({
        sprite: 'ember',
        n: size > 1.3 ? 2 : 1,
        at: v.copy(at).setY(at.y + size * 0.6),
        box: size * 0.35,
        vel: w
          .copy(WIND)
          .multiplyScalar(1.2)
          .setY(1.5 + size * 0.6),
        spray: 0.7,
        life: 2.1,
        // the bright part is a quarter of its picture
        size: 0.13,
        grow: 0.45,
        glow: 6,
        color: '#ff9a4d',
        gravity: -0.3,
        drag: 0.3,
        vary: 0.6,
        fadeIn: 0.05,
        fadeOut: 0.5,
        soft: 0.02,
      });
  }
  smoke(at: THREE.Vector3, size: number, color = '#5b554d', alpha = 0.4) {
    this.particles.emit({
      sprite: 'puff',
      at,
      vel: v.copy(WIND).multiplyScalar(1.6).setY(1.1),
      spray: 0.15,
      life: 2.8,
      size,
      grow: 2.7,
      color,
      color2: c.set(color).lerp(new THREE.Color('#a09a90'), 0.4),
      alpha,
      drag: 0.25,
      spin: 0.25,
      fadeIn: 0.12,
      fadeOut: 0.9,
      to: 0.9,
    });
  }
  /** A signal grenade, ten calls a second: thick at the can, then drawn out by the wind. */
  signal(at: THREE.Vector3, color: string) {
    this.particles.emit({
      sprite: 'puff',
      at,
      vel: v.copy(WIND).multiplyScalar(2.1).setY(1.7),
      spray: 0.3,
      life: 6.4,
      size: 0.62,
      grow: 7,
      color,
      color2: c.set(color).lerp(new THREE.Color('#a8a69c'), 0.45),
      alpha: 0.8,
      drag: 0.1,
      spin: 0.35,
      fadeIn: 0.03,
      fadeOut: 0.7,
      to: 0.8,
      vary: 0.35,
    });
  }
}
