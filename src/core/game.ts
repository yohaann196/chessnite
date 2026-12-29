import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Actor } from '../actors/actor';
import { openContext } from './context';
import { BodyMaterial } from '../actors/bodyMaterial';
import { BowString } from '../actors/bowstring';
import { GearLibrary } from '../actors/gear';
import { PeopleLibrary } from '../actors/people';
import { ActorView } from '../actors/view';
import type { Mind } from '../ai/brain';
import { CoverMap } from '../ai/cover';
import { Nav } from '../ai/nav';
import { silent, type AudioLike } from '../audio/audio';
import { Places } from '../audio/places';
import { BuildSystem } from '../build/build';
import { Items } from '../combat/items';
import { Sim, SUPPORT_COST } from '../combat/sim';
import { GRADES } from '../data/types';
import { weapon } from '../data/weapons';
import { placeName } from '../data/world';
import { Fx } from '../fx/fx';
import { caseTable, dropName, Loot, supplyTable, type Chest, type Drop } from '../modes/loot';
import { Overlay } from '../ui/overlay';
import { hearRadio, resetHud, toast, ui, type ModeId } from '../ui/state';
import { fogU } from '../world/fog';
import { worldU } from '../world/light';
import { settleSurfaces, sharpenSurfaces, slant } from '../world/surfaces';
import { Whirl } from '../world/whirl';
import { loadWorldAssets, World, WORLD_STEPS } from '../world/world';
import { CameraRig } from './cameraRig';
import { Eyes } from './eyes';
import { COARSE, fit, Governor, inTime, LEAST, rehearse, SLOW } from './governor';
import { Input } from './input';
import { PlayerController, type Interactable } from './player';
import { breathe, inTurns } from './turns';
import { QUALITY, type Quality, type QualityId } from './quality';
import { Renderer } from './renderer';
import type { SaveFile } from './save';

export type MarkIcon =
  'task' | 'camp' | 'leader' | 'relay' | 'store' | 'place' | 'friend' | 'foe' | 'talk' | 'drop' | 'exfil' | 'pin' | 'bed';
export interface Marker {
  x: number;
  z: number;
  icon: MarkIcon;
  label?: string;
  /** whose it is, or what it is for */ tone?: 'own' | 'foe' | 'task' | 'neutral';
  dim?: boolean;
  /** shown on the small map and the compass too */ near?: boolean;
}
export interface Needs {
  people: Iterable<string>;
  gear: Iterable<string>;
}
/** A way to play: the lobby, an operation, the campaign or last squad. */
export interface Mode {
  id: 'lobby' | ModeId;
  /** who and what has to be there before it begins */
  needs(): Needs;
  enter(): void;
  update(dt: number): void;
  exit(): void;
  interactables(): Interactable[];
  /** move the camera yourself instead of following the player */ camera?(dt: number): boolean;
  crosshair: boolean;
  /** somebody else the camera is following */ watched?: Actor | null;
  bossId?: number;
  markers?(): Marker[];
  /** what the map opens on, if that is not the player */ ahead?(): { x: number; z: number } | null;
  key?(k: 'map' | 'quests' | 'pause'): boolean;
  /** what a case holds here */ table?(c: Chest): Drop[];
}

/** Presets, cheapest first. */
const STEPS: QualityId[] = ['low', 'medium', 'high', 'ultra'],
  tmp = new THREE.Vector3(),
  sum = (a: number[]) => a.reduce((x, y) => x + y, 0),
  /** the time of the next picture, or 0 if nobody is looking */
  nextPicture = () => Promise.race([new Promise<number>(requestAnimationFrame), new Promise<0>((r) => setTimeout(r, 1000, 0))]);

