// The game without its menus, driven step by step: /dev/play.html?mode=sandbox&hero=mulan&x=50&z=262&yaw=3.1&foes=rifleman:3:16&q=low
import { Fighter } from '../src/ai/fighter';
import { newSquad, Soldier } from '../src/ai/soldier';
import { Renderer } from '../src/core/renderer';
import { Game, type Mode } from '../src/core/game';
import type { QualityId } from '../src/core/quality';
import { SaveFile } from '../src/core/save';
import { OUTFIT } from '../src/data/outfits';
import type { HeroId } from '../src/data/types';
import { UNIT } from '../src/data/units';
import { OP } from '../src/data/operations';
import { newCampaign } from '../src/core/save';
import { JOBS, STORY } from '../src/data/story';
import { Campaign } from '../src/modes/campaign';
import { Field } from '../src/modes/field';
import { Lobby } from '../src/modes/lobby';
import { caseTable } from '../src/modes/loot';
import { Operation } from '../src/modes/operation';
import { COMMON, outfitGear, raiseHandler, spawnPlayer, unitGear } from '../src/modes/shared';
import { LastSquad } from '../src/modes/squad';
import { Leader } from '../src/ai/leader';
import { LEADERS } from '../src/data/voices';
import { ui } from '../src/ui/state';

