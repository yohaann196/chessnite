import * as THREE from 'three';
import type { Actor, ItemId, MatId } from '../actors/actor';
import { Boss, Soldier, Villager, type Squad } from '../ai/soldier';
import type { Game, Marker, Mode } from '../core/game';
import type { Interactable } from '../core/player';
import { newAdventure, type AdventureSave } from '../core/save';
import { ITEMS } from '../combat/items';
import { levelOf, PERK_MAX, titleOf, type PerkId } from '../data/perks';
import { look } from '../data/skins';
import {
  BOSSES,
  CHATTER,
  FAVOUR_LINES,
  FAVOURS,
  NPCS,
  PIECE_LESSON,
  QUESTS,
  SHOP,
  type BossId,
  type BossInfo,
  type NpcId,
  type Reward,
  type Step,
} from '../data/story';
import { RARITIES, type PieceId } from '../data/types';
import { CAMPS, POI, POIS, SHRINES, squareName } from '../data/world';
import { confetti, firework, PAPER } from '../fx/party';
import { banner, bark, clearBanners, toast, ui } from '../ui/state';
import { KEY_LABEL } from '../core/input';
import { chestTable, foeDrops, foeHp, raiseHandler, spawnFoe, tierAt } from './shared';
import { puzzlesFor, ShrineBoard } from './shrine';

interface Post {
  id: string;
  x: number;
  z: number;
  r: number;
  level: number;
  roster: PieceId[];
  captain: boolean;
  camp: boolean;
  squad: Squad | null;
  name: string;
}
const R = Math.random,
  v = new THREE.Vector3(),
  w = new THREE.Vector3();
const ROSTER: Record<number, PieceId[]> = {
  1: ['pawn', 'pawn', 'pawn', 'pawn'],
  2: ['pawn', 'pawn', 'knight', 'bishop', 'pawn'],
  3: ['pawn', 'knight', 'bishop', 'rook', 'pawn'],
  4: ['knight', 'bishop', 'rook', 'queen', 'pawn', 'pawn'],
};
const LEVEL: Record<number, number> = { 1: 1, 2: 4, 3: 8, 4: 12 };
/** Guards stationed at places, besides the camps. */
const GARRISON: [string, number, number, number, PieceId[]][] = [
  ['hollow1', -184, 128, 4, ['knight', 'pawn', 'pawn']],
  ['hollow2', -158, 112, 4, ['knight', 'knight']],
  ['hollow3', -190, 164, 4, ['knight', 'pawn']],
  ['basilica1', -224, -58, 7, ['bishop', 'pawn', 'pawn']],
  ['basilica2', -276, -64, 7, ['bishop', 'knight']],
  ['basilica3', -240, -108, 8, ['bishop', 'bishop', 'pawn']],
  ['gorge1', 252, -108, 6, ['rook', 'pawn', 'pawn']],
  ['gorge2', 300, -130, 6, ['knight', 'bishop']],
  ['gorge3', 322, -176, 7, ['rook', 'pawn', 'pawn']],
  ['swamp1', -146, -172, 7, ['bishop', 'pawn', 'pawn']],
  ['swamp2', -122, -204, 8, ['queen', 'pawn']],
  ['peak1', -268, -290, 9, ['knight', 'rook', 'pawn']],
  ['rampart1', 300, -278, 9, ['rook', 'pawn', 'pawn']],
  ['rampart2', 336, -284, 9, ['rook', 'bishop']],
  ['rampart3', 312, -326, 10, ['rook', 'rook', 'pawn']],
  ['palace1', -100, -286, 11, ['queen', 'pawn', 'pawn']],
  ['palace2', -52, -290, 11, ['bishop', 'knight', 'pawn']],
  ['palace3', -78, -346, 12, ['queen', 'rook']],
  ['citadel1', 64, -300, 13, ['rook', 'pawn', 'pawn']],
  ['citadel2', 94, -300, 13, ['bishop', 'knight', 'pawn']],
  ['citadel3', 52, -344, 14, ['queen', 'knight']],
  ['citadel4', 106, -348, 14, ['rook', 'bishop']],
];
const TOWNS = ['landing', 'tilted', 'shore', 'fields', 'lake'];

/** The open-world RPG. */
export class Adventure implements Mode {
  readonly id = 'adventure' as const;
  crosshair = true;
  bossId = -1;
  s!: AdventureSave;
  private npcs = new Map<NpcId, Actor>();
  private villagers: Actor[] = [];
  private posts: Post[] = [];
  private bosses = new Map<BossId, Boss>();
  private bossSquads = new Map<BossId, Squad>();
  private shrine: ShrineBoard | null = null;
  private fire = 0;
  private off: (() => void)[] = [];
  private t = 0;
  private slowT = 0;
  private saveT = 8;
  private deadT = -1;
  private dummies: Actor[] = [];
  private wave = { n: 0, t: 0, on: false, squad: null as Squad | null };
  private raceT = 0;
  private talkT = 0;
  private place = '';
  private cine: { t: number; boss: Actor; cue: number } | null = null;
  private combatT = 0;
  private drop = 0;
  private hintT = 0;
  private bonusT = 0;
  private seenBoss = new Set<string>();
  private regen = 0;
  constructor(private g: Game) {}
  get p() {
    return this.g.sim.player!;
  }
  get level() {
    return levelOf(this.s.elo);
  }
  get points() {
    return this.level - 1 + this.s.shrines.length - Object.values(this.s.perks).reduce((a, b) => a + (b ?? 0), 0);
  }
  perk(id: PerkId) {
    return this.s.perks[id] ?? 0;
  }

