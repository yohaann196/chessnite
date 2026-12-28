import * as THREE from 'three';
import type { Game } from '../core/game';
import { keyLabel } from '../core/input';
import type { Garrison } from '../data/garrisons';
import type { Op } from '../data/operations';
import type { HeroId } from '../data/types';
import { VOICE } from '../data/voices';
import { banner, clearBanners, radio, toast, ui, type Results } from '../ui/state';
import { Chopper } from './chopper';
import { Field } from './field';
import { rest, Runner } from './mission';
import { clockText, spawnPlayer, unlocks } from './shared';

const RAD = Math.PI / 180,
  v = new THREE.Vector3(),
  look = new THREE.Vector3();
export const GRADES_OF = [
  { name: 'Recruit', text: 'They miss more than they hit.' },
  { name: 'Regular', text: 'As it was meant to be.' },
  { name: 'Veteran', text: 'Two hits and you are down.' },
] as const;
/** What a team gets for an operation. */
export const payFor = (op: Op, grade: number) => ({
  cash: Math.round((180 + op.tier * 110) * (1 + grade * 0.4)),
  xp: Math.round((160 + op.tier * 120) * (1 + grade * 0.4)),
});

/** Three agents, one helicopter, a list of things to do, and the way out. */
export class Operation extends Field {
  readonly id = 'operation' as const;
  private state: 'ride' | 'on' | 'off' | 'over' = 'ride';
  private t = 0;
  private papers = 0;
  private dir = 0;
  private lastPay = { cash: 0, xp: 0 };
  /** where the last pictures of a flight are taken from */ private stand = new THREE.Vector3();
  constructor(
    g: Game,
    readonly op: Op,
    /** 0 recruit, 1 regular, 2 veteran */ readonly grade: 0 | 1 | 2,
  ) {
    super(g);
  }
  get tough() {
    return Math.round(this.op.tier * 1.3 + this.grade * 2.6);
  }
  protected level(_d: Garrison) {
    return this.tough;
  }
  private get squad(): HeroId[] {
    const d = this.g.save.data;
    return d.team
      .filter((h) => h !== d.hero)
      .concat((['mulan', 'henry', 'frost'] as HeroId[]).filter((h) => h !== d.hero && !d.team.includes(h)))
      .slice(0, 2);
  }
  protected cast() {
    const d = this.g.save.data;
    return {
      outfits: [d.hero, ...this.squad].map((h) => d.outfits[h]),
      people: [...new Set(this.op.steps.flatMap((s) => (s.do === 'leader' ? [s.unit] : s.do === 'free' && s.unit ? [s.unit] : [])))],
    };
  }
  override enter() {
    super.enter();
    const { g, op } = this,
      { x, z } = { x: op.lz.at[0], z: op.lz.at[1] };
    g.hour(op.hour);
    g.world.sky.storm = op.cloud * 0.8;
    g.fx.sky(g.world.sky);
    g.save.data.stats.ops++;
    this.me = spawnPlayer(g, x, z, undefined, { train: true });
    this.me.data.keep = true;
    Object.assign(this.me.inv, { mini: 2, med: 1, bomb: 2, big: 0, wood: 60, stone: 30, metal: 30, coins: 0 });
    this.me.shield = 50;
    this.me.invulnerable = true;
    const spots = [
      op.lz.at,
      ...op.steps.flatMap((q) =>
        'at' in q && q.at ? [q.at] : q.do === 'clear' ? [[this.garrison(q.id).x, this.garrison(q.id).z] as [number, number]] : [],
      ),
    ];
    g.loot.addCases((c) => (spots.some(([px, pz]) => Math.hypot(c.x - px, c.z - pz) < 90) ? op.tier : false));
    op.papers.forEach(([px, pz, up = 1.5], i) =>
      g.loot.drop({ kind: 'thing', id: `papers${i}`, name: 'Documents', model: 'folder' }, rest(g, [px, pz], up), 0, i * 2.1 + 0.4),
    );
    this.dir = op.lz.from * RAD;
    const c = (this.chopper = new Chopper(g, { x, z, yaw: op.lz.face * RAD }, this.dir, 330));
    [this.me, ...this.squad.map((h) => this.join(h, x, z, 0))].forEach((a, i) => c.board(a, i));
    this.stand.copy(this.clearing(15, this.dir));
    this.film(true);
    this.frame(true);
    g.input.enabled = true;
    g.audio.music('ride', 0.5);
    this.calm = 'ride';
    banner(op.name, `${op.place}, ${clock(op.hour)}`, 5200);
    const { device } = g.input;
    ui.hint.value = { text: 'Skip', keys: device === 'touch' ? undefined : [keyLabel(device, 'jump')] };
    const w = VOICE.control;
    g.sim.shots.later(1.2, () => this.state === 'ride' && radio(w.name, w.look, op.brief[op.brief.length - 1]));
  }
  override exit() {
    this.g.world.sky.storm = 0;
    super.exit();
  }
  /** The flight in: beside the helicopter, behind it, and then from the grass where it comes down. */
  private frame(cut = false) {
    const c = this.chopper!,
      s = Math.sin(c.yaw),
      k = Math.cos(c.yaw),
      far = Math.hypot(c.at.x - c.lz.x, c.at.z - c.lz.z);
    if (far > 185) {
      v.set(c.at.x + k * 15 + s * 8, c.at.y + 1.5, c.at.z - s * 15 + k * 8);
      look.set(c.at.x + s * 1.5, c.at.y + 1.6, c.at.z + k * 1.5);
      this.shoot(v, look, 42, cut);
    } else if (far > 58) {
      v.set(c.at.x - s * 19 - k * 5, c.at.y + 6.5, c.at.z - k * 19 + s * 5);
      look.set(c.at.x + s * 40, c.at.y - 4, c.at.z + k * 40);
      this.shoot(v, look, 50);
    } else {
      look.copy(c.at).setY(c.at.y + 1.8);
      this.shoot(this.stand, look, 46);
    }
  }
  /** A place on the ground from which nothing hides the helicopter, coming from `dir` and standing there. */
  private clearing(r: number, dir: number) {
    const { g } = this,
      [lx, lz] = this.runner ? [this.chopper!.lz.x, this.chopper!.lz.z] : this.op.lz.at,
      field = g.world.island.field,
      tall = g.world.scenery.items.filter((i) => (i.kind === 'tree' || i.size > 3) && Math.hypot(i.x - lx, i.z - lz) < 60),
      best = new THREE.Vector3();
    let top = -Infinity;
    for (let n = 0; n < 24; n++) {
      const q = (n / 24) * Math.PI * 2,
        x = lx + Math.sin(q) * r,
        z = lz + Math.cos(q) * r,
        y = Math.max(0, field.at(x, z)) + 1.3;
      // seen from the side, and not against the way it comes
      let s = 9 - Math.abs(Math.sin(q - dir) * 3 + 0.4 - 2.4) * 1.5 - (Math.cos(q - dir) > 0.6 ? 3 : 0);
      for (const [ex, ey, ez] of [
        [lx, field.at(lx, lz) + 2, lz],
        [lx + Math.sin(dir) * 30, y + 14, lz + Math.cos(dir) * 30],
        [lx + Math.sin(dir) * 50, y + 21, lz + Math.cos(dir) * 50],
      ])
        for (const i of tall) {
          const dx = ex - x,
            dz = ez - z,
            t = Math.max(0, Math.min(1, ((i.x - x) * dx + (i.z - z) * dz) / (dx * dx + dz * dz))),
            wide = i.kind === 'tree' ? 2.6 : i.size * 0.5,
            gap = Math.hypot(i.x - x - dx * t, i.z - z - dz * t) - wide;
          if (gap < 1.5 && y + (ey - y) * t < i.y + Math.max(i.size, 7)) s -= (1.5 - gap) * (t < 0.15 ? 5 : 2);
        }
      if (y - 1.3 < 0.3 || !g.nav.walkable(x, z)) s -= 6;
      if (s > top) {
        top = s;
        best.set(x, y, z);
      }
    }
    return best;
  }
  /** Boots on the ground. */
  private deploy() {
    if (this.state !== 'ride') return;
    const { g, op, me } = this,
      c = this.chopper!,
      yaw = op.lz.face * RAD;
    this.state = 'on';
    ui.hint.value = null;
    clearBanners();
    c.put(yaw);
    const side = (i: number, f: number) => {
      const p = c.door(new THREE.Vector3(), i % 2 ? -1 : 1);
      p.x += Math.sin(yaw) * f;
      p.z += Math.cos(yaw) * f;
      return p;
    };
    // out of the left door, the others out of the right one
    const p = side(0, 2.6);
    p.x += Math.cos(yaw) * 1.6;
    p.z -= Math.sin(yaw) * 1.6;
    me.pos.set(p.x, g.world.physics.floor(p.x, p.y + 1.5, p.z, 0.5, 4), p.z);
    me.seat = null;
    me.vel.set(0, 0, 0);
    g.rig.yaw = me.yaw = yaw;
    g.rig.pitch = -0.04;
    this.squad.forEach((_h, i) => {
      const q = side(i, i ? 3.4 : 5.2);
      q.x += Math.cos(yaw) * (i ? -2 : 2.6);
      q.z -= Math.sin(yaw) * (i ? -2 : 2.6);
      const m = this.mates[i],
        at = g.nav.nearest(q.x, q.z, 8) ?? q;
      m.seat = null;
      m.pos.set(at.x, g.world.physics.floor(at.x, q.y + 1.5, at.z, 0.5, 4), at.z);
      m.yaw = yaw;
    });
    this.film(false);
    this.calm = 'field';
    g.sim.shots.later(1.4, () => c.leave());
    this.runner = new Runner(this, op.name, op.steps, { onDone: () => this.home() });
    g.play();
  }
  protected override took(id: string, name: string) {
    if (!id.startsWith('papers')) {
      super.took(id, name);
      return;
    }
    this.papers++;
    toast(`Documents ${this.papers} of ${this.op.papers.length}`, 'task', 'Somebody at the camp will want to read these');
    this.pay(60, 40);
  }
  protected override ways() {
    return this.state === 'on' ? super.ways() : [];
  }
  /** Everybody is in: off it goes. */
  private home() {
    const { g, me } = this;
    this.state = 'off';
    this.t = 0;
    this.stand.copy(this.clearing(19, this.chopper!.yaw));
    me.invulnerable = true;
    const c = this.chopper!;
    [me, ...this.mates].forEach((m, i) => {
      m.invulnerable = true;
      if (!m.alive) g.sim.revive(m, 1);
      c.board(m, i);
    });
    this.down.clear();
    ui.dead.value = null;
    c.leave();
    this.film(true);
    g.audio.music('victory', 1);
    const p = payFor(this.op, this.grade),
      fast = this.stats.time < this.op.par * 60;
    this.lastPay = { cash: p.cash + (fast ? Math.round(p.cash * 0.25) : 0), xp: p.xp + (this.stats.downs ? 0 : Math.round(p.xp * 0.2)) };
    this.pay(this.lastPay.xp, this.lastPay.cash);
    const d = g.save.data,
      was = d.ops[this.op.id];
    d.stats.opsWon++;
    if (!was || was.grade < this.grade || (was.grade === this.grade && this.stats.time < was.t))
      d.ops[this.op.id] = { grade: this.grade, t: Math.round(this.stats.time) };
  }
  protected defeat(by: string, how: string) {
    if (this.state !== 'on') return;
    this.state = 'over';
    this.t = 0;
    this.runner?.stop();
    ui.dead.value = { by, how, t: 0, again: false };
    this.g.audio.play('failed', null, 0.6);
    this.g.audio.music('defeat', 1.5);
    this.g.sim.shots.later(3, () => this.results(false, by));
  }
  private results(win: boolean, by = '') {
    const { g, op, stats: s } = this;
    g.save.data.stats.time += s.time;
    ui.dead.value = null;
    const r: Results = {
      mode: 'operation',
      win,
      title: win ? 'Operation complete' : 'Operation failed',
      text: win
        ? `${op.name}, ${op.place}`
        : by
          ? `${op.name}. The team went down to a ${by.toLowerCase()}.`
          : `${op.name}. Nobody made it back.`,
      place: 0,
      of: 0,
      rows: [
        ['Time', `${clockText(s.time)}`],
        ['Target time', clockText(op.par * 60)],
        ['Takedowns', `${s.kills}`],
        ['Hits on the head', `${s.heads}`],
        ['Accuracy', s.shots ? `${Math.min(100, Math.round((s.hits / s.shots) * 100))}%` : '–'],
        ['Times down', `${s.downs}`],
        ['Documents', `${this.papers} of ${op.papers.length}`],
      ],
      cash: s.cash,
      xp: s.xp,
      unlocked: unlocks(g),
    };
    ui.results.value = r;
    g.openOverlay('results', false);
    g.save.write();
  }
  override update(dt: number) {
    super.update(dt);
    this.t += dt;
    if (this.state === 'ride') {
      this.frame();
      this.stats.time = 0;
      if (this.chopper!.landed || (this.t > 0.8 && this.skipped())) this.deploy();
    } else if (this.state === 'off') {
      const c = this.chopper!,
        q = this.t * 0.06,
        dx = this.stand.x - c.lz.x,
        dz = this.stand.z - c.lz.z;
      v.set(c.lz.x + dx * Math.cos(q) + dz * Math.sin(q), this.stand.y + this.t * 0.3, c.lz.z - dx * Math.sin(q) + dz * Math.cos(q));
      look.lerpVectors(look, w.copy(c.at).setY(c.at.y + 1.5), Math.min(1, dt * 4));
      if (this.t <= dt * 1.5) look.copy(c.at);
      this.shoot(v, look, 40, this.t <= dt * 1.5);
      if (this.t > 7.5 || (this.t > 1.2 && this.skipped())) {
        this.state = 'over';
        this.results(true);
      }
    }
  }
}
const w = new THREE.Vector3();
export const clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
