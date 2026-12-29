import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { newGun } from '../actors/actor';
import { Brain, type Mind } from '../ai/brain';
import { Civil, newSquad, Soldier, type Squad } from '../ai/soldier';
import { ITEMS } from '../combat/items';
import type { Game, Marker } from '../core/game';
import { keyLabel, type Action } from '../core/input';
import type { Interactable } from '../core/player';
import { newCampaign, type CampaignSave } from '../core/save';
import { foeDmg, foeHp, type Garrison } from '../data/garrisons';
import { HERO } from '../data/heroes';
import {
  AT_CAMP,
  BANTER,
  CAMP,
  CHAT,
  HINTS,
  INTERCEPTS,
  JOB,
  JOBS,
  LANDINGS,
  SOLDIERS,
  STAFF,
  STORY,
  WARD,
  type Job,
  type Mission,
} from '../data/story';
import { GRADES, HEROES, type Grade, type HeroId } from '../data/types';
import { TROOPERS } from '../data/units';
import { VOICE } from '../data/voices';
import { weapon } from '../data/weapons';
import { LAYOUT } from '../data/layout';
import { CAMPS, POIS, RELAYS } from '../data/world';
import { clockText } from '../data/text';
import { banner, radio, toast, ui, type Ware } from '../ui/state';
import { Field } from './field';
import { speak, standing, Runner, type At, type Live, type Step } from './mission';
import { Talk, type Option } from './talk';
import { Tuner } from './tuner';
import { inView, spawnPlayer, unlocks } from './shared';

const R = Math.random,
  RAD = Math.PI / 180,
  /** seconds a day takes */ DAY = 46 * 60,
  /** missions that have to be over before the helicopter flies again */ AIR = 9,
  v = new THREE.Vector3(),
  far = (a: { x: number; z: number }, x: number, z: number) => Math.hypot(a.x - x, a.z - z),
  isHero = (id: string): id is HeroId => HEROES.includes(id as HeroId),
  /** the sandbags on either side of the way into an outpost */
  nests = (c: { x: number; z: number }) => LAYOUT.filter((q) => q.p === 'nest' && far(q, c.x, c.z) < 14),
  /** just inside that way in */
  entrance = (c: { x: number; z: number }): At => {
    const [a, b] = nests(c);
    return [c.x + (a.x + b.x - c.x * 2) * 0.32, c.z + (a.z + b.z - c.z * 2) * 0.32];
  };

/** Shoots at the targets on the range, when somebody is there to hear it. */
class Drill extends Brain {
  private t = 2;
  private n = 0;
  constructor(
    m: Mind,
    a: Actor,
    private at: At,
  ) {
    super(m, a);
  }
  override update(dt: number) {
    const { a, sim } = this,
      i = a.intent,
      p = sim.player;
    i.mx = i.mz = 0;
    i.fire = false;
    if (!p || a.dist(p.pos) > 70) return;
    a.alert = i.ads = true;
    i.aim.set(this.at[0], a.pos.y + 1.2 + Math.sin(sim.time * 1.3) * 0.12, this.at[1]);
    this.face(Math.atan2(this.at[0] - a.pos.x, this.at[1] - a.pos.z), dt);
    this.t -= dt;
    if (this.t > 0) {
      this.n = a.shots;
      return;
    }
    i.fire = a.reloadT <= 0;
    if (a.shots - this.n >= 3) this.t = 1.4 + R() * 4.5;
  }
}
interface Patrol {
  squad: Squad;
  path: { x: number; z: number }[];
  i: number;
}

/** The valley, one long job: a camp, people to find, twelve missions, and whatever else lies about. */
export class Campaign extends Field {
  readonly id = 'campaign' as const;
  readonly s: CampaignSave;
  /** everybody who stands about at the camp */ readonly folk = new Map<string, Actor>();
  talk: Talk | null = null;
  tuner: Tuner | null = null;
  /** what those who sit at a table sit on */ private readonly ground = new THREE.Object3D();
  private job: Job | null = null;
  private said = new Map<string, number>();
  private later: { t: number; f: () => void }[] = [];
  private guards = new Map<string, Actor[]>();
  private patrol: Patrol | null = null;
  private lamps: THREE.Mesh[] = [];
  private lost = 0;
  private dark = false;
  private saveT = 5;
  private tickT = 0;
  private patrolT = 50;
  private dropT = 260;
  private chatT = 90;
  /** hours that have passed since the sky was last changed */
  private clock = 0;
  private cloud = 0;
  private cloudTo = 0.1;
  private place = '';
  private stock = new Map<string, number>();
  private hintT = 0;
  constructor(g: Game) {
    super(g);
    this.s = g.save.data.campaign ??= newCampaign();
    this.job = this.s.job ? (JOB[this.s.job] ?? null) : null;
  }
  get now(): Mission | Job | null {
    return this.job ?? STORY[this.s.mission] ?? null;
  }
  private get harder() {
    return [-1, 0, 2][this.g.save.data.settings.level];
  }
  get tough() {
    return Math.max(1, Math.min(12, Math.round((this.now?.tough ?? 8) + this.harder)));
  }
  protected level(d: Garrison) {
    const n = this.now,
      mine = n?.steps.some((q) => q.do === 'clear' && q.id === d.id);
    return Math.max(1, Math.min(12, Math.round((mine ? n!.tough : 0.2 + d.tier * 1.7) + this.harder)));
  }
  /** Who a mission needs. */
  private castOf(m: Mission | null) {
    return (m?.steps ?? []).flatMap((q) =>
      q.do === 'leader'
        ? [q.unit]
        : q.do === 'free'
          ? [q.hero ? this.dress(q.hero) : q.unit!]
          : q.do === 'talk'
            ? [STAFF[q.to]?.unit ?? this.dress(q.to as HeroId)]
            : [],
    );
  }
  protected cast() {
    const { s } = this,
      all = this.castOf(this.now);
    return {
      outfits: [s.hero, ...s.team, ...s.found].map((h) => this.dress(h)).concat(all.filter((id) => HEROES.some((h) => id.startsWith(h)))),
      people: ['control', ...TROOPERS, ...all.filter((id) => !HEROES.some((h) => id.startsWith(h)))],
    };
  }