  // ---------------------------------------------------------------- start and stop
  enter() {
    const g = this.g,
      { sim, save, world, loot, rig, build } = g;
    const fresh = !save.data.adv;
    this.s = save.data.adv ??= newAdventure();
    ui.mode.value = 'adventure';
    ui.screen.value = 'game';
    world.sky.setHour(this.s.hour);
    const piece = save.data.piece;
    const start = this.s.pos && !fresh ? this.s.pos : [50, 0, 262];
    const a = sim.spawn(
      { kind: 'player', name: save.data.name, piece, skin: save.data.skins[piece], team: 1 },
      start[0],
      start[2],
      this.s.pos && !fresh ? start[1] + 0.1 : undefined,
    );
    Object.assign(a.inv, this.s.inv, { coins: 0 });
    a.rarity = this.s.rarity;
    a.data.queenSkin = save.data.skins.queen;
    sim.player = a;
    loot.piece = piece;
    g.player.emote = save.data.emote;
    g.player.canBuild = true;
    this.stats(true);
    a.shield = fresh ? 0 : 50;
    rig.yaw = Math.PI;
    rig.pitch = -0.1;
    rig.snap(a);
    a.yaw = rig.yaw;
    for (const n of NPCS) {
      const o = sim.spawn({ kind: 'npc', name: n.name, piece: n.piece, team: 0, look: n.look }, n.x, n.z);
      o.yaw = n.yaw;
      o.data.yaw = n.yaw;
      o.data.npc = n.id;
      o.invulnerable = true;
      const b = new Villager(sim, g.nav, o);
      b.idle = n.idle ?? null;
      o.brain = b;
      this.npcs.set(n.id, o);
    }
    this.extras();
    this.posts = [
      ...CAMPS.map((c) => ({
        id: c.id,
        x: c.x,
        z: c.z,
        r: 8,
        level: LEVEL[c.tier],
        roster: ROSTER[c.tier],
        captain: c.tier > 1,
        camp: true,
        squad: null,
        name: `Camp on ${squareName(c.x, c.z)}`,
      })),
      ...GARRISON.map(([id, x, z, level, roster]) => ({
        id,
        x,
        z,
        r: 5,
        level,
        roster,
        captain: false,
        camp: false,
        squad: null,
        name: '',
      })),
    ];
    loot.addChests((s, i) => (this.s.chests.includes(i) ? false : tierAt(s.z)));
    this.off = [
      sim.on.on('kill', (t, src) => this.killed(t, src)),
      sim.on.on('raise', raiseHandler(g)),
      sim.on.on('promote', (x, on) => {
        if (x === this.p) {
          banner(on ? 'Promoted' : 'Back to Pawn', on ? 'You are a Queen for the next minute' : 'It was good to be Queen', '#ffb0f8');
          if (!on) this.stats();
        }
      }),
    ];
    loot.onOpen = (c, by) => {
      if (by !== this.p) return;
      if (!this.s.chests.includes(c.id)) this.s.chests.push(c.id);
      if (this.s.chests.length > 66) this.s.chests = this.s.chests.slice(-20);
      this.elo(3);
      this.did('open');
    };
    loot.onPick = (x, d) => {
      if (x !== this.p) return;
      if (d.kind === 'coins') {
        const n = Math.round(d.n * (1 + this.perk('queensgambit') * 0.25));
        x.inv.coins = 0;
        this.coins(n);
      } else if (d.kind === 'arms')
        toast(`${d.rarity[0].toUpperCase()}${d.rarity.slice(1)} arms equipped`, '#ffffff', `+${RARITIES.indexOf(d.rarity) * 10}% damage`);
    };
    build.onPlace = (x) => {
      if (x === this.p) this.did('build');
    };
    ui.elo.value = this.s.elo;
    ui.level.value = this.level;
    ui.points.value = this.points;
    this.view();
    if (fresh || !this.s.intro) {
      this.s.intro = true;
      this.fall(56, 264, 150);
      this.drop = 1;
    } else {
      banner(titleOf(this.s.elo), `Elo ${this.s.elo}`, '#ffd23f');
      g.play();
    }
    g.audio.ambience('day', 0.6);
    save.touch();
  }
  exit() {
    this.store();
    this.g.save.write();
    for (const f of this.off) f();
    this.off = [];
    this.shrine?.dispose();
    this.shrine = null;
    const { loot, build } = this.g;
    loot.onOpen = loot.onPick = null;
    build.onPlace = null;
    this.g.rig.shot = null;
    this.npcs.clear();
    this.villagers = [];
    this.bosses.clear();
    this.bossSquads.clear();
    this.dummies = [];
    this.cine = null;
    this.wave = { n: 0, t: 0, on: false, squad: null };
    this.bossId = -1;
  }
  /** Townsfolk with nothing to do. */
  private extras() {
    const { sim, nav, world } = this.g;
    const cols = ['#c2543f', '#3f7ac2', '#5b9a4a', '#c79a3a', '#8a5ab8', '#3f9a94', '#b8566f', '#6a7690'],
      skins = ['#d9b48c', '#b57a52', '#8a5a3c', '#e4c09a', '#6b4632'];
    let k = 0;
    for (const [id, n, spread] of [
      ['landing', 6, 24],
      ['tilted', 9, 34],
      ['shore', 3, 18],
      ['fields', 2, 20],
    ] as const)
      for (let i = 0; i < n; i++) {
        const q = (i / n) * 6.283 + 0.7,
          pc: PieceId = (['pawn', 'pawn', 'bishop', 'pawn', 'queen', 'rook', 'pawn', 'knight'] as PieceId[])[k % 8];
        const s = nav.nearest(
          POI[id].x + Math.sin(q) * spread * (0.4 + ((i * 7) % 5) / 9),
          POI[id].z + Math.cos(q) * spread * 0.45 * (0.5 + ((i * 3) % 4) / 5),
          14,
        );
        if (!s || world.island.field.at(s.x, s.z) < 0.5) continue;
        const o = sim.spawn(
          {
            kind: 'npc',
            name: 'Villager',
            piece: pc,
            team: 0,
            scale: 0.94 + ((k * 13) % 7) * 0.015,
            look: look(
              {
                skin: { color: skins[k % 5] },
                clothA: { color: cols[k % 8] },
                clothB: { color: cols[(k * 3 + 2) % 8] },
                cape: { color: cols[(k * 5 + 4) % 8] },
                metal: { color: '#b99a60', metal: 1, rough: 0.5 },
              },
              '#5a4632',
              k % 3 ? 'round' : 'happy',
            ),
          },
          s.x,
          s.z,
        );
        o.invulnerable = true;
        o.yaw = R() * 6.28;
        const b = new Villager(sim, nav, o);
        b.stay = k % 3 === 2;
        b.idle = b.stay ? (['foldarms', 'sit', 'sittalk'] as const)[k % 2] : null;
        o.data.yaw = o.yaw;
        o.brain = b;
        this.villagers.push(o);
        k++;
      }
  }
  /** Recompute everything that levels and openings change. */
  stats(full = false) {
    const a = this.p,
      l = this.level - 1;
    const k = a.hp / a.maxHp;
    a.level = l + 1;
    a.hpMul = 1 + (l * 5 + this.perk('london') * 20) / a.info.hp;
    a.maxHp = Math.round(a.info.hp * a.hpMul);
    a.hp = full ? a.maxHp : Math.max(1, Math.round(a.maxHp * k));
    a.maxShield = 100 + this.perk('kingsindian') * 20;
    a.dmgMul = (1 + l * 0.03) * (1 + this.perk('sicilian') * 0.07);
    a.critBonus = this.perk('friedliver') * 0.07;
    a.takenMul = 1 - this.perk('carokann') * 0.06;
    a.reloadMul = 1 + this.perk('ruylopez') * 0.14;
    a.coolMul = 1 + this.perk('english') * 0.12;
    a.speedMul = 1 + this.perk('italian') * 0.05;
    a.leech = this.perk('vienna') * 0.03;
    ui.points.value = this.points;
    ui.level.value = this.level;
  }
  store() {
    const a = this.g.sim.player,
      s = this.s;
    if (!s || !a) return;
    if (a.alive && a.moveMode === 'ground' && a.body.grounded) s.pos = [a.pos.x, a.pos.y, a.pos.z];
    const { coins, ...inv } = a.inv;
    void coins;
    s.inv = inv;
    s.rarity = a.rarity;
    s.hour = this.g.world.sky.hour;
    this.g.save.touch();
  }

  // ---------------------------------------------------------------- rewards
  coins(n: number) {
    this.g.save.data.coins += n;
    ui.save.value++;
    this.g.save.touch();
  }
  elo(n: number) {
    const was = this.level,
      t = titleOf(this.s.elo);
    this.s.elo = Math.max(800, this.s.elo + n);
    ui.elo.value = this.s.elo;
    this.g.save.data.stats.best = Math.max(this.g.save.data.stats.best, this.s.elo);
    if (this.level > was) {
      this.stats(true);
      this.p.shield = Math.max(this.p.shield, 50);
      banner(
        `Level ${this.level}`,
        t !== titleOf(this.s.elo) ? `New title: ${titleOf(this.s.elo)}` : 'You have an opening to learn',
        '#ffd23f',
      );
      this.g.audio.play('levelup', null, 0.8);
      this.g.fx.tiles(this.p.pos.x, this.p.pos.z, 8, '#ffd76a', 1);
      this.g.fx.particles.emit({
        sprite: ['star', 'orb'],
        n: 30,
        at: this.p.centre(new THREE.Vector3()),
        box: 0.6,
        spray: 2.6,
        up: 3,
        life: 1.2,
        size: 0.32,
        color: '#fff0b0',
        color2: '#ffb52a',
        bright: 2,
      });
      this.hintT = 7;
    } else this.stats();
  }
  private reward(r: Reward, title: string) {
    const a = this.p;
    this.coins(r.coins);
    for (const [k, n] of Object.entries(r.items ?? {})) {
      const id = k as ItemId | MatId;
      a.inv[id] = Math.min(id in ITEMS ? ITEMS[id as ItemId].max : 500, a.inv[id] + n!);
    }
    if (r.arms && RARITIES.indexOf(r.arms) > RARITIES.indexOf(a.rarity)) {
      a.rarity = r.arms;
      toast(`${r.arms[0].toUpperCase()}${r.arms.slice(1)} arms`, '#ffd23f', 'A gift for services rendered');
    }
    toast(title, '#ffd23f', `+${r.coins} coins   +${r.elo} Elo`);
    this.g.audio.play('quest', null, 0.8);
    this.elo(r.elo);
  }

