import { Chess, type Square } from 'chess.js';
import * as THREE from 'three';
import type { Game } from '../core/game';
import { PUZZLES, type Puzzle } from '../data/puzzles';
import type { PieceId } from '../data/types';
import { SHRINES } from '../data/world';
import type { Mark } from '../fx/marks';
import { ui } from '../ui/state';

const NAME: Record<string, PieceId> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
/** Heights in metres on one-metre squares. */
const TALL: Record<PieceId, number> = { pawn: 0.98, knight: 1.2, bishop: 1.32, rook: 1.12, queen: 1.5, king: 1.66 };
interface Man {
  mesh: THREE.Mesh;
  sq: string;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  dur: number;
  hop: number;
  gone: boolean;
}
const ray = new THREE.Raycaster(),
  plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
  v = new THREE.Vector3();

/** Which puzzles a shrine can show: mate in one in the south, longer in the north. */
export function puzzlesFor(id: string): Puzzle[] {
  const n = Number(id.slice(1)),
    kind = n <= 3 ? 1 : n <= 6 ? 2 : 3,
    all = PUZZLES.filter((p) => p.n === kind);
  return all.filter((_, i) => i % (kind === 1 ? 3 : kind === 2 ? 3 : 2) === (n - 1) % (kind === 3 ? 2 : 3));
}