  // ---------------------------------------------------------------- start and stop
  override enter() {
    super.enter();
    const { g, s } = this,
      { sim, world, loot, rig } = g;
    g.hour(s.hour);
    for (const id of Object.keys(s.camps)) this.garrisons.beaten.set(id, 0);
    this.garrisons.onBeaten = (d) => this.taken(d);
    const [x, y, z] = this.start();
    this.me = spawnPlayer(g, x, z, y, { hero: s.hero, train: true });
    const me = this.me;
    me.data.keep = true;
    me.slots[0].grade = s.grade;
    if (s.gun) me.slots[1] = newGun(s.gun.id, s.gun.grade);
    Object.assign(me.inv, { mini: 0, med: 0, bomb: 0, big: 0, wood: 0, stone: 0, metal: 0, coins: 0 }, s.inv);
    me.shield = 25;
    rig.yaw = me.yaw = s.mission === 0 && s.step === 0 ? 2.75 : Math.atan2(CAMP.x - x, CAMP.z - z);
    rig.pitch = -0.05;
    rig.snap(me);
    loot.addCases((c, i) => (s.cases.includes(i) ? false : this.tier(c.x, c.z)));
    loot.onOpen = (c) => {
      if (c.kind === 'case' && !s.cases.includes(c.id)) s.cases.push(c.id);
    };
    // what was blown up stays blown up
    const over = [
      ...STORY.slice(0, s.mission).flatMap((m) => m.steps),
      ...JOBS.filter((j) => s.jobs[j.id] === -1).flatMap((j) => j.steps),
      ...(STORY[s.mission]?.steps.slice(0, s.step) ?? []),
    ];
    for (const q of over) if (q.do === 'plant') for (const it of standing(this, q.what, q.at, q.r).slice(0, q.n ?? 9)) this.char(it, 0);
    const lamp = new THREE.SphereGeometry(0.075, 10, 8);
    for (const r of RELAYS) {
      const m = new THREE.Mesh(lamp, new THREE.MeshBasicMaterial({ color: '#ff3b28' })),
        c = Math.cos(r.ry * RAD),
        n = Math.sin(r.ry * RAD);
      m.position.set(r.x + 0.42 * c - 0.3 * n, world.valley.field.at(r.x, r.z) + 6.28, r.z - 0.42 * n - 0.3 * c);
      m.name = r.id;
      sim.root.add(m);
      this.lamps.push(m);
    }
    this.lamp();
    for (const h of [...new Set([...s.team, ...s.found])]) {
      const p = g.nav.nearest(x + (R() - 0.5) * 5, z + (R() - 0.5) * 5, 9) ?? { x, z };
      this.join(h, p.x, p.z, me.yaw);
    }
    this.settle();
    g.input.enabled = true;
    g.play();
    this.follow(this.job);
    this.list();
  }
  override exit() {
    this.talk?.leave();
    this.keep();
    for (const m of this.lamps) m.removeFromParent();
    this.lamps = [];
    this.folk.clear();
    this.guards.clear();
    this.g.world.sky.storm = 0;
    super.exit();
  }
  /** Where one was, unless that is in the middle of somebody else's camp by now. */
  private start(): [number, number | undefined, number] {
    const { s } = this;
    if (s.mission === 0 && s.step === 0) return [227, 0, 33];
    const p = s.pos;
    if (p && !this.garrisons.defs.some((d) => s.camps[d.id] === undefined && far(d, p[0], p[2]) < d.r + 24))
      return [p[0], Math.max(p[1], this.g.world.valley.field.at(p[0], p[2])) + 0.4, p[2]];
    const [x, z] = p ? this.haven(p[0], p[2]) : CAMP.gate;
    return [x, undefined, z];
  }
  /** Nearest place of our own. */
  private haven(x: number, z: number): At {
    const l: At[] = [CAMP.gate, ...CAMPS.filter((c) => this.s.camps[c.id] !== undefined).map(entrance)];
    return l.sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z))[0];
  }
  private tier(x: number, z: number) {
    const p = [...POIS, ...CAMPS].sort((a, b) => far(a, x, z) - far(b, x, z))[0];
    return Math.max(1, Math.min(5, p.tier));
  }
  /** Write down where one stands. */
  keep() {
    const { s, me } = this;
    if (!me || !me.alive || this.lost) return;
    if (me.body.grounded || me.moveMode === 'swim') s.pos = [me.pos.x, me.pos.y, me.pos.z];
    const { mini, med, bomb, big, wood, stone, metal } = me.inv;
    s.inv = { mini, med, bomb, big, wood, stone, metal };
    s.grade = me.slots[0].grade;
    s.gun = me.slots[1] ? { id: me.slots[1].w.id, grade: me.slots[1].grade } : null;
    s.hour = Math.round(this.g.world.sky.hour * 100) / 100;
    this.g.save.touch();
  }
  private after(t: number, f: () => void) {
    this.later.push({ t, f });
  }
  /** Black for a moment, while the world is changed behind it. */
  private veil(f: () => void) {
    if (this.dark) {
      f();
      return;
    }
    this.dark = true;
    ui.fade.value = 1;
    this.after(0.55, () => {
      f();
      this.dark = false;
      ui.fade.value = 0;
    });
  }
  override setHour(h: number) {
    if (Math.abs(this.g.world.sky.hour - h) < 0.4) return;
    // the first picture is black anyway
    if (this.stats.time < 1) this.g.hour(h);
    else this.veil(() => this.g.hour(h));
  }

  // ---------------------------------------------------------------- what there is to do
  /** Go on with a job, or with the mission. */
  follow(j: Job | null) {
    this.runner?.stop();
    this.runner = null;
    const { s } = this;
    this.job = j;
    s.job = j?.id ?? null;
    if (j) s.jobs[j.id] ??= 0;
    const n = this.now;
    this.list();
    if (!n) {
      this.task(null);
      return;
    }
    void this.g.provide({ people: this.castOf(n), gear: [] }).catch(() => 0);
    this.runner = new Runner(this, n.name, n.steps, {
      from: j ? Math.max(0, s.jobs[j.id]) : s.step,
      onStep: (i) => {
        if (j) s.jobs[j.id] = i;
        else s.step = i;
        // Meridian has had time to come back
        if (i === 1 || (j && i === 0)) this.staff(n);
        this.keep();
      },
      onDone: () => this.finished(n, j),
    });
    if (j && s.jobs[j.id] === 0) this.staff(n);
  }
  private staff(n: Mission) {
    for (const q of n.steps) if (q.do === 'clear' && this.garrisons.beaten.has(q.id)) this.garrisons.restore(q.id);
  }
  private finished(n: Mission, j: Job | null) {
    const { s, g } = this;
    this.pay(n.xp, n.cash);
    g.audio.play('rank', null, 0.5);
    banner(n.name, `Done. ${n.cash} in cash`, 4600);
    if (j) {
      s.jobs[j.id] = -1;
      this.job = null;
      s.job = null;
    } else {
      s.mission++;
      s.step = 0;
    }
    const next = this.now;
    this.list();
    this.keep();
    g.save.write();
    if (!j && s.mission >= STORY.length) this.ending();
    else {
      void g.provide({ people: this.castOf(next), gear: [] }).catch(() => 0);
      this.after(5, () => this.runner?.done !== false && this.follow(null));
    }
    if (!j)
      for (const q of JOBS)
        if (q.after === s.mission && s.jobs[q.id] === undefined)
          this.after(9, () => toast(`${VOICE[q.from].name} is looking for you`, 'task', 'Camp Anvil'));
  }
  private ending() {
    const { s, g } = this;
    s.done = true;
    this.runner = new Runner(
      this,
      '',
      [
        {
          do: 'film',
          text: '',
          shots: [
            { from: [96, 26, 118], to: [60, 22, 84], look: [0, 12, 0], fov: 40, t: 7 },
            { from: [262, 20, 118], to: [276, 18, 104], look: [326, 6, 70], fov: 42, t: 6 },
            { from: [112, 16, 196], to: [100, 13, 208], look: [52, 6, 250], fov: 40, t: 8 },
          ],
        },
      ],
      {
        onDone: () => {
          this.runner = null;
          this.task(null);
          const t = this.stats;
          ui.results.value = {
            mode: 'campaign',
            win: true,
            title: 'The glen is quiet',
            text: 'Nine out, nine back. Whatever is left in the hills can wait until you feel like it.',
            place: 0,
            of: 0,
            rows: [
              ['Time played', clockText(g.save.data.stats.time + t.time)],
              ['Takedowns', `${g.save.data.stats.kills}`],
              ['Outposts', `${CAMPS.filter((c) => s.camps[c.id] !== undefined).length} of ${CAMPS.length}`],
              ['Relays', `${s.relays.length} of ${RELAYS.length}`],
              ['Jobs', `${JOBS.filter((q) => s.jobs[q.id] === -1).length} of ${JOBS.length}`],
            ],
            cash: 0,
            xp: 0,
            unlocked: unlocks(g),
          };
          g.openOverlay('results', false);
          g.save.write();
        },
      },
    );
  }
  private list() {
    const { s } = this;
    ui.quests.value = [
      ...STORY.slice(0, s.mission + 1).map((m, i) => ({
        id: m.id,
        kind: 'mission' as const,
        title: m.name,
        place: m.place,
        text: m.line,
        state: i < s.mission ? ('done' as const) : this.job ? ('open' as const) : ('now' as const),
      })),
      ...JOBS.filter((j) => s.jobs[j.id] !== undefined).map((j) => ({
        id: j.id,
        kind: 'job' as const,
        title: j.name,
        place: j.place,
        text: j.line,
        state: s.jobs[j.id] === -1 ? ('done' as const) : this.job === j ? ('now' as const) : ('open' as const),
      })),
    ];
  }
  /** From the list on the map screen. */
  choose(id: string) {
    const j = JOB[id];
    if (j ? this.job === j || this.s.jobs[id] === undefined || this.s.jobs[id] === -1 : !this.job) return;
    this.follow(j ?? null);
    this.g.audio.play('order', null, 0.5);
  }

  // ---------------------------------------------------------------- your people
  override join(hero: HeroId | null, x: number, z: number, yaw: number, unit?: string, name?: string) {
    const a = super.join(hero, x, z, yaw, unit, name),
      { s } = this;
    if (hero && !s.heroes.includes(hero)) {
      const h = HERO[hero];
      s.heroes.push(hero);
      s.found.push(hero);
      this.g.audio.play('rank', null, 0.6);
      banner(h.sign, `${h.name}, ${h.role.toLowerCase()}`, 4600);
      this.keep();
    }
    return a;
  }
  private leave(m: Actor) {
    const i = this.mates.indexOf(m);
    if (i >= 0) this.mates.splice(i, 1);
    this.down.delete(m);
    this.g.sim.despawn(m);
    this.team();
  }
  /** Everybody who is not with you is at the camp. */
  private settle() {
    const { s } = this,
      { sim, mind } = this.g;
    s.found = s.found.filter((h) => s.team.includes(h));
    for (const m of [...this.mates]) if (m.hero && !s.team.includes(m.hero.id)) this.leave(m);
    const here = new Set<string>([...Object.keys(STAFF), ...s.heroes.filter((h) => h !== s.hero && !s.team.includes(h))]);
    for (const [id, a] of this.folk)
      if (isHero(id) && !here.has(id)) {
        sim.despawn(a);
        this.folk.delete(id);
      }
    const stand = (id: string, a: Actor, yaw: number, clip: string | null) => {
      a.invulnerable = true;
      a.stow = clip !== null;
      a.yaw = a.data.yaw = yaw * RAD;
      const b = new Civil(mind, a);
      b.idle = clip;
      a.brain = b;
      a.talk = clip;
      this.folk.set(id, a);
    };
    for (const id of here) {
      if (this.folk.has(id)) continue;
      const w = isHero(id) ? AT_CAMP[id] : STAFF[id],
        a = isHero(id)
          ? sim.spawn({ kind: 'npc', team: 0, hero: id, outfit: this.dress(id), name: HERO[id].sign }, w.at[0], w.at[1])
          : sim.spawn({ kind: 'npc', team: 0, unit: STAFF[id].unit, name: VOICE[id].name }, w.at[0], w.at[1]);
      stand(id, a, w.yaw, w.clip);
      a.data.named = true;
    }
    SOLDIERS.forEach((w, i) => {
      const id = `soldier${i}`;
      if (this.folk.has(id)) return;
      const y = w.up ? this.g.world.physics.floor(w.at[0], this.g.world.valley.field.at(w.at[0], w.at[1]) + 6, w.at[1], 0.2, 5) : undefined,
        a = sim.spawn({ kind: 'npc', team: w.range ? 1 : 0, unit: w.who, name: 'Rifleman' }, w.at[0], w.at[1], y);
      stand(id, a, w.yaw, w.clip);
      a.guard = w.clip === null;
      if (w.sits !== undefined)
        a.seat = {
          on: this.ground,
          at: new THREE.Vector3(w.at[0], this.g.world.valley.field.at(w.at[0], w.at[1]) + w.sits, w.at[1]),
          yaw: w.yaw * RAD,
        };
      if (w.range) {
        a.stow = false;
        a.brain = new Drill(mind, a, [47, 287]);
      }
    });
  }
  /** Someone comes along. */
  private recruit(h: HeroId) {
    const a = this.folk.get(h);
    if (!a || this.s.team.length >= 2) return;
    const { x, z } = a.pos,
      yaw = a.yaw;
    this.s.team.push(h);
    this.g.sim.despawn(a);
    this.folk.delete(h);
    const m = this.join(h, x, z, yaw);
    this.bark(m, 'clear', undefined, true);
    this.keep();
  }
  private dismiss(h: HeroId) {
    this.veil(() => {
      this.s.team = this.s.team.filter((q) => q !== h);
      this.settle();
      this.keep();
    });
  }
  /** Go on as somebody else. */
  private swap(h: HeroId) {
    const { s, me } = this,
      { sim, rig } = this.g;
    this.veil(() => {
      const gun = me.slots[1];
      s.hero = h;
      s.team = s.team.filter((q) => q !== h);
      sim.transform(me, h, this.dress(h), s.grade);
      if (gun) me.slots[1] = gun;
      me.hp = me.maxHp;
      this.settle();
      const w = AT_CAMP[h];
      sim.world.physics.place(me.pos, w.at[0], w.at[1]);
      me.yaw = rig.yaw = w.yaw * RAD;
      rig.snap(me);
      banner(HERO[h].sign, HERO[h].name);
      this.keep();
    });
  }

  // ---------------------------------------------------------------- talking
  override talkStep(q: Extract<Step, { do: 'talk' }>): Live {
    let done = false;
    const w = isHero(q.to) ? AT_CAMP[q.to] : STAFF[q.to];
    return {
      update: () => done,
      ways: () => {
        const a = this.folk.get(q.to),
          [x, z] = a ? [a.pos.x, a.pos.z] : w.at;
        return [
          {
            x,
            y: Math.max(0, this.g.world.valley.field.at(x, z)) + 2.2,
            z,
            tone: 'task',
            label: this.me.dist({ x, z }) < 40 ? VOICE[q.to].name : undefined,
          },
        ];
      },
      things: () => {
        const a = this.folk.get(q.to);
        return a && !this.talk
          ? [
              {
                pos: a.pos,
                r: 3.4,
                rank: 3,
                label: `Talk to ${VOICE[q.to].name}`,
                use: () => {
                  this.settle();
                  this.talk = new Talk(this, a, q.lines, null, () => {
                    this.talk = null;
                    done = true;
                  });
                },
              },
            ]
          : [];
      },
    };
  }
  /** What somebody still wants from you. */
  private offer(id: string) {
    const { s } = this;
    return JOBS.find((j) => j.from === id && s.mission >= j.after && s.jobs[j.id] === undefined);
  }
  private chat(id: string) {
    const a = this.folk.get(id),
      { s, g } = this;
    if (!a || this.talk) return;
    const n = this.said.get(id) ?? Math.floor(R() * 3),
      lines = id === 'control' ? WARD : (CHAT[id] ?? ['Morning.']),
      offer = this.offer(id),
      open = JOBS.find((j) => j.from === id && s.jobs[j.id] >= 0 && this.job !== j),
      shut = () => this.talk?.close(),
      opts: Option[] = [];
    this.said.set(id, n + 1);
    if (offer)
      opts.push({
        label: 'You wanted to see me?',
        go: () =>
          this.talk?.turn(offer.ask, [
            {
              label: 'I’ll see to it.',
              go: () => {
                shut();
                this.follow(offer);
                g.audio.play('order', null, 0.5);
              },
            },
            { label: 'Not now.', go: shut },
          ]),
      });
    if (open)
      opts.push({
        label: `About ${open.name}.`,
        go: () => {
          shut();
          this.follow(open);
        },
      });
    if (isHero(id)) {
      if (s.team.length < 2)
        opts.push({
          label: 'Come with me.',
          go: () => {
            shut();
            this.recruit(id);
          },
        });
      opts.push({
        label: 'Go in my place.',
        go: () => {
          shut();
          this.swap(id);
        },
      });
    }
    if (id === 'okafor')
      opts.push({
        label: 'What have you got?',
        go: () => {
          this.talk?.leave();
          this.talk = null;
          this.shop();
          g.openOverlay('store', false);
        },
      });
    if (id === 'control') {
      const m = STORY[s.mission];
      if (m)
        opts.push({
          label: 'What’s next?',
          go: () => this.talk?.turn([{ who: 'control', text: m.line }], [{ label: 'I’m on my way.', go: shut }]),
        });
      opts.push({
        label: 'I’d like to train.',
        go: () => {
          this.talk?.leave();
          this.talk = null;
          g.openOverlay('training', false);
        },
      });
    }
    if (id === 'crew' && s.mission >= AIR)
      opts.push({
        label: 'I need a lift.',
        go: () => {
          this.talk?.leave();
          this.talk = null;
          g.openOverlay('map');
        },
      });
    opts.push({ label: 'That’s all.', go: shut });
    this.talk = new Talk(this, a, [{ who: id, text: lines[n % lines.length] }], opts, () => (this.talk = null));
  }

  // ---------------------------------------------------------------- the quartermaster
  shop() {
    const { me } = this,
      { save, audio, loot } = this.g,
      d = save.data,
      own = me.slots[0],
      item = (id: 'mini' | 'big' | 'med' | 'bomb', price: number): Ware => ({
        id,
        name: ITEMS[id].name,
        text: ITEMS[id].text,
        price,
        icon: id,
        have: me.inv[id],
        max: ITEMS[id].max,
        no: me.inv[id] >= ITEMS[id].max ? 'You can’t carry more' : null,
        buy: () => (me.inv[id] = Math.min(ITEMS[id].max, me.inv[id] + 1)),
      }),
      mat = (id: 'wood' | 'metal', name: string, text: string, price: number): Ware => ({
        id,
        name,
        text,
        price,
        icon: id,
        have: me.inv[id],
        max: 500,
        no: me.inv[id] >= 500 ? 'You can’t carry more' : null,
        buy: () => (me.inv[id] = Math.min(500, me.inv[id] + 50)),
      }),
      gun = (id: string, grade: Grade, price: number): Ware => ({
        id: `gun_${id}`,
        name: weapon(id).name,
        text: `${GRADES[grade].name}. ${me.slots[1] ? `Replaces the ${me.slots[1].w.name}` : 'Goes on your back'}.`,
        price,
        icon: id,
        no: me.slots[1]?.w.id === id && me.slots[1].grade >= grade ? 'You have one' : null,
        buy: () => {
          me.slots[1] = undefined as never;
          me.slots.length = 1;
          loot.equip(me, { kind: 'gun', id, grade });
        },
      }),
      stage = Math.min(3, 1 + Math.floor(this.s.mission / 4)) as Grade,
      wares: Ware[] = [
        {
          id: 'grade',
          name: `Work on the ${own.w.name}`,
          text:
            own.grade < 4
              ? `From ${GRADES[own.grade].name.toLowerCase()} to ${GRADES[own.grade + 1].name.toLowerCase()}.`
              : 'Nothing left to improve.',
          price: [350, 700, 1300, 2400, 0][own.grade],
          icon: own.w.id,
          no: own.grade >= 4 ? 'As good as it gets' : null,
          buy: () => {
            own.grade = (own.grade + 1) as Grade;
            this.s.grade = own.grade;
          },
        },
        item('mini', 40),
        item('big', 90),
        item('med', 70),
        item('bomb', 55),
        gun('m4', stage, 240 + stage * 160),
        gun('shotgun', stage, 220 + stage * 150),
        gun('sniper', stage, 320 + stage * 180),
        gun('lmg', stage, 360 + stage * 200),
        mat('wood', 'Timber', 'Fifty pieces. For sandbag walls and steps.', 25),
        mat('metal', 'Steel', 'Fifty pieces. For plates that stop everything.', 60),
      ];
    ui.wares.value = wares.map((q) => ({
      ...q,
      no: q.no ?? (d.cash < q.price ? 'Not enough cash' : null),
      buy: () => {
        if (q.no || d.cash < q.price) {
          audio.play('denied', null, 0.5);
          return;
        }
        d.cash -= q.price;
        q.buy();
        audio.play('ui_buy', null, 0.6);
        ui.save.value++;
        this.shop();
        this.keep();
      },
    }));
  }

  // ---------------------------------------------------------------- relays, outposts, places
  private lamp() {
    for (const m of this.lamps) (m.material as THREE.MeshBasicMaterial).color.set(this.s.relays.includes(m.name) ? '#7fc4ff' : '#ff3b28');
  }
  private tune(id: string) {
    const n = RELAYS.findIndex((r) => r.id === id) + 1;
    this.tuner = new Tuner(this.g, `Relay ${n}`, n, (won) => {
      this.tuner = null;
      if (!won) return;
      const { s, g } = this;
      s.relays.push(id);
      g.save.data.relays = s.relays.length;
      this.lamp();
      this.pay(140, 60);
      banner(`Relay ${n}`, `${s.relays.length} of ${RELAYS.length}. Cases and outposts around it are on your map`);
      INTERCEPTS[id].forEach((text) => radio('Meridian radio', '', text));
      this.keep();
    });
  }
  /** Heard about it on a relay, or been there. */
  knows(x: number, z: number) {
    return RELAYS.some((r) => this.s.relays.includes(r.id) && far(r, x, z) < 175);
  }
  private taken(d: Garrison) {
    const { s } = this,
      fresh = s.camps[d.id] === undefined,
      own = CAMPS.some((c) => c.id === d.id);
    s.camps[d.id] = 1;
    if (fresh) this.pay(50 + d.tier * 45, 30 + d.tier * 35);
    this.g.audio.play('won', null, 0.45);
    if (own) {
      banner(d.name, 'Ours. You can rest here, and travel here');
      this.after(6, () => speak([['control', 'I’m sending two people up there to keep it warm.']]));
    } else toast(`${d.name} is clear`, 'own');
    this.keep();
  }
  /** Two of ours at every outpost that was taken. */
  private relief() {
    const { sim, mind } = this.g,
      p = this.me.pos;
    for (const [n, c] of CAMPS.entries()) {
      const l = this.guards.get(c.id),
        d = far(p, c.x, c.z);
      if (l) {
        if (d > 240) {
          for (const a of l) if (!a.removed) sim.despawn(a);
          this.guards.delete(c.id);
        }
        continue;
      }
      if (this.s.camps[c.id] === undefined || d > 170 || (d < 60 && inView(this.g, c.x, c.z)) || this.garrisons.live.has(c.id)) continue;
      this.guards.set(
        c.id,
        // one behind the sandbags on this side of the way in, one standing next to those on the other
        nests(c).map((q, i) => {
          const y = (q.ry ?? 0) * RAD,
            [side, front] = i ? [-3.1, 0] : [0, -0.8],
            a = sim.spawn(
              { kind: 'npc', team: 0, unit: TROOPERS[(n + i) % 3], name: 'Rifleman' },
              q.x + Math.cos(y) * side + Math.sin(y) * front,
              q.z - Math.sin(y) * side + Math.cos(y) * front,
            );
          a.invulnerable = a.guard = true;
          a.yaw = a.data.yaw = y;
          a.brain = new Civil(mind, a);
          return a;
        }),
      );
    }
  }
  /** At a place of ours. */
  private get home() {
    const p = this.me.pos;
    return far(CAMP, p.x, p.z) < CAMP.r + 12 || CAMPS.some((c) => this.s.camps[c.id] !== undefined && far(c, p.x, p.z) < 22);
  }
  /** Why one cannot go anywhere quickly right now, or null. */
  grounded(): string | null {
    const { me } = this;
    if (!me.alive || this.fighting) return 'Not while you are being shot at';
    if (me.moveMode !== 'ground') return 'Not from here';
    if (this.runner?.step.do === 'hold' || this.runner?.step.do === 'out') return 'Finish this first';
    if (this.s.mission < AIR && !this.home) return 'Walk to one of our own posts first';
    return null;
  }
  /** Where one can be taken. */
  stops(): { id: string; name: string; x: number; z: number }[] {
    const { s } = this;
    return [
      { id: 'anvil', name: 'Camp Anvil', x: CAMP.gate[0], z: CAMP.gate[1] },
      ...CAMPS.filter((c) => s.camps[c.id] !== undefined).map((c) => {
        const [x, z] = entrance(c);
        return { id: c.id, name: `Outpost ${c.id.slice(1)}`, x, z };
      }),
      ...(s.mission >= AIR
        ? POIS.filter((p) => LANDINGS[p.id] && s.places.includes(p.id)).map((p) => ({
            id: p.id,
            name: p.name,
            x: LANDINGS[p.id][0],
            z: LANDINGS[p.id][1],
          }))
        : []),
    ];
  }
  travel(id: string) {
    const to = this.stops().find((q) => q.id === id);
    if (!to || this.grounded()) return;
    if (ui.overlay.value) this.g.closeOverlay();
    const air = !!LANDINGS[id] || !this.home;
    this.veil(() => {
      this.put(to.x, to.z);
      const s = this.g.world.sky.hour + (air ? 0.1 : 0.35);
      this.g.hour(s % 24);
      this.keep();
    });
    this.g.audio.play(air ? 'radio_in' : 'door', null, 0.5);
    if (air) speak([['pilot', 'Hold on to something. Not that.']]);
  }
  /** You and whoever is with you, somewhere else. */
  private put(x: number, z: number) {
    const { nav, world, rig } = this.g;
    [this.me, ...this.mates].forEach((a, i) => {
      const p = nav.nearest(x + (i ? Math.sin(i * 2.1) * 3 : 0), z + (i ? Math.cos(i * 2.1) * 3 : 0), 14) ?? { x, z };
      world.physics.place(a.pos, p.x, p.z);
      a.vel.set(0, 0, 0);
      a.fallFrom = a.pos.y;
    });
    rig.snap(this.me);
  }
  /** Back to the camp, for whoever got stuck somewhere. */
  unstuck() {
    if (ui.overlay.value) this.g.closeOverlay();
    this.veil(() => {
      const [x, z] = this.haven(this.me.pos.x, this.me.pos.z);
      this.put(x, z);
    });
  }
  private sleep() {
    const h = this.g.world.sky.hour,
      to = h > 5.4 && h < 16.5 ? 20.8 : 6.9;
    this.veil(() => {
      this.g.hour(to);
      for (const a of [this.me, ...this.mates]) {
        if (!a.alive) this.g.sim.revive(a, 1);
        a.hp = a.maxHp;
        a.shield = Math.max(a.shield, 50);
      }
      this.down.clear();
      this.keep();
      this.g.save.write();
    });
  }
  /** What stands there for everybody: a little of everything, every five minutes. */
  private stockUp(id: string) {
    const { me } = this;
    this.stock.set(id, this.stats.time);
    me.inv.mini = Math.max(me.inv.mini, 3);
    me.inv.med = Math.max(me.inv.med, 1);
    me.inv.bomb = Math.max(me.inv.bomb, 2);
    me.inv.wood = Math.max(me.inv.wood, 60);
    for (const g of me.slots) g.mag = g.w.mag;
    toast('Plates, first aid, grenades', 'own');
  }

  // ---------------------------------------------------------------- down for good
  protected defeat(by: string, how: string) {
    if (this.lost) return;
    this.lost = 0.001;
    ui.dead.value = { by, how, t: 0, again: true };
    this.g.audio.play('failed', null, 0.5);
    this.g.audio.music('defeat', 1.5);
  }
  /** Carried back to where the step began. */
  private rescue() {
    const { g, me } = this;
    this.lost = 0;
    this.veil(() => {
      const { x, z } = me.pos,
        r = this.runner,
        gate = r && !r.done ? [...r.steps.slice(0, r.i)].reverse().find((q) => q.do === 'go') : undefined,
        [hx, hz] = gate && 'at' in gate && gate.at ? gate.at : this.haven(x, z);
      ui.dead.value = null;
      this.garrisons.clear();
      for (const a of [...g.sim.actors]) if (a.team === 2) g.sim.despawn(a);
      this.patrol = null;
      g.sim.zones.clear();
      this.down.clear();
      for (const a of [me, ...this.mates]) {
        g.sim.revive(a, 1);
        a.data.keep = true;
        a.data.away = 0;
        a.hidden = false;
        a.body.grounded = true;
        a.shield = Math.max(a.shield, 50);
      }
      me.inv.med = Math.max(1, me.inv.med);
      this.put(hx, hz);
      r?.again();
      this.keep();
    });
  }

  // ---------------------------------------------------------------- on the way
  /** Three or four of them on the road, for whoever walks far. */
  private roads(dt: number) {
    const { g, me } = this,
      { sim, nav, mind } = g,
      p = this.patrol;
    if (p) {
      const alive = p.squad.members.filter((a) => a.alive && !a.removed);
      if (!alive.length) {
        this.patrol = null;
        this.patrolT = 80 + R() * 80;
        return;
      }
      if (alive.every((a) => a.dist(me.pos) > 190) && !alive.some((a) => a.brain?.target)) {
        for (const a of alive) sim.despawn(a);
        this.patrol = null;
        this.patrolT = 30;
        return;
      }
      const to = p.path[p.i];
      if (!to || p.squad.alarm > 0) return;
      const d = Math.hypot(to.x - p.squad.x, to.z - p.squad.z);
      if (d < 1.5) p.i++;
      else {
        const k = Math.min(1, (1.5 * dt) / d);
        p.squad.x += (to.x - p.squad.x) * k;
        p.squad.z += (to.z - p.squad.z) * k;
        for (const a of p.squad.members) a.home.set(p.squad.x, a.pos.y, p.squad.z);
      }
      return;
    }
    this.patrolT -= dt;
    if (this.patrolT > 0 || this.fighting || ui.film.value) return;
    this.patrolT = 12;
    const step = this.runner?.step.do;
    if (
      far(CAMP, me.pos.x, me.pos.z) < 105 ||
      (this.runner && !this.runner.done && (step === 'hold' || step === 'leader' || step === 'out' || step === 'talk'))
    )
      return;
    if (
      this.garrisons.live.size &&
      [...this.garrisons.live.keys()].some((id) => far(this.garrison(id), me.pos.x, me.pos.z) < this.garrison(id).r + 70)
    )
      return;
    for (let i = 0; i < 14; i++) {
      const q = R() * 6.283,
        r = 85 + R() * 45,
        a = nav.nearest(me.pos.x + Math.sin(q) * r, me.pos.z + Math.cos(q) * r, 8),
        w = q + Math.PI + (R() - 0.5) * 0.9,
        b = nav.nearest(me.pos.x + Math.sin(w) * r, me.pos.z + Math.cos(w) * r, 8);
      if (!a || !b || inView(g, a.x, a.z) || far(CAMP, a.x, a.z) < 100) continue;
      const path = nav.path(a.x, a.z, b.x, b.z);
      if (!path.length) continue;
      const tier = this.tier(a.x, a.z),
        lvl = Math.max(1, Math.round(0.2 + tier * 1.6 + this.harder)),
        squad = newSquad(`patrol${sim.time.toFixed(0)}`, a.x, a.z, 3.5, { max: 2 }),
        units = [
          ['rifleman', 'rifleman', 'scout'],
          ['rifleman', 'scout', 'marksman'],
          ['heavy', 'rifleman', 'rifleman'],
          ['officer', 'rifleman', 'rifleman', 'scout'],
        ][Math.min(3, Math.floor(R() * (1 + tier * 0.8)))];
      units.forEach((unit, n) => {
        const s = nav.nearest(a.x + (n % 2 ? 1.6 : -1.6), a.z + Math.floor(n / 2) * 2.2, 5) ?? a,
          e = sim.spawn({ kind: 'enemy', unit, team: 2, level: lvl, hp: foeHp(lvl), dmg: foeDmg(lvl) }, s.x, s.z),
          m = new Soldier(mind, e, squad);
        m.ease = null;
        m.leash = 95;
        e.yaw = Math.atan2(b.x - a.x, b.z - a.z);
        e.brain = m;
        squad.members.push(e);
      });
      this.patrol = { squad, path, i: 0 };
      return;
    }
  }
  /** A crate that was meant for somebody else. */
  private stray(dt: number) {
    if (this.fighting || ui.film.value) return;
    this.dropT -= dt;
    if (this.dropT > 0) return;
    const { g, me } = this;
    this.dropT = 20;
    if (far(CAMP, me.pos.x, me.pos.z) < 110 || g.loot.chests.some((c) => c.kind === 'supply' && !c.opened)) return;
    const q = g.rig.yaw + (R() - 0.5) * 1.6,
      p = g.nav.nearest(me.pos.x + Math.sin(q) * (45 + R() * 35), me.pos.z + Math.cos(q) * (45 + R() * 35), 10);
    if (!p || !g.nav.path(me.pos.x, me.pos.z, p.x, p.z).length) return;
    this.dropT = 420 + R() * 240;
    g.loot.supply(p.x, p.z, 62, this.tier(p.x, p.z));
    g.audio.play('radio_in', null, 0.4);
    speak([['okafor', 'One of my crates has come down near you. If anybody asks, it was always yours.']]);
  }
  private banter(dt: number) {
    if (this.fighting || ui.radio.value || this.talk || ui.film.value) return;
    this.chatT -= dt;
    if (this.chatT > 0) return;
    this.chatT = 95 + R() * 80;
    const here = new Set<string>([this.s.hero, ...this.mates.filter((m) => m.alive && m.dist(this.me.pos) < 22).map((m) => m.hero!.id)]),
      l = BANTER.map((b, i) => [b, i] as const).filter(([b, i]) => b.every(([w]) => here.has(w)) && !this.said.has(`b${i}`));
    if (!l.length) return;
    const [b, i] = l[Math.floor(R() * l.length)];
    this.said.set(`b${i}`, 1);
    speak(b);
  }
  private visit() {
    const p = this.me.pos,
      at = POIS.find((q) => far(q, p.x, p.z) < q.r + 6);
    if (!at) {
      this.place = '';
      return;
    }
    if (this.place === at.id) return;
    this.place = at.id;
    if (this.s.places.includes(at.id) || ui.film.value) return;
    this.s.places.push(at.id);
    banner(at.name, at.text, 5200);
    this.pay(30);
  }
  /** Says each thing once, when it is of use. */
  private hint(dt: number) {
    if (this.hintT > 0) {
      this.hintT -= dt;
      if (this.hintT <= 0) ui.hint.value = null;
      return;
    }
    const { me, g } = this,
      seen = g.save.data.seen,
      near = g.sim.actors.some((a) => a.alive && a.team === 2 && a.dist(me.pos) < 46),
      want = (
        [
          ['swim', me.moveMode === 'swim'],
          ['sneak', near && !this.fighting],
          ['sight', this.fighting],
          ['gadgets', this.fighting && seen.includes('hint_sight')],
          ['support', me.ult >= 100],
          ['kit', me.hp < me.maxHp * 0.5 && me.inv.med > 0],
          ['plates', me.shield < 25 && me.inv.mini > 0 && !this.fighting],
          ['map', this.s.mission > 0 && !this.fighting],
          ['roll', this.fighting && seen.includes('hint_gadgets')],
          ['build', this.runner?.step.do === 'hold' && me.inv.wood >= 20],
        ] as [string, boolean][]
      ).find(([id, on]) => on && !seen.includes(`hint_${id}`));
    if (!want || !me.alive || ui.film.value || g.input.device === 'touch') return;
    const h = HINTS[want[0]];
    seen.push(`hint_${want[0]}`);
    ui.hint.value = { text: h.text, keys: h.keys.map((k) => keyLabel(g.input.device, k as Action)) };
    this.hintT = 6;
  }
  override update(dt: number) {
    const { g, me } = this;
    this.later = this.later.filter((q) => {
      q.t -= dt;
      if (q.t > 0) return true;
      q.f();
      return false;
    });
    super.update(dt);
    if (this.talk) {
      this.talk.update(dt);
      if (this.talk?.done) this.talk = null;
    }
    this.tuner?.update(dt);
    if (this.tuner && this.fighting) this.tuner.close(false);
    if (this.lost) {
      this.lost += dt;
      if (this.lost > 2 && (this.skipped() || this.lost > 8)) this.rescue();
      return;
    }
    if (!me.alive) return;
    // a day in three quarters of an hour, and clouds that come and go
    this.clock += (dt * 24) / DAY;
    this.cloud += Math.max(-dt * 0.012, Math.min(dt * 0.012, this.cloudTo - this.cloud));
    if (!this.dark && this.clock > 0.004) {
      g.hour((g.world.sky.hour + this.clock) % 24, this.cloud);
      this.clock = 0;
    }
    this.roads(dt);
    this.stray(dt);
    this.banter(dt);
    this.hint(dt);
    g.save.data.stats.time += dt;
    this.saveT -= dt;
    this.tickT -= dt;
    if (this.tickT <= 0) {
      this.tickT = 0.8;
      this.visit();
      this.relief();
      this.calm = this.home ? 'lobby' : 'field';
      if (R() < 0.004) this.cloudTo = R() < 0.4 ? 0.1 : R() * 0.75;
      for (const m of this.lamps) m.visible = Math.floor(this.stats.time / 0.8) % 3 !== 0 || this.s.relays.includes(m.name);
    }
    if (this.saveT <= 0 && !this.fighting && !ui.film.value) {
      this.saveT = 7;
      this.keep();
    }
  }
  override interactables(): Interactable[] {
    const { me, s } = this;
    if (!me.alive || ui.film.value || this.talk || this.lost) return [];
    const l = super.interactables(),
      near = (x: number, z: number, r: number) => far(me.pos, x, z) < r,
      busy = this.runner?.step.do === 'talk' && !this.runner.done ? this.runner.step.to : '';
    if (this.fighting) return l;
    for (const [id, a] of this.folk) {
      if (id === busy || id.startsWith('soldier') || a.dist(me.pos) > 5) continue;
      l.push({
        pos: a.pos,
        r: 3,
        rank: 1,
        label: `Talk to ${VOICE[id].name}`,
        sub: this.offer(id) ? 'Wants something from you' : id === 'okafor' ? 'Stores' : undefined,
        use: () => this.chat(id),
      });
    }
    if (near(CAMP.x, CAMP.z, CAMP.r))
      for (const m of this.mates)
        if (m.hero && s.team.includes(m.hero.id) && m.dist(me.pos) < 4)
          l.push({ pos: m.pos, r: 2.4, rank: -1, label: `Tell ${m.name} to stay here`, hold: 0.8, use: () => this.dismiss(m.hero!.id) });
    for (const r of RELAYS)
      if (!s.relays.includes(r.id) && near(r.x, r.z, 6))
        l.push({
          pos: v.set(r.x, me.pos.y, r.z).clone(),
          r: 3,
          label: 'Listen in',
          sub: 'A Meridian relay',
          hold: 0.5,
          use: () => this.tune(r.id),
        });
    const beds: [string, At][] = [
        ['anvil', CAMP.bunk],
        ...CAMPS.filter((c) => s.camps[c.id] !== undefined).map((c): [string, At] => [c.id, [c.x, c.z]]),
      ],
      day = this.g.world.sky.hour > 5.4 && this.g.world.sky.hour < 16.5;
    for (const [id, [x, z]] of beds) {
      if (!near(x, z, 7)) continue;
      l.push({
        pos: new THREE.Vector3(x, me.pos.y, z),
        r: 4.6,
        rank: -2,
        label: day ? 'Rest until dark' : 'Sleep until morning',
        hold: 1,
        use: () => this.sleep(),
      });
      if (id !== 'anvil' && this.stats.time - (this.stock.get(id) ?? -999) > 300)
        l.push({
          pos: new THREE.Vector3(x, me.pos.y, z),
          r: 4.6,
          rank: -1,
          label: 'Fill your pockets',
          sub: 'Plates, first aid, grenades',
          hold: 0.6,
          use: () => this.stockUp(id),
        });
    }
    if (near(...CAMP.range, 4))
      l.push({
        pos: new THREE.Vector3(CAMP.range[0], me.pos.y, CAMP.range[1]),
        r: 2.6,
        label: 'Train',
        sub: ui.points.value ? `${ui.points.value} to spend` : undefined,
        use: () => this.g.openOverlay('training', false),
      });
    return l;
  }
  override markers(): Marker[] {
    const { s } = this,
      out = super.markers();
    for (const c of CAMPS) {
      const own = s.camps[c.id] !== undefined;
      out.push({
        x: c.x,
        z: c.z,
        icon: own ? 'bed' : 'camp',
        label: `Outpost ${c.id.slice(1)}`,
        tone: own ? 'own' : 'foe',
        dim: !own && !this.knows(c.x, c.z),
      });
    }
    RELAYS.forEach((r, i) =>
      out.push({ x: r.x, z: r.z, icon: 'relay', label: `Relay ${i + 1}`, tone: s.relays.includes(r.id) ? 'own' : 'foe' }),
    );
    out.push(
      { x: CAMP.bunk[0], z: CAMP.bunk[1], icon: 'bed', label: 'Bunks', tone: 'own' },
      { x: STAFF.okafor.at[0], z: STAFF.okafor.at[1], icon: 'store', label: 'Stores', tone: 'own' },
    );
    for (const id of new Set(JOBS.map((j) => j.from))) {
      const a = this.offer(id) && this.folk.get(id);
      if (a) out.push({ x: a.pos.x, z: a.pos.z, icon: 'talk', label: VOICE[id].name, tone: 'task', near: true });
    }
    for (const c of this.g.loot.chests)
      if (c.kind === 'case' && !c.opened && this.knows(c.pos.x, c.pos.z))
        out.push({ x: c.pos.x, z: c.pos.z, icon: 'place', label: 'Weapon case', dim: true });
    return out;
  }
}
