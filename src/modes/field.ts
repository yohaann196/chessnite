import * as THREE from 'three';
import type { Actor, ItemId } from '../actors/actor';
import { Mate } from '../ai/mate';
import type { DamageKind } from '../combat/sim';
import type { Game, Marker, Mode, Needs } from '../core/game';
import type { Interactable } from '../core/player';
import { GARRISON, GARRISONS, type Garrison } from '../data/garrisons';
import { HERO } from '../data/heroes';
import type { Grade, HeroId } from '../data/types';
import { UNIT } from '../data/units';
import { BARKS, direction, VOICE } from '../data/voices';
import { FOUND } from '../data/weapons';
import { feed, radio, toast, ui, type Task } from '../ui/state';
import type { Item } from '../world/scenery';
import { Border } from './border';
import type { Chopper } from './chopper';
import { Garrisons } from './garrison';
import { caseTable, supplyTable, type Chest, type Drop } from './loot';
import type { Live, Runner, Step } from './mission';
import { COMMON, earn, gearOf, outfitGear, ownerOf, raiseHandler, unitGear, upkeep } from './shared';

const R = Math.random,
  BLEED = 30,
  v = new THREE.Vector3(),
  FOES = ['rifleman', 'scout', 'bomber', 'marksman', 'heavy', 'officer'],
  LOOTABLE = new Set(FOUND.map(([id]) => id));
interface Fire {
  p: THREE.Vector3;
  size: number;
  t: number;
  acc: number;
}

