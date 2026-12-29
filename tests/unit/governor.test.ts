import { describe, expect, it } from 'vitest';
import { fit, Governor, rehearse } from '../../src/core/governor';

interface Machine {
  /** how long the graphics card takes for a picture at a preset (0 = cheapest) in full size, at full speed */ cost: number[];
  /** how often the screen shows a new one */ hz?: number;
  /** what our own code needs, whatever the picture */ work?: number;
  /** whether the card says how long it was busy */ tells?: boolean;
  /** whether it slows down when there is little to do, as every modern one does; the time it tells then grows */ saves?: boolean;
  /** whether the browser works on two pictures at a time; without that, one that is a little late costs a whole beat */ ahead?: boolean;
  /** how much harder it is at some moment, in seconds */ load?: (t: number) => number;
  /** every so many pictures something else on the computer takes this long */ hiccup?: [every: number, ms: number];
  begin?: number;
  /** at which resolution it begins */ scale?: number;
}
function play(m: Machine, seconds: number) {
  const {
      cost,
      hz = 60,
      work = 4,
      tells = true,
      saves = false,
      ahead = false,
      load = () => 1,
      hiccup,
      begin = cost.length - 1,
      scale = 1,
    } = m,
    g = Object.assign(new Governor(), { scale }),
    log: { t: number; what: string; scale: number; preset: number }[] = [],
    lengths: { t: number; ms: number }[] = [],
    scales: { t: number; scale: number }[] = [];
  let preset = begin,
    t = 0,
    shown = 0,
    asked = 0,
    speed = 1,
    n = 0;
  while (t < seconds * 1000) {
    const busy = cost[preset] * (0.3 + 0.7 * g.scale * g.scale) * load(t / 1000) * (0.97 + 0.06 * ((t * 7919) % 1));
    // it speeds up as soon as it is late, and slows down bit by bit until it is busy four fifths of the time
    if (saves) speed = Math.min(1, Math.max(0.35, speed + Math.max(-0.02, Math.min(0.25, busy / 13.3 - speed))));
    const card = busy / speed,
      own = work + (hiccup && ++n % hiccup[0] === 0 ? hiccup[1] : 0);
    // the next picture is there when card and code are through, and appears with the next beat of the screen
    t = Math.max(t + own, t + card);
    const beat = Math.max(shown + 1, Math.ceil((t * hz) / 1000 - 0.05)),
      ms = ((beat - shown) * 1000) / hz;
    shown = beat;
    t = ahead ? Math.max(t, ((beat - 1) * 1000) / hz) : (beat * 1000) / hz - 1e-6;
    lengths.push({ t: t / 1000, ms });
    scales.push({ t: t / 1000, scale: g.scale });
    const look = tells && t - asked > 120;
    if (look) asked = t;
    const v = g.tick(ms, preset > 0, look ? card : null, work);
    if (v === 'cut') preset--;
    if (v) log.push({ t: t / 1000, what: v, scale: g.scale, preset });
  }
  const between = <T extends { t: number }>(a: T[], from: number, to = seconds) => a.filter((l) => l.t > from && l.t <= to);
  return {
    g,
    preset,
    log,
    /** pictures a second */ fps(from: number, to?: number) {
      const a = between(lengths, from, to);
      return (1000 * a.length) / a.reduce((s, l) => s + l.ms, 0);
    },
    /** how fine the picture was on average */ fine(from: number, to?: number) {
      const a = between(scales, from, to);
      return a.reduce((s, l) => s + l.scale, 0) / a.length;
    },
  };
}
/** Chrome tells the card's time, Safari and Firefox do not, and all of them run on cards that save power. */
const KINDS = [
  { tells: true, saves: false },
  { tells: true, saves: true },
  { tells: false, saves: true },
  { tells: true, saves: true, ahead: true },
  { tells: false, saves: true, ahead: true },
];