  // ---------------------------------------------------------------- quests
  get quest() {
    return QUESTS[this.s.quest];
  }
  get step(): Step | undefined {
    return this.quest?.steps[this.s.step];
  }
  private advance() {
    const q = this.quest;
    if (!q) return;
    this.s.step++;
    this.s.count = 0;
    if (this.hintT > 0) {
      this.hintT = 0;
      ui.hint.value = null;
    }
    if (this.s.step >= q.steps.length) {
      this.reward(q.reward, `${q.title} complete`);
      this.s.quest++;
      this.s.step = 0;
      const n = this.quest;
      if (n)
        setTimeout(() => {
          if (this.g.mode === this) banner(n.title, n.text, '#7fd8ff');
        }, 2600);
      else {
        this.s.done = true;
        banner('The board is yours', 'Every camp, shrine and boss will be set up again', '#ffd23f', 6000);
        this.s.bosses = [];
        this.party();
      }
    } else this.g.audio.play('step', null, 0.6);
    this.begin();
    this.view();
    this.store();
  }
  /** The story is over: paper and fireworks over the town for a while. */
  private party() {
    const g = this.g,
      later = (t: number, go: () => void) => g.sim.shots.later.push({ t, go });
    g.audio.play('victory', null, 0.9);
    for (let i = 0; i < 90; i++) later(0.4 + i * 0.13, () => confetti(g.fx, this.p.pos, 7, 7));
    for (let i = 0; i < 24; i++)
      later(0.6 + i * 0.5, () => {
        const a = g.rig.yaw + (R() - 0.5) * 1.5,
          d = 16 + R() * 14,
          p = new THREE.Vector3(this.p.pos.x + Math.sin(a) * d, this.p.pos.y + 7 + R() * 7, this.p.pos.z + Math.cos(a) * d);
        firework(g.fx, p, PAPER[i % 5], 1.2 + R() * 0.8);
        g.audio.play('firework', p, 0.8);
      });
  }
  /** Prepare the world for the current step. */
  private begin() {
    const s = this.step;
    for (const d of this.dummies) if (d.alive) this.g.sim.despawn(d);
    this.dummies = [];
    if (!s) return;
    if (s.do === 'camp') delete this.s.camps[s.id];
    if (s.do === 'boss' && this.s.bosses.includes(s.id)) {
      this.advance();
      return;
    }
    if (s.do === 'shrine' && this.s.shrines.includes(s.id)) {
      this.advance();
      return;
    }
    if (s.do === 'waves') this.wave = { n: 0, t: 0, on: false, squad: null };
  }
  /** Something happened that a quest might be waiting for. */
  private did(what: Step['do'], id = '') {
    const s = this.step;
    if (s && s.do === what && (!('id' in s) || s.id === id)) {
      const n = 'n' in s ? s.n : 1;
      this.s.count++;
      if (this.s.count >= n) this.advance();
      else this.view();
    }
    for (const f of FAVOURS)
      if (this.s.favours[f.id] === 1) {
        const t = f.steps[0];
        if (t.do === what && 'id' in t && t.id === id) {
          this.s.favours[f.id] = 2;
          toast(f.title, '#8dff9a', `Return to ${NPCS.find((n) => n.id === f.giver)!.name}`);
          this.g.audio.play('step', null, 0.6);
          this.view();
        }
      }
  }
  private keyed(t: string) {
    const l = KEY_LABEL[this.g.input.device === 'touch' ? 'kbm' : this.g.input.device];
    return this.g.input.device === 'touch'
      ? t.replace(/ \[\w+\]/g, '')
      : t.replace(/\[(\w+)\]/g, (_, k) => `[${l[k as keyof typeof l] ?? k}]`);
  }
  private view() {
    const q = this.quest;
    ui.quest.value = q
      ? {
          title: q.title,
          text: q.text,
          steps: q.steps.map((s, i) => ({
            text: this.keyed(s.text),
            done: i < this.s.step,
            now: i === this.s.step,
            count: 'n' in s && s.n > 1 && i === this.s.step && s.do !== 'waves' ? `${this.s.count}/${s.n}` : undefined,
          })),
        }
      : null;
    ui.side.value = FAVOURS.filter((f) => this.s.favours[f.id] === 1 || this.s.favours[f.id] === 2).map((f) => ({
      title: f.title,
      text: this.s.favours[f.id] === 2 ? `Return to ${NPCS.find((n) => n.id === f.giver)!.name}` : f.steps[0].text,
    }));
    const st = this.step;
    for (const [id, a] of this.npcs) {
      const f = this.favour(id);
      a.data.quest =
        st?.do === 'talk' && st.who === id ? '!' : f && this.s.favours[f.id] === 2 ? '?' : f && !this.s.favours[f.id] ? '!' : null;
      a.data.side = !(st?.do === 'talk' && st.who === id);
    }
  }
  private favour(id: NpcId) {
    return FAVOURS.find((f) => f.giver === id && f.after <= this.s.quest && (this.s.favours[f.id] ?? 0) < 3);
  }
  /** Where a step happens. */
  target(s: Step | undefined): { x: number; z: number } | null {
    if (!s) return null;
    switch (s.do) {
      case 'talk':
        return this.npcs.get(s.who)?.pos ?? null;
      case 'shop':
        return this.npcs.get('patzer')?.pos ?? null;
      case 'camp':
        return CAMPS.find((c) => c.id === s.id) ?? null;
      case 'boss':
        return BOSSES.find((b) => b.id === s.id) ?? null;
      case 'shrine':
        return SHRINES.find((x) => x.id === s.id) ?? null;
      case 'waves':
        return POI.tilted;
      case 'reach':
        return POI[s.place];
      case 'dummies':
        return { x: 91, z: 248 };
      case 'open': {
        const c = this.g.loot.chests.filter((k) => !k.opened).sort((a, b) => this.p.dist(a.pos) - this.p.dist(b.pos))[0];
        return c ? c.pos : null;
      }
      default:
        return null;
    }
  }

