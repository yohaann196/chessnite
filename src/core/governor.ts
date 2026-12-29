export type Verdict = 'scale' | 'cut' | null;
/** Frames this long, in milliseconds, get in the way of the buttons. */
export const SLOW = 60;
/** Sixty pictures a second */
const BEAT = 1000 / 60,
  /** and the graphics card busy for no longer than this: the browser needs some of it, and a fight costs more than a quiet moment */
  WANT = 11,
  /** what part of a full picture's cost stays however small it gets */ FIXED = 0.3,
  /** no coarser than this while there is a cheaper preset, and in the end */ COARSE = 0.65,
  LEAST = 0.5,
  cost = (s: number) => FIXED + (1 - FIXED) * s * s,
  /** the resolution at which a picture costs k times what it does at s */
  fitting = (s: number, k: number) => Math.sqrt(Math.max(0, (cost(s) * k - FIXED) / (1 - FIXED))),
  step = (s: number) => Math.floor(s * 20 + 1e-6) / 20,
  middle = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];

/**
 * Trades resolution, then effects, for a steady sixty pictures a second. Feed it every frame's length, and how long the
 * graphics card was busy whenever that is known; it says when the resolution changed or the next cheaper preset is needed.
 * Late pictures that are not the card's fault, as with a battery saver that shows thirty a second, change nothing: a
 * coarser picture would come just as late.
 */
export class Governor {
  scale = 1;
  /** smoothed frame length in milliseconds */ ms = 16;
  /** how long the graphics card is busy with a picture */ card = 0;
  /** milliseconds after a change that say little */ private rest = 200;
  private sum = 0;
  private n = 0;
  private worst = 0;
  private looks: number[] = [];
  /** the most it had to do lately */ private peak = 0;
  private calm = 0;
  private late = 0;
  /** what our own code took before that had the last cheaper preset */ private helped = Infinity;

  /** @param work how long our own code takes for a frame */
  tick(ms: number, canCut: boolean, card: number | null = null, work = 0): Verdict {
    this.ms += (ms - this.ms) * 0.05;
    if (this.rest > 0) {
      this.rest -= ms;
      return null;
    }
    this.sum += ms;
    this.n++;
    this.worst = Math.max(this.worst, ms);
    if (card !== null) this.looks.push(card);
    if (this.sum < 500 || (this.n < 5 && this.sum < 1500)) return null;

    // half a second at a time, without its longest frame: one hiccup is none of ours
    const span = this.sum,
      t = this.n > 2 ? (span - this.worst) / (this.n - 1) : span / this.n,
      busy = Math.min(t, this.looks.length ? middle(this.looks) : this.card || t);
    this.clear();
    this.card = busy;
    this.peak = Math.max(busy, this.peak + (busy - this.peak) * 0.12);
    if (t < BEAT * 1.12) {
      this.late = 0;
      this.calm += span;
      const s = Math.min(1, this.scale + 0.15, step(fitting(this.scale, WANT / this.peak)));
      if (this.calm < 3000 || s < this.scale + 0.04) return null;
      this.calm = 1500;
      return this.go(s);
    }
    this.calm = 0;
    if (busy <= WANT) {
      // The processor cannot keep up. Fewer people and things in the distance may help, a coarser picture does not.
      if (!canCut || t < 28 || work < 14 || work > this.helped * 0.9 || ++this.late < 6) return null;
      this.helped = work;
      return this.cut();
    }
    // Far too slow: a cheaper preset is needed anyway.
    if (canCut && t > SLOW) return this.cut();
    const s = Math.max(canCut ? COARSE : LEAST, step(fitting(this.scale, WANT / busy)));
    if (s < this.scale - 0.04) return this.go(s);
    // as coarse as it may get, and still late: but one explosion is no reason
    if (canCut && ++this.late > 2) return this.cut();
    return null;
  }
  private go(s: number): Verdict {
    this.peak *= cost(s) / cost(this.scale);
    this.scale = s;
    this.late = 0;
    this.rest = 80;
    return 'scale';
  }
  private cut(): Verdict {
    this.late = this.peak = this.card = 0;
    this.rest = 150;
    return 'cut';
  }
  private clear() {
    this.sum = this.n = this.worst = 0;
    this.looks.length = 0;
  }
  /**
   * The graphics card was busy for this long with a picture that nobody has seen: begin at a resolution that fits.
   * False if that would be too coarse, and the next cheaper preset is the better choice.
   */
  fit(card: number, canCut: boolean) {
    const s = Math.min(1, step(fitting(this.scale, (WANT * 1.1) / card)));
    if (canCut && s < COARSE) return false;
    this.scale = Math.max(LEAST, s);
    this.clear();
    this.card = this.peak = card;
    this.rest = 100;
    this.calm = this.late = 0;
    return true;
  }
  /** Start over, for example after the player picked a preset or with a cheaper one. */
  reset(scale = 1) {
    this.scale = scale;
    this.clear();
    this.calm = this.late = this.peak = this.card = 0;
    this.rest = 100;
  }
}
