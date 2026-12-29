import * as THREE from 'three';
import type { Actor, ItemId, MatId } from '../actors/actor';
import { BUILD_KINDS, COST, type BuildKind, type BuildSystem, type Spot } from '../build/build';
import type { Items } from '../combat/items';
import { sweepBody } from '../combat/shots';
import type { Sim } from '../combat/sim';
import { newHit, type Shape } from '../world/physics';
import type { Item } from '../world/scenery';
import type { CameraRig } from './cameraRig';
import type { Input } from './input';

export interface Interactable {
  pos: THREE.Vector3;
  r: number;
  label: string;
  /** a second, quieter line */ sub?: string;
  /** seconds the key has to be held */ hold?: number;
  /** wins over closer things, e.g. whoever the mission is waiting for */ rank?: number;
  /** what the hands do meanwhile */ clip?: string;
  use: () => void;
}
const hit = newHit(),
  o = new THREE.Vector3(),
  d = new THREE.Vector3(),
  e = new THREE.Vector3(),
  c = new THREE.Vector3(),
  w = new THREE.Vector3(),
  RANGE = 700;
const HARVEST: Record<string, [MatId, number]> = {
  wood: ['wood', 1],
  plant: ['wood', 0.6],
  cloth: ['wood', 0.8],
  stone: ['stone', 1],
  metal: ['metal', 1],
  crystal: ['metal', 1.4],
};
const MATS: MatId[] = ['wood', 'stone', 'metal'];

