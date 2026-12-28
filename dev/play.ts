// The game without its menus, driven step by step: /dev/play.html?mode=sandbox&hero=mulan&x=50&z=262&yaw=3.1&foes=rifleman:3:16&q=low
import { Fighter } from '../src/ai/fighter';
import { newSquad, Soldier } from '../src/ai/soldier';
import { Game, type Mode } from '../src/core/game';
import type { QualityId } from '../src/core/quality';
import { SaveFile } from '../src/core/save';
import { OUTFIT } from '../src/data/outfits';
import type { HeroId } from '../src/data/types';
import { UNIT } from '../src/data/units';
import { Lobby } from '../src/modes/lobby';
import { caseTable } from '../src/modes/loot';
import { COMMON, outfitGear, raiseHandler, spawnPlayer, unitGear } from '../src/modes/shared';
import { LastSquad } from '../src/modes/squad';
import { ui } from '../src/ui/state';

const q = new URLSearchParams(location.search),
  n = (k: string, d: number) => Number(q.get(k) ?? d),
  outfit = q.get('outfit') ?? q.get('hero') ?? 'mulan',
  foes = (q.get('foes') ?? '').split(',').filter(Boolean).map((f) => f.split(':'));
class Sandbox implements Mode {
  readonly id = 'campaign' as const;
  crosshair = true;
  private off: (() => void)[] = [];
  constructor(private g: Game) {}
  needs() {
    const u = [...foes.map((f) => f[0]), 'trooper'];
    return { people: [outfit, ...u], gear: [...COMMON, ...outfitGear([outfit]), ...unitGear(u)] };
  }
  enter() {
    const g = this.g,
      { sim, rig, loot, input, nav, mind } = g;
    g.hour(n('hour', 10));
    const x = n('x', 50),
      z = n('z', 262),
      yaw = n('yaw', Math.PI),
      a = spawnPlayer(g, x, z);
    Object.assign(a.inv, { wood: 200, stone: 200, metal: 200, mini: 3, big: 2, med: 2, bomb: 4 });
    a.shield = 50;
    rig.yaw = a.yaw = yaw;
    rig.pitch = n('pitch', -0.05);
    rig.snap(a);
    loot.addCases(() => 2);
    let k = 0;
    for (const [unit, count = '1', dist = '18', spread = '4'] of foes) {
      const s = newSquad(unit, x + Math.sin(yaw) * +dist, z + Math.cos(yaw) * +dist, 8);
      for (let i = 0; i < +count; i++) {
        const o = (i - (+count - 1) / 2) * +spread,
          p = nav.nearest(s.x + Math.cos(yaw) * o, s.z - Math.sin(yaw) * o, 8) ?? s,
          e = sim.spawn({ kind: 'enemy', unit, team: 2, level: n('level', 3) }, p.x, p.z);
        e.yaw = yaw + Math.PI;
        e.brain = new Soldier(mind, e, s);
        s.members.push(e);
        k++;
      }
    }
    void k;
    this.off = [sim.on.on('raise', raiseHandler(g))];
    input.enabled = true;
    ui.screen.value = 'game';
  }
  update() {}
  exit() {
    this.off.forEach((f) => f());
  }
  interactables() {
    return [];
  }
}
/** Plays for a while: turns to whoever is nearest and in view, and holds the trigger. */
function auto(g: Game, seconds: number, o: { ads?: boolean; miss?: number; keys?: (t: number) => [string, boolean][] } = {}) {
  const v = g.rig.cam.position.clone(),
    c = v.clone(),
    dt = 1 / 30;
  for (let t = 0; t < seconds; t += dt) {
    const me = g.sim.player;
    if (!me?.alive) break;
    let best = null as (typeof g.sim.actors)[number] | null,
      bd = 1e9;
    for (const e of g.sim.actors) {
      const d = e.dist(me.pos);
      if (e.alive && me.hostile(e) && d < bd && g.world.physics.clear(me.eye(v), e.centre(c))) (best = e), (bd = d);
    }
    if (best) {
      const p = g.rig.cam.position;
      best.centre(c);
      const y = Math.atan2(c.x - p.x, c.z - p.z) + (Math.random() - 0.5) * (o.miss ?? 0),
        q = Math.asin((c.y - p.y) / c.distanceTo(p)) + (Math.random() - 0.5) * (o.miss ?? 0);
      g.rig.yaw = y;
      g.rig.pitch = q;
    }
    g.input.enabled = true;
    g.input.press('aim', !!best && !!o.ads);
    const w = me.gun.w;
    g.input.press('fire', !!best && (w.fire === 'auto' || (w.fire === 'draw' ? me.drawT < 1 : me.fireT <= 0 && !g.input.down('fire'))));
    for (const [k, on] of o.keys?.(t) ?? []) g.input.press(k as 'fire', on);
    g.frame(dt, false);
  }
  g.input.press('fire', false);
  g.input.press('aim', false);
}
const w = window as unknown as Record<string, unknown>;
const save = new SaveFile();
save.data.hero = OUTFIT[outfit].hero as HeroId;
save.data.outfits[save.data.hero] = outfit;
if (!save.owns(outfit)) save.unlock(outfit);
const t0 = performance.now();
try {
  const g = await Game.load(document.getElementById('view') as HTMLCanvasElement, document.getElementById('game')!, save, () => {}, (q.get('q') as QualityId) ?? 'low');
  const m: Mode = q.get('mode') === 'lobby' ? new Lobby(g) : q.get('mode') === 'squad' ? new LastSquad(g) : new Sandbox(g);
  await g.provide(m.needs());
  g.start(m);
  if (q.has('warm')) await g.ready();
  Object.assign(w, { __game: g, __ui: ui, __mode: m, Fighter, UNIT, caseTable, auto: (s: number, o = {}) => auto(g, s, o), done: Math.round(performance.now() - t0), ready: true });
  if (q.has('run')) g.run();
} catch (e) {
  console.error(e);
  Object.assign(w, { ready: true, done: String((e as Error)?.stack ?? e) });
}
