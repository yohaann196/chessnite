import * as THREE from 'three';
import type { Actor, ItemId, MatId } from '../actors/actor';
import { RoyaleBot, type Match, type Zone } from '../ai/bot';
import type { Game, Marker, Mode } from '../core/game';
import type { Interactable } from '../core/player';
import { KEY_LABEL } from '../core/input';
import { ITEMS } from '../combat/items';
import { skinsFor } from '../data/skins';
import type { PieceId } from '../data/types';
import { POIS } from '../data/world';
import { cannon, confetti, firework, PAPER } from '../fx/party';
import { banner, clearBanners, feed, toast, ui } from '../ui/state';
import { fogU } from '../world/fog';
import { chestTable, raiseHandler, tierAt } from './shared';
import type { Drop } from './loot';

const R = Math.random,
  SET: [PieceId, number][] = [
    ['pawn', 16],
    ['knight', 4],
    ['bishop', 4],
    ['rook', 4],
    ['queen', 2],
    ['king', 2],
  ];
export const NAMES = [
  'EnPassantEnjoyer',
  'BlunderBus',
  'RookieMistake',
  'KnightRider64',
  'PawnStars',
  'BishopPlease',
  'StaleMateo',
  'LondonFog',
  'CheckM8',
  'PremovePete',
  'IsolaniIvy',
  'HangingQueenie',
  'CastleGrey',
  'ForkInTheRoad',
  'TiltedTactician',
  'SkewerSue',
  'ZwischenZoe',
  'GambitGabe',
  'FlagFallFred',
  'DoubledPawnDan',
  'OppositionOtto',
  'LuftBalloon',
  'PinnedPatricia',
  'EndgameEddie',
  'FianchettoFay',
  'ScholarsMatt',
  'BackRankBella',
  'TempoTina',
  'SicilianSid',
  'CaroKannie',
  'PatzerPrime',
  'TouchMoveTom',
  'RamboRook',
  'DiagonalDiane',
  'FiftyMoveRuth',
  'ThreefoldTheo',
  'SacTheExchange',
  'UnderpromotedUma',
  'WindmillWanda',
  'QuietMoveQuinn',
  'ZugzwangZack',
  'SmotheredSam',
  'PassedPawnPaul',
  'DrawOffer',
  'ResignNow',
  'NoCastlingNora',
  'BishopPairBen',
  'OpenFileOlga',
];
/** Seconds of waiting, seconds of shrinking, radius reached, damage per second outside. */
const PHASES: [number, number, number, number][] = [
  [50, 45, 235, 1],
  [34, 38, 130, 2],
  [26, 30, 66, 4],
  [20, 24, 28, 7],
  [14, 24, 0.5, 11],
];
interface Rider {
  piece: PieceId;
  name: string;
  skin: string;
  skill: number;
  to: { x: number; z: number };
  at: number;
}
const v = new THREE.Vector3();

/** Last piece standing: one full chess set, one island, one shrinking circle. */
export class Royale implements Mode, Match {
  readonly id = 'royale' as const;
  crosshair = true;
  readonly zone: Zone = { x: 0, z: 0, r: 620, nx: 0, nz: 0, nr: 235, shrink: false, t: 0, dps: 1, on: false };
  chests: Match['chests'] = [];
  private phase = -1;
  private fx0 = { x: 0, z: 0, r: 620 };
  private dur = 1;
  private ship: THREE.Mesh | null = null;
  private a0 = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private rideT = 0;
  private riders: Rider[] = [];
  private riding = true;
  private me!: Actor;
  private off: (() => void)[] = [];
  private tick = 0;
  private place = 0;
  private time = 0;
  private over = false;
  private endT = 0;
  private spect: Actor | null = null;
  private supply: { mesh: THREE.Mesh; pos: THREE.Vector3; ground: number; landed: boolean; used: boolean }[] = [];
  private dmg = 0;
  private hearT = 0;
  private orbit = 0;
  private swing = 2.5;
  private behind = 0;
  private wall: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial> | null = null;
  private coins = 0;
  private by = '';
  private endgame = false;
  private readonly RIDE = 25;
  /** 1 in a newcomer's first game, 0 from the sixth game or the first win on. The rivals go easy on them until then. */
  private rookie = 0;
  private results = false;
  constructor(private g: Game) {}
  get loot() {
    return this.g.loot;
  }
  get build() {
    return this.g.build;
  }
  get items() {
    return this.g.items;
  }
  /** What the rivals' hits are scaled by. */
  private get soft() {
    return 1 - 0.25 * this.rookie;
  }
  get alive() {
    let n = this.riders.length;
    for (const a of this.g.sim.actors) if (a.alive && (a.kind === 'bot' || a.kind === 'player')) n++;
    return n;
  }
  floor(x: number, z: number) {
    const f = this.g.world.island.field;
    const p = this.g.nav.nearest(x, z, 18);
    return p && f.at(p.x, p.z) > -0.4 ? p : null;
  }

