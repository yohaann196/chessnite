import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Actor } from '../actors/actor';
import { GearLibrary } from '../actors/gear';
import { PieceLibrary } from '../actors/rig';
import { Nav } from '../ai/nav';
import { silent, type AudioLike } from '../audio/audio';
import { BuildSystem } from '../build/build';
import { Items } from '../combat/items';
import { Sim } from '../combat/sim';
import { PROMOTE_AT, ULT_COST } from '../data/pieces';
import { isLightTile, placeName, squareName } from '../data/world';
import { AimPath } from '../fx/aimPath';
import { Fx } from '../fx/fx';
import { Loot } from '../modes/loot';
import { Overlay } from '../ui/overlay';
import { resetHud, toast, ui } from '../ui/state';
import { fogU } from '../world/fog';
import { loadWorldAssets, World } from '../world/world';
import { CameraRig } from './cameraRig';
import { Input } from './input';
import { PlayerController, type Interactable } from './player';
import { Governor, SLOW } from './governor';
import { QUALITY, type Quality, type QualityId } from './quality';
import { Renderer } from './renderer';
import { SaveFile } from './save';

export type MarkIcon = 'quest' | 'side' | 'camp' | 'boss' | 'shrine' | 'shop' | 'place' | 'ally' | 'talk' | 'drop';
export interface Marker {
  x: number;
  z: number;
  icon: MarkIcon;
  label?: string;
  dim?: boolean;
  color?: string;
  /** shown on the small map and compass too */ near?: boolean;
}
/** A way to play: lobby, adventure or battle royale. */
export interface Mode {
  id: 'lobby' | 'adventure' | 'royale';
  enter(): void;
  update(dt: number): void;
  exit(): void;
  interactables(): Interactable[];
  /** draw your own camera instead of following the player */ camera?(dt: number): boolean;
  crosshair: boolean;
  /** someone else the camera is following */ watched?: Actor | null;
  bossId?: number;
  markers?(): Marker[];
  key?(k: 'map' | 'quests' | 'pause'): boolean;
}