/** Owns every system and runs the frame. */
export class Game {
  mode: Mode | null = null;
  time = 0;
  paused = false;
  quality: Quality;
  audio: AudioLike = silent;
  readonly mind: Mind;
  readonly places: Places;
  private slowT = 0;
  private slowK = 1;
  private frames = 0;
  readonly pace = new Governor();
  /** how long our own code takes for a frame, in milliseconds */ work = 0;
  /** the preset for the next round on automatic, as far as the last ones have shown */ private best: QualityId = 'low';
  private eyes = new Eyes();
  private raf = 0;
  private w = 1;
  private h = 1;
  private pushT = 0;
  stopped = false;
  /** nothing of the picture can be seen, so nothing is drawn */ asleep = false;
  readonly focus = new THREE.Vector3();
  auto = true;
  /** a test or a tool wants exactly this quality */ private forced = false;
  private hudT = 0;
  private gunKey = '';
  private lootT = 0;
  private heart = 0;
  private lying: Interactable[] = [];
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
    readonly overlay: Overlay,
    readonly nav: Nav,
    readonly save: SaveFile,
    public qualityId: QualityId,
  ) {
    this.quality = QUALITY[qualityId];
    this.mind = { sim, nav, cover: new CoverMap(nav, world.physics), dark: 0 };
    this.places = new Places(this);
    build.onChange = (x, z) => this.mind.cover.forget(x, z, 5);
    fx.onShake = (at, p) => {
      const d = rig.cam.position.distanceTo(at);
      if (d < 90) rig.shake(p * Math.max(0, 1 - d / 90));
    };
    fx.floorAt = (p) => world.physics.floor(p.x, p.y + 0.3, p.z, 0.5, 30);
    const { on } = sim;
    on.on('sound', (id, at, v, r) => this.audio.play(id, at, v, r));
    on.on('hum', (key, id, at, v, r) => this.audio.loop(key, id, at, v, r));
    on.on('break', (it) => this.mind.cover.forget(it.x, it.z, it.size + 1));
    on.on('boom', (at, r) => {
      const p = sim.player;
      if (!p?.alive) return;
      const k = 1 - p.pos.distanceTo(at) / (r * 2.4);
      if (k <= 0) return;
      this.audio.muffle(0.35 + k * 0.6, 0.5 + k * 1.6);
      if (k > 0.55) this.audio.play('tinnitus', null, 0.2 + k * 0.3);
    });
    on.on('near', () => rig.shake(0.05));
    on.on('status', (a, id) => {
      if (a !== sim.player) return;
      if (id === 'blind') {
        this.audio.muffle(1, 2.4);
        this.audio.play('tinnitus', null, 0.55);
      }
    });
    on.on('damage', (e) => {
      overlay.hit(e, sim);
      if (e.target === sim.player) {
        rig.shake(Math.min(0.4, 0.08 + e.amount / 140));
        ui.hurt.value = Math.min(1, ui.hurt.value + 0.22 + e.amount / 90);
        if (e.kind !== 'zone' || Math.random() < 0.5) this.audio.play(e.shield > 0 ? 'hurt_plate' : 'hurt', null, 0.6);
      } else if (e.src === sim.player && e.kind !== 'dot')
        this.audio.play(
          e.dead ? 'kill' : e.head ? 'hitmark_head' : e.shield >= e.amount ? 'hitmark_plate' : 'hitmark',
          null,
          e.dead ? 0.6 : 0.42,
          0.97 + Math.random() * 0.06,
        );
    });
    on.on('blocked', (_a, why) => {
      toast(why, 'dim', undefined, 1900);
      this.audio.play('denied', null, 0.45);
    });
    hearRadio(() => this.audio.play('radio_in', null, 0.35));
    player.interactables = () => [...(this.mode?.interactables() ?? []), ...this.lying];
  }
  static async load(
    canvas: HTMLCanvasElement,
    parent: HTMLElement,
    save: SaveFile,
    onStep: (k: number, text: string) => void,
    force?: QualityId,
  ): Promise<Game> {
    const total = WORLD_STEPS + 6;
    let n = 0;
    const step = (t: string) => () => onStep(++n / total, t);
    const renderer = new Renderer(canvas, false, await openContext(canvas)),
      s = save.data.settings,
      guess = force ?? (s.quality === 'auto' ? detect(renderer) : s.quality),
      q = QUALITY[guess];
    canvas.addEventListener('webglcontextlost', () => Game.onLost());
    ui.soft.value = renderer.soft;
    const people = new PeopleLibrary(),
      gear = new GearLibrary(),
      gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
      fx = new Fx();
    const packs = renderer.squeezer();
    people.take = gear.take = (t, shapes) => renderer.take(t, shapes);
    // unpacked, full size is for strong computers only
    people.detail = gear.detail = q.ao || (await packs) ? q.people : 0.5;
    gear.init(gl);
    const [wa] = await Promise.all([
      loadWorldAssets(step('Loading the valley')),
      people.init(gl).then(step('Loading the valley')),
      gear.need(['case', 'frag', 'spade', 'parachute']).then(step('Loading equipment')),
    ]);
    await breathe();
    await settleSurfaces(renderer.gl, await packs);
    slant(renderer.gl, q.slant);
    await breathe();
    const world = await inTurns(World.make(wa, q));
    world.scenery.solid.settle(renderer.gl);
    step('Building the valley')();
    await breathe();
    await fx.load(world.water.height16, world.noise, gear, q.fx);
    step('Loading effects')();
    world.scene.add(fx.ground);
    // the hours to come, too
    for (const t of Object.values(wa.skies)) {
      renderer.gl.initTexture(t);
      (t.image as ImageBitmap).close();
      await breathe();
    }
    const sim = new Sim(world, fx, { people, gear });
    world.scene.add(sim.root);
    const loot = new Loot(sim),
      build = new BuildSystem(sim),
      items = new Items(sim),
      input = new Input(canvas),
      rig = new CameraRig(innerWidth / innerHeight),
      player = new PlayerController(sim, rig, input, build, items),
      overlay = new Overlay(parent),
      nav = new Nav(wa.valley.nav, wa.valley.shut);
    await breathe();
    renderer.before = (gl) => {
      for (const a of sim.actors) a.view?.send(gl);
      fx.contact.send(gl);
    };
    const g = new Game(canvas, renderer, world, fx, sim, loot, build, items, input, rig, player, overlay, nav, save, guess);
    g.best = detect(renderer);
    g.forced = !!force;
    g.auto = s.quality === 'auto' && !force;
    g.applySettings();
    g.resize();
    step('Getting ready')();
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
    this.audio.volume(s.music, s.sfx);
    const auto = s.quality === 'auto';
    if (!this.forced && (auto !== this.auto || (!auto && s.quality !== this.qualityId))) {
      this.renderer.scale = 1;
      this.setQuality(s.quality === 'auto' ? this.best : s.quality);
      this.auto = auto;
      void this.ready(undefined, this.mode?.id === 'lobby' ? 'make' : 'find');
    }
  }
  setQuality(id: QualityId) {
    this.qualityId = id;
    this.quality = QUALITY[id];
    this.world.setQuality(this.quality);
    slant(this.renderer.gl, this.quality.slant);
    this.resize();
  }
  resize() {
    const q = this.quality;
    this.w = Math.max(1, innerWidth);
    this.h = Math.max(1, innerHeight);
    this.rig.cam.aspect = this.w / this.h;
    this.rig.cam.updateProjectionMatrix();
    this.fx.soft(this.renderer.configure(q, this.world.scene, this.rig.cam, this.w, this.h, this.fx));
    this.overlay.resize(this.w, this.h);
    this.fx.particles.budget = q.bloom ? 1 : 0.6;
    this.sim.viewDist = q.lod > 1 ? 210 : q.lod > 0.7 ? 170 : 130;
    this.sim.maxViews = q.lod > 0.7 ? 40 : 26;
    ActorView.reach = q.lod > 1 ? 1.2 : q.lod > 0.7 ? 1 : 0.8;
  }
  /** Set the clock and the weather: sky, light, haze and what people can still see. */
  hour(h: number, cloud = this.world.sky.storm) {
    const s = this.world.sky;
    if (Math.abs(h - s.hour) < 0.002 && cloud === s.storm) return;
    s.storm = cloud;
    s.setHour(h);
    this.fx.sky(s);
    this.mind.dark = Math.max(0, Math.min(1, h < 12 ? (6 - h) / 1.4 : (h - 19.4) / 1.4));
  }
  /** Download people and equipment and hand their pictures to the graphics card, so that nothing waits once it is seen. */
  async provide(n: Needs, onStep: (k: number) => void = () => {}) {
    const { people, gear } = this.sim.assets,
      jobs = [...[...new Set(n.people)].map((id) => people.load(id)), ...[...new Set(n.gear)].map((id) => gear.load(id))];
    let done = 0;
    await Promise.all(
      jobs.map(async (j) => {
        await j;
        onStep(++done / jobs.length);
      }),
    );
  }
  /** Have the shaders of the world made while the files for a round are still coming in: that takes as long, and nobody has to wait twice. */
  early() {
    this.renderer.warm(this.world.scene, this.rig.cam, () => {}, this.fx).catch(() => {});
  }
  /** Leave the current mode and start another. What it needs has to be there already. */
  start(m: Mode) {
    this.mode?.exit();
    this.sim.clear();
    this.loot.clear();
    this.build.clear();
    this.items.clear();
    this.overlay.clear();
    this.mind.cover.clear();
    this.places.clear();
    this.lying = [];
    this.gunKey = '';
    this.rig.shot = null;
    this.paused = false;
    this.slowT = 0;
    this.sim.regrow(-1, -1);
    this.sim.botDuel = 1;
    this.sim.friendly = false;
    fogU.uStorm.value.w = 0;
    this.player.building = this.player.crouch = this.player.ads = false;
    this.player.canBuild = true;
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
   * Behind a curtain: have the shaders made and draw the first pictures, which would otherwise freeze the page while the
   * player looks at it and clicks. Then `find` the quality with which this computer keeps up, if that is on automatic,
   * or just `ask` whether it does. False if pictures come late, or if something else has been started meanwhile.
   */
  async ready(onStep: (k: number) => void = () => {}, then: 'find' | 'ask' | 'make' = 'find'): Promise<boolean> {
    const me = ++this.making,
      { scene } = this.world,
      { pace, renderer: r } = this,
      spare = this.world.scenery.spare(this.world.solidMat, this.world.leafMat),
      find = this.auto && then === 'find';
    let ghost: THREE.Object3D | undefined;
    try {
      if (find) {
        // the scene in the menu says little about a round
        if (this.mode?.id !== 'lobby' && this.qualityId !== this.best) this.setQuality(this.best);
        this.sharpness(1);
      }
      pace.reset(r.scale);
      this.frame(1 / 60, false); // puts everybody on stage
      // and what may come up later
      for (const k of ['rotor', 'tail', 'prop'] as const) spare.add(new Whirl(k, [0, 0, 0]));
      const spade = this.sim.assets.gear.get('spade'),
        worn = [false, true].map((transparent) => Object.assign(new BodyMaterial(spade.tex, 'gear'), { transparent }));
      spare.add(...worn.flatMap((m) => [new THREE.Mesh(spade.lods[0], m), new BowString(spade, m)]));
      ghost = this.sim.player?.view?.ghost();
      scene.add(spare);
      this.sim.player?.view?.outline();
      for (;;) {
        await r.warm(scene, this.rig.cam, onStep, this.fx);
        r.renderAll(this.fx);
        ghost?.removeFromParent();
        // The first picture also sends all the models and textures over, so it does not count. And a graphics card that
        // had nothing to do needs a moment to get going.
        let card = Infinity;
        const t0 = performance.now(),
          enough = then !== 'make' && (r.watch.tells || r.soft) ? 12 : 2;
        for (let i = 0; i < 2 || (i < enough && performance.now() - t0 < 200); i++) {
          if (me !== this.making) return false;
          const t = performance.now(),
            took = await r.watch.time(() => this.frame(1 / 60));
          await r.finished();
          if (i) card = Math.min(card, took ?? (r.soft ? performance.now() - t : Infinity));
        }
        r.keepAll();
        if (me !== this.making) return false;
        const canCut = this.qualityId !== 'low',
          look = (k: number) => this.show(k, me);
        let s = card < Infinity ? fit(card, canCut) : 1,
          smooth = true;
        if (then === 'ask') smooth = !!s && s >= 0.8 && inTime(await look(s));
        else if (find && !document.hidden) {
          if (s && !r.soft) s = await rehearse(look, s, canCut);
          if (me !== this.making) return false;
          if (!s && this.cheaper()) continue;
          this.sharpness(s ?? LEAST);
        }
        if (me !== this.making) return false;
        pace.reset(r.scale);
        void this.sharpen();
        return smooth;
      }
    } finally {
      scene.remove(spare);
      ghost?.removeFromParent();
      if (me === this.making) this.making = 0;
    }
  }
  /** Draws the same picture for a moment at this resolution, and says how far apart they came, in milliseconds. */
  private async show(scale: number, me: number) {
    this.sharpness(scale);
    const gaps: number[] = [];
    for (let last = 0, t0 = performance.now(), t = t0; t - t0 < 1500 && (gaps.length < 5 || t - t0 < 400); last = t) {
      t = await nextPicture();
      // the first ones also have to make room for the new size
      if (last && t - t0 > 150) gaps.push(t - last);
      if (!t || me !== this.making) return 0;
      this.renderer.render();
    }
    // the longest is most likely none of ours
    return gaps.length > 2 ? (sum(gaps) - Math.max(...gaps)) / (gaps.length - 1) : sum(gaps) / gaps.length || 1500;
  }
  private sharpness(scale: number) {
    this.renderer.scale = scale;
    this.resize();
  }
  /** Finer pictures of walls and ground come in while one is in the menus or plays. */
  async sharpen() {
    await this.world.scenery.finer(this.renderer.gl, () => this.leisure(true));
    const s = await this.renderer.squeezer(),
      frugal = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (s?.sound && this.quality.sharp && !frugal) await sharpenSurfaces(s, () => this.leisure());
  }
  /** Comes back when there is time for a little something else: after a picture, and seldom while they are late. False if finer pictures are not wanted any more. */
  private async leisure(always = false) {
    const late = this.running && !this.asleep && !this.pace.smooth;
    for (let n = late ? 4 : 1; n > 0 || this.making || this.pace.trying; n--) await new Promise(requestAnimationFrame);
    return (always || this.quality.sharp) && !this.stopped;
  }
  /** The graphics card has given up on the page; it does not come back by itself. */
  static onLost: () => void = () => {};
  /** Frame after frame ends with this error. */
  static onError: (e: unknown) => void = () => {};
  /** Not 0 while ready() is at work; the loop waits for it. */
  private making = 0;
  /** The next cheaper preset, with as many pixels as before if it has them. */
  private cheaper() {
    const i = STEPS.indexOf(this.qualityId);
    if (!i) return false;
    const id = STEPS[i - 1],
      sharp = (d: number) => Math.min(d, devicePixelRatio || 1);
    this.renderer.scale = Math.max(COARSE, Math.min(1, (this.pace.scale * sharp(this.quality.dpr)) / sharp(QUALITY[id].dpr)));
    if (this.mode?.id !== 'lobby') this.best = id;
    this.setQuality(id);
    return true;
  }
  /** pictures have been drawn one after the other */
  get running() {
    return this.frames > 30;
  }
  run() {
    if (this.raf) return;
    let last = 0,
      stumbles = 0;
    const loop = (now: number) => {
      if (this.stopped) return;
      this.raf = requestAnimationFrame(loop);
      // Compare frame times only with each other: the first one can be older than performance.now().
      const ms = last ? Math.min(200, Math.max(0, now - last)) : 16;
      last = now;
      if (this.making || this.asleep) return;
      // On a slow computer the buttons of a menu come before the picture behind them.
      const calm = !this.input.enabled && this.pace.ms > SLOW,
        took = calm ? this.renderer.turn(now) : ms;
      if (took) this.adapt(took);
      if (this.making) return;
      const t = performance.now();
      try {
        this.frame(Math.min(0.05, ms / 1000), took !== null);
        stumbles = 0;
      } catch (e) {
        if (++stumbles < 20) throw e;
        // the picture stands still, so say why
        this.halt();
        Game.onError(e);
        return;
      }
      this.work += (performance.now() - t - this.work) * 0.05;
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
    if (document.hidden) return;
    const v = this.pace,
      card = this.renderer.watch.take(),
      say = this.auto ? v.tick(ms, this.qualityId !== 'low', card, this.work) : v.note(ms, card);
    if (++this.frames % 30 === 0) ui.fps.value = Math.round(1000 / v.ms);
    // another preset means other shaders, and the picture stands still while they are made: that has to be worth it
    if (say === 'cut') {
      if (v.ms > 30 && this.cheaper()) void this.ready(undefined, 'make');
      else if (this.mode?.id !== 'lobby') this.best = STEPS[Math.max(0, STEPS.indexOf(this.qualityId) - 1)];
    } else if (say) this.sharpness(v.scale);
  }
  /** One frame of everything. Tests call this directly with a fixed dt. */
  frame(dt: number, draw = true) {
    this.input.update(dt);
    const m = this.mode;
    if (!m) return;
    this.keys();
    const still = this.paused,
      { sim, rig } = this;
    let k = dt;
    if (this.slowT > 0) {
      this.slowT -= dt;
      k = dt * this.slowK;
    }
    if (!still) {
      this.time += k;
      this.nav.budget = 4;
      this.nav.now += dt;
      this.mind.cover.budget = 24;
      this.player.update(k);
      m.update(k);
      sim.update(k, rig.cam);
      this.items.update(k);
      this.build.update(k);
      this.loot.update(k, rig.cam.position);
    }
    const p = sim.player;
    if (!(m.camera?.(dt) ?? false) && p) rig.update(still ? 0 : dt, p, this.world.physics, this.player.ads);
    const cam = rig.cam;
    ActorView.zoom = rig.through && p ? 1 / Math.max(0.05, p.gun.w.zoom) : 1;
    // through the sight one would look into one's own head
    if (p?.view) p.view.root.visible = p.view.root.visible && !rig.through;
    if (p && m.id !== 'lobby') this.focus.copy(p.pos).addScaledVector(rig.forward(tmp).setY(0).normalize(), this.quality.shadowR * 0.45);
    this.push(dt);
    this.world.update(still ? 0 : k, cam, this.focus);
    this.world.prepare(this.renderer.gl, cam.position);
    if (!still) this.eyes.update(k, cam.position, this.world.physics);
    // by night the lamps make a room brighter than the world outside
    this.renderer.exposure = this.world.sky.exposure * (1 + this.eyes.dim * 0.35 * (1 - worldU.uLamp.value));
    this.fx.contact.update(sim.actors, cam.position);
    this.fx.update(still ? 0 : k, cam);
    if (m.id !== 'lobby') this.places.update(still ? 0 : dt);
    if (p?.alive && !still && p.hp < p.maxHp * 0.28 && (this.heart -= dt) <= 0) {
      this.heart = 0.62 + (p.hp / p.maxHp) * 1.4;
      this.audio.play('heart', null, 0.5);
    }
    this.audio.listen(cam.position, rig.yaw);
    this.audio.update();
    this.syncHud();
    ui.hurt.value = Math.max(0, ui.hurt.value - dt * 1.5);
    this.overlay.show = ui.screen.value === 'game' && !ui.overlay.value && !ui.film.value;
    this.overlay.draw(still ? 0 : k, sim, cam, {
      ads: this.player.ads,
      onFoe: this.player.aimOnFoe,
      foe: this.player.target,
      tool: this.player.building ? 'build' : (p?.tool ?? 'weapon'),
      hideCross: !m.crosshair || !!ui.overlay.value || rig.cinematic || p?.moveMode === 'dive' || p?.moveMode === 'glide' || !!p?.motion,
      bossId: m.bossId ?? -1,
      spread: p ? sim.shots.spread(p) : 0,
      through: rig.through && !rig.cinematic,
      far: this.player.far,
      breath: rig.air,
      lost: !!p?.has('lost'),
    });
    // last, so the press that closes a menu is over before the player can act on it
    this.menu?.update(dt);
    if (draw) this.renderer.render();
  }
  step(dt: number, n = 1, draw = false) {
    for (let i = 0; i < n; i++) this.frame(dt, draw && i === n - 1);
  }
  private keys() {
    const i = this.input,
      o = ui.overlay.value;
    if (this.mode?.id === 'lobby') return;
    const shut = o === 'pause' || o === 'map' || o === 'settings' || o === 'help' || o === 'store' || o === 'training';
    if (i.pressed('pause')) {
      if (this.mode?.key?.('pause')) return;
      if (shut) this.closeOverlay();
      else if (!o) this.pause();
    }
    // the map and what there is to do share one screen
    if ((i.pressed('map') || i.pressed('quests')) && !this.mode?.key?.('map')) {
      if (o === 'map') this.closeOverlay();
      else if (!o) this.openOverlay('map');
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
    // nobody waits for you in last squad while you read the map
    if (freeze) this.paused = this.mode?.id !== 'squad' || (o !== 'map' && o !== 'dead' && o !== 'results');
    this.audio.play('ui_open', null, 0.35);
  }
  closeOverlay() {
    ui.overlay.value = null;
    this.input.enabled = true;
    this.player.frozen = false;
    this.paused = false;
    this.input.capture();
    this.audio.play('ui_close', null, 0.35);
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
      if (a && !a.removed) P[i].set(a.pos.x, a.pos.y, a.pos.z, 0.55 * a.scale);
      else P[i].set(0, -999, 0, 0.01);
    }
  }
  private near: Actor[] = [];

  // ------------------------------------------------------------------ things to pick up
  /** What lies around: a name on the screen, and a key for whatever is not simply taken in passing. */
  private lookAround(p: Actor) {
    const { loot } = this;
    this.lying = [];
    if (!p.alive || p.moveMode !== 'ground') {
      this.overlay.labels = [];
      return;
    }
    const all = loot.near(p.pos, 13);
    this.overlay.labels = all.map((q) => ({
      p: q.pos,
      text: q.drop.kind === 'gun' && q.drop.grade ? `${dropName(q.drop)}, ${GRADES[q.drop.grade].name.toLowerCase()}` : dropName(q.drop),
      color: q.drop.kind === 'gun' ? GRADES[q.drop.grade].color : q.drop.kind === 'thing' ? '#e3b94f' : '#e9e8e2',
    }));
    for (const q of all) {
      const d = q.drop;
      if (Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) > 2) continue;
      if (d.kind === 'gun' && p.slots[1])
        this.lying.push({
          pos: q.pos,
          r: 1.9,
          label: `Take ${weapon(d.id).name}`,
          sub: `${GRADES[d.grade].name}. Leaves the ${p.slots[1].w.name} here`,
          use: () => loot.take(p, q),
        });
      else if (d.kind === 'kit' && loot.wants(p, d))
        this.lying.push({
          pos: q.pos,
          r: 1.9,
          label: `Work on the ${p.gun.w.name}`,
          sub: 'Armourer’s kit: one grade better',
          hold: 1.1,
          use: () => loot.take(p, q),
        });
      else if (d.kind === 'thing')
        this.lying.push({ pos: q.pos, r: 2, label: `Take the ${d.name}`, rank: 1, hold: 0.5, use: () => loot.take(p, q) });
    }
    const c = loot.nearestChest(p.pos, 2.1);
    if (c)
      this.lying.push({
        pos: c.pos,
        r: 2.1,
        label: c.kind === 'case' ? 'Open the case' : 'Open the supplies',
        hold: 0.45,
        clip: 'open',
        use: () => loot.open(c, p, this.mode?.table?.(c) ?? (c.kind === 'case' ? caseTable(c.tier) : supplyTable(c.tier))),
      });
  }
  private syncHud(all = false) {
    const p = this.sim.player;
    if (!p) return;
    const q1 = (v: number) => Math.round(v * 20) / 20,
      { player, rig } = this;
    ui.hp.value = Math.ceil(p.hp);
    ui.maxHp.value = p.maxHp;
    ui.shield.value = Math.ceil(p.shield);
    ui.maxShield.value = p.maxShield;
    if (p.hero) ui.hero.value = p.hero.id;
    ui.outfit.value = p.look;
    ui.slot.value = p.slot;
    const key = p.slots.map((g) => `${g.w.id}${g.grade}${g.mag}`).join();
    if (key !== this.gunKey) {
      this.gunKey = key;
      ui.guns.value = p.slots.map((g) => ({ id: g.w.id, grade: g.grade, mag: g.mag }));
    }
    ui.reload.value = p.reloadT > 0 ? q1(1 - p.reloadT / (p.reloadDur || 1)) : 0;
    if (p.hero) {
      const mc = p.hero.q.charges ?? 1;
      ui.q.value = mc > 1 && p.charges >= mc ? 0 : Math.max(0, Math.ceil(p.cool.q));
      ui.qCharges.value = mc > 1 ? p.charges : p.cool.q <= 0 ? 1 : 0;
      ui.f.value = Math.max(0, Math.ceil(p.cool.f));
      ui.x.value = Math.floor((p.ult / SUPPORT_COST) * 50) / 50;
    }
    ui.tool.value = player.building ? 'build' : p.tool;
    ui.kind.value = player.kind;
    ui.mat.value = player.mat;
    ui.using.value = p.using ? { id: p.using.id, k: q1(p.using.t / p.using.dur) } : null;
    ui.scope.value = rig.through && !rig.cinematic ? 1 : 0;
    const bl = p.status.get('blind');
    ui.blind.value = bl ? q1(Math.min(1, (bl.t / Math.max(0.6, bl.dur)) * 1.5)) : 0;
    ui.jammed.value = p.has('lost');
    const pr = player.prompt,
      was = ui.prompt.value,
      k = pr?.hold ? Math.min(1, q1(player.hold / pr.hold)) : 0;
    if (pr?.label !== was?.label || pr?.sub !== was?.sub || k !== (was?.k ?? 0))
      ui.prompt.value = pr ? { label: pr.label, sub: pr.sub, k, hold: !!pr.hold } : null;
    this.lootT -= 1;
    if (all || this.lootT <= 0) {
      this.lootT = 6;
      this.lookAround(p);
    }
    if (all || ++this.hudT % 6 === 0) {
      const at = (this.mode?.watched ?? p).pos;
      ui.place.value = placeName(at.x, at.z) ?? '';
      ui.inv.value = { ...p.inv };
      ui.kills.value = p.kills;
      ui.device.value = this.input.device;
      ui.needClick.value = this.input.waiting && !ui.overlay.value;
    }
    ui.heading.value = Math.round(rig.yaw * 90) / 90;
  }
}
/** First guess at a quality preset from the graphics card's name. ready() lowers it if a picture takes too long. */
function detect(r: Renderer): QualityId {
  const n = r.card;
  if (r.soft) return 'low';
  if (matchMedia('(pointer: coarse)').matches) return /apple|adreno \(tm\) [78]|mali-g7|xclipse/.test(n) ? 'medium' : 'low';
  // cards of their own, and the large ones among Apple's chips
  if (/rtx|rx [5-9]\d{3}|radeon pro|apple m\d+ (pro|max|ultra)|geforce gtx 1[06][678]0|arc\(tm\) [ab]/.test(n)) return 'high';
  // chips that share the processor's memory and have little of their own
  return /mali|powervr|adreno \(tm\) [1-6]|intel.*\bu?hd\b|vega [1-8]\b/.test(n) ? 'low' : 'medium';
}
