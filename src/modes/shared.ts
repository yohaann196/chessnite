import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { Ally, Soldier, type Squad } from '../ai/soldier';
import type { Game } from '../core/game';
import { look } from '../data/skins';
import type { PieceId, PieceLook } from '../data/types';
import { rollRarity, type Drop } from './loot';

/** The Ebony army: dark pieces with plum and crimson cloth, bronze trim and red eyes, so they read against any background. */
const CLOTH: Record<PieceId, [string, string]> = {
  pawn: ['#5a2f6e', '#93304a'],
  knight: ['#3f3a78', '#8f2d4e'],
  bishop: ['#6a2a5e', '#b0483c'],
  rook: ['#4a3a5a', '#7a2440'],
  queen: ['#7a1f58', '#c23a5a'],
  king: ['#4a1a2a', '#a02030'],
};
const looks = new Map<string, PieceLook>();
export function armyLook(piece: PieceId, captain = false): PieceLook {
  const k = piece + captain;
  let l = looks.get(k);
  if (!l) {
    const [a, b] = CLOTH[piece];
    l = look(
      {
        skin: { color: '#3a3044' },
        head: { color: '#2b2634', color2: '#6d6280', pattern: 'marble', rough: 0.22 },
        clothA: { color: a },
        clothB: { color: b },
        leather: { color: '#2c2230' },
        metal: { color: captain ? '#f0b040' : '#b07a48', metal: 1, rough: 0.36 },
        cape: { color: captain ? '#c8323e' : b },
        accent: { color: '#ff5a5a', glow: 2.6 },
      },
      '#ff5a4a',
      'angry',
      captain ? '#ff8a5a' : '#ff6a86',
    );
    looks.set(k, l);
  }
  return l;
}
const NAMES: Record<PieceId, string> = {
  pawn: 'Ebony Pawn',
  knight: 'Ebony Knight',
  bishop: 'Ebony Bishop',
  rook: 'Ebony Rook',
  queen: 'Ebony Queen',
  king: 'Ebony King',
};
/** Health and damage of an enemy relative to a player of the same piece. */
export const foeHp = (level: number, piece: PieceId) => (piece === 'pawn' ? 0.55 : piece === 'rook' ? 0.8 : 0.72) + level * 0.075;
export const foeDmg = (level: number) => 0.2 + level * 0.028;

export function spawnFoe(g: Game, piece: PieceId, level: number, x: number, z: number, squad: Squad, captain = false): Actor {
  const p = g.nav.nearest(x, z, 12) ?? { x, z };
  const a = g.sim.spawn(
    {
      kind: 'enemy',
      name: captain ? `${NAMES[piece]} Captain` : NAMES[piece],
      piece,
      team: 2,
      look: armyLook(piece, captain),
      level,
      scale: captain ? 1.22 : 1,
      hp: foeHp(level, piece) * (captain ? 1.9 : 1),
      dmg: foeDmg(level) * (captain ? 1.2 : 1),
    },
    p.x,
    p.z,
  );
  a.speedMul = 0.82;
  a.reloadMul = 0.8;
  a.yaw = Math.random() * 6.28;
  a.brain = new Soldier(g.sim, g.nav, a, squad);
  squad.members.push(a);
  return a;
}

