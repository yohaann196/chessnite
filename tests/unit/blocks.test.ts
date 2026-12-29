import { describe, expect, it } from 'vitest';
import { half, pack, packAll, weight, type Kind } from '../../src/core/blocks';

const W4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64],
  W3 = [0, 9, 18, 27, 37, 46, 55, 64];
/** Reads bits of a block of 128, the lowest first. */
const reader = (b: Uint32Array) => (at: number, n: number) => {
  let v = 0;
  for (let i = 0; i < n; i++) v |= ((b[(at + i) >> 5] >>> ((at + i) & 31)) & 1) << i;
  return v;
};
/** What a graphics card makes of a block: sixteen pixels, red, green and blue. */
function unpack(b: Uint32Array, kind: Kind): number[][] {
  const bits = reader(b);
  if (kind === 'bc7') {
    expect(bits(0, 7)).toBe(64); // mode 6
    const p = [bits(63, 1), bits(64, 1)],
      end = (k: number) => [0, 1, 2].map((c) => (bits(7 + c * 14 + k * 7, 7) << 1) | p[k]),
      [lo, hi] = [end(0), end(1)];
    return Array.from({ length: 16 }, (_, i) => {
      const w = W4[i ? bits(65 + 4 * i - 1, 4) : bits(65, 3)];
      return lo.map((l, c) => ((64 - w) * l + w * hi[c] + 32) >> 6);
    });
  }
  // 4 × 4 weights of three bits in one plane, one partition, two ends of 3 × 8 bits
  expect([bits(0, 11), bits(11, 2), bits(13, 4)]).toEqual([83, 0, 8]);
  const v = Array.from({ length: 6 }, (_, i) => bits(17 + 8 * i, 8)),
    lo = [v[0], v[2], v[4]],
    hi = [v[1], v[3], v[5]];
  // otherwise the card reads the ends as something else
  expect(hi[0] + hi[1] + hi[2]).toBeGreaterThanOrEqual(lo[0] + lo[1] + lo[2]);
  return Array.from({ length: 16 }, (_, i) => {
    const w = W3[(bits(127 - 3 * i, 1) << 0) | (bits(126 - 3 * i, 1) << 1) | (bits(125 - 3 * i, 1) << 2)];
    return lo.map((l, c) => (((64 - w) * l * 257 + w * hi[c] * 257 + 32) >> 6) >> 8);
  });
}
/** Average mistake per channel. */
function off(px: Uint8Array, s: number, kind: Kind) {
  const out = new Uint32Array(weight(s) / 4),
    n = Math.ceil(s / 4);
  pack(px, s, kind, out);
  let sum = 0;
  for (let b = 0; b < n * n; b++)
    unpack(out.subarray(b * 4, b * 4 + 4), kind).forEach((c, i) => {
      const x = Math.min(s - 1, (b % n) * 4 + (i & 3)),
        y = Math.min(s - 1, Math.floor(b / n) * 4 + (i >> 2));
      for (let k = 0; k < 3; k++) sum += Math.abs(c[k] - px[(y * s + x) * 4 + k]);
    });
  return sum / (n * n * 48);
}
const picture = (s: number, f: (x: number, y: number) => number[]) =>
  Uint8Array.from({ length: s * s * 4 }, (_, i) => {
    const p = i >> 2;
    return i % 4 === 3 ? 255 : Math.max(0, Math.min(255, f(p % s, Math.floor(p / s))[i % 4]));
  });

describe('packing pictures on the processor', () => {
  const kinds: Kind[] = ['bc7', 'astc'];
  it('keeps a plain colour', () => {
    for (const kind of kinds)
      for (const c of [
        [0, 0, 0],
        [255, 255, 255],
        [255, 0, 0],
        [12, 200, 77],
      ])
        expect(
          off(
            picture(8, () => c),
            8,
            kind,
          ),
          `${kind} ${c}`,
        ).toBeLessThan(0.7);
  });
  it('keeps two colours in one block, whichever comes first', () => {
    for (const kind of kinds)
      for (const [a, b] of [
        [
          [20, 30, 40],
          [220, 200, 160],
        ],
        [
          [220, 200, 160],
          [20, 30, 40],
        ],
        [
          [250, 0, 0],
          [0, 0, 250],
        ],
      ])
        expect(
          off(
            picture(8, (x) => (x & 2 ? a : b)),
            8,
            kind,
          ),
          `${kind} ${a}`,
        ).toBeLessThan(0.7);
  });
  it('keeps slow changes and rough stone', () => {
    const rough = picture(64, (x, y) => {
      const n = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1) * 40,
        v = 110 + 30 * Math.sin(x * 0.3) * Math.cos(y * 0.21) + n;
      return [v * 1.05, v, v * 0.85];
    });
    for (const [kind, most] of [
      ['bc7', 1.5],
      ['astc', 2.6],
    ] as const) {
      expect(
        off(
          picture(64, (x, y) => [x * 4, 255 - y * 4, 128]),
          64,
          kind,
        ),
      ).toBeLessThan(most);
      expect(off(rough, 64, kind)).toBeLessThan(most);
    }
  });
  it('halves a picture as light, and everything else as numbers', () => {
    const px = picture(2, (x) => (x ? [255, 255, 255] : [0, 0, 0]));
    expect([...half(px, 2, true)]).toEqual([188, 188, 188, 255]);
    expect([...half(px, 2, false)]).toEqual([128, 128, 128, 255]);
  });
  it('writes all sizes one after the other', () => {
    expect(weight(1024)).toBe(1398128);
    const out = new Uint32Array(weight(16) / 4),
      red = picture(16, () => [200, 10, 10]);
    packAll(red, 16, true, 'bc7', out);
    for (let b = 0; b < out.length; b += 4)
      for (const c of unpack(out.subarray(b, b + 4), 'bc7')) expect(Math.abs(c[0] - 200) + Math.abs(c[1] - 10)).toBeLessThan(4);
  });
});