describe('automatic quality', () => {
  it('leaves a fast machine alone', () => {
    for (const kind of KINDS) {
      const r = play({ cost: [3, 5, 8, 10], ...kind }, 120);
      expect([r.preset, r.g.scale, r.log.length]).toEqual([3, 1, 0]);
    }
  });
  it('gives sixty pictures a second to whoever can have them, within three seconds, at most one in ten late', () => {
    for (const kind of KINDS)
      for (const cost of [
        [6, 9, 14, 18],
        [8, 12, 18, 26],
        [10, 16, 24, 34],
        [13, 20, 30, 45],
        [18, 30, 45, 60],
      ])
        expect(play({ cost, ...kind }, 60).fps(4), `cost ${cost}, ${JSON.stringify(kind)}`).toBeGreaterThan(54);
  });
  it('would rather give up effects than let the picture get coarse', () => {
    for (const kind of KINDS) {
      const r = play({ cost: [9, 14, 24, 40], ...kind }, 60);
      expect(r.preset).toBeLessThan(3);
      expect(r.g.scale).toBeGreaterThanOrEqual(0.65);
    }
  });
  it('goes back to full sharpness after a fight', () => {
    for (const kind of KINDS) {
      const r = play({ cost: [5, 8, 9, 10], load: (t) => (t > 10 && t < 16 ? 2.2 : 1), ...kind }, 60);
      expect(r.log.some((x) => x.scale < 1)).toBe(true);
      expect([r.preset, r.g.scale]).toEqual([3, 1]);
    }
  });
  it('one explosion changes no preset', () => {
    for (const kind of KINDS) {
      const r = play({ cost: [5, 8, 12, 15], load: (t) => (t > 10 && t < 11 ? 3 : 1), ...kind }, 60);
      expect(r.preset).toBe(3);
    }
  });
  it('is not taken in by a card that slows down when there is little to do', () => {
    // it says 13 milliseconds whatever it draws, and now and then something else holds a picture up
    for (const tells of [true, false])
      for (const hiccup of [undefined, [40, 45], [12, 30]] as Machine['hiccup'][]) {
        const r = play({ cost: [4, 6, 7, 9], saves: true, tells, hiccup }, 300);
        expect(r.preset, `hiccups ${hiccup}`).toBe(3);
        expect(r.fine(20), `hiccups ${hiccup}`).toBeGreaterThan(0.93);
      }
  });
  it('finds out by and by what the machine can do', () => {
    for (const kind of KINDS) {
      expect(play({ cost: [3, 5, 8, 10], scale: 0.5, ...kind }, 40).g.scale).toBe(1);
      const r = play({ cost: [6, 9, 14, 17], scale: 0.7, ...kind }, 90);
      expect(r.g.scale).toBeGreaterThanOrEqual(0.7);
      expect(r.fps(3)).toBeGreaterThan(56);
    }
  });
  it('does not see-saw at the edge of what the machine can do', () => {
    for (const kind of KINDS)
      for (const top of [12, 14, 16, 18, 20, 24, 28, 34])
        // turning round and round between an open view and a wood
        for (const load of [() => 1, (t: number) => 1 + 0.25 * Math.sin(t * 0.7)]) {
          const r = play({ cost: [6, 9, 14, top], load, ...kind }, 600),
            name = `cost ${top}, ${JSON.stringify(kind)}`;
          expect(r.log.filter((x) => x.t > 60).length / 9, `${name}, changes a minute`).toBeLessThanOrEqual(5);
          expect(r.fps(60), name).toBeGreaterThan(55);
        }
  });
  it('does something about a far too slow picture within two seconds', () => {
    for (const kind of KINDS)
      for (const cost of [
        [150, 260, 400, 700],
        [10, 20, 60, 90],
      ])
        expect(play({ cost, ...kind }, 20).log[0].t).toBeLessThan(cost[3] > 300 ? 4 : 2);
  });
  it('a battery saver that shows thirty a second costs no sharpness for long', () => {
    for (const kind of KINDS) {
      const r = play({ cost: [3, 5, 8, 10], hz: 30, ...kind }, 120);
      expect([r.preset, r.g.scale]).toEqual([3, 1]);
      expect(r.log.length).toBeLessThanOrEqual(2);
    }
  });
  it('but a card that is too slow for more than thirty does not pass for one', () => {
    for (const kind of KINDS) expect(play({ cost: [6, 9, 14, 30], ...kind }, 60).fps(5)).toBeGreaterThan(55);
  });
  it('when the processor is late, the picture stays sharp', () => {
    for (const kind of KINDS) {
      const r = play({ cost: [3, 5, 6, 7], work: 22, ...kind }, 60);
      expect(r.g.scale).toBe(1);
      // one cheaper preset may help, and when it does not, that was it
      expect(r.preset).toBeGreaterThanOrEqual(2);
    }
  });
  it('gives up gracefully when even the cheapest preset is too much', () => {
    for (const kind of KINDS) {
      const r = play({ cost: [90, 120, 160, 220], ...kind }, 60);
      expect([r.preset, r.g.scale]).toEqual([0, 0.5]);
    }
  });
  it('starts at a resolution that fits, or asks for a cheaper preset', () => {
    expect(fit(8, true)).toBe(1);
    expect(fit(16, true)).toBeCloseTo(0.7);
    expect(fit(40, true)).toBe(null);
    expect(fit(300, false)).toBe(0.5);
  });
  it('finds out behind the curtain how fine a picture may be', async () => {
    // how far apart pictures come that take this long in full size, on a screen that shows a new one every so many milliseconds
    const looks: number[] = [],
      show =
        (cost: number, beat = 1000 / 60) =>
        async (s: number) => {
          looks.push(s);
          return Math.ceil((cost * (0.3 + 0.7 * s * s)) / beat - 0.05) * beat;
        };
    expect(await rehearse(show(12), 1, true)).toBe(1);
    expect(looks).toEqual([1]);
    for (const [cost, least, most] of [
      [18, 0.8, 0.95],
      [22, 0.65, 0.85],
      [26, 0.65, 0.7],
    ]) {
      looks.length = 0;
      const s = (await rehearse(show(cost), 1, true))!;
      expect(s).toBeGreaterThanOrEqual(least);
      expect(s).toBeLessThanOrEqual(most);
      expect(looks.length).toBeLessThanOrEqual(6);
    }
    expect(await rehearse(show(40), 1, true)).toBe(null);
    expect(await rehearse(show(40), 1, false)).toBe(0.5);
    // thirty a second whatever is drawn
    expect(await rehearse(show(8, 1000 / 30), 1, true)).toBe(1);
  });
});
