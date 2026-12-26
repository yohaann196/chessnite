import '@fontsource/lilita-one';
import '@fontsource/barlow-condensed/700.css';
import { Game, type Mode } from '../src/core/game';
import { SaveFile } from '../src/core/save';
import { Adventure } from '../src/modes/adventure';
import { Lobby } from '../src/modes/lobby';
import { Royale } from '../src/modes/royale';
import { ui } from '../src/ui/state';
import type { PieceId } from '../src/data/types';
import type { QualityId } from '../src/core/quality';
/** Engine sandbox for headless checks: no menus, the test drives everything through window.__game. */
const q = new URLSearchParams(location.search),
  n = (k: string, d: number) => Number(q.get(k) ?? d);
class Sandbox implements Mode {
  readonly id = 'adventure' as const;
  crosshair = true;
  constructor(private g: Game) {}
  enter() {
    const { sim, world, rig, loot, input } = this.g;
    world.sky.setHour(n('hour', 10));
    const x = n('x', 50),
      z = n('z', 262);
    const a = sim.spawn(
      { kind: 'player', name: 'You', piece: (q.get('piece') ?? 'pawn') as PieceId, skin: q.get('skin') ?? undefined, team: 1 },
      x,
      z,
    );
    a.inv = { wood: 200, stone: 200, marble: 200, mini: 3, big: 2, med: 2, bomb: 4, coins: 0 };
    sim.player = a;
    rig.yaw = n('yaw', Math.PI);
    rig.snap(a);
    loot.piece = a.piece;
    loot.addChests(() => 1);
    input.enabled = true;
    ui.screen.value = 'game';
  }
  update() {}
  exit() {}
  interactables() {
    const { sim, loot } = this.g,
      c = sim.player && loot.nearestChest(sim.player.pos, 2.4);
    return c
      ? [
          {
            pos: c.pos,
            r: 2.4,
            label: 'Open',
            hold: 0.4,
            use: () =>
              loot.open(c, sim.player!, [
                { kind: 'arms', rarity: 'epic' },
                { kind: 'item', id: 'big', n: 1 },
                { kind: 'coins', n: 40 },
              ]),
          },
        ]
      : [];
  }
}
const w = window as unknown as { __game: Game; __ui: typeof ui; done: unknown };
try {
  const g = await Game.load(
    document.getElementById('view') as HTMLCanvasElement,
    document.getElementById('game')!,
    new SaveFile(),
    () => {},
    (q.get('q') ?? 'low') as QualityId,
  );
  w.__game = g;
  w.__ui = ui;
  g.resize();
  const sv = g.save.data;
  if (q.get('piece')) sv.piece = q.get('piece') as PieceId;
  if (q.get('skin')) sv.skins[sv.piece] = q.get('skin')!;
  Object.assign(globalThis, { __M: { adventure: Adventure, lobby: Lobby, royale: Royale } });
  const modes: Record<string, () => Mode> = { adventure: () => new Adventure(g), lobby: () => new Lobby(g), royale: () => new Royale(g) };
  const f = modes[q.get('mode') ?? ''];
  g.start(f ? f() : new Sandbox(g));
  g.step(1 / 30, 3, true);
  w.done = 'ready';
} catch (e) {
  console.error(e);
  w.done = `error ${(e as Error).stack}`;
}
