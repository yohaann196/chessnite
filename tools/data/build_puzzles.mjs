// Lichess puzzle batches -> src/data/puzzles.ts.  node tools/data/build_puzzles.mjs <dir with mateIn1.json, mateIn2.json, mateIn3.json>
// Source: https://lichess.org/api/puzzle/batch/<theme>?nb=40 (puzzle database is CC0). Only positions and solutions are kept.
import { Chess } from 'chess.js';
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const WANT = { mateIn1: 16, mateIn2: 14, mateIn3: 8 };
const uci = (m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
const out = [];
for (const [theme, want] of Object.entries(WANT)) {
  const n = Number(theme.at(-1)),
    good = [];
  for (const { game, puzzle } of JSON.parse(fs.readFileSync(path.join(dir, `${theme}.json`), 'utf8')).puzzles) {
    const c = new Chess();
    for (const san of game.pgn.split(' ')) c.move(san);
    const fen = c.fen(),
      men = fen.split(' ')[0].replace(/[^a-z]/gi, '').length;
    if (puzzle.solution.length !== n * 2 - 1 || men > 24) continue;
    try {
      for (const m of puzzle.solution) c.move(uci(m));
    } catch {
      continue;
    }
    if (!c.isCheckmate()) continue;
    good.push({ fen, solution: puzzle.solution.join(' '), rating: puzzle.rating, id: puzzle.id, n, men });
  }
  good.sort((a, b) => a.rating + a.men * 25 - (b.rating + b.men * 25));
  out.push(...good.slice(0, want));
}
const rows = out.map((p) => `  { id: '${p.id}', n: ${p.n}, rating: ${p.rating}, fen: '${p.fen}', solution: '${p.solution}' },`);
fs.writeFileSync(
  path.join(import.meta.dirname, '../../src/data/puzzles.ts'),
  `/** Mate puzzles for the shrines. From the Lichess puzzle database (CC0), built by tools/data/build_puzzles.mjs. */
export interface Puzzle { id: string; /** mate in n */ n: number; rating: number; fen: string; /** moves in UCI, starting with yours */ solution: string }
export const PUZZLES: Puzzle[] = [
${rows.join('\n')}
];
`,
);
console.log(
  Object.fromEntries(
    [1, 2, 3].map((n) => [
      n,
      out
        .filter((p) => p.n === n)
        .map((p) => p.rating)
        .join(','),
    ]),
  ),
);
