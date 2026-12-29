import * as THREE from 'three';
import type { Actor, ItemId, MatId } from '../actors/actor';
import { Rival, type Match } from '../ai/bot';
import { ITEMS } from '../combat/items';
import type { DamageKind } from '../combat/sim';
import type { Game, Marker, Mode, Needs } from '../core/game';
import { keyLabel } from '../core/input';
import type { Interactable } from '../core/player';
import { HERO } from '../data/heroes';
import { surnames } from '../data/names';
import { DEFAULT_OUTFIT, outfitsOf } from '../data/outfits';
import { HEROES, type HeroId } from '../data/types';
import { fireteam } from '../data/units';
import { POIS } from '../data/world';
import { clockText, one } from '../data/text';
import { banner, clearBanners, feed, toast, ui, type Results } from '../ui/state';
import { bladeless, dim, Whirl } from '../world/whirl';
import { Border } from './border';
import { caseTable, supplyTable, type Chest, type Drop } from './loot';
import { Ring } from './ring';
import { byWhat, COMMON, earn, outfitGear, ownerOf, raiseHandler, spawnPlayer, unlocks } from './shared';

const R = Math.random,
  SQUADS = 8,
  SIZE = 3,
  HIGH = 265,
  FAR = 860,
  /** seconds the plane needs */ RIDE = 24,
  /** seconds somebody can be saved */ BLEED = 26,
  v = new THREE.Vector3(),
  mix = <T>(l: readonly T[]) =>
    [...l]
      .map((x) => [R(), x] as const)
      .sort((a, b) => a[0] - b[0])
      .map((x) => x[1]);
interface Jumper {
  hero: HeroId;
  outfit: string;
  name: string;
  team: number;
  skill: number;
  to: { x: number; z: number };
  at: number;
}

/** Eight squads of three jump over the valley. The last one standing goes home. */
export class LastSquad implements Mode, Match {
  readonly id = 'squad' as const;
  crosshair = true;
  ring!: Ring;
  chests: Match['chests'] = [];
  private plane: THREE.Mesh | null = null;
  private props: Whirl[] = [];
  private from = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private rideT = 0;
  private riding = true;
  private jumpers: Jumper[] = [];
  private teams = new Map<number, Actor[]>();
  private me!: Actor;
  private mates: HeroId[] = [];
  private off: (() => void)[] = [];
  /** who lies on the ground and may still be saved, and for how long */ private down = new Map<Actor, number>();
  private place = 0;
  private time = 0;
  private over = false;
  private endT = 0;
  private hud = 0;
  private border: Border | null = null;
  private spect: Actor | null = null;
  private lastSpect: Actor | null = null;
  private dmg = 0;
  private cash = 0;
  private xp = 0;
  private by = '';
  private how = '';
  private orbit = 0;
  private behind = 0;
  private swing = 2.5;
  private late = false;
  private results = false;
  /** you are out for good */ private out = false;
  /** who the last pictures are about */ private hero!: Actor;
  private readonly cast: { hero: HeroId; outfit: string }[] = [];
  /** 1 in a newcomer's first round, 0 from the sixth round or the first win on: the others go easy on them. */
  private rookie: number;
  constructor(readonly g: Game) {
    const s = g.save.data.stats,
      mine = g.save.data.hero;
    this.rookie = s.wins ? 0 : Math.max(0, 1 - s.rounds / 5);
    this.mates = g.save.data.team.filter((h) => h !== mine).slice(0, SIZE - 1);
    // a dozen different faces are enough for a round and load quickly
    this.cast = HEROES.map((hero) => ({ hero, outfit: DEFAULT_OUTFIT[hero] }));
    for (const hero of mix(HEROES).slice(0, 3)) {
      const o = outfitsOf(hero);
      this.cast.push({ hero, outfit: o[1 + Math.floor(R() * (o.length - 1))].id });
    }
  }
  needs(): Needs {
    const d = this.g.save.data,
      worn = [d.hero, ...this.mates].map((h) => d.outfits[h]).concat(this.cast.map((c) => c.outfit));
    return { people: [...worn, ...fireteam(worn)], gear: [...outfitGear(worn), ...COMMON] };
  }
  get zone() {
    return this.ring.zone;
  }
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
  private squadsLeft() {
    const t = new Set(this.jumpers.map((j) => j.team));
    for (const a of this.g.sim.actors) if (a.alive && (a.kind === 'bot' || a.kind === 'player')) t.add(a.team);
    if (this.down.size) t.add(1);
    return t.size;
  }
  private fighters() {
    return this.jumpers.length + this.g.sim.actors.reduce((n, a) => n + (a.alive && (a.kind === 'bot' || a.kind === 'player') ? 1 : 0), 0);
  }
  floor(x: number, z: number) {
    return this.g.nav.nearest(x, z, 18);
  }

