import { describe, expect, it } from 'vitest';
import { Governor } from '../../src/core/governor';

interface Machine {
  /** how long the graphics card takes for a picture at a preset (0 = cheapest) in full size */ cost: number[];
  /** how often the screen shows a new one */ hz?: number;
  /** what our own code needs, whatever the picture */ work?: number;
  /** whether anybody says how long the card was busy */ tells?: boolean;
  /** how much harder it is at some moment, in seconds */ load?: (t: number) => number;
  begin?: number;
}
function play({ cost, hz = 60, work = 4, tells = true, load = () => 1, begin = cost.length - 1 }: Machine, seconds: number) {
  const g = new Governor(),
    log: { t: number; what: string; scale: number }[] = [],
    lengths: { t: number; ms: number }[] = [];
  let preset = begin,
    t = 0,
    shown = 0,
    asked = 0;
  while (t < seconds * 1000) {
    const card = cost[preset] * (0.3 + 0.7 * g.scale * g.scale) * load(t / 1000) * (0.97 + 0.06 * ((t * 7919) % 1));
    // the next picture is there when card and code are through, and appears with the next beat of the screen
    t = Math.max(t + work, t + card);
    const beat = Math.max(shown + 1, Math.ceil((t * hz) / 1000 - 0.05)),
      ms = ((beat - shown) * 1000) / hz;
    shown = beat;
    t = (beat * 1000) / hz - 1e-6;
    lengths.push({ t: t / 1000, ms });
    const look = tells && t - asked > 120;
    if (look) asked = t;
    const v = g.tick(ms, preset > 0, look ? card : null, work);
    if (v === 'cut') preset--;
    if (v) log.push({ t: t / 1000, what: v, scale: g.scale });
  }
  const fps = (from: number, to = seconds) => {
    const a = lengths.filter((l) => l.t > from && l.t <= to);
    return (1000 * a.length) / a.reduce((s, l) => s + l.ms, 0);
  };
  return { g, preset, log, fps };
}

describe('automatic quality', () => {
  it('leaves a fast machine alone', () => {
    const r = play({ cost: [3, 5, 8, 10] }, 120);
    expect(r.preset).toBe(3);
    expect(r.g.scale).toBe(1);
    expect(r.log).toHaveLength(0);
  });
  it('gives sixty pictures a second to whoever can have them, within two seconds', () => {
    for (const cost of [
      [6, 9, 14, 18],
      [8, 12, 18, 26],
      [10, 16, 24, 34],
      [13, 20, 30, 45],
      [18, 30, 45, 60],
    ]) {
      const r = play({ cost }, 60);
      expect(r.fps(3), `cost ${cost}`).toBeGreaterThan(57);
    }
  });
  it('would rather give up effects than let the picture get coarse', () => {
    const r = play({ cost: [9, 14, 24, 40] }, 60);
    expect(r.preset).toBeLessThan(3);
    expect(r.g.scale).toBeGreaterThanOrEqual(0.65);
  });
  it('goes back to full sharpness after a fight', () => {
    const r = play({ cost: [5, 8, 9, 10], load: (t) => (t > 10 && t < 16 ? 2.2 : 1) }, 60);
    expect(r.log.some((x) => x.scale < 1)).toBe(true);
    expect(r.preset).toBe(3);
    expect(r.g.scale).toBe(1);
  });
  it('one explosion changes no preset', () => {
    const r = play({ cost: [5, 8, 12, 15], load: (t) => (t > 10 && t < 11 ? 3 : 1) }, 60);
    expect(r.preset).toBe(3);
  });
  it('does not see-saw at the edge of what the machine can do', () => {
    for (const top of [12, 14, 16, 18, 20, 24, 28, 34])
      // turning round and round between an open view and a wood
      for (const load of [() => 1, (t: number) => 1 + 0.25 * Math.sin(t * 0.7)]) {
        const r = play({ cost: [6, 9, 14, top], load }, 600);
        expect(r.log.filter((x) => x.t > 60).length / 9, `cost ${top}, changes a minute`).toBeLessThanOrEqual(4);
        expect(r.fps(60), `cost ${top}`).toBeGreaterThan(56);
      }
  });
  it('does something about a far too slow picture within two seconds', () => {
    for (const cost of [
      [150, 260, 400, 700],
      [10, 20, 60, 90],
    ])
      expect(play({ cost }, 20).log[0].t).toBeLessThan(cost[3] > 300 ? 4 : 2);
  });
  it('a battery saver that shows thirty a second costs no sharpness', () => {
    const r = play({ cost: [3, 5, 8, 10], hz: 30 }, 60);
    expect(r.log).toHaveLength(0);
  });
  it('when the processor is late, the picture stays sharp', () => {
    const r = play({ cost: [3, 5, 6, 7], work: 22 }, 60);
    expect(r.g.scale).toBe(1);
    // one cheaper preset may help, and when it does not, that was it
    expect(r.preset).toBeGreaterThanOrEqual(2);
  });
  it('manages without a word from the graphics card', () => {
    const r = play({ cost: [8, 12, 18, 26], tells: false }, 60);
    expect(r.fps(5)).toBeGreaterThan(55);
  });
  it('gives up gracefully when even the cheapest preset is too much', () => {
    const r = play({ cost: [90, 120, 160, 220] }, 60);
    expect(r.preset).toBe(0);
    expect(r.g.scale).toBe(0.5);
  });
  it('starts at a resolution that fits, or asks for a cheaper preset', () => {
    const begin = (ms: number, canCut: boolean) => {
      const g = new Governor();
      return g.fit(ms, canCut) && g.scale;
    };
    expect(begin(8, true)).toBe(1);
    expect(begin(16, true)).toBeCloseTo(0.8);
    expect(begin(40, true)).toBe(false);
    expect(begin(300, false)).toBe(0.5);
  });
});
