export type Verdict = 'scale' | 'cut' | null;
/** Frames this long, in milliseconds, get in the way of the buttons. */
export const SLOW = 60;
/** Coarser than this only for a while, and for good only without a cheaper preset. */
export const COARSE = 0.65;
/** Never coarser than this. */
export const LEAST = 0.5;
/** Sixty pictures a second */
const BEAT = 1000 / 60,
  /** which still holds when one in twelve is late */ SLACK = 1.08,
  /** and the graphics card busy for no longer than this: the browser needs some of it, and a fight costs more than a quiet moment */
  WANT = 11,
  /** what part of a full picture's cost stays however small it gets */ FIXED = 0.3,
  /** milliseconds */ SOON = 3000,
  WHILE = 20000,
  LONG = 120000,
  cost = (s: number) => FIXED + (1 - FIXED) * s * s,
  /** the resolution at which a picture costs k times what it does at s */
  fitting = (s: number, k: number) => Math.sqrt(Math.max(0, (cost(s) * k - FIXED) / (1 - FIXED))),
  step = (s: number) => Math.floor(s * 20 + 1e-6) / 20,
  middle = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];

/** Whether pictures that come this far apart are sixty a second. */
export const inTime = (ms: number) => ms < BEAT * SLACK;
/**
 * At what resolution to begin if the graphics card was busy for this long with a picture in full size, or null if that
 * would be too coarse and the next cheaper preset is the better choice.
 */
export function fit(card: number, canCut: boolean): number | null {
  const s = Math.min(1, step(fitting(1, WANT / card)));
  return canCut && s < COARSE ? null : Math.max(LEAST, s);
}
/**
 * Finds out behind a curtain how fine a picture may be. `look` draws with a resolution for a moment and says how far apart
 * the pictures came, in milliseconds. Null if it takes the next cheaper preset.
 */
export async function rehearse(look: (scale: number) => Promise<number>, begin: number, canCut: boolean): Promise<number | null> {
  const late = async (s: number) => !inTime(await look(s)),
    least = canCut ? COARSE : LEAST;
  // If next to nothing comes late as well, the card is not to blame.
  if (!(await late(begin)) || (await late(0.25))) return begin;
  if (begin <= least || (await late(least))) return canCut ? null : LEAST;
  let lo = least,
    hi = begin;
  while (hi - lo > 0.1) {
    const s = step((lo + hi) / 2);
    if (await late(s)) hi = s;
    else lo = s;
  }
  // there will be more to draw as soon as people move and shoot
  return Math.max(least, step(lo - 0.05));
}

/** A change that has to prove itself: what for, how fine the picture was before, how far apart they came, and the card's time. */
interface Trial {
  what: 'finer' | 'coarser' | 'full';
  was: number;
  t: number;
  card: number;
}

/**
 * Trades resolution, then effects, for a steady sixty pictures a second. Feed it every frame's length, and how long the
 * graphics card was busy whenever that is known; it says when the resolution changed or the next cheaper preset is needed.
 *
 * What counts is when pictures come. The card's own time helps to choose, but it proves nothing: a card with little to do
 * slows its clock down and takes as long for an easy picture as for a hard one, and Safari and Firefox do not tell it at
 * all. So every change is a trial. A coarser picture has to come sooner. If it does not, one in full size follows, at twice
 * the cost: when even that comes no later, something else is to blame, say the processor or a battery saver that shows
 * thirty a second, and the picture stays as fine as it can be. A finer picture has to come in time, or it is taken back.
 * What was too much stays out of reach for a while, and for longer every time.
 */
export class Governor {
  scale = 1;
  /** smoothed frame length in milliseconds */ ms = 16;
  /** how long the graphics card says it is busy with a picture, 0 if it does not say */ card = 0;
  /** the browser shows thirty pictures a second, whatever is in them */ held = false;
  /** milliseconds after a change that say little */ private rest = 200;
  private sum = 0;
  private n = 0;
  private worst = 0;
  private looks: number[] = [];
  /** the most the card had to do lately */ private peak = 0;
  private trial: Trial | null = null;
  /** what makes pictures late, as far as a trial has shown; that holds for a while, unless they come even later than then */
  private blame: 'card' | 'other' | null = null;
  private holds = 0;
  private then = 0;
  private doubt = WHILE;
  /** for how long all has been well */ private calm = 0;
  /** and how many looks in a row it has not */ private late = 0;
  /** what was not too much lately, for how long that counts, and for how long next time */
  private top = 1;
  private wait = 0;
  private patience = SOON * 3;
  /** how often not even a coarse picture came in time */ private rough = 0;
  /** what our own code took before that had the last cheaper preset */ private helped = Infinity;

