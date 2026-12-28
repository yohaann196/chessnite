import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { keyU } from '../actors/bodyMaterial';
import type { Game, Mode, Needs } from '../core/game';
import type { HeroId } from '../data/types';
import { ui } from '../ui/state';
import { outfitGear, spawnPlayer } from './shared';

/** Where the agent waits for the helicopter, and which way they look, in degrees: 0 south, 90 east. */
const STAGE = { x: 27, z: 231.1, face: 104 },
  /** the firing line, and the target */ RANGE = { x: 47.7, z: 270.5, tx: 47, tz: 287 },
  /** last light on the clouds */ HOUR = 20.57,
  /** and good light to shoot in */ MORNING = 8.4,
  RAD = Math.PI / 180;
type View = { from: [number, number, number]; to: [number, number, number]; fov: number };
/** The picture on the first page, made for a screen of 16 to 9. tools/ui/stills.mjs photographs exactly this. */
const HOME: View = { from: [4.2, 1.1, -0.8], to: [-2, 1.45, 0.65], fov: 24 },
  /** from head to foot, for choosing what to wear */ WHOLE: View = { from: [5.9, 1.02, -1.12], to: [-3, 0.92, 0.5], fov: 24 };
/** How the still picture lies in a window with other proportions (CSS: object-fit: cover, object-position). */
export const FRAME = { ratio: 16 / 9, x: 0.6, y: 0.45 };