  enter() {
    const g = this.g,
      { sim, world, loot, rig } = g;
    ui.mode.value = 'squad';
    ui.screen.value = 'game';
    g.hour(8 + R() * 10.6, R() < 0.4 ? 0 : R() * 0.62);
    sim.botDuel = 0.5 / this.soft; // rivals still finish each other off at the usual pace
    g.save.data.stats.rounds++;
    // the route: straight over the valley, a little off centre
    const q = R() * 6.283,
      off = (R() - 0.5) * 170;
    this.dir.set(Math.sin(q), 0, Math.cos(q));
    this.from.set((-this.dir.x * FAR) / 2 + this.dir.z * off, HIGH, (-this.dir.z * FAR) / 2 - this.dir.x * off);
    this.plane = new THREE.Mesh(bladeless('airlifter', world.scenery.geometry('airlifter').meshes[0]), world.solidMat);
    this.props = [-10.4, -5.2, 5.2, 10.4].map((x) => new Whirl('prop', [x, 5.45 + Math.abs(x) * 0.027, 6.46]));
    this.plane.add(...this.props);
    this.plane.rotation.y = q;
    sim.root.add(this.plane);
    const a = (this.me = spawnPlayer(g, this.from.x, this.from.z, this.from.y));
    a.hidden = a.frozenInput = a.invulnerable = true;
    a.data.keep = true;
    g.player.canBuild = false;
    rig.yaw = q;
    rig.pitch = -0.2;
    rig.snap(a);
    this.teams.set(1, [a]);
    loot.addCases(() => 2 + Math.floor(R() * 3));
    for (const c of loot.chests) this.reachable(c);
    this.ring = new Ring(g, RIDE);
    this.ring.onPhase = (n) => {
      if (n === 1 || n === 2) this.supply();
    };
    const names = surnames(SQUADS * SIZE),
      spots = mix(this.chests);
    for (const h of this.mates)
      this.jumpers.push({
        hero: h,
        outfit: g.save.data.outfits[h],
        name: HERO[h].sign,
        team: 1,
        skill: 0.46 * (1 - 0.6 * this.rookie),
        to: { x: 0, z: 0 },
        at: 1e9,
      });
    for (let t = 1; t < SQUADS; t++) {
      const to = this.target(spots[t]?.c.pos),
        at = this.when(to),
        level = Math.min(0.92, 0.1 + R() ** 1.4 * 0.8) * (1 - 0.6 * this.rookie);
      mix(this.cast)
        .filter((c, i, l) => l.findIndex((x) => x.hero === c.hero) === i)
        .slice(0, SIZE)
        .forEach((c, i) =>
          this.jumpers.push({
            ...c,
            name: names[t * SIZE + i],
            team: t + 1,
            skill: Math.max(0.05, Math.min(0.95, level + (R() - 0.5) * 0.2)),
            to: this.floor(to.x + (R() - 0.5) * 16, to.z + (R() - 0.5) * 16) ?? to,
            at: at + i * 0.35 + R() * 0.2,
          }),
        );
    }
    this.jumpers.sort((x, y) => x.at - y.at);
    this.off = [
      sim.on.on('kill', (t, src, kind, head) => this.killed(t, src, kind, head)),
      sim.on.on('raise', raiseHandler(g)),
      sim.on.on('damage', (e) => {
        if (e.src === a && e.target !== a) this.dmg += e.dealt;
      }),
    ];
    loot.onPick = (x, d) => {
      if (x === a && d.kind === 'cash') a.inv.coins = 0;
    };
    ui.alive.value = this.fighters();
    ui.squads.value = SQUADS;
    g.play();
    g.audio.music('ride');
    this.team();
  }
  exit() {
    for (const f of this.off) f();
    this.off = [];
    this.plane?.removeFromParent();
    this.g.loot.onPick = null;
    this.ring.stop();
    this.g.world.sky.storm = 0;
    this.g.player.canBuild = true;
    this.g.save.touch();
  }
  /** Rivals open what they can stand next to. */
  private reachable(c: Chest, r = 0) {
    const g = this.g,
      ph = g.world.physics,
      top = v
        .copy(c.pos)
        .setY(c.pos.y + 1.1)
        .clone();
    for (const p of g.nav.around(c.pos.x, c.pos.z)) {
      if (Math.hypot(p.x - c.pos.x, p.z - c.pos.z) > 2.6 + r) break;
      const y = ph.floor(p.x, c.pos.y + 0.6, p.z, 0.6, 2.5);
      if (Math.abs(y - c.pos.y) > 0.9 || !ph.clear(new THREE.Vector3(p.x, y + 1.1, p.z), top, null, true)) continue;
      this.chests.push({ c, by: 0, at: p });
      return;
    }
  }
  /** A place worth landing at. */
  private target(c?: { x: number; z: number }) {
    if (c && R() < 0.75) {
      const p = this.floor(c.x + (R() - 0.5) * 9, c.z + (R() - 0.5) * 9);
      if (p) return p;
    }
    for (let i = 0; i < 20; i++) {
      const wild = R() < 0.25,
        q = POIS[Math.floor(R() * POIS.length)],
        p = this.floor(wild ? (R() - 0.5) * 600 : q.x + (R() - 0.5) * q.r * 1.3, wild ? (R() - 0.5) * 600 : q.z + (R() - 0.5) * q.r * 1.3);
      if (p && Math.hypot(p.x, p.z) < 420) return p;
    }
    return { x: (R() - 0.5) * 80, z: (R() - 0.5) * 80 };
  }
  /** Second of the flight at which to jump for a target. */
  private when(t: { x: number; z: number }) {
    const s = (t.x - this.from.x) * this.dir.x + (t.z - this.from.z) * this.dir.z;
    return Math.max(3, Math.min(RIDE - 0.6, ((s - 45) / FAR) * RIDE + (R() - 0.5) * 1.6));
  }
  private planeAt(t: number, out = v) {
    return out
      .copy(this.from)
      .addScaledVector(this.dir, (FAR * t) / RIDE)
      .setY(HIGH + Math.sin(t * 0.7) * 0.8);
  }
  private leave(j: Jumper) {
    const { sim, mind } = this.g,
      p = this.planeAt(this.rideT),
      mine = j.team === 1,
      a = sim.spawn(
        { kind: 'bot', name: j.name, hero: j.hero, outfit: j.outfit, team: j.team },
        p.x - this.dir.x * 14 + (R() - 0.5) * 5,
        p.z - this.dir.z * 14 + (R() - 0.5) * 5,
        p.y - 5 - R() * 3,
      );
    a.moveMode = 'dive';
    a.vel.set(this.dir.x * 14, -6, this.dir.z * 14);
    a.body.grounded = false;
    a.yaw = Math.atan2(j.to.x - p.x, j.to.z - p.z);
    a.inv.wood = 40 + Math.floor(R() * 60);
    a.inv.mini = 2;
    // your people are as good as an average rival, a little less even: it is you who wins the round
    a.dmgMul = (mine ? 0.56 : 0.56 + j.skill * 0.24) * this.soft;
    const b = new Rival(mind, a, j.skill, this, j.to);
    if (!mine) b.settle += 14 * this.rookie;
    let l = this.teams.get(j.team);
    if (!l) this.teams.set(j.team, (l = []));
    l.push(a);
    b.mates = l;
    a.brain = b;
    if (mine) this.team();
  }
  private jump() {
    if (!this.riding) return;
    const g = this.g,
      a = this.me,
      p = this.planeAt(this.rideT);
    this.riding = false;
    a.pos.set(p.x - this.dir.x * 14, p.y - 5, p.z - this.dir.z * 14);
    a.vel.set(this.dir.x * 14, -6, this.dir.z * 14);
    a.hidden = a.frozenInput = a.intent.jump = false;
    a.moveMode = 'dive';
    a.body.grounded = false;
    a.fallFrom = a.age = 0;
    g.rig.pitch = -0.7;
    g.rig.snap(a);
    ui.dropping.value = null;
    // your people jump right behind you
    this.jumpers.filter((j) => j.team === 1).forEach((j, i) => (j.at = this.rideT + 0.35 + i * 0.4));
    this.jumpers.sort((x, y) => x.at - y.at);
    g.audio.play('canopy', null, 0.5, 1.4);
    const { device } = g.input;
    ui.hint.value =
      device === 'touch'
        ? { text: 'Steer with the stick. Tap jump to open the parachute.' }
        : { text: 'Dive faster, or open the parachute', keys: [keyLabel(device, 'sprint'), keyLabel(device, 'jump')] };
  }
  private supply() {
    const g = this.g,
      z = this.zone;
    for (let i = 0; i < 30; i++) {
      const q = R() * 6.283,
        r = Math.sqrt(R()) * z.nr * 0.7,
        p = this.floor(z.nx + Math.sin(q) * r, z.nz + Math.cos(q) * r);
      if (!p) continue;
      const c = g.loot.supply(p.x, p.z, 110, 4);
      this.reachable(c, 2);
      toast('Supply drop on its way down', 'task', 'Everyone can see the smoke');
      g.audio.play('jet', c.pos, 0.5, 0.7);
      return;
    }
  }