  // ---------------------------------------------------------------- talking
  private talk(a: Actor) {
    const id = a.data.npc as NpcId | undefined;
    if (!id) {
      this.say(a, [CHATTER[Math.floor(R() * CHATTER.length)]]);
      return;
    }
    const n = NPCS.find((x) => x.id === id)!,
      s = this.step;
    if (s?.do === 'talk' && s.who === id) {
      this.say(
        a,
        s.lines.map((l) => (l === '@piece' ? PIECE_LESSON[this.p.piece] : l)),
        () => this.advance(),
      );
      return;
    }
    const f = this.favour(id);
    if (f && this.s.favours[f.id] === 2) {
      this.say(a, FAVOUR_LINES[f.id].done, () => {
        this.s.favours[f.id] = 3;
        this.reward(f.reward, `${f.title} complete`);
        this.view();
      });
      return;
    }
    if (f && !this.s.favours[f.id]) {
      this.say(a, FAVOUR_LINES[f.id].ask, undefined, [
        { label: FAVOUR_LINES[f.id].yes, go: () => this.accept(f.id) },
        { label: 'Not now', go: () => {} },
      ]);
      return;
    }
    const line = n.chat[Math.floor(R() * n.chat.length)];
    if (id === 'patzer') {
      if (this.s.quest >= 2) {
        this.endTalk();
        this.g.openOverlay('shop');
      } else this.say(a, ['We open once Grandpa Zugzwang says the road is safe, darling. He is very strict about openings.']);
      return;
    }
    this.say(a, [line]);
  }
  private accept(id: string) {
    const f = FAVOURS.find((x) => x.id === id)!;
    this.s.favours[id] = 1;
    const t = f.steps[0];
    toast(f.title, '#8dff9a', t.text);
    if (t.do === 'camp') delete this.s.camps[t.id];
    if (t.do === 'shrine' && this.s.shrines.includes(t.id)) this.s.favours[id] = 2;
    if (t.do === 'reach' && t.seconds) this.raceT = t.seconds;
    this.view();
    this.store();
  }
  private say(a: Actor, lines: string[], done?: () => void, options?: { label: string; go: () => void }[]) {
    const g = this.g,
      p = this.p;
    let i = 0;
    g.player.frozen = true;
    g.input.enabled = false;
    ui.overlay.value = 'dialogue';
    a.data.talking = true;
    this.talkT = 0.25;
    p.intent.fire = false;
    const d = Math.max(1.2, a.dist(p.pos)),
      dx = (p.pos.x - a.pos.x) / d,
      dz = (p.pos.z - a.pos.z) / d;
    const h = a.height;
    p.stow = true;
    p.yaw = Math.atan2(-dx, -dz);
    const look_ = new THREE.Vector3(a.pos.x, a.pos.y + h * 0.76, a.pos.z);
    // over the shoulder, on whichever side has room
    for (const [side, far] of [
      [1, 1.75],
      [-1, 1.75],
      [1, 0.9],
      [-1, 0.9],
    ]) {
      const r = Math.max(1.5, d) + far,
        pos = new THREE.Vector3(a.pos.x + dx * r + dz * 1.12 * side, a.pos.y + h * 0.86, a.pos.z + dz * r - dx * 1.12 * side);
      if (!g.world.physics.clear(look_, pos)) continue;
      g.rig.shot = { pos, look: look_.clone().add(new THREE.Vector3(-dz * 0.3 * side, 0, dx * 0.3 * side)), fov: 38 };
      break;
    }
    if (options) g.input.release();
    const show = () => {
      const last = i === lines.length - 1;
      ui.dialogue.value = {
        who: a.name,
        piece: a.piece,
        text: lines[i],
        more: !last,
        options:
          last && options
            ? options.map((o) => ({
                label: o.label,
                go: () => {
                  this.endTalk();
                  o.go();
                },
              }))
            : undefined,
        next: () => {
          if (this.talkT > 0) return;
          this.talkT = 0.18;
          if (!last) {
            i++;
            show();
            g.audio.play('page', null, 0.4);
          } else if (!options) {
            this.endTalk();
            done?.();
          }
        },
      };
    };
    show();
    g.audio.play('talk', a.pos, 0.6);
  }
  private endTalk() {
    const g = this.g;
    ui.dialogue.value = null;
    this.p.stow = false;
    for (const a of [...this.npcs.values(), ...this.villagers]) a.data.talking = false;
    g.rig.shot = null;
    if (ui.overlay.value === 'dialogue') ui.overlay.value = null;
    g.play();
  }

  // ---------------------------------------------------------------- shop, openings and travel
  price(id: string) {
    const x = SHOP.find((y) => y.id === id)!;
    return this.step?.do === 'shop' ? Math.round(x.price / 2) : x.price;
  }
  buy(id: string): string | null {
    const x = SHOP.find((y) => y.id === id)!,
      a = this.p,
      c = this.price(id);
    if (this.g.save.data.coins < c) return 'Not enough coins';
    if (x.item && a.inv[x.item] >= ITEMS[x.item].max) return 'Your bag is full of those';
    if (x.arms && RARITIES.indexOf(x.arms) <= RARITIES.indexOf(a.rarity)) return 'You already have better arms';
    this.coins(-c);
    if (x.item) a.inv[x.item]++;
    if (x.arms) a.rarity = x.arms;
    if (x.mats) {
      a.inv.wood = Math.min(500, a.inv.wood + 60);
      a.inv.stone = Math.min(500, a.inv.stone + 40);
      a.inv.marble = Math.min(500, a.inv.marble + 20);
    }
    this.g.audio.play('buy', null, 0.8);
    this.did('shop');
    this.store();
    return null;
  }
  learn(id: PerkId) {
    if (this.points <= 0 || this.perk(id) >= PERK_MAX) return false;
    this.s.perks[id] = this.perk(id) + 1;
    this.stats();
    this.g.audio.play('perk', null, 0.8);
    this.g.save.touch();
    ui.save.value++;
    return true;
  }
  forget() {
    this.s.perks = {};
    this.stats();
    this.g.audio.play('ui_close', null, 0.6);
    this.g.save.touch();
    ui.save.value++;
  }
  canTravel() {
    return this.combatT <= 0 && this.p.alive && !this.shrine?.active;
  }
  travel(id: string) {
    if (!this.canTravel()) return false;
    const q = POI[id];
    this.g.closeOverlay();
    ui.fade.value = 1;
    setTimeout(() => {
      if (this.g.mode !== this) return;
      this.fall(q.x + 6, q.z + Math.min(60, q.r + 12), 120);
      ui.fade.value = 0;
    }, 420);
    return true;
  }
  /** Put the player in the sky above a point. */
  private fall(x: number, z: number, up: number) {
    const g = this.g,
      a = this.p,
      y = Math.max(0, g.world.island.field.at(x, z));
    a.pos.set(x, y + up, z);
    a.vel.set(0, -4, 0);
    a.moveMode = 'dive';
    a.body.grounded = false;
    a.motion = null;
    a.fallFrom = y;
    g.rig.yaw = Math.PI;
    g.rig.pitch = -0.75;
    g.rig.snap(a);
    a.yaw = Math.PI;
    g.player.setMode('weapon');
    ui.hint.value = this.keyed(
      g.input.device === 'touch'
        ? 'Steer with the stick. Tap jump to open the glider.'
        : `Steer with ${g.input.device === 'pad' ? 'the left stick' : '[W] [A] [S] [D]'}. [jump] opens the glider.`,
    );
    g.play();
    this.drop = Math.max(this.drop, 0.5);
  }