const q = new URLSearchParams(location.search),
  n = (k: string, d: number) => Number(q.get(k) ?? d),
  outfit = q.get('outfit') ?? q.get('hero') ?? 'mulan',
  foes = (q.get('foes') ?? '')
    .split(',')
    .filter(Boolean)
    .map((f) => f.split(':'));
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
        e.brain = new ((LEADERS as readonly string[]).includes(unit) ? Leader : Soldier)(mind, e, s);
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
      if (e.alive && me.hostile(e) && d < bd && g.world.physics.clear(me.eye(v), e.centre(c))) ((best = e), (bd = d));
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
/** Does what the list says, the short way: goes there at once, and nobody survives being looked at. Says what happened. */
function walk(g: Game, m: Field, limit = 400) {
  const log: string[] & { push(s: string): number } = [],
    said = new Set<string>(),
    add = log.push.bind(log);
  // the same thing twice is no news
  log.push = (l: string) => (said.has(l) ? 0 : (said.add(l), add(l)));
  const dt = 1 / 30,
    put = (x: number, z: number, y?: number) => {
      const p = g.nav.nearest(x, z, 12) ?? { x, z };
      m.me.pos.set(p.x, g.world.physics.floor(p.x, (y ?? Math.max(0, g.world.valley.field.at(p.x, p.z))) + 1.2, p.z, 0.4, 30), p.z);
      m.me.vel.set(0, 0, 0);
      return Math.hypot(p.x - x, p.z - z);
    };
  const name = m instanceof Campaign ? m.now?.id : '';
  let last = -1,
    since = 0,
    t = 0;
  for (; t < limit; t += dt) {
    g.frame(dt, false);
    if (ui.overlay.value === 'results') break;
    const say = ui.talk.value;
    if (say) {
      if (Math.floor(t / dt) % 6 === 0) say.options ? say.options[say.options.length - 1].go() : say.next();
      continue;
    }
    if (m instanceof Campaign && m.now?.id !== name) break;
    const r = m.runner;
    if (!r || r.done) continue;
    if (r.i !== last) {
      if (last >= 0) log.push(`${last} ${r.steps[last].do} ${(t - since).toFixed(0)}s`);
      last = r.i;
      since = t;
    }
    if (t - since > 200) {
      log.push(`STUCK at ${r.i} ${r.step.do} ${r.step.text}`);
      break;
    }
    const me = m.me;
    if (!me.alive) continue;
    me.invulnerable = true;
    if (Math.floor(t / dt) % 15) continue;
    const s = r.step,
      th = r.things()[0];
    if (th) {
      const off = Math.hypot(th.pos.x - me.pos.x, th.pos.z - me.pos.z);
      if (off > th.r) {
        const far = put(th.pos.x, th.pos.z, th.pos.y);
        if (far > th.r) log.push(`NOT REACHED ${s.do} ${th.label} ${far.toFixed(1)} m`);
        if (Math.abs(me.pos.y - th.pos.y) > 2.9)
          log.push(`HEIGHT ${s.do} ${th.label} me ${me.pos.y.toFixed(1)} thing ${th.pos.y.toFixed(1)}`);
      } else th.use();
    } else if (s.do === 'take') {
      const p = g.loot.pickups.find((x) => x.drop.kind === 'thing' && x.drop.id === s.id);
      if (!p) log.push('NOTHING TO TAKE');
      else if (me.dist(p.pos) > 2) {
        const far = put(p.pos.x, p.pos.z, p.pos.y);
        if (far > 1.9) log.push(`NOT REACHED take ${far.toFixed(1)} m`);
        log.push(`thing at height ${(p.pos.y - g.world.valley.field.at(p.pos.x, p.pos.z)).toFixed(2)}`);
      } else g.loot.take(me, p);
    } else {
      const w = r.ways()[0];
      if (w && s.do !== 'out' && me.dist(w) > 6) put(w.x, w.z);
      for (const a of [...g.sim.actors])
        if (a.alive && a.team === 2 && a.dist(me.pos) < 90)
          g.sim.damage(a, a.kind === 'boss' ? a.maxHp * 0.2 : 9999, { src: me, kind: 'shot' });
    }
  }
  log.push(
    `end ${t.toFixed(0)}s ${ui.overlay.value} ${ui.results.value?.title ?? ''} cash ${ui.results.value?.cash} xp ${ui.results.value?.xp}`,
  );
  return log;
}
const w = window as unknown as Record<string, unknown>;
const save = new SaveFile();
save.data.hero = OUTFIT[outfit].hero as HeroId;
save.data.outfits[save.data.hero] = outfit;
if (!save.owns(outfit)) save.unlock(outfit);
if (q.get('mode') === 'campaign') {
  // ?mission=evensong&step=2, or a job by its name
  const c = (save.data.campaign = newCampaign()),
    id = q.get('mission') ?? 'ashore',
    job = JOBS.find((j) => j.id === id);
  c.mission = job
    ? Math.max(job.after, STORY.length)
    : Math.max(
        0,
        STORY.findIndex((s) => s.id === id),
      );
  c.step = job ? 0 : n('step', 0);
  c.heroes = ['nemo', ...STORY.slice(0, c.mission).flatMap((s) => s.steps.flatMap((k) => (k.do === 'free' && k.hero ? [k.hero] : [])))];
  c.team = (q.get('team') ?? '').split(',').filter(Boolean) as HeroId[];
  if (job) {
    c.job = id;
    c.jobs[id] = n('step', 0);
  }
  if (q.has('hour')) c.hour = n('hour', 10);
  if (q.has('x')) c.pos = [n('x', 50), 0, n('z', 240)];
}
const t0 = performance.now();
// pack=1 packs the pictures even where the processor draws, pack=0 leaves them as they are
if (q.has('pack')) Renderer.packs = q.get('pack') !== '0';
try {
  const g = await Game.load(
    document.getElementById('view') as HTMLCanvasElement,
    document.getElementById('game')!,
    save,
    () => {},
    (q.get('q') as QualityId) ?? 'low',
  );
  const m: Mode =
    q.get('mode') === 'lobby'
      ? new Lobby(g)
      : q.get('mode') === 'squad'
        ? new LastSquad(g)
        : q.get('mode') === 'operation'
          ? new Operation(g, OP[q.get('op') ?? 'freight'], n('grade', 1) as 0 | 1 | 2)
          : q.get('mode') === 'campaign'
            ? new Campaign(g)
            : new Sandbox(g);
  await g.provide(m.needs());
  g.start(m);
  if (q.has('warm')) await g.ready();
  Object.assign(w, {
    __game: g,
    __ui: ui,
    __mode: m,
    Fighter,
    UNIT,
    caseTable,
    auto: (s: number, o = {}) => auto(g, s, o),
    walk: (s?: number) => walk(g, m as Field, s),
    done: Math.round(performance.now() - t0),
    ready: true,
  });
  if (q.has('run')) g.run();
} catch (e) {
  console.error(e);
  Object.assign(w, { ready: true, done: String((e as Error)?.stack ?? e) });
}