  // ---------------------------------------------------------------- takedowns, saves and the end
  /** Is there anybody left who could help? */
  private standing() {
    return (this.teams.get(1) ?? []).filter((a) => a.alive && !a.removed);
  }
  private killed(t: Actor, src: Actor | null, kind: DamageKind, head: boolean) {
    const g = this.g,
      me = this.me;
    if (t.kind !== 'bot' && t.kind !== 'player') return;
    const owner = ownerOf(g, src),
      mine = owner === me && t !== me,
      by = !owner || owner === t ? '' : owner.name;
    feed(by, t.name, byWhat(t, owner, kind), head, t === me ? 2 : mine || owner?.team === 1 ? 1 : 0);
    if (mine) {
      const s = g.save.data.stats;
      s.kills++;
      if (head) s.heads++;
      s.far = Math.max(s.far, Math.round(me.dist(t.pos)));
      this.reward(40, 30);
    }
    if (this.spect === t) this.spect = owner && owner !== t && owner.alive ? owner : null;
    if (t.team === 1) this.fell(t, owner && owner !== t ? owner : null, kind);
    else {
      this.leaveKit(t);
      if (![...(this.teams.get(t.team) ?? [])].some((a) => a.alive && !a.removed) && !this.jumpers.some((j) => j.team === t.team))
        this.wiped(t.team, owner);
    }
    ui.alive.value = this.fighters();
  }
  private leaveKit(t: Actor) {
    const drops: Drop[] = [];
    if (t.slots[1]) drops.push({ kind: 'gun', id: t.slots[1].w.id, grade: t.slots[1].grade, mag: t.slots[1].mag });
    for (const id of ['mini', 'big', 'med', 'bomb'] as ItemId[])
      if (t.inv[id] > 0) drops.push({ kind: 'item', id, n: Math.min(ITEMS[id].max, t.inv[id]) });
    for (const id of ['wood', 'stone', 'metal'] as MatId[])
      if (t.inv[id] >= 10) drops.push({ kind: 'mat', id, n: Math.min(60, t.inv[id]) });
    this.g.loot.burst(t.pos.clone(), drops);
  }
  /** One of yours, or you. */
  private fell(t: Actor, by: Actor | null, kind: DamageKind) {
    const g = this.g,
      up = this.standing();
    if (t === this.me) {
      this.by = by?.name ?? '';
      this.how = by ? by.gun.w.name : kind === 'zone' ? 'The barrage' : kind === 'fall' ? 'A long fall' : 'Your own charge';
      this.spect = up[0] ?? (by?.alive ? by : null);
      g.slow(0.3, 0.8);
    }
    if (!up.length) {
      this.finish();
      return;
    }
    t.data.keep = true;
    this.down.set(t, BLEED);
    if (t === this.me) ui.dead.value = { by: this.by, how: this.how, t: BLEED, again: true };
    else toast(`${t.name} is down`, 'foe', 'Get there and patch them up');
    this.call(t);
  }
  /** The nearest of them goes. */
  private call(t: Actor) {
    const l = this.standing()
      .filter((a) => a !== this.me && !(a.brain as Rival | null)?.help)
      .sort((p, q) => p.dist(t.pos) - q.dist(t.pos));
    if (l[0]) (l[0].brain as Rival).help = t;
  }
  helped(who: Actor, _by: Actor) {
    if (!this.down.delete(who)) return;
    const { sim } = this.g;
    sim.revive(who, 0.45);
    who.data.keep = who === this.me;
    who.body.grounded = true;
    sim.sfx('healed', who.pos, 0.7);
    for (const a of this.standing()) {
      const b = a.brain as Rival | null;
      if (b?.help === who) b.help = null;
    }
    const b = who.brain as Rival | null;
    if (b) b.state = 'follow';
    if (who === this.me) {
      ui.dead.value = null;
      this.spect = this.lastSpect = null;
      this.g.rig.snap(who);
      toast('Back on your feet', 'own');
    } else toast(`${who.name} is back on their feet`, 'own');
  }
  /** Too late for this one. */
  private lost(t: Actor) {
    this.down.delete(t);
    this.leaveKit(t);
    if (t !== this.me) {
      t.data.keep = false;
      t.deadT = 0;
      toast(`${t.name} did not make it`, 'foe');
    } else {
      ui.dead.value = { by: this.by, how: this.how, t: 0, again: false };
      this.out = true;
      this.spect = this.standing()[0] ?? this.spect;
      // the others go on without you, and you may watch or leave
      this.g.sim.shots.later(2.6, () => {
        if (this.over || !this.out) return;
        ui.dead.value = null;
        toast('Your squad fights on', 'own', 'Watch, or go back to base');
      });
    }
    for (const a of this.standing()) {
      const b = a.brain as Rival | null;
      if (b?.help === t) b.help = null;
    }
  }
  /** Back to base before the others are done. */
  giveUp() {
    if (this.over || !this.out) return;
    this.over = true;
    this.place = this.squadsLeft();
    this.pay();
    this.showResults();
  }
  private pay() {
    const p = this.place;
    this.reward(p <= 2 ? 300 : p <= 4 ? 180 : p <= 6 ? 100 : 50, p <= 2 ? 220 : p <= 4 ? 140 : 70);
  }
  private wiped(_team: number, by: Actor | null) {
    const n = this.squadsLeft();
    ui.squads.value = n;
    if (by?.team === 1) this.reward(60, 60);
    if (n <= 1 && this.standing().length && !this.over) this.victory();
    else if (n <= 3 && !this.late && !this.over && this.me.alive) {
      this.late = true;
      banner(`${n} squads left`, '', 2600);
      this.g.audio.music('battle', 3);
    }
  }
  /** Nobody of yours is standing. */
  private finish() {
    if (this.over) return;
    const g = this.g;
    this.over = true;
    this.place = this.squadsLeft() + (this.down.size ? 0 : 1);
    for (const t of [...this.down.keys()]) this.down.delete(t);
    ui.dead.value = { by: this.by, how: this.how, t: 0, again: false };
    this.endT = 3;
    g.audio.play('failed', null, 0.6);
    g.audio.music('defeat', 1.5);
    this.pay();
  }
  private victory() {
    const g = this.g;
    this.over = true;
    this.place = 1;
    this.endT = 7;
    for (const t of [...this.down.keys()]) this.helped(t, t);
    this.hero = this.me.alive ? this.me : this.standing()[0];
    for (const a of this.standing()) a.invulnerable = true;
    ui.dead.value = ui.spectate.value = null;
    g.slow(0.25, 1.3);
    g.save.data.stats.wins++;
    clearBanners();
    banner('Last squad standing', 'Transport is on its way', 6000);
    g.audio.music('victory', 0.6);
    this.reward(650, 420);
    this.orbit = 0;
    this.behind = g.rig.yaw + Math.PI;
    this.swing = this.stage(this.behind);
    g.player.setMode('weapon');
    g.player.frozen = true;
    this.me.intent.fire = false;
    const p = this.hero.pos.clone();
    // green smoke for the pilot
    for (let i = 0; i < 70; i++)
      g.sim.shots.later(0.6 + i * 0.09, () => {
        const a = this.behind + this.swing;
        g.fx.signal(v.set(p.x - Math.sin(a) * 7 + Math.cos(a) * 3, p.y + 0.15, p.z - Math.cos(a) * 7 - Math.sin(a) * 3), '#4f8f58');
      });
    g.sim.shots.later(1.8, () => (this.hero.emote = 'thumbsup'));
  }
  /** How far round the camera should travel: to a side with room for it, and something to look at behind the winners. */
  private stage(from: number) {
    const ph = this.g.world.physics,
      h = this.hero.pos.clone().setY(this.hero.pos.y + 1.4),
      d = new THREE.Vector3(),
      free = (a: number, up: number, max: number) => ph.raycast(h, d.set(Math.sin(a), up, Math.cos(a)).normalize(), max)?.dist ?? max;
    let best = 2.5,
      top = -1;
    for (let k = 0; k <= 12; k++)
      for (const side of [1, -1]) {
        const w = side * (2.5 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.18),
          a = from + w,
          // the camera keeps drifting a little way after it arrives
          room = Math.min(free(a, 0.06, 5), free(a + side * 0.2, 0.06, 5), free(a + side * 0.4, 0.06, 5)),
          view = Math.min(free(a + Math.PI, 0.2, 24), free(a + Math.PI + 0.35, 0.2, 24), free(a + Math.PI - 0.35, 0.2, 24)),
          q = Math.min(room, 4.7) * 3 + view * 0.35 - k * 0.12;
        if (q > top) {
          top = q;
          best = w;
        }
      }
    return best;
  }
  private reward(cash: number, xp: number) {
    this.cash += cash;
    this.xp += xp;
    earn(this.g, xp, cash);
  }
  private showResults() {
    if (this.results) return;
    this.results = true;
    const s = this.g.save.data.stats,
      win = this.place === 1;
    s.time += this.time;
    s.best = s.best ? Math.min(s.best, this.place) : this.place;
    ui.dead.value = null;
    const r: Results = {
      mode: 'squad',
      win,
      title: win ? 'Last squad standing' : `Squad ${['', '1st', '2nd', '3rd'][this.place] ?? `${this.place}th`} of ${SQUADS}`,
      text: win
        ? `Three went in, ${['three come', 'one comes', 'two come'][this.standing().length % 3]} home.`
        : this.by
          ? `${this.by} got you with ${one(this.how)}.`
          : `${this.how}.`,
      place: this.place,
      of: SQUADS,
      rows: [
        ['Takedowns', `${this.me.kills}`],
        ['Damage', `${Math.round(this.dmg)}`],
        ['Time', clockText(this.time)],
      ],
      cash: this.cash,
      xp: this.xp,
      unlocked: unlocks(this.g),
    };
    ui.results.value = r;
    this.g.openOverlay('results', false);
    this.g.save.write();
  }
  /** Others are still fighting it out. */
  get undecided() {
    return this.squadsLeft() > 1;
  }
  /** Keep watching after it is over. */
  spectate() {
    ui.overlay.value = null;
    if (!this.spect?.alive) this.watchNext();
    this.g.input.enabled = true;
    this.g.input.capture();
  }
  get watched() {
    return !this.me.alive && this.spect?.alive ? this.spect : null;
  }
  watchNext() {
    const l = this.g.sim.actors.filter((a) => a.alive && a.kind === 'bot'),
      own = l.filter((a) => a.team === 1),
      from = own.length ? own : l,
      i = this.spect ? from.indexOf(this.spect) : -1;
    this.spect = from[(i + 1) % Math.max(1, from.length)] ?? null;
  }
  backToResults() {
    if (this.results) this.g.openOverlay('results', false);
  }
  open(c: Chest, by: Actor) {
    this.g.loot.open(c, by, this.table(c));
  }
  table(c: Chest) {
    if (c.kind === 'supply') return supplyTable(4);
    const l = caseTable(c.tier, 0.06, false);
    l.push({ kind: 'item', id: 'mini', n: 2 });
    return l;
  }
  interactables(): Interactable[] {
    const p = this.me;
    if (!p.alive || this.riding) return [];
    return [...this.down.keys()]
      .filter((t) => t !== p)
      .map((t) => ({
        pos: t.pos,
        r: 2.2,
        label: `Patch up ${t.name}`,
        sub: `${Math.ceil(this.down.get(t)!)} s left`,
        hold: 3,
        rank: 2,
        clip: 'interact',
        use: () => this.helped(t, p),
      }));
  }
  markers(): Marker[] {
    const out: Marker[] = this.g.loot.chests
      .filter((c) => c.kind === 'supply' && !c.opened)
      .map((c) => ({ x: c.pos.x, z: c.pos.z, icon: 'drop', label: 'Supplies', near: true }));
    for (const a of this.teams.get(1) ?? [])
      if (a !== this.me && !a.removed) out.push({ x: a.pos.x, z: a.pos.z, icon: 'friend', label: a.name, near: true, dim: !a.alive });
    return out;
  }
  private team() {
    const l = (this.teams.get(1) ?? []).filter((a) => a !== this.me);
    ui.team.value = [
      ...l.map((a) => ({
        name: a.name,
        look: a.look,
        k: a.alive ? Math.max(0.02, Math.round((a.hp / a.maxHp) * 20) / 20) : 0,
        down: this.down.has(a),
      })),
      ...this.jumpers.filter((j) => j.team === 1).map((j) => ({ name: j.name, look: j.outfit, k: 1, down: false })),
    ];
  }

