import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { VOICE } from '../data/voices';
import { ui, type Line } from '../ui/state';
import { newHit } from '../world/physics';
import type { Field } from './field';
import type { Say } from './mission';

export interface Option {
  label: string;
  go: () => void;
}
const hit = newHit(),
  head = new THREE.Vector3(),
  d = new THREE.Vector3(),
  at = new THREE.Vector3();

/** Two people talking: line by line, with questions one can ask, and the camera on whoever speaks. */
export class Talk {
  private i = 0;
  private asked = new Set<number>();
  private t = 0;
  private side: number;
  done = false;
  constructor(
    private f: Field,
    readonly a: Actor,
    private lines: Say[],
    /** offered with the last line; without them the talk just ends */ private last: Option[] | null,
    private end: () => void,
  ) {
    const me = f.me;
    this.side = Math.sin(a.yaw - Math.atan2(me.pos.x - a.pos.x, me.pos.z - a.pos.z)) > 0 ? 1 : -1;
    a.data.talking = true;
    f.film(true);
    f.g.openOverlay('talk', false);
    // nobody stands in the picture
    me.hidden = true;
    this.show();
    this.look(true);
  }
  private view(l: Say, o: Partial<Line>): Line {
    const p = VOICE[l.who];
    return { who: p.name, role: p.role, look: p.look, text: l.text, more: true, next: () => this.next(), ...o };
  }
  private show() {
    const l = this.lines[this.i],
      open = l.ask?.map((q, n) => [q, n] as const).filter(([, n]) => !this.asked.has(n)) ?? [],
      final = this.i === this.lines.length - 1;
    let options: Option[] | undefined;
    if (open.length)
      options = [
        ...open.map(([[q, answer], n]) => ({
          label: q,
          go: () => {
            this.asked.add(n);
            ui.talk.value = this.view({ who: l.who, text: answer }, { next: () => (open.length > 1 ? this.show() : this.next()) });
          },
        })),
        { label: 'Go on.', go: () => this.next() },
      ];
    else if (final && this.last) options = this.last.map((q) => ({ label: q.label, go: () => this.pick(q) }));
    ui.talk.value = this.view(l, { more: !final, options });
  }
  private pick(q: Option) {
    q.go();
  }
  private next() {
    if (this.done) return;
    if (++this.i >= this.lines.length) this.close();
    else {
      this.asked.clear();
      this.show();
    }
  }
  /** Something else is said instead: an answer, or the details of a job. */
  turn(lines: Say[], last: Option[] | null) {
    this.lines = lines;
    this.last = last;
    this.i = 0;
    this.asked.clear();
    this.show();
  }
  /** Quietly, because the game goes elsewhere: into the store, or back to the lobby. */
  leave() {
    if (this.done) return;
    this.done = true;
    this.a.data.talking = false;
    this.f.me.hidden = false;
    ui.talk.value = null;
    ui.overlay.value = null;
    this.f.film(false);
  }
  close() {
    if (this.done) return;
    this.leave();
    this.f.g.closeOverlay();
    this.end();
  }
  /** Head and shoulders, from beside whoever listens. */
  private look(cut: boolean) {
    const { a, f } = this,
      me = f.me,
      ph = f.g.world.physics,
      low = a.talk === 'sit' || a.talk === 'sittalk' ? 0.52 : 0;
    head.set(a.pos.x, a.pos.y + a.height * 0.9 - low, a.pos.z);
    const q = Math.atan2(me.pos.x - a.pos.x, me.pos.z - a.pos.z) + this.side * 0.3,
      far = 1.95 - Math.min(0.16, this.t * 0.006);
    d.set(Math.sin(q), 0.02, Math.cos(q));
    const h = ph.raycast(head, d, far + 0.25, hit);
    at.copy(head).addScaledVector(d, h ? Math.max(0.9, h.dist - 0.25) : far);
    // the face to one side, the room beside it
    d.set(head.x - Math.cos(q) * 0.24 * this.side, head.y - 0.1, head.z + Math.sin(q) * 0.24 * this.side);
    f.shoot(at, d, 33, cut);
  }
  update(dt: number) {
    if (this.done) return;
    this.t += dt;
    this.look(false);
    // somebody opened fire: talk later
    if (this.f.fighting) this.leave();
  }
}
