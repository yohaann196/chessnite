import { Vector3 } from 'three';
import { PIECE } from '../data/pieces.ts';
import type { PieceId } from '../data/types.ts';
import { basis, diagonalPath, knightPath, pawnPath, shotPaths, straightPath, type PathSpec } from './patterns.ts';

/** What happens along the way, at a corner, on a hit or at the end of a path. */
export type Effect =
  | 'burst'
  | 'jackpot'
  | 'icepatch'
  | 'chill'
  | 'strike'
  | 'chain'
  | 'hunt'
  | 'firetrail'
  | 'cloud'
  | 'hole'
  | 'plus'
  | 'burnline'
  | 'sting'
  | 'shatter'
  | 'split8'
  | 'leech'
  | 'raise'
  | 'burn'
  | 'nova'
  | 'dance'
  | 'backstab'
  | 'vanish'
  | 'meet';
export interface ShotPlan {
  paths: PathSpec[];
  speed: number;
  radius: number;
  pierce: number;
  bounce: number;
  /** damage gained per bounce */ bounceGain: number;
  /** seconds of charge for full power; 0 fires at once */ charge: number;
  /** hits instantly */ beam: boolean;
  /** seeks enemies instead of following the path */ homing: boolean;
  onTurn: Effect[];
  onHit: Effect[];
  onEnd: Effect[];
  onKill: Effect[];
  /** area shot (king) */ shock: { scale: number; nova: boolean } | null;
}
export interface ShotInput {
  piece: PieceId;
  skin: string;
  from: Vector3;
  to: Vector3;
  side: 1 | -1;
  aimed: boolean;
  /** shots fired so far */ count: number;
  range?: number;
  /** longest diamond of a zig-zag */ size?: number;
}

const spun = (s: Vector3, t: Vector3, a: number) => {
  const b = basis(s, t);
  return s
    .clone()
    .addScaledVector(b.f, b.d * Math.cos(a))
    .addScaledVector(b.r, b.d * Math.sin(a));
};
const DEG = Math.PI / 180;

/** Turn a trigger pull into paths and effects. The piece decides the geometry; the skin bends it. */
export function planShot(i: ShotInput): ShotPlan {
  const p = PIECE[i.piece],
    range = i.range ?? p.range;
  const { from: s, to: t, side } = i;
  const plan: ShotPlan = {
    paths: shotPaths(i.piece, s, t, range, i),
    speed: p.speed,
    radius: i.piece === 'rook' ? 0.42 : 0.3,
    pierce: p.pierce,
    bounce: i.piece === 'bishop' ? 2 : 0,
    bounceGain: 0,
    charge: 0,
    beam: false,
    homing: false,
    onTurn: [],
    onHit: [],
    onEnd: [],
    onKill: [],
    shock: i.piece === 'king' ? { scale: 1, nova: false } : null,
  };
  switch (i.skin) {
    case 'toysoldier':
      plan.paths = [0, 4.5, -4.5].map((a) => ({ pts: pawnPath(s, spun(s, t, a * DEG), side), share: 0.42 }));
      plan.bounce = 2;
      plan.bounceGain = 0.35;
      break;
    case 'shadowpawn':
      plan.paths = [0, 6, -6].map((a) => ({ pts: pawnPath(s, spun(s, t, a * DEG), side), share: 0.45 }));
      plan.onHit = ['backstab'];
      plan.onKill = ['vanish'];
      break;
    case 'goldengambit':
      plan.onHit = ['burst'];
      plan.onEnd = (i.count + 1) % 8 === 0 ? ['burst', 'jackpot'] : ['burst'];
      break;
    case 'frostcharger':
      plan.onTurn = ['icepatch'];
      plan.onHit = ['chill'];
      break;
    case 'stormstallion':
      plan.onTurn = ['strike'];
      plan.onHit = ['chain'];
      plan.speed *= 1.3;
      break;
    case 'nightmare':
      plan.onTurn = ['firetrail'];
      plan.onHit = ['burn'];
      plan.onEnd = ['hunt'];
      break;
    case 'plaguedoctor':
      plan.onTurn = ['cloud'];
      plan.onEnd = ['cloud'];
      break;
    case 'stainedglass':
      plan.paths = [
        ...[1, -1].map((q) => ({ pts: diagonalPath(s, t, q as 1 | -1, i.size), share: 0.58 })),
        ...[1, -1].map((q) => ({ pts: diagonalPath(s, t, q as 1 | -1, i.size, true), share: 0.58 })),
      ];
      break;
    case 'voidcaller':
      plan.onEnd = ['meet', 'hole'];
      break;
    case 'sandcastle':
      plan.pierce = 0;
      plan.onEnd = ['plus'];
      plan.onHit = ['plus'];
      break;
    case 'magmatower':
      plan.onEnd = ['burnline'];
      plan.onHit = ['burn'];
      break;
    case 'neoncitadel':
      plan.charge = 0.85;
      plan.beam = true;
      plan.paths = [{ pts: straightPath(s, t, 420), share: 1 }];
      break;
    case 'queenbee':
      plan.homing = true;
      plan.speed = 30;
      plan.paths = [-2, -1, 0, 1, 2].map((k) => ({ pts: straightPath(s, spun(s, t, k * 11 * DEG), 0), share: 0.4 }));
      plan.onHit = ['sting'];
      break;
    case 'icequeen':
      plan.onHit = ['chill', 'shatter'];
      break;
    case 'galaxyqueen':
      plan.onEnd = ['split8'];
      plan.onHit = ['split8'];
      plan.paths = plan.paths.map((q) => ({ ...q, share: q.share * 0.88 }));
      break;
    case 'boneking':
      plan.onHit = ['leech'];
      plan.onKill = ['raise'];
      break;
    case 'sunking':
      plan.onHit = ['burn'];
      plan.shock = { scale: (i.count + 1) % 4 === 0 ? 1.6 : 1.25, nova: (i.count + 1) % 4 === 0 };
      break;
    case 'discoking':
      plan.onHit = ['dance'];
      break;
  }
  return plan;
}
export { knightPath };