/** Turns input into the player's intent: movement, aiming, building, digging and what is in the pockets. */
export class PlayerController {
  building = false;
  kind: BuildKind = 'low';
  mat: MatId = 'wood';
  turn = 0;
  ads = false;
  target: Actor | null = null;
  spot: Spot | null = null;
  prompt: Interactable | null = null;
  hold = 0;
  frozen = false;
  emote = 'thumbsup';
  canBuild = true;
  /** the sight rests on somebody */ aimOnFoe = false;
  /** metres to whatever the sight rests on */ far = 0;
  interactables: () => Interactable[] = () => [];
  assist = 1;
  crouch = false;
  private swingT = 0;
  private buildT = 0;
  private sprintLock = false;
  private clipT = 0;
  harvested: ((m: MatId, n: number) => void) | null = null;
  constructor(
    private sim: Sim,
    private rig: CameraRig,
    private input: Input,
    private build: BuildSystem,
    private items: Items,
  ) {
    sim.on.on('fire', (a) => {
      if (a !== sim.player) return;
      const g = a.gun.w;
      rig.recoil(g.kick * (a.intent.ads ? 1 : 1.2) * (a.low ? 0.78 : 1) * (a.has('brace') ? 0.35 : 1));
    });
    sim.on.on('chop', (it, by, at, n) => {
      if (by && (by.kind === 'player' || by.kind === 'bot')) this.gain(by, it, at, n);
    });
  }
  private gain(by: Actor, it: Item, _at: THREE.Vector3, n: number) {
    const [m, k] = HARVEST[it.mat] ?? ['wood', 1],
      g = Math.max(1, Math.round(((it.gain * 1.7 * Math.min(n, it.maxHp)) / it.maxHp) * k));
    by.inv[m] = Math.min(500, by.inv[m] + g);
    if (by === this.sim.player) this.harvested?.(m, g);
  }
  setMode(m: 'weapon' | 'build' | 'spade') {
    const a = this.sim.player;
    if (!a || (m === 'build' && !this.canBuild)) return;
    if (a.tool !== m) this.sim.sfx('draw', a.pos, 0.35);
    this.building = m === 'build';
    a.tool = m;
    if (m !== 'build') this.build.preview(null, this.mat);
  }
  /** Weapon in hand: 0 one's own, 1 a found one. */
  private draw(a: Actor, n: number) {
    if (a.tool !== 'weapon') this.setMode('weapon');
    if (a.swap(n)) this.sim.sfx('draw', a.pos, 0.5);
  }
  /** Where the sight points in the world. */
  aim(a: Actor, dt: number) {
    const cam = this.rig.cam,
      ph = this.sim.world.physics,
      g = a.gun.w;
    cam.getWorldDirection(d);
    a.eye(e);
    const start = this.rig.through ? 0.1 : Math.max(0.4, e.clone().sub(cam.position).dot(d) + 0.35);
    o.copy(cam.position).addScaledVector(d, start);
    const h = ph.raycast(o, d, RANGE, hit);
    let far = h ? h.dist : RANGE,
      foe: Actor | null = null;
    c.copy(o).addScaledVector(d, far);
    for (const t of this.sim.actors) {
      if (!this.sim.hostileTo(a, t) || t.has('ghost')) continue;
      const k = sweepBody(o, c, t, 0.04);
      if (k >= 0 && k * far < far) {
        far *= k;
        foe = t;
        c.copy(o).addScaledVector(d, far);
      }
    }
    this.aimOnFoe = !!foe;
    this.far = far + start;
    // with a stick or a thumb the sight slows down on somebody and drifts along with them
    if (this.input.device !== 'kbm' && this.assist > 0) {
      let best = 0.075 * this.assist * (this.ads ? 0.7 : 1),
        near: Actor | null = foe;
      if (!foe)
        for (const t of this.sim.actors) {
          if (!this.sim.hostileTo(a, t) || t.untouchable || t.has('ghost')) continue;
          const l = t.centre(w).distanceTo(o);
          if (l > 90 || l < 1.5) continue;
          const off =
            Math.acos(
              Math.min(
                1,
                Math.max(
                  -1,
                  w
                    .sub(o)
                    .multiplyScalar(1 / l)
                    .dot(d),
                ),
              ),
            ) -
            (t.body.r * 0.8) / l;
          if (off < best && ph.clear(o, t.centre(w))) {
            best = off;
            near = t;
          }
        }
      if (near && Math.abs(this.input.lookX) + Math.abs(this.input.mx) > 0.001) {
        near.centre(w);
        const y = turnTo(Math.atan2(w.x - cam.position.x, w.z - cam.position.z) - this.rig.yaw),
          p = Math.asin(Math.max(-1, Math.min(1, (w.y - cam.position.y) / w.distanceTo(cam.position)))) - this.rig.pitch,
          k = dt * 1.5 * this.assist;
        this.rig.yaw += Math.max(-0.5, Math.min(0.5, y * 6)) * k;
        this.rig.pitch += Math.max(-0.3, Math.min(0.3, p * 5)) * k * 0.6;
      }
    }
    // missiles follow whoever is nearest to the sight
    let mark = foe;
    if (!mark && g.home) {
      let best = 0.06;
      for (const t of this.sim.actors) {
        if (!this.sim.hostileTo(a, t) || t.untouchable || t.has('ghost')) continue;
        const l = t.centre(w).distanceTo(o);
        if (l > 150) continue;
        const off = Math.acos(
          Math.min(
            1,
            Math.max(
              -1,
              w
                .sub(o)
                .multiplyScalar(1 / l)
                .dot(d),
            ),
          ),
        );
        if (off < best && ph.clear(o, t.centre(w))) {
          best = off;
          mark = t;
        }
      }
    }
    this.target = foe;
    a.intent.target = mark;
    a.intent.aim.copy(c);
    if (a.intent.aim.distanceTo(e) < 1.3) a.intent.aim.copy(e).addScaledVector(d, 6);
  }
  update(dt: number) {
    const a = this.sim.player,
      inp = this.input;
    this.prompt = null;
    if (!a) return;
    const I = a.intent;
    this.swingT -= dt;
    this.buildT -= dt;
    if (!a.alive || this.frozen) {
      I.mx = I.mz = 0;
      I.fire = I.ads = I.sprint = I.jump = I.jumpHeld = false;
      this.build.preview(null, this.mat);
      this.ads = false;
      return;
    }
    // the closer the picture, the finer the hand
    this.rig.turn(inp.lookX, inp.lookY, this.ads ? (this.rig.through ? a.gun.w.zoom : 0.62) : 1);
    a.yaw = this.rig.yaw;
    a.pitch = this.rig.pitch;
    const s = Math.sin(a.yaw),
      k = Math.cos(a.yaw);
    I.mx = inp.mx * -k + inp.my * s;
    I.mz = inp.mx * s + inp.my * k;
    const air = a.moveMode === 'dive' || a.moveMode === 'glide',
      moving = Math.hypot(inp.mx, inp.my) > 0.3;
    if (inp.device === 'pad' && inp.pressed('sprint')) this.sprintLock = !this.sprintLock;
    if (!moving) this.sprintLock = false;
    I.sprint = inp.device === 'touch' ? inp.my > 0.85 : inp.device === 'pad' ? this.sprintLock : inp.down('sprint');
    if (this.ads) I.sprint = false;
    I.jump = inp.enabled && inp.pressed('jump');
    I.jumpHeld = inp.down('jump');
    // out of the line of fire: jump while aiming, or its own key
    if (inp.enabled && a.body.grounded && moving && (inp.pressed('roll') || (this.ads && I.jump))) {
      I.roll = true;
      I.jump = false;
    }
    if (inp.enabled && inp.pressed('crouch')) {
      const fast = Math.hypot(a.vel.x, a.vel.z) > a.info.run + 0.6;
      if (fast && a.body.grounded && this.sim.abilities.slide(a)) this.crouch = false;
      else this.crouch = !this.crouch;
    }
    if (I.jump || I.sprint || !a.body.grounded) this.crouch = false;
    I.crouch = this.crouch;
    this.aim(a, dt);
    if (inp.enabled) this.actions(a, dt, air);
    else {
      I.fire = I.ads = this.ads = false;
    }
  }
  private actions(a: Actor, dt: number, air: boolean) {
    const inp = this.input,
      I = a.intent;
    if (inp.pressed('build') && !air) this.setMode(this.building ? 'weapon' : 'build');
    const wh = inp.takeWheel(),
      step = wh ? Math.sign(wh) : inp.pressed('swap') ? 1 : 0;
    if (this.building) {
      if (step) this.kind = BUILD_KINDS[(BUILD_KINDS.indexOf(this.kind) + step + 4) % 4];
      (['w1', 'w2', 'spade', 'armour'] as const).forEach((k, i) => {
        if (inp.pressed(k)) this.kind = BUILD_KINDS[i];
      });
    } else if (!air) {
      if (inp.pressed('spade')) this.setMode(a.tool === 'spade' ? 'weapon' : 'spade');
      if (inp.pressed('w1')) this.draw(a, 0);
      if (inp.pressed('w2')) this.draw(a, 1);
      if (step) this.draw(a, a.tool !== 'weapon' || !a.slots[1] ? 0 : 1 - a.slot);
      if (inp.pressed('armour')) this.useItem(a, a.inv.mini > 0 && (a.shield < 75 || a.inv.big <= 0) ? 'mini' : 'big');
    }
    if (inp.pressed('medkit')) this.useItem(a, 'med');
    if (inp.pressed('frag')) this.useItem(a, 'bomb');
    if (inp.pressed('emote') && !air) a.emote = a.emote ? null : this.emote;
    if (inp.pressed('q')) I.q = true;
    if (inp.pressed('f')) I.f = true;
    if (inp.pressed('x')) I.x = true;
    if (inp.pressed('melee') && !air) I.melee = true;
    if (inp.pressed('reload')) {
      if (this.building) this.turn = (this.turn + 1) % 4;
      else I.reload = true;
    }
    this.ads = !this.building && a.tool === 'weapon' && inp.down('aim') && !air && !a.motion && a.meleeT <= 0 && a.reloadT <= 0;
    I.ads = this.ads;
    this.rig.steady = this.ads && inp.down('sprint');
    const fire = inp.down('fire');
    // a trigger that was already held must not spill what one is busy with
    if (a.using && (inp.pressed('fire') || I.roll)) this.items.cancel(a);
    if (this.building) {
      I.fire = false;
      if (inp.pressed('aim')) this.mat = MATS[(MATS.indexOf(this.mat) + 1) % 3];
      if (a.inv[this.mat] < COST) this.mat = MATS.find((x) => a.inv[x] >= COST) ?? this.mat;
      this.spot = this.build.spot(a, this.kind, this.rig.yaw, this.rig.pitch, this.turn);
      this.build.preview(this.spot, this.mat);
      if (fire && this.buildT <= 0 && !air) {
        if (this.spot.ok && a.inv[this.mat] >= COST) {
          this.build.place(a, this.spot, this.mat);
          this.buildT = 0.2;
          a.view?.gesture('interact', 2.2);
        } else if (inp.pressed('fire'))
          this.sim.on.emit('blocked', a, a.inv[this.mat] < COST ? 'Not enough material. The spade gets more' : this.spot.why);
      }
    } else if (a.tool === 'spade') {
      I.fire = false;
      if (fire && this.swingT <= 0 && !air && !a.motion) this.swing(a);
    } else I.fire = fire && !a.using;
    this.prompts(a, dt);
  }
  private prompts(a: Actor, dt: number) {
    const inp = this.input;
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
    if (!best || !inp.down('interact')) {
      if (this.hold > 0 && this.clipT > 0) a.view?.anim.stopUpper(0.2);
      this.hold = this.clipT = 0;
      return;
    }
    const was = this.hold,
      need = best.hold ?? 0;
    this.hold += dt;
    if (need > 0 && this.hold < need && (this.clipT -= dt) <= 0) {
      a.view?.left(best.clip ?? 'interact', 1);
      this.clipT = 1.4;
    }
    if ((need === 0 && inp.pressed('interact')) || (need > 0 && was < need && this.hold >= need)) {
      best.use();
      this.hold = need ? need + 1 : 0;
    }
  }
  useItem(a: Actor, id: ItemId) {
    if (this.building) this.setMode('weapon');
    this.items.use(a, id);
  }
  /** One stroke with the spade: against a person, a tree, a rock, a wall. */
  private swing(a: Actor) {
    this.swingT = 0.52;
    a.swing = 0.5;
    a.emote = null;
    a.view?.gesture(Math.random() < 0.5 ? 'swing' : 'chop', 1.1, 0.05);
    this.sim.sfx('swing', a.pos, 0.4, 0.95 + Math.random() * 0.1);
    this.sim.shots.later(0.2, () => {
      if (!a.alive) return;
      const ph = this.sim.world.physics,
        f = a.facing(new THREE.Vector3());
      for (const t of [...this.sim.enemies(a, a.pos, 2.4)])
        if (t.centre(c).sub(a.centre(o)).normalize().dot(f) > 0.4) {
          this.sim.damage(t, 34 * a.dmgMul, { src: a, kind: 'melee' });
          this.sim.sfx('hit_body', t.pos, 0.6);
          this.rig.shake(0.12);
          return;
        }
      a.eye(o);
      this.rig.forward(d);
      const h = ph.raycast(o, d, 3.1, hit, null, false, true);
      let shape: Shape | null = h?.kind === 'shape' ? h.shape : null;
      const p = h ? h.point.clone() : new THREE.Vector3(),
        n = h ? h.normal.clone() : new THREE.Vector3(0, 1, 0);
      if (!shape) {
        // forgiving: whatever breakable stands closest in front
        let bs = 9;
        ph.near(a.pos.x, a.pos.z, 2.7, (s) => {
          const dx = s.x - a.pos.x,
            dz = s.z - a.pos.z,
            l = Math.hypot(dx, dz) || 1,
            reach = l - (s.kind === 'cyl' ? s.r : Math.min(s.half!.x, s.half!.z)),
            dot = (dx * f.x + dz * f.z) / l;
          if (reach < 2 && dot > 0.45 && Math.abs(s.y - a.pos.y - 1) < s.hh + 1.4 && reach - dot < bs) {
            bs = reach - dot;
            shape = s;
            const r = s.kind === 'cyl' ? s.r : 0.3;
            p.set(s.x - (dx / l) * r, a.pos.y + 1.1, s.z - (dz / l) * r);
            n.set(-dx / l, 0.3, -dz / l);
          }
        });
      }
      if (!shape && !h) return;
      const s = shape as Shape | null,
        m = s ? ((s.ref as Item | undefined)?.mat ?? s.mat) : 'stone',
        ground = !s && h?.kind === 'ground';
      this.sim.fx.impact(p, n, ground ? 'ground' : m, this.sim.world.valley.surface(p.x, p.z), 0.9);
      this.sim.sfx(
        ground ? 'impact_dirt' : `chop_${m === 'wood' || m === 'plant' || m === 'cloth' ? 'wood' : m === 'metal' ? 'metal' : 'stone'}`,
        p,
        0.7,
        0.92 + Math.random() * 0.16,
      );
      this.rig.shake(0.08);
      if (s) this.sim.hitShape(s, 50, a, p, true);
    });
  }
}
const turnTo = (y: number) => Math.atan2(Math.sin(y), Math.cos(y));
