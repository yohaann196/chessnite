import { Vector3 } from 'three';
import type { PieceId } from '../data/types.ts';

/**
 * How each piece's shot travels from the muzzle S to the aim point T.
 * Pure geometry: this file knows nothing about rendering, damage or time.
 */
export interface PathSpec {
  pts: Vector3[];
  /** share of the shot's damage */ share: number;
}
export interface PatternOptions {
  /** alternates left and right */ side: 1 | -1;
  /** aiming down sights */ aimed: boolean;
  /** longest diamond of a zig-zag, to squeeze through gaps */ size?: number;
}

const UP = new Vector3(0, 1, 0);
export interface Basis {
  f: Vector3;
  r: Vector3;
  u: Vector3;
  d: number;
}
/** Forward, right and up around the line of fire. */
export function basis(s: Vector3, t: Vector3): Basis {
  const f = t.clone().sub(s),
    d = Math.max(0.001, f.length());
  f.divideScalar(d);
  const r = f.clone().cross(UP);
  if (r.lengthSq() < 1e-6) r.set(1, 0, 0);
  r.normalize();
  return { f, r, u: r.clone().cross(f).normalize(), d };
}
const at = (s: Vector3, b: Basis, f: number, r = 0, u = 0) =>
  s.clone().addScaledVector(b.f, f).addScaledVector(b.r, r).addScaledVector(b.u, u);

/** Straight, then a 45 degree cut onto the target: the way a pawn captures. */
export function pawnPath(s: Vector3, t: Vector3, side: 1 | -1): Vector3[] {
  const b = basis(s, t),
    c = Math.min(2.2, b.d / 3);
  return [s.clone(), at(s, b, b.d - c, c * side), t.clone()];
}
export const KNIGHT_MAX_SIDE = 8;
/** Two parts along, one part across, with a right angle between them. */
export function knightPath(s: Vector3, t: Vector3, side: 1 | -1, over: boolean): Vector3[] {
  const b = basis(s, t),
    short = Math.min(b.d / Math.sqrt(5), KNIGHT_MAX_SIDE),
    long = Math.sqrt(b.d * b.d - short * short);
  const cos = long / b.d,
    sin = short / b.d; // the long leg leans away from the target line
  const along = long * cos,
    across = long * sin;
  return [s.clone(), over ? at(s, b, along, 0, across) : at(s, b, along, across * side), t.clone()];
}
export const DIAMOND = 6.5;
/** Zig-zag made only of 45 degree legs; crosses the line of fire at the end of every diamond. */
export function diagonalPath(s: Vector3, t: Vector3, side: 1 | -1, size = DIAMOND, vertical = false): Vector3[] {
  const b = basis(s, t),
    n = Math.max(1, Math.round(b.d / size)),
    l = b.d / n,
    pts = [s.clone()];
  for (let i = 0; i < n; i++) {
    const w = (l / 2) * side * (i % 2 ? -1 : 1);
    pts.push(at(s, b, (i + 0.5) * l, vertical ? 0 : w, vertical ? w : 0));
    pts.push(at(s, b, (i + 1) * l));
  }
  return pts;
}
/** A rook's file: straight through the target to the end of the range. */
export function straightPath(s: Vector3, t: Vector3, range: number): Vector3[] {
  const b = basis(s, t);
  return [s.clone(), at(s, b, Math.max(b.d, range))];
}

/** Every path of one trigger pull. Kings have none: they hit an area. */
export function shotPaths(piece: PieceId, s: Vector3, t: Vector3, range: number, o: PatternOptions): PathSpec[] {
  switch (piece) {
    case 'pawn':
      return [{ pts: pawnPath(s, t, o.side), share: 1 }];
    case 'knight':
      return [{ pts: knightPath(s, t, o.side, o.aimed), share: 1 }];
    case 'bishop':
      return [
        { pts: diagonalPath(s, t, 1, o.size), share: 1 },
        { pts: diagonalPath(s, t, -1, o.size), share: 1 },
      ];
    case 'rook':
      return [{ pts: straightPath(s, t, range), share: 1 }];
    case 'queen':
      return [
        { pts: straightPath(s, t, 0), share: 1 },
        { pts: diagonalPath(s, t, 1, Math.min(5.5, o.size ?? 9)), share: 0.55 },
        { pts: diagonalPath(s, t, -1, Math.min(5.5, o.size ?? 9)), share: 0.55 },
      ];
    case 'king':
      return [];
  }
}

export interface Shock {
  front: number;
  around: number;
  half: number;
}
export const KING_SHOCK: Shock = { front: 11, around: 5, half: (50 * Math.PI) / 180 };
/** Damage share of a king's shockwave at a point relative to the king (0 = missed). */
export function shockShare(dx: number, dz: number, facing: { x: number; z: number }, k: Shock = KING_SHOCK, scale = 1) {
  const d = Math.hypot(dx, dz);
  if (d < 0.01) return 1;
  const c = (dx * facing.x + dz * facing.z) / d;
  if (d <= k.front * scale && c >= Math.cos(k.half)) return 1;
  return d <= k.around * scale ? 0.5 : 0;
}

export const pathLength = (p: Vector3[]) => {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += p[i].distanceTo(p[i - 1]);
  return l;
};
/** Eight compass directions of the board: ranks, files and both diagonals. */
export const EIGHT = Array.from({ length: 8 }, (_, i) => ({
  x: Math.round(Math.sin((i * Math.PI) / 4) * 1e6) / 1e6,
  z: Math.round(Math.cos((i * Math.PI) / 4) * 1e6) / 1e6,
  diagonal: i % 2 === 1,
}));
export const FOUR = EIGHT.filter((e) => !e.diagonal);
