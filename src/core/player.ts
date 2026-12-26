import * as THREE from 'three';
import type { Actor, ItemId, MatId } from '../actors/actor';
import { COST, type BuildKind, type BuildSystem, type Spot } from '../build/build';
import { ITEM_IDS, type Items } from '../combat/items';
import { KING_SHOCK } from '../combat/patterns';
import { sweepBody } from '../combat/shotsim';
import type { Sim } from '../combat/sim';
import type { AimPath } from '../fx/aimPath';
import type { Mark } from '../fx/marks';
import { newHit } from '../world/physics';
import type { Item } from '../world/scenery';
import type { CameraRig } from './cameraRig';
import type { Input } from './input';

export interface Interactable {
  pos: THREE.Vector3;
  r: number;
  label: string;
  hold?: number;
  /** wins over closer things, e.g. whoever the quest is waiting for */ rank?: number;
  use: () => void;
}
const hit = newHit(),
  o = new THREE.Vector3(),
  d = new THREE.Vector3(),
  e = new THREE.Vector3(),
  c = new THREE.Vector3(),
  w = new THREE.Vector3();
export const EMOTES: [string, string][] = [
  ['dance', 'Queen’s Waltz'],
  ['thumbsup', 'Good Game'],
  ['foldarms', 'Waiting On You'],
  ['sit', 'Long Think'],
  ['zombieidle', 'Blundered'],
  ['no', 'Resign? No'],
  ['call', 'Tilting'],
  ['kneel', 'Knighted'],
];
const HARVEST: Record<string, [MatId, number]> = {
  wood: ['wood', 1],
  plant: ['wood', 0.6],
  cloth: ['wood', 0.8],
  stone: ['stone', 1],
  metal: ['marble', 1],
  crystal: ['marble', 1.4],
};