/** The agent who is chosen, waiting beside the helicopter; and a firing range for trying what an outfit shoots. */
export class Lobby implements Mode {
  readonly id = 'lobby' as const;
  crosshair = false;
  actor!: Actor;
  demo = false;
  spin = 0;
  private t = 0;
  private demoT = 0;
  private shots = 0;
  private idleT = 7;
  private idleN = 0;
  private want = '';
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private pp = new THREE.Vector3();
  private pl = new THREE.Vector3();
  private cut = true;
  constructor(private g: Game) {}
  private get worn() {
    const d = this.g.save.data;
    return d.outfits[d.hero];
  }
  needs(): Needs {
    return { people: [this.worn], gear: outfitGear([this.worn]) };
  }
  interactables() {
    return [];
  }
  enter() {
    const { world, input } = this.g;
    this.t = 0;
    input.enabled = false;
    input.release();
    ui.screen.value = 'lobby';
    this.g.hour(HOUR);
    this.light(true);
    this.spawn();
    this.g.audio.music('lobby');
    this.g.audio.ambience('day', 0.4);
    this.g.focus.copy(this.actor.pos);
    this.cam(0);
    world.update(0.016, this.g.rig.cam, this.g.focus, true);
  }
  private spawn() {
    const a = (this.actor = spawnPlayer(this.g, STAGE.x, STAGE.z));
    this.g.sim.player = null;
    a.frozenInput = a.invulnerable = true;
    a.data.keep = true;
    a.body.grounded = true;
    a.yaw = STAGE.face * RAD;
    this.want = a.look;
  }
  private light(on: boolean) {
    const [a, b] = keyU.uKey.value;
    a.set(0.6, 0.42, 0.75, on ? 0.95 : 0);
    b.set(-0.8, 0.3, 0.3, on ? 1.7 : 0);
  }
  /** Somebody else, or something else to wear. The files may still have to arrive. */
  async show(hero: HeroId, outfit: string) {
    if (this.want === outfit) return;
    this.want = outfit;
    const { sim } = this.g;
    await this.g.provide({ people: [outfit], gear: outfitGear([outfit]) }).catch(() => 0);
    // meanwhile another one may have been asked for, or the game has begun
    if (this.want !== outfit || this.g.mode !== this) return;
    this.tidy();
    sim.transform(this.actor, hero, outfit);
    this.actor.emote = null;
    this.g.audio.play('ui_equip', null, 0.35);
    this.demoT = 0.8;
    this.idleT = 7;
  }
  private tidy() {
    const { sim } = this.g;
    sim.shots.clear();
    sim.zones.clear();
    sim.fx.clear();
  }
  emote(id: string | null) {
    this.actor.emote = id;
    this.idleT = 9;
  }
  setDemo(on: boolean) {
    if (on === this.demo) return;
    this.demo = on;
    this.light(!on);
    this.g.hour(on ? MORNING : HOUR);
    this.tidy();
    const a = this.actor;
    a.emote = null;
    a.intent.fire = a.intent.ads = false;
    this.demoT = 0.9;
    const s = on ? RANGE : STAGE;
    a.pos.set(s.x, this.g.world.physics.floor(s.x, this.g.world.island.field.at(s.x, s.z) + 1, s.z, 2, 3), s.z);
    a.yaw = on ? Math.atan2(RANGE.tx - RANGE.x, RANGE.tz - RANGE.z) : STAGE.face * RAD;
    this.cut = true;
  }
  private cam(dt: number) {
    const a = this.actor.pos,
      c = this.g.rig.cam,
      { clientWidth: w, clientHeight: h } = this.g.canvas,
      whole = ui.tab.value === 'operators';
    let fov = HOME.fov;
    if (this.demo) {
      const y = this.actor.yaw,
        s = Math.sin(y),
        k = Math.cos(y);
      // behind the shoulder, with the target in the middle
      this.pos.set(a.x - s * 2.7 - k * 1.15, a.y + 1.85, a.z - k * 2.7 + s * 1.15);
      this.look.set(a.x + s * 14 - k * 0.3, a.y + 1.05, a.z + k * 14 + s * 0.3);
      fov = w < h ? 62 : 46;
    } else {
      const v = whole ? WHOLE : HOME;
      this.pos.set(...v.from).add(a);
      this.look.set(...v.to).add(a);
      // held in the hand, hardly to be seen
      const b = Math.min(1, this.t / 4) * 0.012;
      this.pos.y += Math.sin(this.t * 0.7) * b;
      this.pos.z += Math.sin(this.t * 0.43 + 1) * b;
      fov = v.fov;
    }
    const k = this.cut ? 1 : 1 - Math.exp(-dt * 5);
    this.cut = false;
    this.pp.lerp(this.pos, k);
    this.pl.lerp(this.look, k);
    c.position.copy(this.pp);
    c.up.set(0, 1, 0);
    c.lookAt(this.pl);
    c.fov = k === 1 ? fov : c.fov + (fov - c.fov) * k;
    if (this.demo) c.clearViewOffset();
    else {
      // the same part of the picture that a still one shows in this window
      const W = Math.max(w, h * FRAME.ratio),
        H = W / FRAME.ratio;
      c.aspect = FRAME.ratio;
      c.setViewOffset(W, H, (W - w) * (whole ? 0.5 : FRAME.x), (H - h) * (whole ? 0.5 : FRAME.y), w, h);
    }
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.g.renderer.focus(this.demo ? 0 : this.pp.distanceTo(a), whole ? 6 : 3, whole ? 2.4 : 4.4);
    this.g.focus.copy(a);
  }
  camera(dt: number) {
    this.cam(dt);
    return true;
  }
  update(dt: number) {
    this.t += dt;
    const a = this.actor,
      i = a.intent;
    a.vel.set(0, 0, 0);
    a.body.grounded = true;
    if (this.demo) {
      this.demoT -= dt;
      i.ads = true;
      i.aim.set(RANGE.tx, a.pos.y + 1.25, RANGE.tz);
      a.alert = true;
      if (this.demoT > 0) this.shots = a.shots;
      const w = a.gun.w,
        done = a.shots - this.shots >= (w.fire === 'auto' ? 6 : w.fire === 'burst' ? 3 : 1);
      // a bow is let go when it is drawn, everything else is held until the shots are out
      i.fire = this.demoT <= 0 && !done && !(w.fire === 'draw' && a.drawT >= 1);
      if (done) this.demoT = Math.max(1.1, 1.6 / w.rate);
      if (a.reloadT > 0) a.reloadT = Math.min(a.reloadT, 0.4);
      return;
    }
    a.yaw = STAGE.face * RAD + this.spin;
    a.alert = false;
    i.fire = i.ads = false;
    if (a.emote) return;
    this.idleT -= dt;
    if (this.idleT > 0) return;
    this.idleT = 11 + Math.random() * 8;
    if (ui.tab.value === 'play') a.view?.act(['foldarms', 'phone', 'thumbsup'][this.idleN++ % 3], 1, 0.3);
  }
  exit() {
    this.setDemo(false);
    this.light(false);
    const { rig, renderer, canvas } = this.g;
    renderer.focus(0);
    rig.cam.clearViewOffset();
    rig.cam.aspect = canvas.clientWidth / canvas.clientHeight;
    rig.cam.updateProjectionMatrix();
  }
}
