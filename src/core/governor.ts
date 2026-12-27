export type Verdict = 'scale' | 'cut' | null;
const LOW = 0.6;
/** Frames this long, in milliseconds, get in the way of the buttons. */
export const SLOW = 60;
/**
 * Trades resolution, then effects, for a steady frame rate. Feed it every frame's length; it says when the
 * resolution changed or when the next cheaper preset is needed.
 */
export class Governor {
  scale = 1;
  /** smoothed frame length in milliseconds */
  ms = 16;
  private wait = 2500;
  private smooth = 0;
  private raised = 0;
  private ceiling = 1;
  private capped = 0;

  tick(ms: number, canCut: boolean): Verdict {
    this.ms += (ms - this.ms) * 0.05;
    this.wait -= ms;
    this.raised = Math.max(0, this.raised - ms);
    // A 60 Hz screen never reports less than 16.7 ms, so "keeps up for a while" has to count as room to spare.
    this.smooth = this.ms < 17.8 ? this.smooth + ms : 0;
    if (this.ceiling < 1 && (this.capped += ms) > 90000) {
      this.ceiling = Math.min(1, this.ceiling + 0.1);
      this.capped = 0;
    }
    if (this.wait > 0) return null;
    // Far too slow: going down step by step would take half a minute.
    if (this.ms > SLOW && (canCut || this.scale > LOW + 0.01)) {
      this.wait = 2500;
      this.ceiling = 1;
      this.scale = canCut ? 0.85 : LOW;
      return canCut ? 'cut' : 'scale';
    }
    if (this.ms > 24 && this.scale > LOW + 0.01) {
      // It struggles right after going up: remember that limit for a minute and a half.
      if (this.raised > 0) {
        this.ceiling = this.scale - 0.1;
        this.capped = 0;
      }
      this.scale = Math.max(LOW, this.scale - 0.1);
      this.raised = 0;
      this.wait = 1300;
      return 'scale';
    }
    if (this.ms > 27 && this.scale <= LOW + 0.01) {
      this.wait = canCut ? 4000 : 8500;
      if (!canCut) return null;
      this.scale = 0.85;
      this.ceiling = 1;
      return 'cut';
    }
    if ((this.ms < 14 || this.smooth > 6000) && this.scale < this.ceiling - 0.01) {
      this.scale = Math.min(this.ceiling, this.scale + 0.1);
      this.raised = 9000;
      this.smooth = 0;
      this.wait = 2500;
      return 'scale';
    }
    return null;
  }
  /** One frame took this long before anybody was watching: begin at a resolution that fits. */
  fit(ms: number) {
    this.ms = ms;
    this.wait = 2500;
    if (ms > 24) this.scale = Math.max(LOW, Math.floor(this.scale * Math.sqrt(20 / ms) * 10) / 10);
    return this.scale;
  }
  /** Start over at full resolution, for example after the player picked a preset. */
  reset() {
    this.scale = this.ceiling = 1;
    this.smooth = this.raised = 0;
    this.wait = 2500;
  }
}