/** Presets, cheapest first. */
const STEPS: QualityId[] = ['low', 'medium', 'high', 'ultra'];
/** Owns every system and runs the frame. */
export class Game {
  mode: Mode | null = null;
  time = 0;
  paused = false;
  quality: Quality;
  qualityId: QualityId;
  audio: AudioLike = silent;
  private slowT = 0;
  private slowK = 1;
  private frames = 0;
  private pace = new Governor();
  private raf = 0;
  private w = 1;
  private h = 1;
  private pushT = 0;
  stopped = false;
  readonly focus = new THREE.Vector3();
  auto = true;
  hudT = 0;
  private constructor(
    readonly canvas: HTMLCanvasElement,
    readonly renderer: Renderer,
    readonly world: World,
    readonly fx: Fx,
    readonly sim: Sim,
    readonly loot: Loot,
    readonly build: BuildSystem,
    readonly items: Items,
    readonly input: Input,
    readonly rig: CameraRig,
    readonly player: PlayerController,
    readonly path: AimPath,
    readonly overlay: Overlay,
    readonly nav: Nav,
    readonly save: SaveFile,
    q: QualityId,
  ) {
    this.qualityId = q;
    this.quality = QUALITY[q];
    fx.onShake = (at, p) => {
      const d = rig.cam.position.distanceTo(at);
      if (d < 60) rig.shake(p * Math.max(0, 1 - d / 60));
    };
    sim.on.on('sound', (id, at, v, r) => this.audio.play(id, at, v, r));
    sim.on.on('damage', (e) => {
      overlay.hit(e, sim);
      if (e.target === sim.player) {
        rig.shake(Math.min(0.4, 0.08 + e.amount / 140));
        ui.hurt.value = Math.min(1, ui.hurt.value + 0.25 + e.amount / 90);
        this.audio.play(e.shield > 0 ? 'hurt_shield' : 'hurt', null, 0.6);
      } else if (e.src === sim.player && e.kind !== 'dot')
        this.audio.play(e.dead ? 'kill' : e.crit ? 'crit' : 'hitmark', null, e.dead ? 0.7 : 0.45, 0.96 + Math.random() * 0.08);
    });
    sim.on.on('blocked', (_a, why) => {
      toast(why, '#ffb84a');
      this.audio.play('denied', null, 0.5);
    });
    player.interactables = () => {
      const l = this.mode?.interactables() ?? [];
      return l;
    };
  }
  static async load(
    canvas: HTMLCanvasElement,
    parent: HTMLElement,
    save: SaveFile,
    onStep: (k: number, text: string) => void,
    force?: QualityId,
  ): Promise<Game> {
    const total = 8 + 11 + 3;
    let n = 0;
    const step = (t: string) => () => onStep(++n / total, t);
    const renderer = new Renderer(canvas);
    const s = save.data.settings;
    const guess = force ?? (s.quality === 'auto' ? detect(renderer.gl) : s.quality);
    const q = QUALITY[guess];
    const pieces = new PieceLibrary(),
      gear = new GearLibrary(),
      gl = new GLTFLoader();
    const [wa] = await Promise.all([
      loadWorldAssets(step('Setting up the board')),
      pieces.load(gl, new THREE.TextureLoader(), step('Carving the pieces')),
      gear.load(gl).then(step('Polishing the scepters')),
    ]);
    await breathe();
    const world = new World(wa, q);
    step('Planting sixty-four squares')();
    await breathe();
    const fx = new Fx();
    await fx.load(world.water.height16, world.noise);
    world.scene.add(fx.group);
    const sim = new Sim(world, fx, { pieces, gear });
    world.scene.add(sim.root);
    const loot = new Loot(sim),
      build = new BuildSystem(sim),
      items = new Items(sim),
      input = new Input(canvas),
      rig = new CameraRig(innerWidth / innerHeight),
      path = new AimPath();
    world.scene.add(path.mesh);
    const player = new PlayerController(sim, rig, input, build, items, path),
      overlay = new Overlay(parent),
      nav = new Nav(wa.island.nav);
    step('Starting the clock')();
    const g = new Game(canvas, renderer, world, fx, sim, loot, build, items, input, rig, player, path, overlay, nav, save, guess);
    g.auto = s.quality === 'auto' && !force;
    g.applySettings();
    g.resize();
    addEventListener('resize', () => g.resize());
    return g;
  }
  applySettings() {
    const s = this.save.data.settings;
    this.input.sensitivity = s.sensitivity;
    this.input.invertY = s.invertY;
    this.rig.baseFov = s.fov;
    this.rig.shakeScale = s.shake;
    this.overlay.numbers = s.numbers;
    this.player.assist = s.assist;
    this.path.mesh.layers.set(s.path ? 0 : 31);
    this.audio.volume(s.music, s.sfx);
    const auto = s.quality === 'auto';
    if (auto !== this.auto || (!auto && s.quality !== this.qualityId)) {
      this.pace.reset();
      this.renderer.scale = 1;
      this.setQuality(s.quality === 'auto' ? this.qualityId : s.quality);
      this.auto = auto;
      void this.ready();
    }
  }
  setQuality(id: QualityId) {
    this.qualityId = id;
    this.quality = QUALITY[id];
    this.world.setQuality(this.quality);
    this.resize();
  }
  resize() {
    this.w = Math.max(1, innerWidth);
    this.h = Math.max(1, innerHeight);
    this.rig.cam.aspect = this.w / this.h;
    this.rig.cam.updateProjectionMatrix();
    this.renderer.configure(this.quality, this.world.scene, this.rig.cam, this.w, this.h);
    this.overlay.resize(this.w, this.h);
    this.fx.particles.budget = this.quality.bloom ? 1 : 0.6;
    this.sim.viewDist = this.quality.lod > 1 ? 170 : this.quality.lod > 0.7 ? 140 : 105;
    this.sim.maxViews = this.quality.lod > 0.7 ? 40 : 26;
  }
  /** Leave the current mode and start another. */
  start(m: Mode) {
    this.mode?.exit();
    this.sim.clear();
    this.loot.clear();
    this.build.clear();
    this.items.clear();
    this.path.hide();
    this.overlay.clear();
    this.overlay.waypoints = [];
    this.rig.shot = null;
    this.paused = false;
    this.sim.regrow(-1, -1);
    this.sim.queenTime = 60;
    this.sim.botDuel = 1;
    fogU.uStorm.value.w = 0;
    resetHud();
    ui.overlay.value = null;
    this.mode = m;
    m.enter();
    this.syncHud(true);
  }
  /** Moves the focus in menus for players without a mouse. */
  menu: { update(dt: number): void } | null = null;
  slow(k: number, t: number) {
    this.slowK = k;
    this.slowT = t;
  }
  /**
   * Behind a curtain: have the shaders made, draw the first pictures and, on automatic, step the quality down until
   * this computer keeps up. All of that would otherwise freeze the page while the player looks at it and clicks.
   * Resolves with the time one picture takes, in milliseconds, or 0 if there was no way to tell.
   */
  async ready(onStep: (k: number) => void = () => {}): Promise<number> {
    const me = ++this.making;
    try {
      this.frame(1 / 60, false); // puts everybody on stage
      for (;;) {
        await this.renderer.warm(this.world.scene, this.rig.cam, onStep);
        let ms = 0;
        // the first picture also sends all the models and textures over, so it does not count
        for (let i = 0; i < 3; i++) {
          if (me !== this.making) return 0;
          const t = performance.now();
          this.frame(1 / 60);
          await this.renderer.finished();
          if (i && !document.hidden) ms = Math.min(ms || Infinity, performance.now() - t);
        }
        this.renderer.keepAll();
        if (me !== this.making) return 0;
        if (this.auto && ms > SLOW * 0.75 && this.cheaper()) continue;
        if (this.auto && ms) {
          this.renderer.scale = this.pace.fit(ms);
          this.resize();
        }
        if (ms) this.pace.ms = ms;
        return ms;
      }
    } finally {
      if (me === this.making) this.making = 0;
    }
  }
  /** Not 0 while ready() is at work; the loop waits for it. */
  private making = 0;
  private cheaper() {
    const i = STEPS.indexOf(this.qualityId);
    if (i > 0) this.setQuality(STEPS[i - 1]);
    return i > 0;
  }
  run() {
    let last = 0;
    const loop = (now: number) => {
      if (this.stopped) return;
      this.raf = requestAnimationFrame(loop);
      // Compare frame times only with each other: the first one can be older than performance.now().
      const ms = last ? Math.min(200, Math.max(0, now - last)) : 16;
      last = now;
      if (this.making) return;
      // On a slow computer the buttons of a menu come before the picture behind them.
      const calm = !this.input.enabled && this.pace.ms > SLOW,
        took = calm ? this.renderer.turn(now) : ms;
      if (took) this.adapt(took);
      if (this.making) return;
      this.frame(Math.min(0.05, ms / 1000), took !== null);
      if (calm && took !== null) this.renderer.mark(now);
    };
    this.raf = requestAnimationFrame(loop);
  }
  halt() {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
  }
  /** Keep the frame rate steady while the player leaves the quality on automatic. */
  private adapt(ms: number) {
    const v = this.pace;
    if (document.hidden) return;
    const say = this.auto ? v.tick(ms, this.qualityId !== 'low') : null;
    if (!this.auto) v.ms += (ms - v.ms) * 0.05;
    if (++this.frames % 30 === 0) ui.fps.value = Math.round(1000 / v.ms);
    if (!say) return;
    this.renderer.scale = v.scale;
    if (say === 'cut' && this.cheaper()) void this.ready();
    else this.resize();
  }
  /** One frame of everything. Tests call this directly with a fixed dt. */
  frame(dt: number, draw = true) {
    this.input.update(dt);
    const m = this.mode;
    if (!m) return;
    this.keys();
    const still = this.paused;
    let k = dt;
    if (this.slowT > 0) {
      this.slowT -= dt;
      k = dt * this.slowK;
    }
    if (!still) {
      this.time += k;
      this.nav.budget = 4;
      this.player.update(k);
      m.update(k);
      this.sim.update(k, this.rig.cam);
      this.items.update(k);
      this.build.update(k);
      this.loot.update(k, this.rig.cam.position);
    }
    const p = this.sim.player;
    if (!(m.camera?.(dt) ?? false) && p) this.rig.update(still ? 0 : dt, p, this.world.physics, this.player.ads);
    const cam = this.rig.cam;
    if (p && m.id !== 'lobby')
      this.focus.copy(p.pos).addScaledVector(this.rig.forward(tmp).setY(0).normalize(), this.quality.shadowR * 0.45);
    this.push(dt);
    this.world.update(still ? 0 : k, cam, this.focus);
    this.world.sky.environment(this.renderer.gl, this.world.scene);
    this.renderer.exposure = this.world.sky.exposure;
    this.fx.update(still ? 0 : k);
    this.audio.listen(cam.position, this.rig.yaw);
    this.audio.update();
    this.syncHud();
    ui.hurt.value = Math.max(0, ui.hurt.value - dt * 1.7);
    this.overlay.show = ui.screen.value === 'game' && ui.overlay.value !== 'map' && !ui.film.value;
    this.overlay.draw(still ? 0 : k, this.sim, cam, {
      ads: this.player.ads,
      onFoe: this.player.aimOnFoe,
      tool: this.player.building ? 'build' : (p?.tool ?? 'weapon'),
      hideCross:
        !m.crosshair || !!ui.overlay.value || ui.film.value || this.rig.cinematic || p?.moveMode === 'dive' || p?.moveMode === 'glide',
      bossId: m.bossId ?? -1,
    });
    // last, so the press that closes a menu is over before the player can act on it
    this.menu?.update(dt);
    if (draw) this.renderer.render(dt);
  }
  step(dt: number, n = 1, draw = false) {
    for (let i = 0; i < n; i++) this.frame(dt, draw && i === n - 1);
  }
  private keys() {
    const i = this.input,
      o = ui.overlay.value;
    if (this.mode?.id === 'lobby') return;
    if (i.pressed('pause')) {
      if (o && o !== 'dead' && o !== 'results') this.closeOverlay();
      else if (!o) this.pause();
    }
    if (i.pressed('map') && !(this.mode?.key?.('map') ?? false)) {
      if (o === 'map') this.closeOverlay();
      else if (!o) this.openOverlay('map');
    }
    if (i.pressed('quests') && !(this.mode?.key?.('quests') ?? false)) {
      if (o === 'quests') this.closeOverlay();
      else if (!o) this.openOverlay('quests');
    }
    if (i.pressed('help')) {
      if (o === 'help') this.closeOverlay();
      else if (!o) this.openOverlay('help');
    }
  }
  pause() {
    if (ui.overlay.value) return;
    this.openOverlay('pause');
  }
  openOverlay(o: NonNullable<typeof ui.overlay.value>, freeze = true) {
    ui.overlay.value = o;
    this.input.enabled = false;
    this.player.frozen = true;
    this.input.release();
    if (freeze)
      this.paused = o === 'pause' || o === 'settings' || o === 'help' || (this.mode?.id !== 'royale' && (o === 'map' || o === 'quests'));
    this.audio.play('ui_open', null, 0.4);
  }
  closeOverlay() {
    ui.overlay.value = null;
    this.input.enabled = true;
    this.player.frozen = false;
    this.paused = false;
    this.input.capture();
    this.audio.play('ui_close', null, 0.4);
  }
  play() {
    this.input.enabled = true;
    this.player.frozen = false;
    this.input.capture();
  }
  /** Bend the grass around whoever is closest to the camera. */
  private push(dt: number) {
    this.pushT -= dt;
    const P = this.world.grass.pushers;
    if (this.pushT <= 0) {
      this.pushT = 0.25;
      const c = this.rig.cam.position;
      this.near = [...this.sim.actors]
        .filter((a) => a.alive)
        .sort((a, b) => a.pos.distanceToSquared(c) - b.pos.distanceToSquared(c))
        .slice(0, 6);
    }
    for (let i = 0; i < 6; i++) {
      const a = this.near[i];
      if (a && !a.removed) P[i].set(a.pos.x, a.pos.y, a.pos.z, 0.75 * a.scale);
      else P[i].set(0, -999, 0, 0.01);
    }
  }
  private near: Actor[] = [];
  private syncHud(all = false) {
    const p = this.sim.player;
    if (!p) return;
    const q1 = (v: number) => Math.round(v * 20) / 20;
    ui.hp.value = Math.ceil(p.hp);
    ui.maxHp.value = p.maxHp;
    ui.shield.value = Math.ceil(p.shield);
    ui.maxShield.value = p.maxShield;
    ui.piece.value = p.piece;
    ui.skin.value = p.skin.id;
    ui.rarity.value = p.rarity;
    ui.mag.value = p.mag;
    ui.magMax.value = p.info.mag;
    ui.reload.value = p.reloadT > 0 ? q1(1 - p.reloadT / p.info.reload) : 0;
    const mc = p.info.q.charges ?? 1;
    ui.q.value = mc > 1 && p.charges >= mc ? 0 : Math.max(0, Math.ceil(p.cool.q * 10) / 10);
    ui.qCharges.value = mc > 1 ? p.charges : p.cool.q <= 0 ? 1 : 0;
    ui.f.value = Math.max(0, Math.ceil(p.cool.f * 10) / 10);
    ui.x.value = Math.floor((p.ult / ULT_COST) * 100) / 100;
    ui.tool.value = this.player.building ? 'build' : p.tool;
    ui.kind.value = this.player.kind;
    ui.mat.value = this.player.mat;
    ui.using.value = p.using ? { id: p.using.id, k: q1(p.using.t / p.using.dur) } : ui.using.value ? null : ui.using.value;
    const pr = this.player.prompt;
    if (pr?.label !== ui.prompt.value?.label || (pr?.hold && this.player.hold > 0) || (!pr && ui.prompt.value))
      ui.prompt.value = pr ? { label: pr.label, k: pr.hold ? Math.min(1, q1(this.player.hold / pr.hold)) : 0 } : null;
    this.hudT++;
    if (all || this.hudT % 6 === 0) {
      const at = (this.mode?.watched ?? p).pos;
      ui.square.value = squareName(at.x, at.z);
      ui.place.value = placeName(at.x, at.z) ?? '';
      ui.light.value = isLightTile(p.pos.x, p.pos.z);
      ui.inv.value = { ...p.inv };
      ui.kills.value = p.kills;
      ui.rank.value = p.piece === 'pawn' ? 2 + Math.min(PROMOTE_AT, p.streak) : 0;
      ui.promoted.value = p.data.promoted ? Math.max(0, Math.ceil((p.data.until as number) - this.sim.time)) : 0;
      ui.device.value = this.input.device;
      ui.needClick.value = this.input.enabled && this.input.device === 'kbm' && !this.input.locked && !this.input.loose;
    }
    ui.heading.value = Math.round(this.rig.yaw * 60) / 60;
  }
}
const tmp = new THREE.Vector3();
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));
/** First guess at a quality preset from the graphics card's name. ready() lowers it if the pictures take too long. */
function detect(gl: THREE.WebGLRenderer): QualityId {
  const c = gl.getContext();
  const e = c.getExtension('WEBGL_debug_renderer_info');
  const n = String(e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER)).toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(n)) return 'low';
  if (matchMedia('(pointer: coarse)').matches) return /apple|adreno \(tm\) [78]|mali-g7|xclipse/.test(n) ? 'medium' : 'low';
  if (/rtx|rx [5-9]\d{3}|radeon pro|apple|geforce gtx 1[06][678]0|arc\(tm\) a/.test(n)) return 'high';
  return /mali|powervr|adreno \(tm\) [1-6]/.test(n) ? 'low' : 'medium';
}