  /** pictures come in time */
  get smooth() {
    return !this.late;
  }
  /** a change is proving itself, so nothing else should get in its way */
  get trying() {
    return !!this.trial;
  }
  /** For those who picked a preset: only keep count. */
  note(ms: number, card: number | null) {
    this.ms += (ms - this.ms) * 0.05;
    this.late = this.ms < BEAT * 1.2 ? 0 : 1;
    if (card !== null) this.card = this.card ? this.card + (card - this.card) * 0.2 : card;
  }
  /** @param work how long our own code takes for a frame */
  tick(ms: number, canCut: boolean, card: number | null = null, work = 0): Verdict {
    this.ms += (ms - this.ms) * 0.05;
    if ((this.holds -= ms) < 0) this.blame = null;
    if ((this.wait -= ms) < 0) this.top = 1;
    if (this.rest > 0) {
      this.rest -= ms;
      return null;
    }
    this.sum += ms;
    this.n++;
    this.worst = Math.max(this.worst, ms);
    if (card !== null) this.looks.push(card);
    if (this.sum < 500 || (this.n < 5 && this.sum < 1500)) return null;

    // without the longest frame: one hiccup is none of ours
    const span = this.sum,
      t = this.n > 2 ? (span - this.worst) / (this.n - 1) : span / this.n,
      even = this.worst < t * SLACK;
    if (this.looks.length) {
      this.card = middle(this.looks);
      this.peak = Math.max(this.card, this.peak + (this.card - this.peak) * 0.12);
    }
    this.clear();
    if (t < BEAT * 1.5) this.held = false;
    const beat = this.held ? BEAT * 2 : BEAT;
    return t < beat * SLACK ? this.inTime(t, span, canCut) : this.tooLate(t, beat, even, canCut, work);
  }

  private inTime(t: number, span: number, canCut: boolean): Verdict {
    const { trial, card, scale } = this;
    this.late = 0;
    this.calm += span;
    if (trial?.what === 'finer') {
      // More to draw, and the card's time has grown along: that is what it really takes, and more than it should.
      const grown = card / trial.card - 1,
        due = cost(scale) / cost(trial.was) - 1;
      if (card > WANT * 1.2 && grown > due * 0.6) return this.tooMuch(trial.was, canCut);
      if (this.calm < 1000) return null;
      if (scale >= COARSE) this.rough = 0;
    }
    this.trial = null;
    if (scale >= 1 && this.calm > LONG) this.patience = SOON * 3;
    const s = Math.min(this.top, step(scale + 0.15), card > 0 && card <= WANT ? step(fitting(scale, WANT / this.peak)) : 1);
    return this.calm < SOON || s < scale + 0.04 ? null : this.go(s, 'finer', t);
  }

  private tooLate(t: number, beat: number, even: boolean, canCut: boolean, work: number): Verdict {
    const { trial, scale, card } = this;
    this.trial = null;
    this.calm = 0;
    this.late++;
    if (trial?.what === 'finer') return this.tooMuch(trial.was, canCut);
    if (t > this.then * 1.25 && this.blame === 'other') this.blame = null;
    if (trial?.what === 'coarser' && !this.blame) {
      const hoped = trial.t - Math.max(beat, (trial.t * cost(scale)) / cost(trial.was));
      if (trial.t - t < hoped * 0.35) return this.go(1, 'full', t);
    }
    if (trial?.what === 'full') {
      this.blame = t > trial.t * 1.1 ? 'card' : 'other';
      this.holds = this.doubt;
      this.doubt = Math.min(LONG, this.doubt * 2);
      this.then = t;
      if (this.blame === 'card') return this.go(trial.was);
      this.held = even && Math.abs(t - BEAT * 2) < 1;
    }
    // Far too slow: a cheaper preset is needed anyway.
    if (canCut && (t > SLOW * 3 || (t > SLOW && this.late > 1))) return this.cut();
    if (this.blame === 'other' || (card > 0 && card <= WANT)) {
      // The processor cannot keep up. Fewer people and things in the distance may help, a coarser picture does not.
      if (!canCut || t < 28 || work < 14 || work > this.helped * 0.9 || this.late < 6) return null;
      this.helped = work;
      return this.cut();
    }
    // If the card's time does not explain it, a trial says more when the coarser picture ought to be there in time.
    const k = card > beat * 0.95 ? WANT / Math.min(t, card) : (beat * 0.85) / t,
      s = Math.max(LEAST, step(fitting(scale, k)));
    if (s < scale - 0.04) return this.tooMuch(s, canCut, 'coarser', t);
    if (!canCut) return null;
    return this.blame ? this.cut() : this.go(1, 'full', t);
  }

  /** What the picture is like now was too much. Go on with this. */
  private tooMuch(s: number, canCut: boolean, what: Trial['what'] | null = null, t = 0): Verdict {
    // a fight is over soon, but a picture should not stay that coarse
    if (canCut && this.scale <= COARSE && ++this.rough > 2) return this.cut();
    if (this.wait < 0) this.patience = Math.min(LONG, this.patience * 2);
    this.wait = this.patience;
    this.top = Math.max(LEAST, step(Math.min(this.scale - 0.05, s + 0.15)));
    this.calm = 0;
    return this.go(s, what, t);
  }
  private go(s: number, what: Trial['what'] | null = null, t = 0): Verdict {
    this.trial = what && { what, was: this.scale, t, card: this.card };
    this.peak *= cost(s) / cost(this.scale);
    this.scale = s;
    this.rest = 80;
    if (what === 'finer') {
      this.calm = 0;
      // a card that has slowed down needs a moment to get going
      this.rest = 250;
    }
    return 'scale';
  }
  private cut(): Verdict {
    this.reset(Math.max(COARSE, this.scale));
    return 'cut';
  }
  private clear() {
    this.sum = this.n = this.worst = 0;
    this.looks.length = 0;
  }
  /** Start over, for example after the player picked a preset or with a cheaper one. */
  reset(scale = 1) {
    this.scale = scale;
    this.clear();
    this.calm = this.late = this.rough = this.peak = this.card = this.holds = this.wait = 0;
    this.trial = this.blame = null;
    this.held = false;
    this.top = 1;
    this.patience = SOON * 3;
    this.doubt = WHILE;
    this.rest = 100;
  }
}