/** A chess puzzle played with stone pieces on a shrine's board. */
export class ShrineBoard {
  private men: Man[] = [];
  private chess = new Chess();
  private group = new THREE.Group();
  private line: string[] = [];
  private step = 0;
  private pick: string | null = null;
  private marks: Mark[] = [];
  private wait = 0;
  private then: (() => void) | null = null;
  private light: THREE.Material;
  private dark: THREE.Material;
  private centre: THREE.Vector3;
  private ry: number;
  private flip = false;
  solved = false;
  active = false;
  private tries = 0;
  private hover: Mark | null = null;
  /** square chosen without a mouse, column and row as the player sees them */ private cur: [number, number] | null = null;
  constructor(
    private g: Game,
    readonly id: string,
    readonly puzzle: Puzzle,
    private done: (tries: number) => void,
  ) {
    const s = SHRINES.find((x) => x.id === id)!;
    this.ry = (s.ry * Math.PI) / 180;
    const y = g.world.island.field.at(s.x, s.z);
    this.centre = new THREE.Vector3(s.x, g.world.physics.floor(s.x, y + 1.6, s.z, 0.8, 3), s.z);
    this.light = new THREE.MeshStandardMaterial({ color: '#f4ead2', roughness: 0.38 });
    this.dark = new THREE.MeshStandardMaterial({ color: '#453a56', roughness: 0.3 });
    this.group.position.copy(this.centre);
    this.group.rotation.y = this.ry;
    g.sim.root.add(this.group);
    this.reset();
    this.ui('play', this.goal);
  }
  get goal() {
    return `${this.puzzle.fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move. Checkmate in ${this.puzzle.n === 1 ? 'one' : this.puzzle.n === 2 ? 'two' : 'three'}.`;
  }
  private ui(state: 'play' | 'wrong' | 'solved', message: string) {
    ui.shrine.value = {
      fen: this.chess.fen(),
      turn: this.puzzle.fen.split(' ')[1] as 'w' | 'b',
      message,
      state,
      n: this.puzzle.n,
      goal: this.goal,
    };
  }
  /** Square centre in the group's local space. The side to move sits nearest the camera. */
  private at(sq: string, out = new THREE.Vector3()) {
    let f = sq.charCodeAt(0) - 97,
      r = Number(sq[1]) - 1;
    if (this.flip) {
      f = 7 - f;
      r = 7 - r;
    }
    return out.set(f - 3.5, 0, 3.5 - r);
  }
  private reset() {
    for (const m of this.men) m.mesh.removeFromParent();
    this.men.length = 0;
    this.chess.load(this.puzzle.fen);
    this.flip = this.chess.turn() === 'b';
    this.line = this.puzzle.solution.split(' ');
    this.step = 0;
    for (const row of this.chess.board()) for (const c of row) if (c) this.add(c.type, c.color, c.square);
    this.clearMarks();
    this.pick = null;
  }
  private add(type: string, color: string, sq: string) {
    const p = NAME[type],
      geo = this.g.sim.assets.gear.chessmen[p];
    geo.computeBoundingBox();
    const b = geo.boundingBox!,
      s = TALL[p] / (b.max.y - b.min.y);
    const m = new THREE.Mesh(geo, color === 'w' ? this.light : this.dark);
    m.scale.setScalar(s);
    m.castShadow = m.receiveShadow = true;
    this.at(sq, m.position);
    m.position.y = -b.min.y * s;
    m.userData.base = m.position.y;
    m.rotation.y = color === (this.flip ? 'b' : 'w') ? Math.PI : 0;
    this.group.add(m);
    const man: Man = { mesh: m, sq, from: m.position.clone(), to: m.position.clone(), t: 1, dur: 1, hop: 0, gone: false };
    this.men.push(man);
    return man;
  }
  /** Point the camera at the board and hand the mouse back. */
  open() {
    this.active = true;
    const g = this.g;
    const o = new THREE.Vector3(0, 8.6, 6.9).applyAxisAngle(UP, this.ry).add(this.centre);
    g.rig.shot = {
      pos: o,
      look: this.centre.clone().add(new THREE.Vector3(0, 0, 0.35).applyAxisAngle(UP, this.ry)),
      fov: innerWidth < innerHeight ? 74 : 50,
    };
    for (const a of g.sim.actors) if (a === g.sim.player) a.hidden = true;
  }
  close() {
    this.active = false;
    this.g.rig.shot = null;
    const p = this.g.sim.player;
    if (p) p.hidden = false;
    this.clearMarks();
    if (this.hover) {
      this.g.fx.marks.remove(this.hover);
      this.hover = null;
    }
    ui.shrine.value = null;
  }
  dispose() {
    this.close();
    this.group.removeFromParent();
    this.light.dispose();
    this.dark.dispose();
  }
  private clearMarks() {
    for (const m of this.marks) this.g.fx.marks.remove(m);
    this.marks.length = 0;
  }
  private mark(sq: string, color: string, kind: 'tile' | 'disc' = 'tile', r = 0.48, alpha = 0.8) {
    this.at(sq, v).applyAxisAngle(UP, this.ry).add(this.centre);
    const m = this.g.fx.marks.add(kind, v.x, v.z, r, color, 1e9, { alpha, rot: this.ry });
    m.y = this.centre.y + 0.06;
    m.flat = true;
    this.marks.push(m);
    return m;
  }
  /** Which square is under a screen point (0..1). */
  square(sx: number, sy: number): string | null {
    ray.setFromCamera(new THREE.Vector2(sx * 2 - 1, 1 - sy * 2), this.g.rig.cam);
    plane.constant = -(this.centre.y + 0.12);
    if (!ray.ray.intersectPlane(plane, v)) return null;
    v.sub(this.centre).applyAxisAngle(UP, -this.ry);
    const c = Math.floor(v.x + 4),
      r = Math.floor(4 - v.z);
    if (c < 0 || r < 0 || c > 7 || r > 7) return null;
    return this.name(c, r);
  }
  private name(c: number, r: number) {
    return this.flip ? String.fromCharCode(97 + 7 - c) + (8 - r) : String.fromCharCode(97 + c) + (r + 1);
  }
  /** Walk a cursor over the board for players without a mouse. */
  nudge(x: number, y: number) {
    const [c, r] = this.cur ?? [4 - x, 1 - y];
    this.cur = [Math.max(0, Math.min(7, c + x)), Math.max(0, Math.min(7, r + y))];
    this.point(null);
    this.g.audio.play('ui_tick', null, 0.35);
  }
  press() {
    if (this.cur) this.click(this.name(...this.cur));
    else this.nudge(0, 0);
  }
  /** Light up the square under the mouse. Returns whether a click there would do something. */
  point(sq: string | null): boolean {
    if (sq) this.cur = null;
    else if (this.cur) sq = this.name(...this.cur);
    const seek = !!this.cur;
    if (this.hover) {
      this.g.fx.marks.remove(this.hover);
      this.hover = null;
    }
    if (!sq || this.solved || this.wait > 0) return false;
    const pc = this.chess.get(sq as Square),
      mine = !!pc && pc.color === this.chess.turn(),
      to = !!this.pick && this.chess.moves({ square: this.pick as Square, verbose: true }).some((m) => m.to === sq);
    if (!mine && !to && !seek) return false;
    if (sq !== this.pick || seek) {
      this.mark(sq, '#ffffff', 'tile', 0.48, mine || to ? (seek ? 0.8 : 0.5) : 0.3);
      this.hover = this.marks.pop()!;
    }
    return true;
  }
  click(sq: string | null) {
    if (this.solved || this.wait > 0 || !sq) return;
    const pc = this.chess.get(sq as Square);
    if (this.pick) {
      const mv = this.chess.moves({ square: this.pick as Square, verbose: true }).find((m) => m.to === sq);
      if (mv) {
        this.play(mv.from, mv.to);
        return;
      }
    }
    this.clearMarks();
    this.pick = null;
    if (pc && pc.color === this.chess.turn()) {
      this.pick = sq;
      this.mark(sq, '#ffd23f', 'tile', 0.48, 0.9);
      for (const m of this.chess.moves({ square: sq as Square, verbose: true }))
        this.mark(m.to, m.captured ? '#ff6a4a' : '#7dffb0', m.captured ? 'tile' : 'disc', m.captured ? 0.46 : 0.2, 0.75);
      this.g.audio.play('stone_pick', this.centre, 0.5);
    }
  }
  private play(from: string, to: string) {
    const want = this.line[this.step],
      promo = want.length > 4 && want.startsWith(from + to) ? want[4] : 'q';
    const before = this.chess.fen();
    const mv = this.chess.move({ from, to, promotion: promo });
    this.pick = null;
    this.clearMarks();
    const right = this.chess.isCheckmate() || want.slice(0, 4) === from + to;
    this.animate(mv, 0.42);
    if (right && this.chess.isCheckmate()) {
      this.wait = 0.7;
      this.then = () => this.win();
    } else if (right) {
      this.step++;
      this.ui('play', 'Good. Now the reply.');
      this.wait = 0.95;
      this.then = () => {
        const r = this.line[this.step++];
        const m = this.chess.move({ from: r.slice(0, 2), to: r.slice(2, 4), promotion: r[4] });
        this.animate(m, 0.42);
        this.ui('play', this.puzzle.n - (this.step >> 1) === 1 ? 'Now finish it.' : 'Keep going.');
      };
    } else {
      this.tries++;
      this.ui('wrong', this.chess.isCheck() ? 'Check, but the king gets away.' : 'The king slips out. Try again.');
      this.g.audio.play('wrong', this.centre, 0.6);
      this.wait = 1.25;
      this.then = () => {
        void before;
        this.reset();
        this.ui('play', this.goal);
      };
    }
  }
  private animate(mv: { from: string; to: string; captured?: string; flags: string; promotion?: string; color: string }, dur: number) {
    const go = (from: string, to: string, hop: number) => {
      const m = this.men.find((x) => x.sq === from && !x.gone);
      if (!m) return null;
      m.sq = to;
      m.from.copy(m.mesh.position);
      this.at(to, m.to);
      m.to.y = m.mesh.userData.base as number;
      m.t = 0;
      m.dur = dur;
      m.hop = hop;
      return m;
    };
    const cap = mv.flags.includes('e') ? mv.to[0] + mv.from[1] : mv.to;
    if (mv.captured) {
      const k = this.men.find((x) => x.sq === cap && !x.gone);
      if (k) {
        k.gone = true;
        k.t = 0;
        k.dur = dur;
        k.sq = '';
      }
    }
    const isN = this.chess.get(mv.to as Square)?.type === 'n';
    const m = go(mv.from, mv.to, isN ? 1.5 : 0.35);
    if (mv.flags.includes('k')) go('h' + mv.from[1], 'f' + mv.from[1], 0.3);
    if (mv.flags.includes('q')) go('a' + mv.from[1], 'd' + mv.from[1], 0.3);
    if (mv.promotion && m) {
      const sq = mv.to;
      this.g.sim.shots.later.push({
        t: dur,
        go: () => {
          m.mesh.removeFromParent();
          m.gone = true;
          m.sq = '';
          this.add(mv.promotion!, mv.color, sq);
        },
      });
    }
    this.g.audio.play('stone_move', this.centre, 0.7, 0.95 + Math.random() * 0.1);
  }
  private win() {
    this.solved = true;
    const g = this.g,
      fx = g.fx,
      c = this.centre;
    const k = this.chess
      .board()
      .flat()
      .find((x) => x && x.type === 'k' && x.color === this.chess.turn());
    if (k) {
      this.mark(k.square, '#ff4a4a', 'tile', 0.48, 0.95);
      const m = this.men.find((x) => x.sq === k.square);
      if (m) m.mesh.userData.fall = 0;
    }
    fx.tiles(c.x, c.z, 9, '#ffd76a', 1.2);
    fx.explosion(c.clone().setY(c.y + 1.5), 3, '#ffd76a', '#ffffff', false);
    fx.particles.emit({
      sprite: 'brill',
      at: c.clone().setY(c.y + 2.4),
      vel: new THREE.Vector3(0, 0.6, 0),
      life: 1.8,
      size: 2.2,
      color: '#58e0c8',
      bright: 1.6,
      rot: 0,
      vary: 0,
    });
    g.audio.play('solved', c, 0.9);
    this.ui('solved', 'Checkmate.');
    this.done(this.tries);
  }
  update(dt: number) {
    if (this.wait > 0) {
      this.wait -= dt;
      if (this.wait <= 0) {
        const f = this.then;
        this.then = null;
        f?.();
      }
    }
    for (let i = this.men.length - 1; i >= 0; i--) {
      const m = this.men[i];
      if (m.mesh.userData.fall !== undefined && m.mesh.userData.fall < 1) {
        m.mesh.userData.fall = Math.min(1, m.mesh.userData.fall + dt * 1.6);
        const k = m.mesh.userData.fall as number;
        m.mesh.rotation.z = k * k * 1.5;
        m.mesh.position.y = (m.mesh.userData.base as number) + 0.1 * k;
      }
      if (m.t >= 1) {
        if (m.gone) {
          m.mesh.removeFromParent();
          this.men.splice(i, 1);
        }
        continue;
      }
      m.t = Math.min(1, m.t + dt / m.dur);
      const k = m.t * m.t * (3 - 2 * m.t);
      if (m.gone) {
        if (m.t > 0.75) {
          const s = (1 - m.t) / 0.25;
          m.mesh.scale.multiplyScalar(Math.max(0.6, s));
          if (m.mesh.visible && m.t > 0.9) {
            m.mesh.visible = false;
            this.g.fx.chips(m.mesh.getWorldPosition(new THREE.Vector3()), UP, 'stone', 'rock', 1);
            this.g.audio.play('hit_stone', this.centre, 0.5);
          }
        }
      } else {
        m.mesh.position.lerpVectors(m.from, m.to, k);
        m.mesh.position.y += Math.sin(k * Math.PI) * m.hop;
      }
    }
  }
}
const UP = new THREE.Vector3(0, 1, 0);
