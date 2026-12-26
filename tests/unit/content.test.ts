/// <reference types="node" />
import { existsSync } from 'node:fs';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { levelOf, PERK_MAX, PERKS, titleOf } from '../../src/data/perks';
import { PIECE } from '../../src/data/pieces';
import { PUZZLES } from '../../src/data/puzzles';
import { DEFAULT_SKIN, SKIN, SKINS, skinsFor } from '../../src/data/skins';
import { BOSSES, FAVOUR_LINES, FAVOURS, NPCS, QUESTS, SHOP } from '../../src/data/story';
import { PIECES } from '../../src/data/types';
import { CAMPS, coast, HALF, placeName, POI, POIS, rawHeight, SHRINES, squareCentre, squareName } from '../../src/data/world';

const uci = (m: string) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });

describe('puzzle shrines', () => {
  it('there are plenty of each length', () => {
    for (const n of [1, 2, 3]) expect(PUZZLES.filter((p) => p.n === n).length, `mate in ${n}`).toBeGreaterThanOrEqual(SHRINES.length);
    expect(new Set(PUZZLES.map((p) => p.id)).size).toBe(PUZZLES.length);
  });
  it('every solution is legal and ends in checkmate, in the promised number of moves', () => {
    for (const p of PUZZLES) {
      const c = new Chess(p.fen),
        moves = p.solution.split(' ');
      expect(moves.length, p.id).toBe(p.n * 2 - 1);
      for (const m of moves) c.move(uci(m));
      expect(c.isCheckmate(), p.id).toBe(true);
    }
  });
});

describe('the story points at things that exist', () => {
  const people = new Set(NPCS.map((n) => n.id));
  const all = [...QUESTS, ...FAVOURS];
  it('people, places, camps, shrines and bosses', () => {
    for (const q of all) {
      expect(people.has(q.giver), q.id).toBe(true);
      for (const s of q.steps) {
        if (s.do === 'talk') expect(people.has(s.who), `${q.id}: ${s.who}`).toBe(true);
        if (s.do === 'camp')
          expect(
            CAMPS.some((c) => c.id === s.id),
            `${q.id}: ${s.id}`,
          ).toBe(true);
        if (s.do === 'shrine')
          expect(
            SHRINES.some((c) => c.id === s.id),
            `${q.id}: ${s.id}`,
          ).toBe(true);
        if (s.do === 'boss')
          expect(
            BOSSES.some((b) => b.id === s.id),
            `${q.id}: ${s.id}`,
          ).toBe(true);
        if (s.do === 'reach') expect(POI[s.place], `${q.id}: ${s.place}`).toBeDefined();
      }
    }
    for (const b of BOSSES) expect(POI[b.place], b.id).toBeDefined();
  });
  it('a square named in the text is the square it happens on', () => {
    for (const q of all)
      for (const s of q.steps) {
        const named = / on ([a-h][1-8])\b/.exec(s.text)?.[1];
        const at = s.do === 'camp' ? CAMPS.find((c) => c.id === s.id) : s.do === 'shrine' ? SHRINES.find((c) => c.id === s.id) : null;
        if (named && at) expect(squareName(at.x, at.z), `${q.id}: “${s.text}”`).toBe(named);
      }
  });
  it('every favour has something to say, and every boss is met by the main story', () => {
    for (const f of FAVOURS) {
      const l = FAVOUR_LINES[f.id];
      expect(l?.ask.length, f.id).toBeGreaterThan(0);
      expect(l.done.length, f.id).toBeGreaterThan(0);
      expect(l.yes.length, f.id).toBeLessThan(24);
    }
    const met = QUESTS.flatMap((q) => q.steps.flatMap((s) => (s.do === 'boss' ? [s.id] : [])));
    expect(new Set(met).size).toBe(BOSSES.length);
  });
  it('the way from beginner to the last boss gets steadily harder', () => {
    const l = BOSSES.map((b) => b.level);
    expect([...l].sort((a, b) => a - b)).toEqual(l);
  });
});

describe('the island', () => {
  it('places, shrines and camps stand on dry land inside the board', () => {
    for (const p of [...POIS, ...SHRINES, ...CAMPS]) {
      expect(Math.max(Math.abs(p.x), Math.abs(p.z)), p.id).toBeLessThan(HALF);
      // the lake and the swamp village are built over water
      if (p.id !== 'lake' && p.id !== 'swamp') expect(rawHeight(p.x, p.z), p.id).toBeGreaterThan(0.5);
    }
  });
  it('the sea is all around', () => {
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2,
        k = 500 / Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a)));
      expect(rawHeight(Math.sin(a) * k, Math.cos(a) * k)).toBeLessThan(0);
    }
    expect(Number.isFinite(coast(0, 0))).toBe(true);
  });
  it('square names and centres agree', () => {
    for (const f of 'abcdefgh')
      for (let r = 1; r <= 8; r++) {
        const c = squareCentre(`${f}${r}`);
        expect(squareName(c.x, c.z)).toBe(`${f}${r}`);
      }
    expect(placeName(POI.tilted.x, POI.tilted.z)).toBe(POI.tilted.name);
  });
});

describe('pieces, skins and prices', () => {
  it('six pieces with four skins each, one of them free', () => {
    for (const p of PIECES) {
      const l = skinsFor(p);
      expect(l, p).toHaveLength(4);
      expect(
        l.filter((s) => s.price === 0).map((s) => s.id),
        p,
      ).toEqual([DEFAULT_SKIN[p]]);
      expect(PIECE[p].hp, p).toBeGreaterThan(50);
    }
    expect(Object.keys(SKIN)).toHaveLength(SKINS.length);
  });
  it('every skin has its own shot, words and picture', () => {
    expect(new Set(SKINS.map((s) => s.shot.name)).size).toBe(SKINS.length);
    for (const s of SKINS) {
      expect(s.shot.text.length, s.id).toBeGreaterThan(20);
      expect(existsSync(`public/assets/ui/skins/${s.id}.webp`), s.id).toBe(true);
    }
  });
  it('better arms cost more', () => {
    const a = SHOP.filter((w) => w.arms).map((w) => w.price);
    expect([...a].sort((x, y) => x - y)).toEqual(a);
  });
});

describe('levels', () => {
  it('Elo turns into levels and titles without gaps', () => {
    expect(levelOf(0)).toBe(1);
    expect(levelOf(800)).toBe(1);
    expect(levelOf(900)).toBe(2);
    for (let e = 0; e < 3500; e += 50) expect(titleOf(e), `${e}`).toBeTruthy();
  });
  it('perks have distinct names and room to grow', () => {
    expect(new Set(PERKS.map((p) => p.id)).size).toBe(PERKS.length);
    expect(PERK_MAX).toBeGreaterThan(1);
  });
});