  // ---------------------------------------------------------------- captures
  private killed(t: Actor, src: Actor | null) {
    const g = this.g;
    if (t === this.p) {
      this.deadT = 2.4;
      g.slow(0.35, 0.9);
      g.audio.play('defeat', null, 0.7);
      ui.dead.value = { by: src?.name ?? 'the island', t: 0 };
      this.combatT = 0;
      g.save.data.stats.captures += 0;
      return;
    }
    const mine = src && (src === this.p || src.data.owner === this.p.id);
    if (t.kind === 'enemy' && t.data.dummy) {
      if (mine) this.did('dummies');
      return;
    }
    if (t.kind === 'boss') {
      this.beaten(t);
      return;
    }
    if (t.kind !== 'enemy' || !mine) return;
    const cap = t.name.endsWith('Captain');
    g.save.data.stats.captures++;
    if (!t.data.wave || R() < 0.5) g.loot.burst(t.pos.clone(), foeDrops(t.level, cap, this.perk('queensgambit') * 0.12));
    this.elo(Math.round((2 + t.level * 0.55) * (cap ? 3 : 1)));
  }
  private beaten(t: Actor) {
    const g = this.g,
      info = BOSSES.find((b) => b.id === t.data.boss)!;
    const first = !this.s.bosses.includes(info.id);
    if (first) this.s.bosses.push(info.id);
    this.bosses.delete(info.id);
    this.bossId = -1;
    ui.boss.value = null;
    g.slow(0.25, 1.1);
    bark(info.name, info.lines.lose, 5200);
    banner(`${info.name} captured`, `+${info.reward.coins} coins   +${info.reward.elo} Elo`, '#ffd23f', 5200);
    g.audio.play('victory', null, 0.8);
    this.coins(info.reward.coins);
    this.elo(info.reward.elo);
    const at = t.pos.clone();
    g.fx.explosion(t.centre(new THREE.Vector3()), 6, t.skin.shot.color, t.skin.shot.color2);
    g.fx.tiles(at.x, at.z, 18, '#ffd76a', 1.4);
    for (let i = 0; i < 6; i++)
      g.sim.shots.later.push({ t: 0.3 + i * 0.16, go: () => g.loot.drop({ kind: 'coins', n: 20 }, at.clone().setY(at.y + 1), 1.6) });
    g.sim.shots.later.push({
      t: 1.2,
      go: () => {
        g.loot.burst(at, [
          { kind: 'item', id: 'big', n: 1 },
          { kind: 'item', id: 'med', n: 2 },
          { kind: 'arms', rarity: t.level > 12 ? 'legendary' : t.level > 8 ? 'epic' : 'rare' },
        ]);
      },
    });
    for (const a of g.sim.actors)
      if (a.data.add === info.id && a.alive)
        g.sim.shots.later.push({
          t: 0.4 + R(),
          go: () => {
            if (a.alive) g.sim.kill(a, null);
          },
        });
    if (info.reward.skin && g.save.unlock(info.reward.skin))
      setTimeout(() => {
        toast('Skin unlocked', '#ff9d2e', 'Find it in the locker');
        g.audio.play('unlock', null, 0.8);
      }, 3000);
    this.did('boss', info.id);
    this.view();
    this.store();
  }
  /** Back to the nearest safe town after being captured. */
  respawn() {
    const g = this.g,
      a = this.p;
    let best = 'landing',
      bd = 1e9;
    for (const id of TOWNS)
      if (this.s.places.includes(id) || id === 'landing') {
        const d = Math.hypot(POI[id].x - a.pos.x, POI[id].z - a.pos.z);
        if (d < bd) {
          bd = d;
          best = id;
        }
      }
    ui.fade.value = 1;
    ui.dead.value = null;
    ui.overlay.value = null;
    this.deadT = -1;
    setTimeout(() => {
      if (g.mode !== this) return;
      const q = POI[best],
        s = g.nav.nearest(q.x + (best === 'landing' ? 0 : 4), q.z + 9) ?? q;
      a.pos.set(s.x, g.world.physics.floor(s.x, g.world.island.field.at(s.x, s.z) + 1, s.z, 2, 3) + 0.05, s.z);
      if (a.data.promoted) {
        const o = a.data.was as [PieceId, string];
        a.data.promoted = false;
        a.data.until = 0;
        g.sim.transform(a, o[0], o[1]);
      }
      g.sim.revive(a);
      this.stats(true);
      a.shield = 50;
      a.tool = 'weapon';
      g.player.building = false;
      g.rig.snap(a);
      g.rig.pitch = -0.1;
      for (const b of this.bosses.values()) {
        const t = b.a_;
        t.hp = t.maxHp;
        t.pos.copy(t.home);
        b.state = 'idle';
        b.target = null;
        b.active = false;
        b.phase = 0;
      }
      ui.fade.value = 0;
      g.play();
    }, 450);
  }

  // ---------------------------------------------------------------- places on the map
  interactables(): Interactable[] {
    const out: Interactable[] = [],
      { sim, loot, world } = this.g,
      p = sim.player;
    if (!p || !p.alive || p.moveMode === 'dive' || p.moveMode === 'glide' || ui.overlay.value) return out;
    for (const a of sim.actors)
      if (a.kind === 'npc' && a.dist(p.pos) < 2.9)
        out.push({
          pos: a.pos,
          r: 2.9,
          label:
            a.data.npc === 'patzer' && !a.data.quest && this.s.quest >= 2
              ? 'Browse the Pawn Shop'
              : `Talk to ${a.name === 'Villager' ? 'a villager' : a.name}`,
          rank: a.data.quest ? 2 : a.data.npc ? 1 : 0,
          use: () => this.talk(a),
        });
    const c = loot.nearestChest(p.pos, 2.5);
    if (c)
      out.push({
        pos: c.pos,
        r: 2.5,
        label: 'Open chest',
        rank: 1,
        hold: 0.35,
        use: () => loot.open(c, p, chestTable(c.tier, this.perk('queensgambit') * 0.15)),
      });
    for (const s of SHRINES) {
      const d = Math.hypot(s.x - p.pos.x, s.z - p.pos.z);
      if (d < 6.6)
        out.push({
          pos: v.set(s.x, p.pos.y, s.z).clone(),
          r: 6.6,
          label: this.s.shrines.includes(s.id) ? 'Play another puzzle' : 'Study the board',
          use: () => this.openShrine(s.id),
        });
    }
    for (const it of world.scenery.items)
      if (it.name === 'campfire' && !it.dead && Math.abs(it.x - p.pos.x) < 2.6 && Math.abs(it.z - p.pos.z) < 2.6 && this.combatT <= 0)
        out.push({ pos: v.set(it.x, p.pos.y, it.z).clone(), r: 2.6, label: 'Rest by the fire', hold: 0.7, use: () => this.rest() });
    return out;
  }
  private rest() {
    const g = this.g,
      a = this.p;
    ui.fade.value = 1;
    g.audio.play('rest', null, 0.7);
    setTimeout(() => {
      if (g.mode !== this) return;
      a.hp = a.maxHp;
      a.shield = Math.max(a.shield, 50);
      a.status.clear();
      const h = g.world.sky.hour;
      g.world.sky.setHour(h > 5 && h < 17 ? 19.2 : 7.6);
      g.world.sky.environment(g.renderer.gl, g.world.scene, true);
      toast('Rested', '#7dffb0', h > 5 && h < 17 ? 'You wait until evening' : 'You wait until morning');
      this.store();
      ui.fade.value = 0;
    }, 700);
  }
  private openShrine(id: string) {
    const g = this.g;
    const list = puzzlesFor(id),
      solved = this.s.shrines.includes(id);
    if (!this.shrine || this.shrine.id !== id || this.shrine.solved) {
      this.shrine?.dispose();
      const n = (g.save.data.stats.puzzles + Number(id[1])) % list.length;
      this.shrine = new ShrineBoard(g, id, list[solved ? n : 0], (tries) => this.shrineDone(id, solved, tries));
    }
    ui.overlay.value = 'shrine';
    g.input.enabled = false;
    g.player.frozen = true;
    g.input.release();
    this.shrine.open();
    g.audio.play('shrine', null, 0.6);
  }
  private shrineDone(id: string, again: boolean, tries: number) {
    const g = this.g;
    g.save.data.stats.puzzles++;
    if (!again) {
      this.s.shrines.push(id);
      this.coins(200);
      toast('Shrine solved', '#58e0c8', '+1 opening point   +200 coins');
      this.elo(tries ? 40 : 60);
      this.did('shrine', id);
    } else {
      this.coins(40);
      this.elo(8);
      toast('Solved', '#58e0c8', '+40 coins');
    }
    this.stats();
    this.store();
    g.sim.shots.later.push({
      t: 2.6,
      go: () => {
        if (this.shrine?.active) this.closeShrine();
      },
    });
  }
  closeShrine() {
    this.shrine?.close();
    if (ui.overlay.value === 'shrine') ui.overlay.value = null;
    this.g.play();
  }
  /** Puzzles without a mouse: move over the board, press to choose. */
  private seek(dt: number) {
    const i = this.g.input,
      { x, y } = i.nav,
      d = `${x},${y}`;
    this.seekT -= dt;
    if (d !== this.seekD) {
      this.seekD = d;
      this.seekT = 0.34;
      if (x || y) this.shrine!.nudge(x, y);
    } else if ((x || y) && this.seekT <= 0) {
      this.seekT = 0.13;
      this.shrine!.nudge(x, y);
    }
    if (i.pressed('jump') && this.t - this.fire > 0.4) this.shrine!.press();
  }
  private seekT = 0;
  private seekD = '0,0';
  shrineClick(x: number, y: number) {
    this.shrine?.click(this.shrine.square(x, y));
  }
  shrineHover(x: number, y: number) {
    return this.shrine?.point(this.shrine.square(x, y)) ?? false;
  }
  markers(): Marker[] {
    const out: Marker[] = [],
      s = this.s;
    const t = this.target(this.step);
    for (const c of CAMPS)
      if (this.p.dist(c) < 170 || s.camps[c.id] || (this.step?.do === 'camp' && this.step.id === c.id))
        out.push({ x: c.x, z: c.z, icon: 'camp', label: 'Ebony camp', dim: !!s.camps[c.id] });
    for (const x of SHRINES)
      out.push({
        x: x.x,
        z: x.z,
        icon: 'shrine',
        label: s.shrines.includes(x.id) ? 'Shrine, solved' : 'Puzzle shrine',
        dim: s.shrines.includes(x.id),
      });
    for (const b of BOSSES)
      if (!s.bosses.includes(b.id) && (s.places.includes(b.place) || (this.step?.do === 'boss' && this.step.id === b.id)))
        out.push({ x: b.x, z: b.z, icon: 'boss', label: b.name });
    const pz = this.npcs.get('patzer');
    if (pz) out.push({ x: pz.pos.x, z: pz.pos.z, icon: 'shop', label: 'Pawn Shop' });
    for (const a of this.npcs.values()) if (a.data.quest && a.data.side) out.push({ x: a.pos.x, z: a.pos.z, icon: 'talk', label: a.name });
    for (const f of FAVOURS)
      if (s.favours[f.id] === 1) {
        const q = this.target(f.steps[0]);
        if (q) out.push({ x: q.x, z: q.z, icon: 'side', label: f.title, near: true });
      }
    if (t) out.push({ x: t.x, z: t.z, icon: 'quest', label: this.quest?.title, near: true });
    return out;
  }

