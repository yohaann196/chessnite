/**
 * Builds every house and object and packs them for the game: node tools/scenery/pack.ts [name…]
 * → public/assets/world/structures.bin. Finished pieces are kept in node_modules/.cache/scenery; with names only those
 * are built again, without names everything that is not there yet, and `all` rebuilds the lot.
 */
import path from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { deserialize, serialize } from 'node:v8';
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { build } from './kit.ts';
import { BUILDINGS } from './buildings.ts';
// @ts-expect-error plain JavaScript
import { farther } from './far.mjs';
// @ts-expect-error plain JavaScript
import { writePack } from './meshpack.mjs';

const CACHE = path.join(import.meta.dirname, '../../node_modules/.cache/scenery'),
  file = (n: string) => path.join(CACHE, `${n}.v8`);
if (!isMainThread) {
  for (const n of workerData as string[]) {
    const d = BUILDINGS[n],
      t = Date.now();
    try {
      const b = build(n, d.plan, { seed: d.seed ?? 1, rays: 40, cell: d.cell });
      writeFileSync(file(n), serialize({ ...b, ms: Date.now() - t }));
    } catch (e) {
      console.error(n, 'failed:', (e as Error).stack?.split('\n').slice(0, 4).join('\n'));
      process.exitCode = 1;
    }
  }
} else {
  mkdirSync(CACHE, { recursive: true });
  const names = Object.keys(BUILDINGS),
    want = process.argv.slice(2),
    todo = want[0] === 'all' ? names : [...new Set([...want, ...names.filter((n) => !existsSync(file(n)))])],
    t = Date.now(),
    n = Math.max(1, cpus().length - 1),
    // the slow ones first, dealt round
    heavy = [
      'dam',
      'hq',
      'hangar',
      'airlifter',
      'atc',
      'radome',
      'ruin1',
      'ruin2',
      'manor',
      'abbey',
      'inn',
      'clocktower',
      'pub',
      'bookshop',
      'farmhouse',
      'keep',
      'church',
      'baker1',
      'baker2',
      'baker3',
      'tavern',
      'lodge',
      'colonial',
      'bridge',
    ],
    order = [...heavy.filter((h) => todo.includes(h)), ...todo.filter((q) => !heavy.includes(q))];
  await Promise.all(
    Array.from(
      { length: Math.min(n, order.length) },
      (_, k) =>
        new Promise((ok) => new Worker(new URL(import.meta.url), { workerData: order.filter((_, i) => i % n === k) }).on('exit', ok)),
    ),
  );
  /** Level faces with a second side in the very same place are marked (128 on top of the surface): they must not take it for a roof. */
  const doubled = ({ pos, data, index }: ReturnType<typeof build>['lods'][number]) => {
    const seen = new Map<string, number>();
    for (let t = 0; t < index.length; t += 3) {
      const v = [index[t], index[t + 1], index[t + 2]],
        at = v.map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]),
        [ax, ay, az, bx, by, bz] = [0, 1].flatMap((k) => [0, 1, 2].map((c) => at[k + 1][c] - at[0][c])),
        up = az * bx - ax * bz,
        all = Math.hypot(ay * bz - az * by, up, ax * by - ay * bx);
      if (all < 1e-8 || Math.abs(up) < all * 0.95) continue;
      const key = at
          .map((p) => p.map((c) => Math.round(c * 5000)).join())
          .sort()
          .join(' '),
        other = seen.get(key);
      if (other === undefined) seen.set(key, up > 0 ? t : -t - 1);
      else if (other < 0 !== up < 0) for (const i of up > 0 ? v : [0, 1, 2].map((c) => index[other + c])) data[i * 4] |= 128;
    }
  };
  const geoms = [],
    spots: Record<string, number[][]> = {},
    size: [string, number, number][] = [];
  for (const q of names) {
    const b = deserialize(readFileSync(file(q))) as ReturnType<typeof build> & { ms: number };
    b.lods.forEach((m, lod) => {
      doubled(m);
      geoms.push({ ...m, name: q, lod, kind: 'mesh' });
    });
    if (b.col) geoms.push({ ...b.col, name: q, kind: 'col' });
    if (b.net) geoms.push({ ...b.net, name: q, kind: 'net' });
    if (b.spots.length)
      spots[q] = b.spots.map((s) =>
        Object.values(s)
          .flat()
          .map((v) => +(v as number).toFixed(2)),
      );
    size.push([q, b.lods[0].pos.length / 3, b.ms]);
    if (process.env.HEALED && todo.includes(q))
      console.log(
        q,
        'faces',
        b.lods.map((m) => m.index.length / 3).join('/'),
        'second side',
        b.healed.map((h) => h[0]).join('/'),
        'turned',
        b.healed.map((h) => h[1]).join('/'),
        'parted',
        b.parted,
      );
  }
  writePack(path.join(import.meta.dirname, '../../public/assets/world/structures.bin'), farther(geoms), { spots });
  console.log(
    `${todo.length} built in ${((Date.now() - t) / 1000).toFixed(1)} s; corners:`,
    size
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map((b) => `${b[0]} ${b[1]}`)
      .join(', '),
  );
}