  enter() {
    const g = this.g,
      { sim, save, world, loot, rig } = g;
    ui.mode.value = 'royale';
    ui.screen.value = 'game';
    sim.queenTime = 9999;
    world.sky.setHour(10.5 + R() * 5);
    const piece = save.data.piece;
    this.rookie = save.data.stats.wins ? 0 : Math.max(0, 1 - save.data.stats.games / 5);
    sim.botDuel = 0.5 / this.soft; // rivals still finish each other off at the usual pace
    save.data.stats.games++;
    // the bus route: straight across the board, a little off centre
    const q = R() * 6.283;
    this.dir.set(Math.sin(q), 0, Math.cos(q));
    const off = (R() - 0.5) * 170;
    this.a0.set(-this.dir.x * 500 + this.dir.z * off, 158, -this.dir.z * 500 - this.dir.x * off);
    const ship = new THREE.Mesh(world.scenery.geometry('airship').meshes[0], world.solidMat);
    ship.castShadow = false;
    ship.rotation.y = q;
    sim.root.add(ship);
    this.ship = ship;
    const a = (this.me = sim.spawn(
      { kind: 'player', name: save.data.name, piece, skin: save.data.skins[piece], team: 1 },
      this.a0.x,
      this.a0.z,
      this.a0.y,
    ));
    a.hidden = true;
    a.frozenInput = true;
    a.invulnerable = true;
    a.data.queenSkin = save.data.skins.queen;
    a.inv.coins = 0;
    sim.player = a;
    loot.piece = piece;
    g.player.emote = save.data.emote;
    g.player.canBuild = false;
    rig.yaw = q;
    rig.pitch = -0.22;
    rig.snap(a);
    loot.addChests((s) => tierAt(s.z));
    const f = world.island.field;
    this.chests = loot.chests
      .filter((c) => c.pos.y - f.at(c.pos.x, c.pos.z) < 1.5 && !!g.nav.nearest(c.pos.x, c.pos.z, 2))
      .map((c) => ({ c, by: 0 }));
    this.spots = [...this.chests].sort(() => R() - 0.5).map((e) => ({ x: e.c.pos.x, z: e.c.pos.z }));
    this.next();
    this.zone.t += this.RIDE;
    const names = [...NAMES].sort(() => R() - 0.5);
    let n = 0;
    for (const [p, c] of SET)
      for (let i = 0; i < c - (p === piece ? 1 : 0); i++) {
        const l = skinsFor(p),
          to = this.target(n);
        this.riders.push({
          piece: p,
          name: names[n++ % names.length],
          skin: l[Math.floor(R() * l.length)].id,
          skill: Math.min(0.92, 0.08 + Math.pow(R(), 1.5) * 0.82) * (1 - 0.6 * this.rookie),
          to,
          at: this.when(to),
        });
      }
    this.riders.sort((x, y) => x.at - y.at);
    this.off = [
      sim.on.on('kill', (t, src, kind) => this.killed(t, src, kind)),
      sim.on.on('raise', raiseHandler(g)),
      sim.on.on('damage', (e) => {
        if (e.src === this.me && e.target !== this.me) this.dmg += e.dealt;
      }),
      sim.on.on('fire', (x) => {
        if (this.hearT > 0) return;
        this.hearT = 0.35;
        for (const b of sim.actors)
          if (b !== x && b.alive && b.brain instanceof RoyaleBot && b.dist(x.pos) < 70) b.brain.hear(x.pos.x, x.pos.z);
      }),
      sim.on.on('promote', (x, on) => {
        if (on) {
          if (x === this.me) banner('Promoted', 'Eighth rank reached. You are a Queen now.', '#ffb0f8');
          else toast(`${x.name} promoted to Queen`, '#ffb0f8');
        }
      }),
    ];
    loot.onPick = (x, d) => {
      if (x !== this.me) return;
      if (d.kind === 'coins') {
        x.inv.coins = 0;
        this.earn(d.n);
      } else if (d.kind === 'arms') toast(`${d.rarity[0].toUpperCase()}${d.rarity.slice(1)} arms equipped`, '#ffffff');
    };
    this.wall = this.curtain();
    sim.root.add(this.wall);
    ui.alive.value = this.alive;
    g.play();
    g.audio.music('royale');
    g.audio.ambience('wind', 0.5);
    this.storm(0);
  }
  exit() {
    for (const f of this.off) f();
    this.off = [];
    this.ship?.removeFromParent();
    if (this.wall) {
      this.wall.removeFromParent();
      this.wall.geometry.dispose();
      this.wall.material.dispose();
    }
    for (const s of this.supply) s.mesh.removeFromParent();
    this.g.loot.onPick = null;
    fogU.uStorm.value.w = 0;
    this.g.player.canBuild = true;
    this.g.save.touch();
  }
  private earn(n: number) {
    this.coins += n;
    this.g.save.data.coins += n;
    ui.save.value++;
  }
  /** A place worth landing at. */
  private spots: { x: number; z: number }[] = [];
  private target(n: number) {
    const c = this.spots[n];
    if (c && R() < 0.8) {
      const p = this.floor(c.x + (R() - 0.5) * 9, c.z + (R() - 0.5) * 9);
      if (p) return p;
    }
    for (let i = 0; i < 20; i++) {
      const wild = R() < 0.3,
        q = POIS[Math.floor(R() * POIS.length)],
        x = wild ? (R() - 0.5) * 660 : q.x + (R() - 0.5) * q.r * 1.3,
        z = wild ? (R() - 0.5) * 660 : q.z + (R() - 0.5) * q.r * 1.3;
      const p = this.floor(x, z);
      if (p && Math.hypot(p.x, p.z) < 420) return p;
    }
    return { x: (R() - 0.5) * 80, z: (R() - 0.5) * 80 };
  }
  /** Second of the ride at which to jump for a target. */
  private when(t: { x: number; z: number }) {
    const s = (t.x - this.a0.x) * this.dir.x + (t.z - this.a0.z) * this.dir.z;
    return Math.max(3, Math.min(this.RIDE - 0.3, ((s - 45) / 1000) * this.RIDE + (R() - 0.5) * 2));
  }
  private shipAt(t: number, out = v) {
    return out
      .copy(this.a0)
      .addScaledVector(this.dir, (1000 * t) / this.RIDE)
      .setY(158 + Math.sin(t * 0.8) * 1.2);
  }
  private leave(r: Rider) {
    const { sim, nav } = this.g,
      p = this.shipAt(this.rideT);
    const a = sim.spawn(
      { kind: 'bot', name: r.name, piece: r.piece, skin: r.skin, team: 2 + r.at * 1000 + R() },
      p.x + (R() - 0.5) * 5,
      p.z + (R() - 0.5) * 5,
      p.y - 9 - R() * 3,
    );
    a.moveMode = 'dive';
    a.vel.set(this.dir.x * 14, -6, this.dir.z * 14);
    a.body.grounded = false;
    a.yaw = Math.atan2(r.to.x - p.x, r.to.z - p.z);
    a.inv.wood = 40 + Math.floor(R() * 60);
    a.dmgMul = (0.62 + r.skill * 0.22) * this.soft;
    const brain = new RoyaleBot(sim, nav, a, r.skill, this, r.to);
    brain.settle += 14 * this.rookie;
    a.brain = brain;
    a.data.skill = r.skill;
  }
  private jump() {
    if (!this.riding) return;
    const g = this.g,
      a = this.me;
    this.riding = false;
    const p = this.shipAt(this.rideT);
    a.pos.set(p.x, p.y - 9, p.z);
    a.vel.set(this.dir.x * 14, -6, this.dir.z * 14);
    a.hidden = false;
    a.frozenInput = false;
    a.intent.jump = false;
    a.moveMode = 'dive';
    a.body.grounded = false;
    a.fallFrom = 0;
    a.age = 0;
    g.rig.pitch = -0.7;
    g.rig.snap(a);
    g.player.canBuild = true;
    ui.dropping.value = null;
    g.audio.play('dash', null, 0.7);
    const l = KEY_LABEL[g.input.device === 'touch' ? 'kbm' : g.input.device];
    ui.hint.value =
      g.input.device === 'touch'
        ? 'Steer with the stick. Tap jump to open the glider.'
        : `Steer with ${g.input.device === 'pad' ? 'the left stick' : '[W] [A] [S] [D]'}. Hold [${l.sprint}] to dive faster, [${l.jump}] opens the glider.`;
  }