  // ---------------------------------------------------------------- frame
  update(dt: number) {
    const g = this.g,
      { sim, input } = g,
      a = this.p;
    if (!a) return;
    this.t += dt;
    if (this.talkT > 0) this.talkT -= dt;
    if (ui.dialogue.value) {
      if (input.pressed('interact') || input.pressed('jump') || (input.pressed('fire') && !ui.dialogue.value.options))
        ui.dialogue.value.next();
    }
    if (this.shrine) this.shrine.update(dt);
    if (ui.overlay.value === 'shrine' && this.shrine?.active && input.device !== 'touch') this.seek(dt);
    if (
      ui.overlay.value === 'shrine' &&
      (input.pressed('pause') || input.pressed('interact') || (input.device === 'pad' && input.pressed('crouch'))) &&
      this.shrine?.active &&
      !this.shrine.solved &&
      this.t - this.fire > 0.4
    )
      this.closeShrine();
    if (ui.overlay.value !== 'shrine') this.fire = this.t;
    const sky = g.world.sky;
    sky.setHour(sky.hour + dt / 46);
    if (this.drop > 0 && a.moveMode === 'glide' && ui.hint.value) ui.hint.value = null;
    if (this.drop > 0 && a.body.grounded) {
      this.drop = 0;
      ui.hint.value = null;
      if (this.s.quest === 0 && this.s.step === 0) {
        banner(QUESTS[0].title, 'Find Grandpa Zugzwang by the golden pawn', '#7fd8ff');
        ui.hint.value = this.keyed(
          input.device === 'touch'
            ? 'Follow the marker'
            : `Move with ${input.device === 'pad' ? 'the left stick' : '[W] [A] [S] [D]'}, sprint with [sprint], talk with [interact]`,
        );
        this.hintT = 9;
      }
    }
    if (this.hintT > 0) {
      this.hintT -= dt;
      if (this.hintT <= 0) {
        ui.hint.value = null;
      }
    }
    this.slowT -= dt;
    if (this.slowT <= 0) {
      this.slowT = 0.35;
      this.stream();
      this.places();
      this.tutorial();
      this.music();
      sim.regrow(150, 90);
    }
    this.bossFrame(dt);
    this.waves(dt);
    this.race(dt);
    this.cinema(dt);
    // out of combat: health returns slowly, shield too with the right opening
    this.combatT -= dt;
    for (const o of sim.actors)
      if (
        o.alive &&
        (o.kind === 'enemy' || o.kind === 'boss') &&
        o.brain instanceof Soldier &&
        o.brain.state === 'combat' &&
        o.brain.target &&
        (o.brain.target === a || o.brain.target.data.owner === a.id)
      ) {
        this.combatT = 4;
        break;
      }
    if (a.lastHurt < 3) this.combatT = Math.max(this.combatT, 3);
    ui.combat.value = this.combatT > 0;
    if (a.alive && a.lastHurt > 7) {
      this.regen += dt;
      if (this.regen > 0.5) {
        this.regen = 0;
        if (a.hp < a.maxHp) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.02);
        const ki = this.perk('kingsindian');
        if (ki && a.shield < a.maxShield * 0.34 * ki) a.shield = Math.min(a.maxShield, a.shield + ki * 1.5);
      }
    }
    if (this.deadT > 0) {
      this.deadT -= dt;
      if (this.deadT <= 0) {
        g.openOverlay('dead', false);
      }
    }
    this.saveT -= dt;
    if (this.saveT <= 0) {
      this.saveT = 8;
      this.store();
      g.save.data.stats.time += 8;
    }
    this.waypoints();
  }
  private waypoints() {
    const f = this.g.world.island.field,
      l = this.g.overlay.waypoints;
    l.length = 0;
    const add = (t: { x: number; z: number } | null, color: string, icon: string, up = 3.2) => {
      if (t) l.push({ x: t.x, z: t.z, y: Math.max(0, f.at(t.x, t.z)) + up, color, icon, label: '' });
    };
    if (ui.overlay.value || this.cine) return;
    const s = this.step;
    if (!(s?.do === 'boss' && this.bossId >= 0)) add(this.target(s), '#ffd23f', '!');
    for (const x of FAVOURS) {
      const st = this.s.favours[x.id];
      if (st === 1) add(this.target(x.steps[0]), '#8dff9a', '!');
      else if (st === 2) add(this.npcs.get(x.giver)?.pos ?? null, '#8dff9a', '?');
    }
  }
  /** Bring guards in and out as the player travels. */
  private stream() {
    const g = this.g,
      p = this.p,
      now = Date.now();
    for (const o of this.posts) {
      const d = Math.hypot(o.x - p.pos.x, o.z - p.pos.z),
        done = this.s.camps[o.id];
      if (done && now - done > 720000 && d > 220) delete this.s.camps[o.id];
      if (!o.squad && !this.s.camps[o.id] && d < 135) {
        const q: Squad = (o.squad = { id: o.id, members: [], x: o.x, z: o.z, r: o.r, alarm: 0 });
        o.roster.forEach((pc, i) => {
          const an = (i / o.roster.length) * 6.283 + o.x,
            r = 2.5 + (i % 3) * 2.2;
          spawnFoe(g, pc, o.level + (i % 2), o.x + Math.sin(an) * r, o.z + Math.cos(an) * r, q, o.captain && i === o.roster.length - 2);
        });
      } else if (o.squad) {
        const alive = o.squad.members.filter((m) => m.alive);
        if (!alive.length) {
          o.squad = null;
          this.s.camps[o.id] = now;
          if (o.camp) {
            const e = 18 + o.level * 2;
            banner('Camp cleared', `${squareName(o.x, o.z)}   +${40 + o.level * 12} coins`, '#8dff9a');
            this.coins(40 + o.level * 12);
            this.elo(e);
            g.audio.play('clear', null, 0.8);
            this.did('camp', o.id);
          }
          this.store();
        } else if (d > 200 && !alive.some((m) => (m.brain as Soldier).state === 'combat')) {
          for (const m of o.squad.members) if (!m.removed) g.sim.despawn(m);
          o.squad = null;
        }
      }
    }
    for (const b of BOSSES) {
      const d = Math.hypot(b.x - p.pos.x, b.z - p.pos.z),
        has = this.bosses.has(b.id);
      if (!has && !this.s.bosses.includes(b.id) && d < 125) {
        if (b.id === 'ebonezer' && !this.s.bosses.includes('desperado') && !this.s.done && this.s.quest < 7) {
          if (d < 36 && this.bonusT < this.t) {
            this.bonusT = this.t + 40;
            toast('The throne is empty', '#ff9a8a', 'Queen Desperado has the key to the inner court');
          }
          continue;
        }
        this.raiseBoss(b);
      } else if (has && d > 210) {
        g.sim.despawn(this.bosses.get(b.id)!.a_);
        this.bosses.delete(b.id);
      }
    }
    const st = this.step;
    if (st?.do === 'dummies' && this.dummies.length === 0 && Math.hypot(91 - p.pos.x, 248 - p.pos.z) < 70) {
      for (let i = 0; i < 3; i++) {
        const o = g.sim.spawn(
          {
            kind: 'enemy',
            name: 'Training Pawn',
            piece: 'pawn',
            team: 2,
            look: look(
              {
                skin: { color: '#d8b98a' },
                head: { color: '#c79a5a', color2: '#8a5a2c', pattern: 'wood', rough: 0.7 },
                clothA: { color: '#c79a5a', pattern: 'wood' },
                clothB: { color: '#a8763c' },
                leather: { color: '#6a4526' },
                metal: { color: '#8a6a40' },
                accent: { color: '#ff5a5a', glow: 1 },
              },
              '#5a3a1c',
              'round',
            ),
            hp: 0.42,
          },
          90 + (i % 2) * 5,
          241 + i * 6.2,
        );
        o.yaw = -Math.PI / 2;
        o.data.dummy = true;
        this.dummies.push(o);
      }
    }
  }
  private raiseBoss(b: BossInfo) {
    const g = this.g,
      s = g.nav.nearest(b.x, b.z, 14) ?? b;
    const a = g.sim.spawn(
      {
        kind: 'boss',
        name: b.name,
        piece: b.piece,
        skin: b.skin,
        team: 2,
        look: b.look,
        scale: b.scale,
        level: b.level,
        hp: b.hp,
        dmg: b.dmg,
      },
      s.x,
      s.z,
    );
    a.yaw = b.yaw;
    a.data.boss = b.id;
    a.data.keep = false;
    const q: Squad = { id: b.id, members: [a], x: s.x, z: s.z, r: 5, alarm: 0 };
    const br = new Boss(g.sim, g.nav, a, q);
    a.brain = br;
    br.onAttack = (n) => {
      a.data.attack = n;
      a.data.attackT = this.t + 2.4;
    };
    br.onPhase = (_b, n) => {
      bark(b.name, b.lines.phase[Math.min(1, n - 1)]);
      // a breather for getting this far
      g.loot.burst(a.pos.clone(), [
        { kind: 'item', id: b.level > 8 ? 'big' : 'mini', n: 1 },
        { kind: 'item', id: 'med', n: 1 },
      ]);
    };
    br.adds = (_b, n) => {
      const h = Math.ceil(b.adds.length / 2),
        l = n === 1 ? b.adds.slice(0, h) : b.adds.slice(h);
      // one squad, so the helpers take turns shooting
      const crew: Squad = { id: 'add', members: [], x: a.pos.x, z: a.pos.z, r: 6, alarm: 9, max: 1 };
      l.forEach((pc, i) => {
        const an = (i / l.length) * 6.28 + 1,
          e = spawnFoe(g, pc, Math.max(1, b.level - 5), a.pos.x + Math.sin(an) * 7, a.pos.z + Math.cos(an) * 7, crew);
        e.data.add = b.id;
        e.data.wave = true;
        const m = e.brain as Soldier;
        m.leash = 90;
        m.hunt(this.p);
        g.fx.tiles(e.pos.x, e.pos.z, 3, '#ff5a7a');
      });
    };
    this.bosses.set(b.id, br);
    this.bossSquads.set(b.id, q);
  }
  private bossFrame(dt: number) {
    this.bossId = -1;
    let best: Boss | null = null;
    for (const b of this.bosses.values()) {
      const a = b.a_;
      if (a.alive && b.active && a.dist(this.p.pos) < 70 && this.p.alive) best = b;
    }
    if (best) {
      const a = best.a_,
        info = BOSSES.find((x) => x.id === a.data.boss)!;
      this.bossId = a.id;
      if (!this.seenBoss.has(info.id)) {
        this.seenBoss.add(info.id);
        this.cine = { t: 0, boss: a, cue: 0 };
        best.hold = true;
        ui.film.value = true;
        clearBanners();
        bark(info.name, info.lines.spot, 5200);
        this.g.audio.play('bossintro', null, 0.9);
      }
      const k = Math.round((a.hp / a.maxHp) * 200) / 200,
        at = ((a.data.attackT as number) ?? 0) > this.t ? (a.data.attack as string) : '';
      const u = ui.boss.value;
      const open = a.has('open');
      if (!u || u.k !== k || u.phase !== best.phase || u.attack !== at || u.open !== open)
        ui.boss.value = { name: info.name, title: info.title, k, phase: best.phase, attack: at, open };
    } else if (ui.boss.value) {
      ui.boss.value = null;
    }
    void dt;
  }
  /** Short look at a boss when it first notices you. */
  private cinema(dt: number) {
    const c = this.cine,
      g = this.g;
    if (!c) return;
    c.t += dt;
    const a = c.boss;
    if (c.t > 2.6 || !a.alive || !this.p.alive) {
      this.cine = null;
      if (a.brain instanceof Boss) a.brain.hold = false;
      ui.film.value = false;
      g.rig.shot = null;
      g.player.frozen = !!ui.overlay.value;
      this.p.invulnerable = false;
      return;
    }
    const d = Math.max(1, a.dist(this.p.pos)),
      dx = (this.p.pos.x - a.pos.x) / d,
      dz = (this.p.pos.z - a.pos.z) / d,
      s = a.scale;
    g.player.frozen = true;
    this.p.invulnerable = true;
    // a battle cry, then a stamp that shakes the board
    if (c.cue === 0 && c.t > 0.3) {
      c.cue = 1;
      a.view?.gesture('call', 1.15);
    } else if (c.cue === 1 && c.t > 1.3) {
      c.cue = 2;
      a.view?.gesture('slam', 1.35);
    } else if (c.cue === 2 && c.t > 1.72) {
      c.cue = 3;
      g.fx.tiles(a.pos.x, a.pos.z, 11, a.skin.shot.color, 0.9);
      g.fx.dust(a.pos, 'dirt', 14, 2.2);
      g.fx.flash(a.pos.clone().setY(a.pos.y + 1.2), a.skin.shot.color, 60, 0.3);
      g.fx.onShake?.(a.pos, 0.6);
      g.sim.sfx('phase', a.pos, 0.6);
    }
    const pos = w
      .set(a.pos.x + dx * 3.6 * s + dz * (1.5 - c.t * 0.5) * s, a.pos.y + 0.9 * s, a.pos.z + dz * 3.6 * s - dx * (1.5 - c.t * 0.5) * s)
      .clone();
    pos.y = Math.max(pos.y, g.world.island.field.at(pos.x, pos.z) + 0.5);
    g.rig.shot = { pos, look: new THREE.Vector3(a.pos.x, a.pos.y + 1.35 * s, a.pos.z), fov: 42 };
  }
  private waves(dt: number) {
    const s = this.step,
      W = this.wave,
      g = this.g;
    if (s?.do !== 'waves') return;
    const d = Math.hypot(this.p.pos.x, this.p.pos.z);
    if (!W.on) {
      if (d < 34 && this.p.alive) {
        W.on = true;
        W.n = 0;
        W.t = 2.5;
        banner('Hold the fountain', 'Three waves are coming', '#ff8a6a');
      }
      return;
    }
    if (d > 95 || !this.p.alive) {
      for (const m of W.squad?.members ?? []) if (!m.removed) g.sim.despawn(m);
      W.on = false;
      W.squad = null;
      this.s.count = 0;
      if (this.p.alive) toast('You left the fountain', '#ff9a8a', 'Return to try again');
      this.view();
      return;
    }
    if (W.squad) {
      if (!W.squad.members.some((m) => m.alive)) {
        W.squad = null;
        W.n++;
        W.t = 5;
        this.s.count = W.n;
        if (W.n >= s.n) {
          this.s.count = s.n - 1;
          this.did('waves');
          banner('The center holds', 'Talk to Captain O’Long', '#8dff9a');
          g.audio.play('clear', null, 0.8);
          return;
        }
        g.audio.play('step', null, 0.6);
        toast(`Wave ${W.n} cleared`, '#8dff9a', 'More on the way');
        this.view();
      }
      return;
    }
    W.t -= dt;
    if (W.t > 0) return;
    const roster: PieceId[] = [
      ['pawn', 'pawn', 'pawn', 'knight', 'pawn'],
      ['pawn', 'pawn', 'bishop', 'knight', 'rook', 'pawn'],
      ['pawn', 'knight', 'bishop', 'rook', 'queen', 'pawn', 'pawn'],
    ][Math.min(2, W.n)] as PieceId[];
    const q: Squad = (W.squad = { id: 'wave', members: [], x: 0, z: 0, r: 10, alarm: 9 });
    const gate = [
      [0, -58],
      [62, 0],
      [-60, 0],
      [0, 60],
    ][(W.n * 2 + 1) % 4];
    roster.forEach((pc, i) => {
      const e = spawnFoe(g, pc, 5 + W.n, gate[0] + ((i % 3) - 1) * 3, gate[1] + Math.floor(i / 3) * 3 - 3, q, i === 3 && W.n === 2);
      const b = e.brain as Soldier;
      b.leash = 160;
      b.hunt(this.p);
      b.sight = 80;
      e.data.wave = true;
    });
    banner(
      `Wave ${W.n + 1}`,
      `Coming from the ${gate[1] < 0 ? 'north' : gate[0] > 0 ? 'east' : gate[0] < 0 ? 'west' : 'south'}`,
      '#ff8a6a',
      2600,
    );
    g.audio.play('horn', null, 0.8);
  }
  private race(dt: number) {
    const f = FAVOURS[0];
    if (this.s.favours[f.id] !== 1) {
      if (ui.storm.value?.text === f.title) ui.storm.value = null;
      return;
    }
    if (this.raceT <= 0) {
      delete this.s.favours[f.id];
      this.view();
      return;
    }
    this.raceT -= dt;
    const t = Math.ceil(this.raceT);
    if (ui.storm.value?.t !== t) ui.storm.value = { text: f.title, t, danger: t < 12 };
    if (Math.hypot(this.p.pos.x - POI.fields.x, this.p.pos.z - POI.fields.z) < POI.fields.r) {
      ui.storm.value = null;
      this.s.favours[f.id] = 2;
      toast('Delivered', '#8dff9a', 'Return to Blitz');
      this.g.audio.play('step', null, 0.7);
      this.view();
    } else if (this.raceT <= 0) {
      ui.storm.value = null;
      delete this.s.favours[f.id];
      toast('Flag fell', '#ff9a8a', 'Blitz will let you try again');
      this.view();
    }
  }
  private places() {
    const p = this.p.pos;
    for (const q of POIS)
      if (Math.hypot(p.x - q.x, p.z - q.z) < q.r + 8) {
        // still in the air counts as passing over, so look again after the landing
        if (this.place === q.id && (this.drop > 0 || this.s.places.includes(q.id))) return;
        this.place = q.id;
        if (!this.s.places.includes(q.id) && this.drop <= 0) {
          this.s.places.push(q.id);
          banner(q.name, q.text, '#ffffff', 4200);
          if (this.s.places.length > 1) this.elo(10);
          this.g.audio.play('discover', null, 0.6);
        }
        return;
      }
    this.place = '';
  }
  /** Teach controls while they matter. */
  private tutorial() {
    const s = this.step;
    if (this.s.quest !== 0 || this.hintT > 0 || this.drop > 0) return;
    const p = this.p,
      t = this.g.input.device === 'touch';
    const h =
      s?.do === 'dummies' && Math.hypot(91 - p.pos.x, 248 - p.pos.z) < 34
        ? t
          ? 'Tap fire to shoot. Q and F are your abilities.'
          : 'Shoot with [fire], aim with [aim]. [q] and [f] are your abilities.'
        : s?.do === 'build'
          ? t
            ? 'Tap build, then fire to place.'
            : '[build] to build, [i1] [i2] [i3] for wall, floor and ramp, [fire] to place. [pickaxe] swings the pickaxe for more materials.'
          : null;
    const k = h ? this.keyed(h) : null;
    if (ui.hint.value !== k) ui.hint.value = k;
  }
  private music() {
    const h = this.g.world.sky.hour,
      night = h < 6 || h > 20;
    const t = this.bossId >= 0 ? 'boss' : this.combatT > 0 ? 'battle' : TOWNS.includes(this.place) ? 'town' : 'explore';
    this.g.audio.music(t);
    const p = this.p,
      air = p.moveMode === 'glide' || p.moveMode === 'dive' || p.pos.y > 62;
    const sea = p.pos.y < 6 && this.g.world.island.field.at(p.pos.x, p.pos.z) < 3.2;
    this.g.audio.ambience(air ? 'wind' : sea ? 'sea' : night ? 'night' : 'day', 0.6);
  }
}
void foeHp;