/** Turns input into the player's intent: movement, aiming, building, harvesting and items. */
export class PlayerController {
  building = false;
  kind: BuildKind = 'wall';
  mat: MatId = 'wood';
  turn = 0;
  ads = false;
  target: Actor | null = null;
  spot: Spot | null = null;
  prompt: Interactable | null = null;
  hold = 0;
  frozen = false;
  emote = 'dance';
  canBuild = true;
  aimOnFoe = false;
  interactables: () => Interactable[] = () => [];
  assist = 1;
  private swingT = 0;
  private buildT = 0;
  private cone: Mark | null = null;
  private sprintLock = false;
  crouch = false;
  lastSpin = 0;
  harvested: ((m: MatId, n: number) => void) | null = null;
  constructor(
    private sim: Sim,
    private rig: CameraRig,
    private input: Input,
    private build: BuildSystem,
    private items: Items,
    private path: AimPath,
  ) {
    sim.on.on('fire', (a) => {
      if (a === sim.player) rig.recoil(a.piece === 'rook' ? 1.6 : a.piece === 'knight' ? 1 : a.piece === 'pawn' ? 0.32 : 0.5);
    });
    sim.on.on('chop', (it, by, at, n) => {
      if (by && (by.kind === 'player' || by.kind === 'bot')) this.gain(by, it, at, n);
    });
  }
  private gain(by: Actor, it: Item, at: THREE.Vector3, n: number) {
    const [m, k] = HARVEST[it.mat] ?? ['wood', 1];
    const g = Math.max(1, Math.round(((it.gain * 1.7 * Math.min(n, it.maxHp)) / it.maxHp) * k));
    by.inv[m] = Math.min(500, by.inv[m] + g);
    if (by === this.sim.player) {
      this.harvested?.(m, g);
      this.sim.fx.particles.emit({
        sprite: 'square',
        n: 3,
        at,
        spray: 2,
        up: 2,
        life: 0.5,
        size: 0.14,
        color: m === 'wood' ? '#d99a5a' : m === 'stone' ? '#cfcfd6' : '#fff2cf',
        glow: 0.4,
        gravity: 6,
      });
    }
  }
  setMode(m: 'weapon' | 'build' | 'pickaxe') {
    const a = this.sim.player;
    if (!a) return;
    if (m === 'build' && !this.canBuild) return;
    this.building = m === 'build';
    a.tool = m;
    if (m !== 'build') this.build.preview(null, this.mat);
    this.sim.sfx('ui_tick', null, 0.4);
  }
  /** Where the crosshair points in the world. */
  aim(a: Actor, dt: number) {
    const cam = this.rig.cam,
      ph = this.sim.world.physics;
    this.rig.forward(d);
    a.eye(e);
    const start = Math.max(0.4, e.clone().sub(cam.position).dot(d) + 0.35);
    o.copy(cam.position).addScaledVector(d, start);
    const range = a.piece === 'king' ? 40 : a.info.range + 2;
    const h = ph.raycast(o, d, range, hit);
    let far = h ? h.dist : range;
    c.copy(o).addScaledVector(d, far);
    let foe: Actor | null = null;
    this.aimOnFoe = false;
    for (const t of this.sim.actors) {
      if (!this.sim.hostileTo(a, t) || t.has('invis')) continue;
      const k = sweepBody(o, c, t, 0.1);
      if (k >= 0 && k * far < far) {
        far = k * far;
        foe = t;
        c.copy(o).addScaledVector(d, far);
      }
    }
    if (foe) this.aimOnFoe = true;
    if (!foe && this.assist > 0) {
      const soft = this.input.device === 'kbm' ? 0.034 : 0.08;
      let best = soft * this.assist * (this.ads ? 0.8 : 1);
      for (const t of this.sim.actors) {
        if (!this.sim.hostileTo(a, t) || t.untouchable || t.has('invis')) continue;
        t.centre(w);
        const l = w.distanceTo(o);
        if (l > range || l < 1.5) continue;
        const off =
          Math.acos(
            Math.min(
              1,
              Math.max(
                -1,
                w
                  .clone()
                  .sub(o)
                  .multiplyScalar(1 / l)
                  .dot(d),
              ),
            ),
          ) -
          (t.body.r * 0.8) / l;
        if (off < best && ph.clear(o, w)) {
          best = off;
          foe = t;
        }
      }
      if (foe) {
        foe.centre(w);
        const l = w.distanceTo(o);
        c.copy(o).addScaledVector(d, l);
        const lim = foe.body.r * 0.8;
        const dx = c.x - w.x,
          dz = c.z - w.z,
          dl = Math.hypot(dx, dz);
        if (dl > lim) {
          c.x = w.x + (dx / dl) * lim;
          c.z = w.z + (dz / dl) * lim;
        }
        c.y = Math.max(foe.pos.y + 0.2, Math.min(foe.pos.y + foe.height * 0.92, c.y));
        this.aimOnFoe = true;
        if (this.input.device !== 'kbm') {
          const want = Math.atan2(w.x - cam.position.x, w.z - cam.position.z);
          let dy = want - this.rig.yaw;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          if (Math.abs(this.input.lookX) + Math.abs(this.input.mx) > 0.001) this.rig.yaw += Math.max(-1, Math.min(1, dy * 8)) * dt * 0.7;
        }
      }
    }
    this.target = foe;
    a.intent.target = foe;
    a.intent.aim.copy(c);
    if (a.intent.aim.distanceTo(e) < 1.3) a.intent.aim.copy(e).addScaledVector(d, 6);
  }
  update(dt: number) {
    const a = this.sim.player,
      inp = this.input;
    this.prompt = null;
    if (!a) {
      this.path.hide();
      return;
    }
    const I = a.intent;
    this.swingT -= dt;
    this.buildT -= dt;
    if (!a.alive || this.frozen) {
      I.mx = I.mz = 0;
      I.fire = I.ads = I.sprint = I.jump = I.jumpHeld = false;
      this.path.hide();
      this.build.preview(null, this.mat);
      this.ads = false;
      if (this.cone) {
        this.sim.fx.marks.remove(this.cone);
        this.cone = null;
      }
      return;
    }
    this.rig.turn(inp.lookX, inp.lookY, this.ads ? 0.55 : 1);
    a.yaw = this.rig.yaw;
    a.pitch = this.rig.pitch;
    const s = Math.sin(a.yaw),
      k = Math.cos(a.yaw);
    I.mx = inp.mx * -k + inp.my * s;
    I.mz = inp.mx * s + inp.my * k;
    const air = a.moveMode === 'dive' || a.moveMode === 'glide';
    if (inp.device === 'pad' && inp.pressed('sprint')) this.sprintLock = !this.sprintLock;
    if (Math.hypot(inp.mx, inp.my) < 0.3) this.sprintLock = false;
    I.sprint = inp.device === 'touch' ? inp.my > 0.85 : inp.device === 'pad' ? this.sprintLock : inp.down('sprint');
    I.jump = inp.enabled && inp.pressed('jump');
    I.jumpHeld = inp.down('jump');
    if (inp.enabled && inp.pressed('crouch')) {
      if (Math.hypot(I.mx, I.mz) > 0.3 && a.body.grounded) I.roll = true;
      else this.crouch = !this.crouch;
    }
    if (I.jump || I.sprint || !a.body.grounded) this.crouch = false;
    I.crouch = this.crouch;
    this.aim(a, dt);
    if (inp.enabled) this.actions(a, dt, air);
    else {
      I.fire = I.ads = false;
    }
    this.preview(a, dt);
  }
  private actions(a: Actor, dt: number, air: boolean) {
    const inp = this.input,
      I = a.intent;
    if (inp.pressed('build') && !air) this.setMode(this.building ? 'weapon' : 'build');
    if (inp.pressed('pickaxe') && !air) this.setMode(a.tool === 'pickaxe' ? 'weapon' : 'pickaxe');
    const wh = inp.takeWheel();
    if (wh && !air) {
      if (this.building) {
        const l: BuildKind[] = ['wall', 'floor', 'ramp'];
        this.kind = l[(l.indexOf(this.kind) + (wh > 0 ? 1 : 2)) % 3];
        this.sim.sfx('ui_tick', null, 0.4);
      } else this.setMode(a.tool === 'pickaxe' ? 'weapon' : 'pickaxe');
    }
    for (const [i, id] of ITEM_IDS.entries())
      if (inp.pressed(`i${i + 1}` as 'i1')) {
        if (this.building && i < 3) {
          const l: BuildKind[] = ['wall', 'floor', 'ramp'];
          // a D-pad has no third button to spare, so there up and down go through the list
          this.kind = inp.device === 'pad' ? l[(l.indexOf(this.kind) + (i === 1 ? 1 : 2)) % 3] : l[i];
          this.sim.sfx('ui_tick', null, 0.4);
        } else this.useItem(a, id);
      }
    if (inp.pressed('emote') && !air) {
      a.emote = a.emote ? null : this.emote;
      if (a.emote) this.sim.sfx(a.emote === 'dance' ? 'emote' : 'ui_tick', a.pos, 0.6);
    }
    if (inp.pressed('q')) I.q = true;
    if (inp.pressed('f')) I.f = true;
    if (inp.pressed('x')) I.x = true;
    if (inp.pressed('reload')) {
      if (this.building) this.turn = (this.turn + 1) % 4;
      else I.reload = true;
    }
    if (inp.pressed('rotate')) this.turn = (this.turn + 1) % 4;
    this.ads = !this.building && a.tool === 'weapon' && inp.down('aim') && !air;
    I.ads = this.ads;
    const fire = inp.down('fire');
    // a trigger that was already held must not spill the potion
    if (a.using && (inp.pressed('fire') || I.roll)) this.items.cancel(a);
    if (this.building) {
      I.fire = false;
      if (inp.pressed('aim')) {
        const l: MatId[] = ['wood', 'stone', 'marble'];
        this.mat = l[(l.indexOf(this.mat) + 1) % 3];
        this.sim.sfx('ui_tick', null, 0.5);
      }
      if (a.inv[this.mat] < COST) {
        const m = (['wood', 'stone', 'marble'] as MatId[]).find((x) => a.inv[x] >= COST);
        if (m) this.mat = m;
      }
      this.spot = this.build.spot(a, this.kind, this.rig.yaw, this.rig.pitch, this.turn);
      this.build.preview(this.spot, this.mat);
      if (fire && this.buildT <= 0 && !air) {
        if (this.spot.ok && a.inv[this.mat] >= COST) {
          this.build.place(a, this.spot, this.mat);
          this.buildT = 0.13;
          a.view?.gesture('interact', 2.6);
        } else if (inp.pressed('fire'))
          this.sim.on.emit('blocked', a, a.inv[this.mat] < COST ? 'Not enough materials. Harvest more with the pickaxe' : this.spot.why);
      }
    } else if (a.tool === 'pickaxe') {
      I.fire = false;
      if (fire && this.swingT <= 0 && !air && !a.motion) this.swing(a);
    } else I.fire = fire && !a.using;
    // interaction prompts
    let best: Interactable | null = null,
      bd = -99;
    for (const t of this.interactables()) {
      const l = Math.hypot(t.pos.x - a.pos.x, t.pos.z - a.pos.z),
        k = (t.rank ?? 0) * 10 - l;
      if (l < t.r && Math.abs(t.pos.y - a.pos.y) < 3 && k > bd) {
        bd = k;
        best = t;
      }
    }
    this.prompt = best;
    if (best) {
      if (inp.down('interact')) {
        const was = this.hold;
        this.hold += dt;
        const need = best.hold ?? 0;
        if ((need === 0 && inp.pressed('interact')) || (need > 0 && was < need && this.hold >= need)) {
          best.use();
          this.hold = need ? need + 1 : 0;
        }
      } else this.hold = 0;
    } else this.hold = 0;
  }
  useItem(a: Actor, id: ItemId) {
    if (this.building) this.setMode('weapon');
    this.items.use(a, id);
  }
  private swing(a: Actor) {
    this.swingT = 0.46;
    a.swing = 0.46;
    a.emote = null;
    a.view?.gesture(Math.random() < 0.5 ? 'swinga' : 'swingb', 1.15, 0.05);
    this.sim.sfx('swing', a.pos, 0.4, 0.95 + Math.random() * 0.1);
    this.sim.shots.later.push({
      t: 0.17,
      go: () => {
        if (!a.alive) return;
        const ph = this.sim.world.physics;
        a.eye(o);
        this.rig.forward(d);
        let best = ph.raycast(o, d, 3.1, hit);
        if (!best || best.kind !== 'shape') {
          let bs = null as null | { s: import('../world/physics').Shape; k: number };
          const f = a.facing(w);
          ph.near(a.pos.x, a.pos.z, 2.7, (s) => {
            const dx = s.x - a.pos.x,
              dz = s.z - a.pos.z,
              l = Math.hypot(dx, dz) || 1;
            const reach = l - (s.kind === 'cyl' ? s.r : Math.min(s.half!.x, s.half!.z));
            const dot = (dx * f.x + dz * f.z) / l;
            if (reach < 2 && dot > 0.45 && Math.abs(s.y - a.pos.y - 1) < s.hh + 1.4 && (!bs || reach - dot < bs.k))
              bs = { s, k: reach - dot };
          });
          if (bs) {
            const s = (bs as { s: import('../world/physics').Shape }).s;
            const l = Math.hypot(s.x - a.pos.x, s.z - a.pos.z) || 1;
            best = hit;
            hit.kind = 'shape';
            hit.shape = s;
            hit.point.set(
              s.x - ((s.x - a.pos.x) / l) * (s.kind === 'cyl' ? s.r : 0.3),
              a.pos.y + 1.2,
              s.z - ((s.z - a.pos.z) / l) * (s.kind === 'cyl' ? s.r : 0.3),
            );
            hit.normal.set(-(s.x - a.pos.x) / l, 0.3, -(s.z - a.pos.z) / l);
          }
        }
        for (const t of [...this.sim.enemies(a, a.pos, 2.4)])
          if (t.centre(c).sub(a.centre(o)).normalize().dot(a.facing(w)) > 0.4) {
            this.sim.damage(t, 20 * a.dmgMul, { src: a, kind: 'melee' });
            this.sim.sfx('hit_flesh', t.pos, 0.6);
            this.rig.shake(0.12);
            return;
          }
        if (best) {
          const p = best.point.clone(),
            n = best.normal.clone();
          const s = best.shape,
            m = (s?.ref as Item | undefined)?.mat ?? 'stone';
          this.sim.fx.chips(p, n, best.kind === 'ground' ? 'ground' : m, 'soil', 1.2);
          this.sim.sfx(
            best.kind === 'ground'
              ? 'hit_dirt'
              : `chop_${m === 'wood' || m === 'plant' || m === 'cloth' ? 'wood' : m === 'metal' ? 'metal' : 'stone'}`,
            p,
            0.7,
            0.92 + Math.random() * 0.16,
          );
          this.rig.shake(0.1);
          if (s && best.kind === 'shape') this.sim.hitShape(s, 50, a, p, true);
        }
      },
    });
  }
  private preview(a: Actor, dt: number) {
    const armed = a.tool === 'weapon' && !this.building && a.moveMode === 'ground' && a.reloadT <= 0 && !a.emote && !a.using && !a.motion;
    if (a.piece === 'king' && armed && this.ads) {
      const m = (this.cone ??= this.sim.fx.marks.add('cone', a.pos.x, a.pos.z, KING_SHOCK.front, a.skin.shot.color, 1e9, { alpha: 0.35 }));
      m.x = a.pos.x;
      m.z = a.pos.z;
      m.y = a.pos.y;
      m.flat = a.body.floor !== 'ground';
      m.rot = Math.PI + a.yaw;
    } else if (this.cone) {
      this.sim.fx.marks.remove(this.cone);
      this.cone = null;
    }
    if (!armed || a.piece === 'king' || a.skin.id === 'queenbee') {
      this.path.hide();
      return;
    }
    const from = this.sim.muzzle(a, new THREE.Vector3());
    const plan = this.sim.shots.plan(a, from, a.intent.aim, a.side === 1 ? -1 : 1);
    this.path.show(
      plan.paths.map((p) => p.pts),
      this.aimOnFoe ? '#ff6a5a' : a.skin.shot.color,
      this.ads ? 0.75 : a.lastFire < 1.5 ? 0.42 : 0.24,
      this.rig.cam.position,
      dt,
      a.piece === 'rook' ? from.distanceTo(a.intent.aim) : 70,
    );
  }
}