/** Fighters called up by abilities: the King's guards and the Bone King's skeletons. */
export function raiseHandler(g: Game) {
  return (owner: Actor, at: THREE.Vector3) => {
    const { sim } = g,
      guard = at.y < -900;
    if (!guard && sim.actors.filter((a) => a.data.owner === owner.id && a.alive && a.data.bones).length >= 2) return;
    if (guard) {
      for (const o of sim.actors.filter((a) => a.data.owner === owner.id && a.data.guard && a.alive))
        if (o.age > 1) (o.brain as Ally).ttl = 0;
    }
    const sk = owner.skin.id;
    const own = owner.look.slots;
    const l = guard
      ? { ...owner.look, slots: { ...owner.look.slots, clothA: own.clothB, cape: own.cape } }
      : look(
          {
            skin: { color: '#e6e2d0' },
            head: { color: '#efead8', color2: '#b9b195', pattern: 'marble', rough: 0.6 },
            clothA: { color: '#3a3a40' },
            clothB: { color: '#24402c' },
            leather: { color: '#4a4436' },
            metal: { color: '#8a8a80', metal: 1, rough: 0.6 },
            accent: { color: '#8dff6a', glow: 2.5 },
          },
          '#8dff6a',
          'hollow',
          '#8dff6a',
        );
    // guards called against the player shoot less often and miss more: they are there to be a nuisance
    const mine = owner.kind === 'player';
    const a = sim.spawn(
      {
        kind: 'ally',
        name: guard ? 'Royal Guard' : 'Risen Pawn',
        piece: 'pawn',
        team: owner.team,
        look: l,
        level: owner.level,
        hp: guard ? 0.7 : 0.5,
        dmg: owner.dmgMul * (guard ? 0.55 : 0.45) * (mine ? 1 : 0.7),
      },
      at.x,
      at.z,
      guard ? undefined : at.y,
    );
    a.data.owner = owner.id;
    if (guard) a.data.guard = true;
    else a.data.bones = true;
    a.yaw = owner.yaw;
    const br = (a.brain = new Ally(sim, g.nav, a, owner, guard ? 15 : 20));
    if (!mine) {
      br.acc = 0.42;
      br.cadence = 0.45;
    }
    a.reloadMul = 1.2;
    sim.fx.marks.add('rune', a.pos.x, a.pos.z, 1.1, owner.skin.shot.color, 0.9, { fade: 0.6 });
    sim.fx.particles.emit({
      sprite: ['orb', 'star'],
      n: 14,
      at: a.centre(new THREE.Vector3()),
      box: 0.4,
      up: 3,
      spray: 1.2,
      life: 0.8,
      size: 0.3,
      color: owner.skin.shot.color2,
      color2: owner.skin.shot.color,
      bright: 2,
    });
    void sk;
  };
}

/** What a chest holds. Tier grows toward the north. */
export function chestTable(tier: number, luck = 0, coins = true): Drop[] {
  const r = Math.random,
    out: Drop[] = [];
  if (r() < 0.62 + tier * 0.05) out.push({ kind: 'arms', rarity: rollRarity(r, Math.min(0.9, luck + tier * 0.14)) });
  const n = 1 + (r() < 0.55 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const k = r();
    out.push(
      k < 0.38
        ? { kind: 'item', id: 'mini', n: 2 }
        : k < 0.6
          ? { kind: 'item', id: 'big', n: 1 }
          : k < 0.82
            ? { kind: 'item', id: 'med', n: 1 }
            : { kind: 'item', id: 'bomb', n: 2 },
    );
  }
  const m = r();
  out.push({ kind: 'mat', id: m < 0.45 ? 'wood' : m < 0.8 ? 'stone' : 'marble', n: 30 });
  if (coins) out.push({ kind: 'coins', n: Math.round(18 + tier * 14 + r() * 20) });
  return out;
}
/** What a fallen enemy leaves behind. */
export function foeDrops(level: number, captain: boolean, luck = 0): Drop[] {
  const r = Math.random,
    out: Drop[] = [{ kind: 'coins', n: Math.round(5 + level * 1.8 + r() * 6) * (captain ? 3 : 1) }];
  if (r() < 0.24) out.push({ kind: 'item', id: 'mini', n: 1 });
  if (r() < 0.13) out.push({ kind: 'item', id: 'med', n: 1 });
  if (r() < 0.07) out.push({ kind: 'item', id: 'bomb', n: 1 });
  if (captain && r() < 0.6 + luck) out.push({ kind: 'arms', rarity: rollRarity(r, luck + level * 0.03) });
  return out;
}
/** Tier of loot at a map position: the north is richer. */
export const tierAt = (z: number) => (z > 180 ? 1 : z > 0 ? 2 : z > -180 ? 3 : 4);
