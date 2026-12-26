import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { diagonalPath, EIGHT, knightPath, pathLength, pawnPath, shockShare, shotPaths, straightPath } from '../../src/combat/patterns';
import { planShot } from '../../src/combat/shots';
import { SKINS } from '../../src/data/skins';
import { PIECES } from '../../src/data/types';

const S = new Vector3(3, 1.5, -2),
  T = new Vector3(3, 1.5, -26); // 24 m straight north
const seg = (p: Vector3[], i: number) => p[i + 1].clone().sub(p[i]);
const angle = (a: Vector3, b: Vector3) => (a.angleTo(b) * 180) / Math.PI;
const fwd = T.clone().sub(S);

describe('shot geometry follows chess movement', () => {
  it('rook: every point lies on one straight line and passes through the target', () => {
    const p = straightPath(S, T, 150);
    expect(p).toHaveLength(2);
    expect(angle(seg(p, 0), fwd)).toBeCloseTo(0, 5);
    expect(pathLength(p)).toBeCloseTo(150, 5);
  });
  it('bishop: only 45 degree legs, both bolts meet on the target and mirror each other', () => {
    const a = diagonalPath(S, T, 1),
      b = diagonalPath(S, T, -1);
    expect(a.at(-1)!.distanceTo(T)).toBeLessThan(1e-6);
    expect(b.at(-1)!.distanceTo(T)).toBeLessThan(1e-6);
    for (const p of [a, b]) for (let i = 0; i < p.length - 1; i++) expect(angle(seg(p, i), fwd)).toBeCloseTo(45, 4);
    a.forEach((q, i) => expect(q.x - S.x).toBeCloseTo(-(b[i].x - S.x), 6));
  });
  it('knight: two parts out, one part across, right angle, lands on the target', () => {
    for (const over of [false, true]) {
      const near = S.clone().add(new Vector3(0, 0, -12)),
        p = knightPath(S, near, 1, over);
      expect(p).toHaveLength(3);
      expect(p[2].distanceTo(near)).toBeLessThan(1e-6);
      expect(angle(seg(p, 0), seg(p, 1))).toBeCloseTo(90, 4);
      expect(seg(p, 0).length() / seg(p, 1).length()).toBeCloseTo(2, 5);
      if (over) expect(p[1].y).toBeGreaterThan(S.y + 3);
      else expect(p[1].y).toBeCloseTo(S.y, 6);
    }
  });
  it('knight: long shots keep the right angle but cap the detour', () => {
    const far = S.clone().add(new Vector3(0, 0, -45)),
      p = knightPath(S, far, -1, false);
    expect(angle(seg(p, 0), seg(p, 1))).toBeCloseTo(90, 4);
    expect(seg(p, 1).length()).toBeCloseTo(8, 5);
  });
  it('pawn: straight, then captures diagonally', () => {
    const p = pawnPath(S, T, 1);
    expect(p).toHaveLength(3);
    expect(angle(seg(p, 0), fwd)).toBeLessThan(7);
    expect(angle(seg(p, 1), fwd)).toBeCloseTo(45, 4);
    expect(p[2].distanceTo(T)).toBeLessThan(1e-6);
  });
  it('queen: one rook line plus two bishop diagonals', () => {
    const p = shotPaths('queen', S, T, 80, { side: 1, aimed: false });
    expect(p).toHaveLength(3);
    expect(p[0].pts).toHaveLength(2);
    for (const q of p.slice(1)) for (let i = 0; i < q.pts.length - 1; i++) expect(angle(seg(q.pts, i), fwd)).toBeCloseTo(45, 4);
  });
  it('king: one square in every direction, strongest in front', () => {
    const f = { x: 0, z: -1 };
    expect(shockShare(0, -9, f)).toBe(1);
    expect(shockShare(0, 4, f)).toBe(0.5);
    expect(shockShare(0, 9, f)).toBe(0);
    expect(shockShare(9, 0, f)).toBe(0);
    expect(shockShare(0, -14, f)).toBe(0);
  });
  it('works at point blank and straight up', () => {
    for (const piece of PIECES)
      for (const t of [S.clone().add(new Vector3(0, 0, -0.4)), S.clone().add(new Vector3(0, 20, 0))])
        for (const q of shotPaths(piece, S, t, 50, { side: 1, aimed: false }))
          for (const v of q.pts) expect([v.x, v.y, v.z].every(Number.isFinite)).toBe(true);
  });
  it('has eight unit directions, four of them diagonal', () => {
    expect(EIGHT).toHaveLength(8);
    expect(EIGHT.filter((e) => e.diagonal)).toHaveLength(4);
    for (const e of EIGHT) expect(Math.hypot(e.x, e.z)).toBeCloseTo(1, 5);
  });
});

describe('skins change how you shoot', () => {
  const base = Object.fromEntries(
    PIECES.map((p) => [p, planShot({ piece: p, skin: 'none', from: S, to: T, side: 1, aimed: false, count: 0 })]),
  );
  const key = (p: ReturnType<typeof planShot>) =>
    JSON.stringify({ ...p, paths: p.paths.map((q) => [q.share, q.pts.map((v) => v.toArray().map((n) => +n.toFixed(3)))]) });
  it.each(SKINS.filter((s) => s.price > 0 || s.unlock).map((s) => [s.name, s] as const))('%s differs from the default shot', (_n, s) => {
    const p = planShot({ piece: s.piece, skin: s.id, from: S, to: T, side: 1, aimed: false, count: 0 });
    expect(key(p)).not.toBe(key(base[s.piece]));
  });
  it('no skin is far stronger or weaker on paper', () => {
    for (const s of SKINS) {
      if (s.piece === 'king') continue;
      const p = planShot({ piece: s.piece, skin: s.id, from: S, to: T, side: 1, aimed: false, count: 0 });
      const sum = (q: typeof p) => q.paths.reduce((a, b) => a + b.share, 0);
      const r = sum(p) / sum(base[s.piece]);
      expect(r, s.id).toBeGreaterThan(0.8);
      expect(r, s.id).toBeLessThan(1.45);
    }
  });
  it('jackpot is every eighth coin', () => {
    const hits = Array.from({ length: 16 }, (_, c) =>
      planShot({ piece: 'pawn', skin: 'goldengambit', from: S, to: T, side: 1, aimed: false, count: c }).onEnd.includes('jackpot'),
    );
    expect(hits.map((h, i) => (h ? i + 1 : 0)).filter(Boolean)).toEqual([8, 16]);
  });
});