  // ---------------------------------------------------------------- the circle
  private next() {
    const z = this.zone;
    this.phase++;
    const p = PHASES[this.phase];
    if (!p) {
      z.t = 1e9;
      z.shrink = false;
      return;
    }
    z.shrink = false;
    z.t = p[0];
    z.nr = p[2];
    const lim = this.phase === 0 ? 190 : Math.max(0, z.r - p[2]) * 0.92;
    for (let i = 0; i < 40; i++) {
      const q = R() * 6.283,
        r = Math.sqrt(R()) * lim,
        x = (this.phase ? z.x : 0) + Math.sin(q) * r,
        y = (this.phase ? z.z : 0) + Math.cos(q) * r;
      if (Math.hypot(x, y) < 330 && (this.floor(x, y) || i > 30)) {
        z.nx = x;
        z.nz = y;
        break;
      }
    }
  }
  private storm(dt: number) {
    const z = this.zone,
      p = PHASES[this.phase];
    z.t -= dt;
    if (z.shrink) {
      const k = Math.min(1, 1 - z.t / this.dur);
      z.x = this.fx0.x + (z.nx - this.fx0.x) * k;
      z.z = this.fx0.z + (z.nz - this.fx0.z) * k;
      z.r = this.fx0.r + (z.nr - this.fx0.r) * k;
      if (z.t <= 0) {
        z.x = z.nx;
        z.z = z.nz;
        z.r = z.nr;
        this.next();
        if (this.phase < PHASES.length) this.g.audio.play('clock', null, 0.6);
      }
    } else if (z.t <= 0 && p) {
      if (!z.on) {
        z.on = true;
        z.x = z.nx;
        z.z = z.nz;
        z.r = z.nr + 230;
      }
      this.fx0 = { x: z.x, z: z.z, r: z.r };
      z.shrink = true;
      z.t = this.dur = p[1];
      z.dps = p[3];
      banner('Time trouble', 'The safe circle is shrinking', '#c79bff', 2600);
      this.g.audio.play('storm', null, 0.8);
      if (this.phase === 1 || this.phase === 2) this.dropSupply();
    }
    const u = fogU.uStorm.value;
    u.set(z.x, z.z, z.r, z.on ? 1 : 0);
    if (this.wall) {
      this.wall.visible = z.on && z.r > 1;
      this.wall.position.set(z.x, 0, z.z);
      this.wall.scale.set(z.r, 1, z.r);
      (this.wall.material as THREE.ShaderMaterial).uniforms.uT.value = this.g.time;
      (this.wall.material as THREE.ShaderMaterial).uniforms.uR.value = z.r;
      // from inside the storm the wall is only a veil, so you can see the way out
      const c = this.g.rig.cam.position,
        out = Math.hypot(c.x - z.x, c.z - z.z) - z.r;
      (this.wall.material as THREE.ShaderMaterial).uniforms.uK.value = 1 - 0.7 * Math.min(1, Math.max(0, out / 10));
    }
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 1;
      const me = this.me;
      this.g.audio.ambience(me.moveMode === 'glide' || me.moveMode === 'dive' || this.riding || me.pos.y > 62 ? 'wind' : 'day', 0.5);
      for (const a of [...this.g.sim.actors])
        if (
          a.alive &&
          z.on &&
          !a.hidden &&
          a.moveMode !== 'dive' &&
          a.moveMode !== 'glide' &&
          Math.hypot(a.pos.x - z.x, a.pos.z - z.z) > z.r
        ) {
          if (a.kind === 'npc') continue;
          this.g.sim.damage(a, z.dps, { kind: 'storm' });
          if (a === me) this.g.audio.play('tick', null, 0.7);
        }
      const t = Math.max(0, Math.ceil(z.t));
      const s = { text: z.shrink ? 'Circle closing' : 'Next circle', t: t > 9999 ? 0 : t, danger: z.shrink };
      ui.storm.value = s;
      ui.inStorm.value = me.alive && !this.riding && z.on && Math.hypot(me.pos.x - z.x, me.pos.z - z.z) > z.r;
    }
    const h = ui.zone.value;
    if (!h || Math.abs(h.r - z.r) > 0.4 || h.nx !== z.nx)
      ui.zone.value = { x: z.x, z: z.z, r: z.on ? z.r : 0, nx: z.nx, nz: z.nz, nr: this.phase < PHASES.length ? z.nr : 0 };
  }
  /** Curtain of falling clock marks around the circle. */
  private curtain() {
    const g = new THREE.CylinderGeometry(1, 1, 150, 96, 1, true).translate(0, 55, 0);
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { uT: { value: 0 }, uR: { value: 100 }, uK: { value: 1 } },
        vertexShader:
          'varying vec2 vU; varying float vH; varying vec3 vP; void main() { vU = uv; vec4 w = modelMatrix * vec4(position, 1.); vH = w.y; vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform float uT, uR, uK; varying vec2 vU; varying float vH; varying vec3 vP;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() { float n = max(8., floor(uR * 6.2831 / 4.) * 1.); vec2 g = vec2(vU.x * n, vH / 4. + uT * .55); vec2 c = floor(g), f = fract(g); float ck = mod(c.x + c.y, 2.); float tw = .5 + .5 * sin(uT * 1.7 + h(c) * 6.28); float ed = smoothstep(0., .06, min(min(f.x, f.y), min(1. - f.x, 1. - f.y))); float d = distance(vP, cameraPosition); float a = (.10 + .20 * ck * ed * (.4 + .6 * tw)) * smoothstep(120., 10., vH) + .35 * exp(-max(0., vH) * .22); a *= smoothstep(1.5, 9., d) * uK; vec3 col = mix(vec3(.30, .08, .62), vec3(.80, .50, 1.), ck * tw); gl_FragColor = vec4(col, clamp(a, 0., .75));\n#include <colorspace_fragment>\n }`,
      }),
    );
    m.frustumCulled = false;
    m.renderOrder = 12;
    m.visible = false;
    return m;
  }
  private dropSupply() {
    const g = this.g,
      z = this.zone;
    for (let i = 0; i < 30; i++) {
      const q = R() * 6.283,
        r = Math.sqrt(R()) * z.nr * 0.7,
        p = this.floor(z.nx + Math.sin(q) * r, z.nz + Math.cos(q) * r);
      if (!p) continue;
      const y = g.world.physics.floor(p.x, g.world.island.field.at(p.x, p.z) + 1.5, p.z, 2, 3);
      const m = new THREE.Mesh(g.world.scenery.geometry('airdrop').meshes[0], g.world.solidMat);
      m.castShadow = true;
      m.position.set(p.x, y + 95, p.z);
      g.sim.root.add(m);
      this.supply.push({ mesh: m, pos: m.position, ground: y, landed: false, used: false });
      toast('Royal supply incoming', '#ffd23f', 'Legendary arms inside. Everyone can see it.');
      g.audio.play('horn', null, 0.6);
      return;
    }
  }

  // ---------------------------------------------------------------- captures and results
  private killed(t: Actor, src: Actor | null, kind: string) {
    const g = this.g,
      me = this.me;
    if (t.kind !== 'bot' && t.kind !== 'player') return;
    const owner = src?.data.owner ? (g.sim.actors.find((a) => a.id === src.data.owner) ?? src) : src;
    const left = this.alive;
    ui.alive.value = left;
    feed(
      owner && owner !== t ? owner.name : '',
      t.name,
      owner && owner !== t ? owner.piece : null,
      owner === me || t === me,
      kind === 'storm' ? 'ran out of time' : !owner || owner === t ? 'blundered off the board' : 'captured',
    );
    const drops: Drop[] = [];
    if (t.rarity !== 'common') drops.push({ kind: 'arms', rarity: t.rarity });
    for (const id of ['mini', 'big', 'med', 'bomb'] as ItemId[])
      if (t.inv[id] > 0) drops.push({ kind: 'item', id, n: Math.min(ITEMS[id].max, t.inv[id]) });
    for (const id of ['wood', 'stone', 'marble'] as MatId[])
      if (t.inv[id] >= 10) drops.push({ kind: 'mat', id, n: Math.min(60, t.inv[id]) });
    g.loot.burst(t.pos.clone(), drops);
    if (owner === me && t !== me) {
      g.save.data.stats.captures++;
      this.earn(40);
    }
    if (owner?.brain instanceof RoyaleBot && R() < 0.5) owner.brain.won();
    if (this.spect === t) this.spect = owner && owner !== t && owner.alive ? owner : null;
    if (t === me) {
      this.place = left + 1;
      this.by = owner && owner !== me ? owner.name : kind === 'storm' ? 'the clock' : 'gravity';
      ui.dead.value = { by: this.by, t: 0 };
      this.spect = owner && owner !== me && owner.alive ? owner : null;
      this.endT = 2.8;
      g.slow(0.3, 0.9);
      g.audio.play('defeat', null, 0.8);
      this.earn(this.place <= 3 ? 250 : this.place <= 5 ? 150 : this.place <= 10 ? 100 : 30);
    } else if (left <= 1 && me.alive && !this.over) this.victory();
    else if (left <= 6 && !this.endgame && me.alive) {
      this.endgame = true;
      banner('Endgame', `${left} pieces left`, '#ffd23f', 2600);
    }
    if (left <= 1) this.over = true;
  }
  private victory() {
    const g = this.g,
      me = this.me;
    this.over = true;
    this.place = 1;
    this.endT = 6.5;
    me.invulnerable = true;
    g.slow(0.22, 1.4);
    g.save.data.stats.wins++;
    this.earn(500);
    clearBanners();
    banner('Checkmate Royale', 'Last piece on the board', '#ffd23f', 6000);
    g.audio.music('victory');
    g.audio.play('victory', null, 1);
    this.orbit = 0;
    this.behind = g.rig.yaw + Math.PI;
    this.swing = this.stage(this.behind);
    const un = g.save.unlock('discoking');
    if (un) this.unlocked = 'discoking';
    const later = (t: number, go: () => void) => g.sim.shots.later.push({ t, go });
    // seen from the camera once it has come round: sx is to the right, back is away from it
    const spot = (sx: number, y: number, back: number) => {
      const a = this.behind + this.swing,
        s = Math.sin(a),
        c = Math.cos(a);
      return new THREE.Vector3(me.pos.x + c * sx - s * back, me.pos.y + y, me.pos.z - s * sx - c * back);
    };
    later(0.4, () => {
      me.emote = 'dance';
      g.player.setMode('weapon');
      for (const side of [-1, 1]) {
        const from = spot(side * 2.3, 0.4, 0.8);
        cannon(
          g.fx,
          from,
          me.pos
            .clone()
            .setY(me.pos.y + 6.5)
            .sub(from)
            .normalize(),
        );
      }
      g.audio.play('firework', me.pos, 0.5);
    });
    for (let i = 0; i < 52; i++) later(0.5 + i * 0.12, () => confetti(g.fx, me.pos, 7));
    for (let i = 0; i < 12; i++)
      later(0.8 + i * 0.44, () => {
        const back = 9 + R() * 9,
          p = spot((R() - 0.5) * 1.1 * (back + 4), 2.6 + back * (0.2 + R() * 0.2), back);
        // in front of whatever stands there
        const h = me.pos.clone().setY(me.pos.y + 1.4),
          d = p.clone().sub(h),
          far = d.length(),
          hit = g.world.physics.raycast(h, d.normalize(), far + 1.5);
        if (hit) p.copy(h).addScaledVector(d, Math.max(3, hit.dist - 1.5));
        firework(g.fx, p, PAPER[i % 5], 0.8 + R() * 0.5);
        g.audio.play('firework', p, 0.7);
      });
  }
  /** How far round the camera should travel: to a side with room for it, and something to look at behind the winner. */
  private stage(from: number) {
    const ph = this.g.world.physics,
      h = this.me.pos.clone().setY(this.me.pos.y + 1.4),
      d = new THREE.Vector3(),
      free = (a: number, up: number, max: number) => ph.raycast(h, d.set(Math.sin(a), up, Math.cos(a)).normalize(), max)?.dist ?? max;
    let best = 2.5,
      top = -1;
    for (let k = 0; k <= 12; k++)
      for (const side of [1, -1]) {
        const w = side * (2.5 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.18),
          a = from + w;
        // the camera keeps drifting a little way after it arrives
        const room = Math.min(free(a, 0.06, 5), free(a + side * 0.2, 0.06, 5), free(a + side * 0.4, 0.06, 5)),
          view = Math.min(free(a + Math.PI, 0.2, 24), free(a + Math.PI + 0.35, 0.2, 24), free(a + Math.PI - 0.35, 0.2, 24));
        const v = Math.min(room, 4.7) * 3 + view * 0.35 - k * 0.12;
        if (v > top) {
          top = v;
          best = w;
        }
      }
    return best;
  }
  private unlocked: string | null = null;
  private showResults() {
    if (this.results) return;
    this.results = true;
    const s = this.g.save.data.stats;
    s.time += this.time;
    ui.dead.value = null;
    ui.results.value = {
      win: this.place === 1,
      place: this.place,
      of: 32,
      kills: this.me.kills,
      damage: Math.round(this.dmg),
      time: this.time,
      coins: this.coins,
      unlocked: this.unlocked,
      by: this.by,
    };
    this.g.openOverlay('results', false);
    this.g.save.write();
  }
  /** Keep watching after being captured. */
  spectate() {
    ui.overlay.value = null;
    const l = this.g.sim.actors.filter((a) => a.alive && a.kind === 'bot');
    if (!this.spect || !this.spect.alive) this.spect = l[Math.floor(R() * l.length)] ?? null;
    this.g.input.enabled = true;
    this.g.input.capture();
  }

  get watched() {
    return this.results && !this.me.alive && this.spect?.alive ? this.spect : null;
  }
  watchNext() {
    this.spect = null;
  }
  backToResults() {
    if (this.results) this.g.openOverlay('results', false);
  }

  interactables(): Interactable[] {
    const out: Interactable[] = [],
      { sim, loot } = this.g,
      p = sim.player;
    if (!p?.alive || this.riding || p.moveMode === 'dive' || p.moveMode === 'glide') return out;
    const c = loot.nearestChest(p.pos, 2.5);
    if (c) out.push({ pos: c.pos, r: 2.5, label: 'Open chest', hold: 0.4, use: () => this.open(c, p) });
    for (const s of this.supply)
      if (s.landed && !s.used && p.dist(s.pos) < 3.2)
        out.push({ pos: s.pos, r: 3.2, label: 'Open royal supply', hold: 1.2, use: () => this.openSupply(s) });
    return out;
  }
  open(c: import('./loot').Chest, by: Actor) {
    this.g.loot.open(c, by, chestTable(c.tier, 0.06, false));
  }
  private openSupply(s: Royale['supply'][number]) {
    s.used = true;
    const g = this.g;
    g.audio.play('chest', s.pos, 1);
    g.fx.explosion(s.pos.clone().setY(s.pos.y + 1), 2.6, '#ffd76a', '#ffffff', false);
    g.loot.burst(s.pos.clone(), [
      { kind: 'arms', rarity: 'legendary' },
      { kind: 'item', id: 'big', n: 2 },
      { kind: 'item', id: 'med', n: 1 },
      { kind: 'item', id: 'bomb', n: 3 },
      { kind: 'mat', id: 'marble', n: 80 },
    ]);
    s.mesh.removeFromParent();
  }
  markers(): Marker[] {
    return this.supply
      .filter((s) => !s.used)
      .map((s) => ({ x: s.pos.x, z: s.pos.z, icon: 'drop' as const, label: 'Royal supply', near: true }));
  }

  update(dt: number) {
    const g = this.g,
      { input, sim } = g,
      me = this.me;
    this.time += dt;
    this.hearT -= dt;
    if (this.rideT < this.RIDE + 3) {
      this.rideT += dt;
      const p = this.shipAt(this.rideT);
      if (this.ship) {
        this.ship.position.copy(p);
        this.ship.rotation.z = Math.sin(this.time * 0.7) * 0.02;
      }
      while (this.riders.length && this.riders[0].at <= this.rideT) this.leave(this.riders.shift()!);
      if (this.riding) {
        me.pos.copy(p);
        me.vel.set(0, 0, 0);
        me.moveMode = 'ground';
        const can = this.rideT > 2.5,
          l = KEY_LABEL[input.device === 'touch' ? 'kbm' : input.device];
        const txt = can ? (input.device === 'touch' ? 'Tap jump to drop' : `Press ${l.jump} to drop`) : 'Doors open soon';
        if (ui.dropping.value !== txt) ui.dropping.value = txt;
        if ((can && (input.pressed('jump') || input.pressed('interact'))) || this.rideT > this.RIDE - 0.5) this.jump();
      }
    } else if (this.ship) {
      this.ship.removeFromParent();
      this.ship = null;
    }
    // the glider is open, so there is nothing left to explain
    if (me.moveMode === 'glide' && ui.hint.value) ui.hint.value = null;
    if (!this.riding && me.invulnerable && me.body.grounded && me.alive && !this.over) {
      me.invulnerable = false;
      ui.hint.value = null;
      toast('Open chests, stay in the circle', '#ffffff', 'Last piece standing wins');
    }
    if (!this.riding && me.moveMode === 'swim' && !this.over) {
      me.invulnerable = false;
      ui.hint.value = null;
    }
    this.storm(dt);
    for (const s of this.supply) {
      if (s.used) continue;
      if (!s.landed) {
        s.pos.y = Math.max(s.ground, s.pos.y - dt * 7.5);
        s.mesh.rotation.y += dt * 0.4;
        if (s.pos.y <= s.ground) {
          s.landed = true;
          g.fx.dust(s.pos.clone(), 'soil', 14, 3);
          sim.sfx('stomp', s.pos, 0.8);
        }
      } else
        for (const a of sim.actors)
          if (a.kind === 'bot' && a.alive && a.dist(s.pos) < 2.6) {
            this.openSupply(s);
            break;
          }
    }
    const n = this.alive;
    if (ui.alive.value !== n) ui.alive.value = n;
    if (n <= 1 && me.alive && !this.over && !this.riders.length && this.time > this.RIDE) this.victory();
    if (this.endT > 0) {
      this.endT -= dt;
      if (this.endT <= 0) this.showResults();
    }
    if (!me.alive && ui.overlay.value !== 'results') {
      if (!this.spect || !this.spect.alive) {
        const l = sim.actors.filter((a) => a.alive && a.kind === 'bot');
        this.spect = l.length ? l[Math.floor(R() * l.length)] : null;
      }
      ui.spectate.value = this.results ? (this.spect?.name ?? null) : null;
      if (this.results && (input.pressed('fire') || input.pressed('jump'))) this.watchNext();
      if (input.pressed('interact') || n <= 1) this.backToResults();
    } else ui.spectate.value = null;
    const l = g.overlay.waypoints;
    l.length = 0;
    for (const s of this.supply) if (!s.used) l.push({ x: s.pos.x, y: s.pos.y + 4, z: s.pos.z, color: '#ffd23f', icon: '★', label: '' });
  }
  camera(dt: number) {
    const g = this.g,
      c = g.rig.cam,
      ph = g.world.physics;
    if (this.riding) {
      g.rig.turn(g.input.lookX, g.input.lookY);
      g.rig.pitch = Math.max(-1.1, Math.min(0.25, g.rig.pitch));
      const f = g.rig.forward(new THREE.Vector3()),
        p = this.shipAt(this.rideT, new THREE.Vector3());
      c.position
        .copy(p)
        .addScaledVector(f, -34)
        .add(v.set(0, 3, 0));
      c.up.set(0, 1, 0);
      c.lookAt(p.x, p.y + 2, p.z);
      this.fov(60);
      c.updateMatrixWorld();
      g.focus.copy(p).setY(0);
      return true;
    }
    ui.film.value = this.over && this.me.alive && this.place === 1;
    if (ui.film.value) {
      // swing round to the winner's face, then drift
      this.orbit += dt;
      const s = Math.min(1, this.orbit / 1.9),
        a = this.behind + this.swing * s * s * (3 - 2 * s) + (1 - Math.exp(-this.orbit * 0.3)) * 0.42 * Math.sign(this.swing);
      // the winner turns to the camera
      let turn = this.behind + this.swing - g.rig.yaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      g.rig.yaw += turn * Math.min(1, dt * 3);
      const m = this.me,
        h = new THREE.Vector3(m.pos.x, m.pos.y + 1.4, m.pos.z),
        at = new THREE.Vector3(m.pos.x + Math.sin(a) * 4.6, m.pos.y + 1.7, m.pos.z + Math.cos(a) * 4.6);
      const d = at.clone().sub(h),
        l = d.length(),
        hit = ph.raycast(h, d.normalize(), l);
      if (hit) at.copy(h).addScaledVector(d, Math.max(1.2, hit.dist - 0.3));
      at.y = Math.max(at.y, g.world.island.field.at(at.x, at.z) + 0.4);
      c.position.lerp(at, 1 - Math.exp(-dt * 7));
      c.up.set(0, 1, 0);
      c.lookAt(h);
      this.fov(50);
      c.updateMatrixWorld();
      return true;
    }
    if (!this.me.alive && this.spect && this.endT < 1.2) {
      const s = this.spect;
      if (g.input.enabled) g.rig.turn(g.input.lookX, g.input.lookY);
      else {
        let d = s.yaw - g.rig.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        g.rig.yaw += d * Math.min(1, dt * 2);
        g.rig.pitch += (-0.14 - g.rig.pitch) * Math.min(1, dt * 2);
      }
      if (this.lastSpect !== s) {
        this.lastSpect = s;
        g.rig.snap(s);
      }
      g.rig.update(dt, s, ph, false);
      g.focus.copy(s.pos);
      return true;
    }
    return false;
  }
  private lastSpect: Actor | null = null;
  private fov(f: number) {
    const c = this.g.rig.cam;
    if (Math.abs(c.fov - f) > 0.05) {
      c.fov += (f - c.fov) * 0.08;
      c.updateProjectionMatrix();
    }
  }
}
