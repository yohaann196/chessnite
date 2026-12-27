import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { Game, Mode } from '../core/game';
import { EBONY, look } from '../data/skins';
import type { PieceId } from '../data/types';
import { ui } from '../ui/state';
import type { Shape } from '../world/physics';

/** Backdrop spots with a view: x, z, facing. */
const STAGE = { x: 96, z: 214, yaw: 2.35 };
/** Your piece on a pedestal, with a shooting range beside it for trying skins. */
export class Lobby implements Mode {
  readonly id = 'lobby' as const;
  crosshair = false;
  actor!: Actor;
  private t = 0;
  demo = false;
  private demoT = 0;
  private demoShots = 0;
  private demoK = 0;
  private dummies: Actor[] = [];
  private y = 0;
  spin = 0;
  private idleT = 6;
  private look = new THREE.Vector3();
  private pos = new THREE.Vector3();
  private stage: THREE.Object3D | null = null;
  private slab: Shape | null = null;
  private pp = new THREE.Vector3();
  private pl = new THREE.Vector3();
  constructor(private g: Game) {}
  interactables() {
    return [];
  }
  enter() {
    const { sim, world, input, save } = this.g;
    input.enabled = false;
    input.release();
    // the first time the loading screen stays until the picture is ready
    if (ui.screen.value !== 'loading') ui.screen.value = 'lobby';
    world.sky.setHour(17.4);
    world.sky.environment(this.g.renderer.gl, world.scene, true);
    const f = world.island.field;
    this.y = f.at(STAGE.x, STAGE.z) + 0.55;
    const ped = new THREE.Mesh(world.scenery.geometry('pedestal').meshes[0], world.solidMat);
    ped.position.set(STAGE.x, this.y - 1.2, STAGE.z);
    ped.castShadow = ped.receiveShadow = true;
    sim.root.add(ped);
    this.stage = ped;
    ped.geometry.computeBoundingBox();
    const r = ped.geometry.boundingBox!.max.x;
    world.mown.patch.set(STAGE.x, STAGE.z, r + 0.06);
    this.slab = world.physics.addCylinder(STAGE.x, this.y - 1.2, STAGE.z, r, 1.2, 'stone', null);
    this.spawn(save.data.piece, save.data.skins[save.data.piece]);
    this.g.audio.music('lobby');
    this.g.audio.ambience('day', 0.5);
    this.g.focus.set(STAGE.x, this.y, STAGE.z);
    this.cam(0, true);
    world.update(0.016, this.g.rig.cam, this.g.focus, true);
  }
  private spawn(piece: PieceId, skin: string) {
    const { sim } = this.g;
    if (this.actor) sim.despawn(this.actor);
    const a = (this.actor = sim.spawn({ kind: 'player', name: 'You', piece, skin, team: 1 }, STAGE.x, STAGE.z, this.y));
    a.frozenInput = true;
    a.data.keep = true;
    sim.player = null;
    a.yaw = STAGE.yaw + this.spin;
    a.body.grounded = true;
  }
  /** Try on a piece and skin. */
  show(piece: PieceId, skin: string) {
    const { sim, fx } = this.g;
    if (this.actor.piece === piece && this.actor.skin.id === skin) return;
    this.tidy();
    sim.transform(this.actor, piece, skin);
    const a = this.actor;
    a.emote = null;
    fx.tiles(a.pos.x, a.pos.z, 3, a.skin.shot.color, 0.6);
    fx.particles.emit({
      sprite: ['star', 'orb'],
      n: 22,
      at: a.centre(new THREE.Vector3()),
      box: 0.6,
      spray: 2.4,
      up: 1,
      life: 0.7,
      size: 0.3,
      color: a.skin.shot.color2,
      color2: a.skin.shot.color,
      bright: 2,
    });
    this.g.audio.play('swap', null, 0.6);
    this.demoT = 0.5;
    this.idleT = 5;
  }
  /** Nothing of the last skin's shots may linger when another one takes the stage. */
  private tidy() {
    const { sim } = this.g;
    sim.shots.clear();
    sim.zones.clear();
    sim.fx.clear();
    for (const d of this.dummies) d.status.clear();
    for (const a of [...sim.actors]) if (a !== this.actor && !this.dummies.includes(a)) sim.despawn(a);
  }
  emote(id: string | null) {
    this.actor.emote = id;
  }
  setDemo(on: boolean) {
    if (on === this.demo) return;
    this.demo = on;
    const { sim, world } = this.g;
    for (const d of this.dummies) sim.despawn(d);
    this.dummies.length = 0;
    this.tidy();
    const a = this.actor;
    a.emote = null;
    a.intent.fire = false;
    if (on) {
      const ebony = look(
        {
          head: EBONY,
          clothA: { color: '#4a2c5e' },
          clothB: { color: '#7a2440' },
          skin: { color: '#2a2433' },
          accent: { color: '#ff5a7a', glow: 2 },
        },
        '#ff6b8a',
        'angry',
        '#ff5a7a',
      );
      const yaw = STAGE.yaw;
      for (const [d, s] of [
        [13, 0],
        [16, 3.4],
        [17, -3.2],
      ]) {
        const x = STAGE.x + Math.sin(yaw) * d + Math.cos(yaw) * s,
          z = STAGE.z + Math.cos(yaw) * d - Math.sin(yaw) * s,
          e = sim.spawn({ kind: 'enemy', name: 'Dummy', piece: 'pawn', team: 2, look: ebony, hp: 90 }, x, z, world.island.field.at(x, z));
        e.yaw = yaw + Math.PI;
        this.dummies.push(e);
      }
      this.demoT = 0.7;
    }
  }
  private cam(dt: number, snap = false) {
    const yaw = STAGE.yaw,
      wide = this.g.rig.cam.aspect,
      tab = ui.tab.value;
    const f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)),
      r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const o = new THREE.Vector3(STAGE.x, this.y, STAGE.z);
    const portrait = wide < 1;
    const side = portrait ? 0 : tab === 'play' ? 0.06 : tab === 'locker' || tab === 'shop' ? -0.3 : -0.85,
      d = portrait ? 6.4 : tab === 'locker' || tab === 'shop' ? 4.4 : 4.9;
    if (this.demo) {
      // over the shoulder, with the targets in the middle and the hero to the side
      this.pos
        .copy(o)
        .addScaledVector(f, portrait ? -6.4 : -4.4)
        .addScaledVector(r, portrait ? 2.6 : 3.7)
        .setY(this.y + (portrait ? 3.5 : 2.7));
      this.look
        .copy(o)
        .addScaledVector(f, 7.4)
        .addScaledVector(r, portrait ? -0.9 : 0.9)
        .setY(this.y + (portrait ? -0.9 : 0.1));
    } else {
      this.pos
        .copy(o)
        .addScaledVector(f, d)
        .addScaledVector(r, side * 0.4)
        .setY(this.y + 1.35 + Math.sin(this.t * 0.4) * 0.03);
      this.look
        .copy(o)
        .addScaledVector(r, side)
        .setY(this.y + (portrait ? 0.6 : 0.98));
    }
    const gy = this.g.world.island.field.at(this.pos.x, this.pos.z) + 0.5;
    if (this.pos.y < gy) this.pos.y = gy;
    const k = snap ? 1 : 1 - Math.exp(-dt * 5);
    this.pp.lerp(this.pos, k);
    this.pl.lerp(this.look, k);
    const c = this.g.rig.cam;
    c.position.copy(this.pp);
    c.up.set(0, 1, 0);
    c.lookAt(this.pl);
    const fov = this.demo ? 52 : 42;
    if (Math.abs(c.fov - fov) > 0.1) {
      c.fov += (fov - c.fov) * k;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }
  camera(dt: number) {
    this.cam(dt);
    return true;
  }
  update(dt: number) {
    this.t += dt;
    const a = this.actor,
      { sim } = this.g;
    a.yaw = STAGE.yaw + (this.demo ? 0 : this.spin);
    a.pitch = 0;
    a.vel.set(0, 0, 0);
    a.pos.set(STAGE.x, this.y, STAGE.z);
    a.body.grounded = true;
    if (a.view && !this.demo) (a.view as unknown as { yaw: number }).yaw = a.yaw;
    if (this.demo) {
      a.frozenInput = true;
      this.demoT -= dt;
      const t = this.dummies[0];
      for (const d of this.dummies) {
        d.hp = d.maxHp;
        const o = d.home;
        d.vel.x += (o.x - d.pos.x) * dt * 14;
        d.vel.z += (o.z - d.pos.z) * dt * 14;
      }
      if (t) {
        a.intent.aim.copy(t.centre(new THREE.Vector3()));
        if (a.piece === 'king') {
          const d = this.dummies.map((x, i) => ({ x, i }));
          for (const { x, i } of d) {
            const q = STAGE.yaw + (this.g.rig.cam.aspect < 1 ? [0, -0.42, -0.8] : [0, 0.5, -0.5])[i],
              l = [5.5, 7.5, 8][i];
            x.home.set(STAGE.x + Math.sin(q) * l, x.home.y, STAGE.z + Math.cos(q) * l);
          }
        }
        a.intent.target = t;
      }
      // Hold the trigger until the shot is off, however long a frame takes. One skin has to be charged.
      if (this.demoT > 0) this.demoShots = a.shots;
      const done = a.skin.id === 'neoncitadel' ? this.demoT < -1 : a.shots > this.demoShots;
      a.intent.fire = this.demoT <= 0 && !done;
      if (done) this.demoT = 1.25;
      if (a.reloadT > 0) a.reloadT = Math.min(a.reloadT, 0.3);
    } else {
      a.intent.fire = false;
      if (!a.emote) {
        this.idleT -= dt;
        if (this.idleT <= 0) {
          this.idleT = 8 + Math.random() * 6;
          if (ui.tab.value !== 'locker') a.view?.act(['foldarms', 'thumbsup'][this.demoK++ % 2], 1, 0.25);
        }
      }
    }
    void sim;
  }
  exit() {
    this.setDemo(false);
    this.stage?.removeFromParent();
    this.stage = null;
    if (this.slab) this.g.world.physics.remove(this.slab);
    this.slab = null;
    this.g.world.mown.patch.z = 0;
  }
}