  update(dt: number) {
    const g = this.g,
      { input } = g,
      me = this.me;
    this.time += dt;
    if (this.rideT < RIDE + 4) {
      this.rideT += dt;
      const p = this.planeAt(this.rideT);
      this.plane?.position.copy(p);
      this.props.forEach((b, i) => (b.spin = this.rideT * 27 + i * 0.9));
      dim(g.world.sky.sun.intensity);
      g.audio.loop('plane', 'drone_heavy', this.riding ? null : p.clone(), this.riding ? 0.5 : 0.9, 0.7);
      while (this.jumpers.length && this.jumpers[0].at <= this.rideT) this.leave(this.jumpers.shift()!);
      if (this.riding) {
        me.pos.copy(p);
        me.vel.set(0, 0, 0);
        me.moveMode = 'ground';
        const can = this.rideT > 2.4,
          txt = can
            ? input.device === 'touch'
              ? 'Tap jump to leave the plane'
              : `Leave the plane|${keyLabel(input.device, 'jump')}`
            : 'The ramp is opening';
        if (ui.dropping.value !== txt) ui.dropping.value = txt;
        if ((can && (input.pressed('jump') || input.pressed('interact'))) || this.rideT > RIDE - 0.5) this.jump();
      }
    } else if (this.plane) {
      this.plane.removeFromParent();
      this.plane = null;
      g.audio.music('ring', 4);
    }
    // your people land where you do
    for (const a of this.teams.get(1) ?? []) {
      const b = a.brain as Rival | null;
      if (b?.state === 'drop') b.aimAt(me.pos.x + (a.id % 2 ? 7 : -7), me.pos.z + 5);
    }
    if (me.moveMode === 'glide' && ui.hint.value) ui.hint.value = null;
    if (!this.riding && me.invulnerable && !this.over && (me.body.grounded || me.moveMode === 'swim')) {
      me.invulnerable = false;
      ui.hint.value = null;
      g.player.canBuild = true;
      toast('Find equipment, stay together', 'plain', 'Weapon cases stand in and around buildings');
    }
    this.ring.update(dt);
    if (!this.riding && !this.over) (this.border ??= new Border(g)).update(dt, me);
    for (const [t, s] of this.down) {
      // somebody at work on them stops the clock
      const busy =
        this.standing().some((a) => (a.brain as Rival | null)?.help === t && (a.brain as Rival).helpT > 0) ||
        (g.player.prompt?.pos === t.pos && g.player.hold > 0);
      this.down.set(t, busy ? s : s - dt);
      if (s <= 0 && !busy) this.lost(t);
      else if (t === me && ui.dead.value && Math.ceil(s) !== Math.ceil(ui.dead.value.t)) ui.dead.value = { ...ui.dead.value, t: s };
    }
    for (const t of this.down.keys()) if (!this.standing().some((a) => (a.brain as Rival | null)?.help === t)) this.call(t);
    this.hud -= dt;
    if (this.hud <= 0) {
      this.hud = 0.25;
      this.team();
      ui.alive.value = this.fighters();
      const n = this.squadsLeft();
      ui.squads.value = n;
      if (n <= 1 && this.standing().length && !this.over && this.time > RIDE && !this.jumpers.length) this.victory();
    }
    if (this.endT > 0) {
      this.endT -= dt;
      if (this.endT <= 0) this.showResults();
    }
    if (!me.alive && ui.overlay.value !== 'results') {
      if (!this.spect?.alive) this.watchNext();
      ui.spectate.value = this.spect?.name ?? null;
      if (this.results) {
        if (input.pressed('fire') || input.pressed('jump')) this.watchNext();
        if (input.pressed('interact') || this.squadsLeft() <= 1) this.backToResults();
      } else if (this.out && !this.over && !ui.dead.value) {
        if (input.pressed('fire') || input.pressed('jump')) this.watchNext();
        if (input.pressed('interact')) this.giveUp();
      }
    } else ui.spectate.value = null;
    this.ways();
  }
  private ways() {
    const g = this.g,
      me = this.me,
      z = this.zone,
      l = (g.overlay.waypoints = [] as typeof g.overlay.waypoints);
    for (const c of g.loot.chests)
      if (c.kind === 'supply' && !c.opened) l.push({ x: c.pos.x, y: c.pos.y + c.fall + 3, z: c.pos.z, tone: 'neutral', label: 'Supplies' });
    for (const t of this.down.keys())
      if (t !== me) l.push({ x: t.pos.x, y: t.pos.y + 1, z: t.pos.z, tone: 'foe', label: `${t.name} is down` });
    const d = Math.hypot(me.pos.x - z.nx, me.pos.z - z.nz);
    if (me.alive && !this.riding && me.body.grounded && d > z.nr + 4 && (z.shrink || z.t < 25 || this.ring.outside(me.pos))) {
      const x = z.nx + ((me.pos.x - z.nx) / d) * Math.max(0, z.nr - 8),
        y = z.nz + ((me.pos.z - z.nz) / d) * Math.max(0, z.nr - 8);
      l.push({ x, y: g.world.valley.field.at(x, y) + 2, z: y, tone: 'task', label: 'Out of the barrage' });
    }
  }
  camera(dt: number) {
    const g = this.g,
      c = g.rig.cam,
      ph = g.world.physics,
      me = this.me;
    if (this.riding) {
      g.rig.turn(g.input.lookX, g.input.lookY);
      g.rig.pitch = Math.max(-1.1, Math.min(0.25, g.rig.pitch));
      const f = g.rig.forward(new THREE.Vector3()),
        p = this.planeAt(this.rideT, new THREE.Vector3());
      c.position
        .copy(p)
        .addScaledVector(f, -46)
        .add(v.set(0, 7, 0));
      c.up.set(0, 1, 0);
      c.lookAt(p.x, p.y + 3, p.z);
      this.fov(58, dt);
      c.updateMatrixWorld();
      g.focus.copy(p);
      return true;
    }
    ui.film.value = this.over && this.place === 1 && !!this.hero;
    if (ui.film.value) {
      // swing round to their faces, then drift
      this.orbit += dt;
      const s = Math.min(1, this.orbit / 1.9),
        a = this.behind + this.swing * s * s * (3 - 2 * s) + (1 - Math.exp(-this.orbit * 0.3)) * 0.42 * Math.sign(this.swing);
      let turn = this.behind + this.swing - g.rig.yaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      g.rig.yaw += turn * Math.min(1, dt * 3);
      const w = this.hero;
      w.yaw = g.rig.yaw;
      const h = new THREE.Vector3(w.pos.x, w.pos.y + 1.35, w.pos.z),
        at = new THREE.Vector3(w.pos.x + Math.sin(a) * 4.4, w.pos.y + 1.55, w.pos.z + Math.cos(a) * 4.4),
        d = at.clone().sub(h),
        l = d.length(),
        hit = ph.raycast(h, d.normalize(), l);
      if (hit) at.copy(h).addScaledVector(d, Math.max(1.2, hit.dist - 0.3));
      at.y = Math.max(at.y, g.world.valley.field.at(at.x, at.z) + 0.4);
      c.position.lerp(at, 1 - Math.exp(-dt * 7));
      c.up.set(0, 1, 0);
      c.lookAt(h);
      this.fov(42, dt);
      c.updateMatrixWorld();
      return true;
    }
    if (!me.alive && this.spect && me.deadT > 1.4) {
      const s = this.spect;
      if (g.input.enabled) g.rig.turn(g.input.lookX, g.input.lookY);
      else {
        const d = Math.atan2(Math.sin(s.yaw - g.rig.yaw), Math.cos(s.yaw - g.rig.yaw));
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
  private fov(f: number, dt: number) {
    const c = this.g.rig.cam;
    if (Math.abs(c.fov - f) < 0.05) return;
    c.fov += (f - c.fov) * Math.min(1, dt * 5);
    c.updateProjectionMatrix();
  }
}
