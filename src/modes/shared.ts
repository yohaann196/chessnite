import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { gearFor } from '../actors/view';
import { Ally } from '../ai/soldier';
import type { DamageKind } from '../combat/sim';
import type { Game } from '../core/game';
import { HERO } from '../data/heroes';
import { OUTFIT, OUTFITS, type Outfit } from '../data/outfits';
import { levelOf, rankOf, type PerkId } from '../data/perks';
import type { HeroId } from '../data/types';
import { TROOPERS, UNIT } from '../data/units';
import { FOUND } from '../data/weapons';
import { banner, toast, ui } from '../ui/state';

const v = new THREE.Vector3();
/** Models of these weapons, with whatever they shoot. */
export const gearOf = (weapons: Iterable<string>) => [...new Set([...weapons].flatMap(gearFor))];
/** Everything that may lie about or fly past in any mode. */
export const COMMON = [...gearOf(FOUND.map(([id]) => id)), 'case', 'frag', 'smoke', 'claymore', 'satchel', 'missile', 'spade', 'parachute'];
export const unitGear = (units: Iterable<string>) => gearOf([...units].map((u) => UNIT[u].weapon));
export const outfitGear = (outfits: Iterable<string>) => gearOf([...outfits].map((o) => OUTFIT[o].weapon));

/** What training has made of somebody. */
export function train(a: Actor, perks: Partial<Record<PerkId, number>>) {
  const n = (id: PerkId) => perks[id] ?? 0;
  a.dmgMul = 1 + 0.07 * n('aim');
  a.headMul = 1 + 0.15 * n('head');
  a.reloadMul = 1 + 0.14 * n('drills');
  a.coolMul = 1 + 0.12 * n('signals');
  a.takenMul = 0.94 ** n('plates');
  a.speedMul = 1 + 0.05 * n('legs');
  a.maxShield = 100 + 20 * n('armour');
  const k = a.hp / a.maxHp;
  a.maxHp = Math.round(a.info.hp * a.hpMul) + 20 * n('fitness');
  a.hp = Math.round(a.maxHp * k);
}
/** You, as the agent chosen in the menu. */
export function spawnPlayer(g: Game, x: number, z: number, y?: number, o: { hero?: HeroId; train?: boolean } = {}): Actor {
  const d = g.save.data,
    hero = o.hero ?? d.hero,
    a = g.sim.spawn({ kind: 'player', name: 'You', hero, outfit: d.outfits[hero], team: 1 }, x, z, y);
  g.sim.player = a;
  if (o.train) train(a, d.perks);
  g.player.emote = d.emote;
  return a;
}
/** Two riflemen, or however many were asked for, come up from behind. */
export function raiseHandler(g: Game) {
  return (a: Actor, at: THREE.Vector3, n: number, seconds: number) => {
    const { sim, nav, mind } = g,
      look = a === sim.player ? g.rig.yaw : a.yaw;
    for (let i = 0; i < n; i++) {
      const q = look + Math.PI + (i - (n - 1) / 2) * 0.5,
        p = nav.nearest(at.x + Math.sin(q) * 9, at.z + Math.cos(q) * 9, 10) ?? { x: at.x, z: at.z },
        e = sim.spawn(
          {
            kind: a.kind === 'enemy' || a.kind === 'boss' ? 'enemy' : 'ally',
            unit: a.kind === 'enemy' || a.kind === 'boss' ? 'rifleman' : TROOPERS[i % 2],
            team: a.team,
          },
          p.x,
          p.z,
        );
      e.yaw = look;
      e.data.owner = a.id;
      e.brain = new Ally(mind, e, a, seconds, i);
    }
  };
}
/** Whoever a kill counts for: soldiers somebody called in fight for them. */
export const ownerOf = (g: Game, a: Actor | null) => (a?.data.owner ? (g.sim.actors.find((x) => x.id === a.data.owner) ?? a) : a);

/** Sign for whatever ended somebody: the outline of a weapon, or the picture of a piece of equipment. */
export function byWhat(t: Actor, by: Actor | null, kind: DamageKind): string {
  if (kind === 'fall') return 'fall';
  if (kind === 'zone') return 'barrage';
  if (kind === 'melee') return 'knife';
  const a = t.data.endedBy as string | undefined;
  if (a && by?.hero && (a === 'q' || a === 'f' || a === 'x')) return by.hero[a].id;
  return kind === 'blast' && !by?.gun.w.blast ? 'frag' : (by?.gun.w.id ?? 'frag');
}

/** Meets the condition by now? */
export function earned(g: Game, o: Outfit) {
  const u = o.unlock,
    d = g.save.data;
  if (!u) return false;
  if (u.kind === 'level') return levelOf(d.xp) >= (u.value as number);
  if (u.kind === 'boss') return d.leaders.includes(u.value as string);
  if (u.kind === 'relays') return d.relays >= (u.value as number);
  return d.stats.wins >= (u.value as number);
}
/** Outfits that have just been earned. */
export function unlocks(g: Game): string[] {
  return OUTFITS.filter((o) => o.unlock && !g.save.owns(o.id) && earned(g, o)).map((o) => {
    g.save.unlock(o.id);
    return o.id;
  });
}
/** Experience and money. Says so when that means a new level. */
export function earn(g: Game, xp: number, cash = 0) {
  const d = g.save.data,
    was = levelOf(d.xp);
  d.xp += Math.round(xp);
  d.cash += Math.round(cash);
  const now = levelOf(d.xp);
  if (now > was) {
    const r = rankOf(now);
    banner(r !== rankOf(was) ? r : `Level ${now}`, 'One more point for training');
    g.audio.play('rank', null, 0.7);
  }
  ui.xp.value = d.xp;
  ui.level.value = now;
  ui.points.value = points(g);
  for (const o of unlocks(g)) toast(`${OUTFIT[o].name} unlocked`, 'task', `New outfit for ${HERO[OUTFIT[o].hero].sign}`);
  ui.save.value++;
  g.save.touch();
}
/** Training one can still choose. */
export function points(g: Game) {
  const d = g.save.data;
  return levelOf(d.xp) - 1 - Object.values(d.perks).reduce((s, n) => s + (n ?? 0), 0);
}
/** Healing and mending that training brings, once a frame. */
export function upkeep(g: Game, a: Actor, dt: number) {
  const n = g.save.data.perks.armour ?? 0;
  if (n && a.alive && a.lastHurt > 6 && a.shield < 20 * n) a.shield = Math.min(20 * n, a.shield + dt * 4 * n);
}
/** Seen from the camera, is this place in view and near enough to notice somebody turning up? */
export function inView(g: Game, x: number, z: number, y?: number) {
  const c = g.rig.cam;
  v.set(x, y ?? g.world.island.field.at(x, z) + 1, z);
  const d = v.distanceTo(c.position);
  v.project(c);
  return d < 90 && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.2;
}