/** The valley as it is: held by Meridian, with a mission going on, and your people around you. */
export abstract class Field implements Mode {
  abstract readonly id: 'operation' | 'campaign';
  crosshair = true;
  bossId = -1;
  me!: Actor;
  garrisons!: Garrisons;
  runner: Runner | null = null;
  chopper: Chopper | null = null;
  /** agents who go with you */ readonly mates: Actor[] = [];
  protected off: (() => void)[] = [];
  /** who lies on the ground, and how long they can still be saved */ protected down = new Map<Actor, number>();
  protected readonly stats = { kills: 0, heads: 0, dmg: 0, taken: 0, shots: 0, hits: 0, downs: 0, time: 0, cash: 0, xp: 0 };
  private wrecks: THREE.Mesh[] = [];
  private fires: Fire[] = [];
  private hot = 0;
  private track = '';
  /** what plays while nothing happens */ protected calm = 'field';
  private hudT = 0;
  private barkT = 4;
  private by = '';
  private how = '';
  /** the camera belongs to a film */ protected view: { pos: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  private border: Border | null = null;
  constructor(readonly g: Game) {}
  /** strength of whoever turns up now, 1–12 */ abstract get tough(): number;
  protected abstract level(d: Garrison): number;
  /** Nobody is left who could help. */ protected abstract defeat(by: string, how: string): void;
  protected foes(): string[] {
    return FOES;
  }
  protected abstract cast(): { people: string[]; outfits: string[] };
  needs(): Needs {
    const c = this.cast(),
      units = [...this.foes(), 'trooper'];
    return {
      people: [...c.outfits, ...c.people, ...units],
      gear: [
        ...outfitGear(c.outfits),
        ...unitGear(units),
        ...gearOf(c.people.filter((p) => UNIT[p]).map((p) => UNIT[p].weapon)),
        ...COMMON,
      ],
    };
  }
  garrison(id: string) {
    return GARRISON[id];
  }
  enter() {
    const g = this.g,
      { sim, loot } = g;
    ui.mode.value = this.id;
    ui.screen.value = 'game';
    this.garrisons = new Garrisons(g, GARRISONS, (d) => this.level(d));
    this.off = [
      sim.on.on('kill', (t, src, kind, head) => this.killed(t, src, kind, head)),
      sim.on.on('raise', raiseHandler(g)),
      sim.on.on('fire', (a) => {
        if (a === this.me) this.stats.shots++;
      }),
      sim.on.on('damage', (e) => {
        if (e.src === this.me && e.target !== this.me) {
          this.stats.dmg += e.dealt;
          if (e.kind === 'shot') this.stats.hits++;
        } else if (e.target === this.me) this.stats.taken += e.dealt;
      }),
    ];
    loot.onPick = (a, d) => {
      if (a !== this.me) return;
      if (d.kind === 'cash') {
        a.inv.coins = 0;
        this.pay(0, d.n);
      } else if (d.kind === 'thing') this.took(d.id, d.name);
    };
  }
  exit() {
    for (const f of this.off) f();
    this.off = [];
    this.runner?.stop();
    this.runner = null;
    this.garrisons.clear();
    this.chopper?.remove();
    this.chopper = null;
    this.g.loot.onPick = this.g.loot.onOpen = null;
    for (const m of this.wrecks) m.removeFromParent();
    this.wrecks = [];
    this.fires = [];
    this.film(false);
    this.g.save.touch();
  }
  /** Something a mission was after. */
  protected took(id: string, name: string) {
    toast(name, 'task');
    this.runner?.picked(id);
  }
  protected pay(xp: number, cash = 0) {
    this.stats.xp += xp;
    this.stats.cash += cash;
    earn(this.g, xp, cash);
  }
  setHour(h: number) {
    this.g.hour(h);
  }
  task(t: Task | null) {
    ui.task.value = t;
  }

  // ---------------------------------------------------------------- what missions need
  /** Overridden where there is somebody to talk to. */
  talkStep(_s: Extract<Step, { do: 'talk' }>): Live {
    return { update: () => true, ways: () => [] };
  }
  leaderMeets(unit: string, a: Actor) {
    radio(VOICE[unit].name, VOICE[unit].look, LEADER_WORDS[unit][0], true);
    this.g.audio.play('spotted', a.pos, 0.8);
  }
  leaderPhase(unit: string, n: number) {
    radio(VOICE[unit].name, VOICE[unit].look, LEADER_WORDS[unit][n], true);
  }
  leaderDown(unit: string, _a: Actor) {
    const s = this.g.save.data;
    if (!s.leaders.includes(unit)) s.leaders.push(unit);
    this.g.slow(0.25, 1.1);
    this.track = '';
    this.g.audio.play('won', null, 0.6);
  }
  /** Another agent goes with you from here on. */
  join(hero: HeroId | null, x: number, z: number, yaw: number, unit = 'trooper', name?: string) {
    const { sim, mind } = this.g,
      a = sim.spawn(hero ? { kind: 'ally', hero, outfit: this.dress(hero), team: 1 } : { kind: 'ally', unit, name, team: 1 }, x, z);
    a.yaw = yaw;
    a.data.keep = true;
    a.takenMul = 0.42;
    a.dmgMul = 0.55;
    a.brain = new Mate(
      mind,
      a,
      this.me,
      this.mates.length,
      (who, by) => this.helped(who, by),
      (by, t) => this.bark(by, 'seen', t),
    );
    this.mates.push(a);
    this.team();
    return a;
  }
  /** What somebody who comes along wears. */
  dress(hero: HeroId) {
    return this.g.save.data.outfits[hero];
  }
  /** A place blows up: what stood there is burnt out and goes on smoking. */
  blow(it: Item, at: THREE.Vector3) {
    const { sim, fx } = this.g,
      r = Math.max(6, it.size * 0.9 + 3),
      c = new THREE.Vector3(it.x, it.y + Math.min(1.2, it.size * 0.3), it.z);
    void at;
    this.char(it);
    sim.explode(this.me, c, r, 170);
    sim.shots.later(0.35 + R() * 0.3, () =>
      fx.blast(v.copy(c).add(new THREE.Vector3((R() - 0.5) * 2, 0.8, (R() - 0.5) * 2)), r * 0.6, { air: true }),
    );
    sim.shots.later(0.8 + R() * 0.5, () => {
      fx.blast(v.copy(c).add(new THREE.Vector3((R() - 0.5) * 3, 0.4, (R() - 0.5) * 3)), r * 0.45, { air: true });
      this.g.audio.play('blast', c, 0.7, 1.1);
    });
  }
  /** Burnt out: the same thing, black, sunk to one side. */
  char(it: Item, smoke = 1) {
    const { sim, world } = this.g;
    if (it.dead) return;
    const q = world.scenery.geometry(it.name).meshes,
      m = (this.black ??= burnt(world.solidMat)),
      mesh = new THREE.Mesh(q[Math.min(1, q.length - 1)], m);
    mesh.applyMatrix4(it.matrix);
    mesh.position.y -= 0.12;
    mesh.rotateZ((R() < 0.5 ? -1 : 1) * (0.05 + R() * 0.05));
    mesh.castShadow = mesh.receiveShadow = true;
    sim.breakItem(it, null, v.set(it.x, it.y, it.z));
    sim.root.add(mesh);
    this.wrecks.push(mesh);
    if (smoke)
      this.fires.push({ p: new THREE.Vector3(it.x, it.y + 0.6, it.z), size: Math.min(3, 0.8 + it.size * 0.22) * smoke, t: 0, acc: 0 });
  }
  private black: THREE.Material | null = null;
  private burning(dt: number) {
    const c = this.g.rig.cam.position,
      { fx, audio } = this.g;
    this.fires.forEach((f, i) => {
      f.t += dt;
      const d = f.p.distanceTo(c);
      if (d > 260) return;
      f.acc -= dt;
      const hot = Math.max(0, 1 - f.t / 90);
      if (d < 60 && hot > 0) audio.loop(`burning${i}`, 'fire', f.p, 0.5 * Math.min(1, hot * 2));
      if (f.acc > 0) return;
      f.acc = 0.13 + d * 0.0012;
      if (hot > 0 && d < 90)
        fx.burn(v.set(f.p.x + (R() - 0.5) * f.size * 1.6, f.p.y, f.p.z + (R() - 0.5) * f.size * 1.6), f.size * (0.4 + hot * 0.5));
      if (R() < 0.35 + hot * 0.4) fx.smoke(v.set(f.p.x, f.p.y + 0.8, f.p.z), f.size * 0.9, '#2b2825', 0.3);
    });
  }

  // ---------------------------------------------------------------- films
  film(on: boolean) {
    const { player } = this.g;
    if (ui.film.value === on && !!this.view === on) return;
    ui.film.value = on;
    this.garrisons.hold = on;
    if (this.me) {
      this.me.invulnerable = on;
      this.me.intent.fire = this.me.intent.ads = false;
    }
    if (ui.overlay.value === null) player.frozen = on;
    if (!on) {
      this.view = null;
      if (this.me && !this.me.removed) this.g.rig.snap(this.me);
    }
  }
  shoot(pos: THREE.Vector3, look: THREE.Vector3, fov: number, cut = false) {
    this.view ??= { pos: pos.clone(), look: look.clone(), fov };
    this.view.pos.copy(pos);
    this.view.look.copy(look);
    this.view.fov = fov;
    if (cut) this.g.fx.eye.copy(pos);
  }
  /** Seen it already? */
  skipped() {
    const i = this.g.input;
    return i.pressed('jump') || i.pressed('interact') || i.pressed('fire');
  }
  camera(_dt: number) {
    const f = this.view;
    if (!f) return false;
    const c = this.g.rig.cam;
    c.position.copy(f.pos);
    c.position.y = Math.max(c.position.y, this.g.world.island.field.at(f.pos.x, f.pos.z) + 0.4);
    c.up.set(0, 1, 0);
    c.lookAt(f.look);
    if (Math.abs(c.fov - f.fov) > 0.02) {
      c.fov = f.fov;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
    this.g.focus.copy(f.look);
    return true;
  }

  // ---------------------------------------------------------------- takedowns
  private killed(t: Actor, src: Actor | null, kind: DamageKind, head: boolean) {
    const g = this.g,
      me = this.me,
      owner = ownerOf(g, src),
      mine = owner === me && t !== me,
      by = kind === 'fall' ? 'Fall' : kind === 'melee' ? 'Knife' : (owner?.gun.w.name ?? '');
    if (t.kind === 'npc') return;
    if (t.kind === 'player' || (t.kind === 'ally' && this.mates.includes(t))) {
      feed(owner && owner !== t ? owner.name : '', t === me ? 'You' : t.name, by, head, t === me ? 2 : 0);
      this.fell(t, owner && owner !== t ? owner : null, kind);
      return;
    }
    if (t.kind !== 'enemy' && t.kind !== 'boss') return;
    if (owner?.team === 1) feed(mine ? 'You' : owner.name, t.name, by, head, mine ? 1 : 0);
    if (mine) {
      const s = g.save.data.stats;
      s.kills++;
      this.stats.kills++;
      if (head) {
        s.heads++;
        this.stats.heads++;
      }
      s.far = Math.max(s.far, Math.round(me.dist(t.pos)));
    }
    if (owner?.team !== 1) return;
    const u = t.unit!;
    this.pay(Math.round(u.xp * (mine ? 1 : 0.5) * (1 + t.level * 0.04)));
    this.spill(t, u.cash);
  }
  /** What they had on them. */
  private spill(t: Actor, cash: [number, number]) {
    const l: Drop[] = [],
      k = this.g.save.data.perks.scrounger ?? 0,
      rich = 1 + 0.25 * k,
      n = Math.round((cash[0] + R() * (cash[1] - cash[0])) * rich),
      items: [ItemId, number][] = [
        ['mini', 0.24],
        ['med', 0.1],
        ['bomb', 0.12],
        ['big', 0.04],
      ];
    l.push({ kind: 'cash', n });
    for (const [id, p] of items) if (R() < p * rich) l.push({ kind: 'item', id, n: 1 });
    if (LOOTABLE.has(t.gun.w.id) && R() < 0.22 * rich)
      l.push({ kind: 'gun', id: t.gun.w.id, grade: Math.min(3, Math.floor(R() * (1 + t.level * 0.25))) as Grade });
    this.g.loot.burst(t.pos.clone(), l);
  }

  // ---------------------------------------------------------------- down, and up again
  protected standing() {
    return [this.me, ...this.mates].filter((a) => a.alive && !a.removed);
  }
  private fell(t: Actor, by: Actor | null, kind: DamageKind) {
    const g = this.g;
    if (t === this.me) {
      this.by = by?.name ?? '';
      this.how = by ? by.gun.w.name : kind === 'fall' ? 'A long fall' : 'Your own charge';
      this.stats.downs++;
      g.slow(0.3, 0.8);
      if (ui.film.value) this.film(false);
    }
    // out of reach for everybody
    const lost = kind === 'fall' && t.pos.y < -4,
      up = this.standing();
    if (!up.length || (lost && t === this.me)) {
      for (const a of this.down.keys()) a.data.keep = true;
      this.down.clear();
      this.defeat(this.by, this.how);
      return;
    }
    if (lost) {
      this.leaves(t);
      return;
    }
    t.data.keep = true;
    this.down.set(t, BLEED);
    if (t === this.me) ui.dead.value = { by: this.by, how: this.how, t: BLEED, again: true };
    else toast(`${t.name} is down`, 'foe', 'Get there and patch them up');
    this.call();
  }
  /** Out of this fight: they come back when things are quiet. */
  protected leaves(t: Actor) {
    this.down.delete(t);
    toast(`${t.name} is out of the fight`, 'foe', 'Back with you when it is quiet');
    t.data.away = 25;
    t.hidden = true;
  }
  private call() {
    for (const t of this.down.keys()) {
      if (this.mates.some((m) => m.alive && (m.brain as Mate).help === t)) continue;
      const l = this.mates.filter((m) => m.alive && !m.removed && !(m.brain as Mate).help).sort((p, q) => p.dist(t.pos) - q.dist(t.pos));
      if (l[0]) (l[0].brain as Mate).help = t;
    }
  }
  protected helped(who: Actor, by: Actor | null) {
    if (!this.down.delete(who)) return;
    const { sim, rig } = this.g;
    sim.revive(who, 0.5);
    who.data.keep = true;
    who.body.grounded = true;
    sim.sfx('healed', who.pos, 0.7);
    for (const m of this.mates) if ((m.brain as Mate).help === who) (m.brain as Mate).help = null;
    if (by && by !== this.me) this.bark(by, 'help', who, true);
    if (who === this.me) {
      ui.dead.value = null;
      rig.snap(who);
    } else toast(`${who.name} is back on their feet`, 'own');
    // nobody shoots at somebody who is just getting up
    who.invulnerable = true;
    sim.shots.later(1.2, () => (who.invulnerable = ui.film.value));
  }
  private bleeding(dt: number) {
    const p = this.g.player;
    for (const [t, s] of this.down) {
      const busy =
        this.mates.some((m) => m.alive && (m.brain as Mate).help === t && (m.brain as Mate).helpT > 0) ||
        (p.prompt?.pos === t.pos && p.hold > 0);
      if (busy) continue;
      this.down.set(t, s - dt);
      if (s - dt > 0) {
        if (t === this.me && ui.dead.value && Math.ceil(s) !== Math.ceil(ui.dead.value.t)) ui.dead.value = { ...ui.dead.value, t: s };
        continue;
      }
      if (t === this.me) {
        this.down.clear();
        this.defeat(this.by, this.how);
        return;
      }
      this.leaves(t);
    }
    this.call();
    // whoever was out turns up again behind you
    if (this.hot <= 0)
      for (const t of this.mates) {
        const away = t.data.away as number | undefined;
        if (!away || t.alive) continue;
        t.data.away = away - dt;
        if (away - dt > 0) continue;
        t.data.away = 0;
        t.hidden = false;
        const f = this.me.facing(new THREE.Vector3()),
          at = this.g.nav.nearest(this.me.pos.x - f.x * 9, this.me.pos.z - f.z * 9, 14) ?? this.me.pos;
        t.pos.set(at.x, this.g.world.physics.floor(at.x, this.me.pos.y + 2, at.z, 1, 12), at.z);
        this.g.sim.revive(t, 0.7);
        toast(`${t.name} is back with you`, 'own');
      }
  }

  // ---------------------------------------------------------------- the people around you
  /** Something short from whoever saw it first. */
  bark(by: Actor, what: 'seen' | 'clear' | 'help', about?: Actor, now = false) {
    if (!by.hero || (!now && this.barkT > 0)) return;
    this.barkT = what === 'seen' ? 16 : 9;
    const line = BARKS[by.hero.id][what].replace('@', about ? direction(this.me.pos, about.pos) : '');
    radio(HERO[by.hero.id].sign, by.look, line[0].toUpperCase() + line.slice(1).replace(/\. (\w)/g, (m) => m.toUpperCase()));
  }
  protected team() {
    const l = this.mates
        .filter((a) => !a.removed)
        .map((a) => ({
          name: a.name,
          look: a.look,
          k: a.alive ? Math.max(0.02, Math.round((a.hp / a.maxHp) * 20) / 20) : 0,
          down: this.down.has(a),
        })),
      was = ui.team.value;
    if (was.length === l.length && was.every((w, i) => w.name === l[i].name && w.k === l[i].k && w.down === l[i].down)) return;
    ui.team.value = l;
  }
  private mood(dt: number) {
    const { sim, audio } = this.g,
      hot = sim.actors.some((a) => {
        const b = a.brain;
        return (
          a.alive && (a.kind === 'enemy' || a.kind === 'boss') && b?.target?.team === 1 && (b.lost ?? 9) < 5 && a.dist(this.me.pos) < 80
        );
      });
    if (hot) this.hot = 9;
    else if (this.hot > 0) {
      this.hot -= dt * 6;
      if (this.hot <= 0) {
        const m = this.mates.filter((a) => a.alive);
        if (m.length && this.me.alive) this.bark(m[Math.floor(R() * m.length)], 'clear');
      }
    }
    const want = this.hot > 0 ? (ui.boss.value ? 'boss' : 'battle') : this.calm;
    if (want === this.track) return;
    this.track = want;
    audio.music(want, this.hot > 0 ? 0.9 : 3.5);
  }
  /** Fighting, or just after it. */
  get fighting() {
    return this.hot > 0;
  }

  update(dt: number) {
    const me = this.me;
    this.stats.time += dt;
    this.barkT -= dt;
    this.garrisons.update(dt);
    (this.border ??= new Border(this.g)).update(dt, me);
    this.chopper?.update(dt);
    this.runner?.update(dt);
    this.runner?.show();
    this.burning(dt);
    upkeep(this.g, me, dt);
    if (this.down.size || this.mates.some((m) => m.data.away)) this.bleeding(dt);
    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.17;
      this.team();
      // six steps a second are enough for it
      this.mood(0.17 / 6);
    }
    this.g.overlay.waypoints = me.alive && !ui.film.value ? this.ways() : [];
  }
  protected ways() {
    const l = [...(this.runner?.ways() ?? [])];
    for (const t of this.down.keys())
      if (t !== this.me) l.push({ x: t.pos.x, y: t.pos.y + 1, z: t.pos.z, tone: 'foe', label: `${t.name} is down` });
    const w = ui.waypoint.value;
    if (w) {
      if (Math.hypot(w.x - this.me.pos.x, w.z - this.me.pos.z) < 8) ui.waypoint.value = null;
      else l.push({ x: w.x, y: Math.max(0, this.g.world.island.field.at(w.x, w.z)) + 1.8, z: w.z, tone: 'plain' });
    }
    return l;
  }
  interactables(): Interactable[] {
    if (!this.me.alive || ui.film.value) return [];
    return [
      ...(this.runner?.things() ?? []),
      ...[...this.down.keys()]
        .filter((t) => t !== this.me)
        .map((t) => ({
          pos: t.pos,
          r: 2.2,
          label: `Patch up ${t.name}`,
          sub: `${Math.ceil(this.down.get(t)!)} s left`,
          hold: 2.6,
          rank: 4,
          use: () => this.helped(t, this.me),
        })),
    ];
  }
  markers(): Marker[] {
    const out: Marker[] = [];
    for (const w of this.runner?.ways() ?? [])
      if (w.tone === 'task') out.push({ x: w.x, z: w.z, icon: 'task', near: true, label: this.runner?.step.text });
    for (const m of this.mates)
      if (!m.removed && !m.hidden) out.push({ x: m.pos.x, z: m.pos.z, icon: 'friend', label: m.name, near: true, dim: !m.alive });
    for (const c of this.g.loot.chests)
      if (c.kind === 'supply' && !c.opened) out.push({ x: c.pos.x, z: c.pos.z, icon: 'drop', label: 'Supplies', near: true });
    return out;
  }
  table(c: Chest) {
    return c.kind === 'supply' ? supplyTable(c.tier) : caseTable(c.tier, 0.06 * (this.g.save.data.perks.scrounger ?? 0));
  }
}
const LEADER_WORDS: Record<string, [string, string, string]> = {
  nottingham: [
    'Toll road. You pay in cash or you pay in teeth.',
    'That is going on your bill.',
    'Do you have any idea what I charge for this?',
  ],
  bluebeard: [
    'There is one door in this place you should not have opened.',
    'Burn it. Burn all of it.',
    'Nothing leaves here that I cannot carry.',
  ],
  ahab: ['I have had you in my glass for an hour.', 'Run. It improves the shot.', 'From here to the edge of the world, I will find you.'],
  mordred: [
    'We wore the same badge once. Shall we see who wears it better?',
    'You always did leave your left side open.',
    'I am not finished. I am never finished.',
  ],
  moriarty: [
    'You have been a line in my accounts for a year. Allow me to close it.',
    'Every one of your people has a price. I kept a list.',
    'Do sit down. The board is not finished with either of us.',
  ],
};
/** The same material, black. */
function burnt(m: THREE.Material) {
  const n = (m as THREE.MeshStandardMaterial).clone();
  n.onBeforeCompile = m.onBeforeCompile;
  n.customProgramCacheKey = m.customProgramCacheKey;
  n.color.set('#26221f');
  n.metalness = 0;
  n.envMapIntensity *= 0.4;
  return n;
}
export const isStep = <K extends Step['do']>(s: Step, k: K): s is Extract<Step, { do: K }> => s.do === k;
