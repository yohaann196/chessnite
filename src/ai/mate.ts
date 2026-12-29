import type { Actor } from '../actors/actor';
import type { Mind } from './brain';
import { Ally } from './soldier';

/** Another agent who goes with you for good, and picks up whoever is down. */
export class Mate extends Ally {
  help: Actor | null = null;
  helpT = 0;
  override discreet = true;
  constructor(
    m: Mind,
    a: Actor,
    owner: Actor,
    n: number,
    private helped: (who: Actor, by: Actor) => void,
    private seen: (by: Actor, t: Actor) => void,
  ) {
    super(m, a, owner, Infinity, n);
  }
  /** Nobody spoils a quiet approach: not before the leader makes a noise, or the others know anyway. */
  protected override engages(t: Actor) {
    const { a, owner: o } = this;
    return !!t.brain?.target || a.lastHurt < 8 || o.lastHurt < 8 || (o.lastFire < 8 && o.gun.w.loud > 40);
  }
  protected override spotted(t: Actor) {
    this.seen(this.a, t);
  }
  override update(dt: number) {
    const { a, help: h } = this;
    if (h && (h.alive || h.removed)) this.help = null;
    const busy = this.help && a.alive && !a.helpless && !(this.target && this.lost < 1.5 && this.sees && a.dist(this.target.pos) < 13);
    if (!busy || !h) {
      this.helpT = 0;
      if (a.talk === 'kneel') a.talk = null;
      super.update(dt);
      return;
    }
    this.perceive(dt);
    this.leaveCover();
    const i = a.intent;
    i.fire = i.ads = i.crouch = false;
    a.alert = true;
    if (!this.go(h.pos.x, h.pos.z, dt, { near: 1.5, sprint: a.dist(h.pos) > 5 })) {
      this.helpT = 0;
      return;
    }
    this.stop();
    this.face(Math.atan2(h.pos.x - a.pos.x, h.pos.z - a.pos.z), dt);
    a.talk = 'kneel';
    this.helpT += dt;
    if (this.helpT < 3.4) return;
    this.help = null;
    this.helpT = 0;
    a.talk = null;
    this.helped(h, a);
  }
}
