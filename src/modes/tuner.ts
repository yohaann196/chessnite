import type { Game } from '../core/game';
import { ui, type TunerView } from '../ui/state';

const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** A Meridian relay: turn the knobs until your wave lies on theirs, then you can hear them. */
export class Tuner {
  private at: [number, number, number];
  private to: [number, number, number];
  private held = 0;
  done = false;
  constructor(
    private g: Game,
    private name: string,
    n: number,
    private end: (won: boolean) => void,
  ) {
    // the same relay always wants the same, so that nobody can fish for an easier one
    const r = (k: number) => {
      const s = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453;
      return s - Math.floor(s);
    };
    this.to = [0.18 + r(1) * 0.64, 0.25 + r(2) * 0.6, n > 3 ? 0.15 + r(3) * 0.7 : 0];
    // never close to it at the start
    this.at = [this.to[0] > 0.5 ? 0.08 : 0.92, this.to[1] > 0.55 ? 0.2 : 0.9, n > 3 ? (this.to[2] + 0.5) % 1 : 0];
    this.knobs = n > 3 ? 3 : 2;
    this.show();
    g.openOverlay('tuner', false);
  }
  private knobs: 2 | 3;
  /** 1 when both lie on top of each other */
  private get match() {
    const e = [6.5, 2.2, 3].map((k, i) => (i < this.knobs ? Math.abs(this.at[i] - this.to[i]) * k : 0));
    return clamp(1 - Math.hypot(...e) * 0.62);
  }
  private show() {
    const v: TunerView = {
      name: this.name,
      at: [...this.at],
      to: this.to,
      knobs: this.knobs,
      match: this.match,
      held: this.held,
      done: this.done,
    };
    ui.tuner.value = v;
  }
  /** Turn knob `i` to `v`, 0–1. */
  turn(i: number, v: number) {
    if (this.done) return;
    this.at[i] = clamp(v);
    this.show();
  }
  nudge(i: number, by: number) {
    this.turn(i, this.at[i] + by);
  }
  update(dt: number) {
    const { audio } = this.g,
      m = this.match;
    audio.loop('tuner', 'static', null, this.done ? 0.02 : 0.05 + (1 - m) * 0.42, 0.9 + m * 0.2);
    if (this.done) {
      this.held += dt;
      if (this.held > 2) this.close(true);
      return;
    }
    const was = this.held;
    this.held = m > 0.9 ? Math.min(1, this.held + dt / 0.9) : Math.max(0, this.held - dt * 2);
    if (this.held >= 1) {
      this.done = true;
      this.held = 1;
      audio.play('terminal', null, 0.6);
      audio.play('radio_in', null, 0.7);
    }
    if (this.held !== was) this.show();
  }
  close(won = false) {
    ui.tuner.value = null;
    this.g.closeOverlay();
    this.end(won);
  }
}
