import { describe, expect, it } from 'vitest';
import { Governor } from '../../src/core/governor';

/** A machine: how long a frame takes at a preset (0 = cheapest) and resolution, on a screen with a fixed refresh. */
function play(cost: number[], hz: number, seconds: number, spike?: [number, number, number]) {
  const g = new Governor(),
    log: { t: number; what: string; scale: number }[] = [];
  let preset = cost.length - 1,
    t = 0;
  while (t < seconds * 1000) {
    let ms = cost[preset] * (0.25 + 0.75 * g.scale * g.scale);
    if (spike && t > spike[0] * 1000 && t < spike[1] * 1000) ms *= spike[2];
    ms = Math.max(ms, 1000 / hz) * (0.96 + 0.08 * ((t * 7919) % 1));
    t += ms;
    const v = g.tick(ms, preset > 0);
    if (v === 'cut') preset--;
    if (v) log.push({ t: t / 1000, what: v, scale: g.scale });
  }
  return { g, preset, log, fps: 1000 / g.ms };
}

describe('automatic quality', () => {
  it('leaves a fast machine alone', () => {
    const r = play([3, 5, 8, 12], 60, 120);
    expect(r.preset).toBe(3);
    expect(r.g.scale).toBe(1);
    expect(r.log).toHaveLength(0);
  });
  it('cuts presets on a slow machine until it runs well', () => {
    const r = play([20, 40, 70, 120], 60, 120);
    expect(r.fps).toBeGreaterThan(38);
    expect(r.preset).toBeLessThan(2);
  });
  it('goes back to full sharpness on a 60 Hz screen after a hiccup', () => {
    const r = play([5, 8, 12, 15], 60, 120, [10, 16, 3]);
    expect(r.log.some((x) => x.scale < 1)).toBe(true);
    expect(r.preset).toBe(3);
    expect(r.g.scale).toBeCloseTo(1);
  });
  it('does not see-saw at the edge of what the machine can do', () => {
    for (const top of [24, 26, 28, 31, 34]) {
      const r = play([8, 12, 18, top], 60, 600);
      expect(r.log.filter((x) => x.t > 60).length, `preset cost ${top} ms`).toBeLessThanOrEqual(14);
      expect(r.fps, `preset cost ${top} ms`).toBeGreaterThan(40);
    }
  });
  it('does something about a far too slow picture within three seconds', () => {
    for (const cost of [
      [150, 260, 400, 700],
      [10, 20, 60, 90],
    ])
      expect(play(cost, 60, 20).log[0].t).toBeLessThan(3.5);
  });
  it('starts at a resolution that fits what one picture took', () => {
    const scale = (ms: number) => new Governor().fit(ms);
    expect(scale(12)).toBe(1);
    expect(scale(30)).toBeCloseTo(0.8);
    expect(scale(300)).toBeCloseTo(0.6);
  });
  it('gives up gracefully when even the cheapest preset is too much', () => {
    const r = play([90, 120, 160, 220], 60, 120);
    expect(r.preset).toBe(0);
    expect(r.g.scale).toBeCloseTo(0.6);
  });
});
