import { describe, expect, it } from 'vitest';
import { alike } from '../../src/core/squeeze';

const WIDE = 64,
  ROWS = 16,
  SIGN = 42;
type Look = (x: number, row: number, channel: number) => number;
const cloth: Look = (x, r, k) => 110 + 60 * Math.sin(x * 0.35 + r * 1.7 + k) + 25 * Math.sin(x * 1.9 + r * 4.1);
const stone: Look = (x, r, k) => 120 + 55 * Math.sin(x * 0.22 + r * 2.9 + 2 + k * 0.4) + 30 * Math.sin(x * 2.3 + r);
const plain: Look = (_x, r, k) => 90 + r + k * 12;
/** What packing does to a picture: small mistakes everywhere. */
const packed =
  (l: Look, by = 5): Look =>
  (x, r, k) =>
    l(x, r, k) + by * Math.sin(x * 7.3 + r * 3.1 + k * 5);

/** The answer of the graphics card: rows of the original, rows of the packed picture, one row with the signature. */
function answer(original: Look, now: Look, sign = SIGN) {
  const d = new Uint8Array((ROWS * 2 + 1) * WIDE * 4);
  for (let r = 0; r < ROWS * 2; r++)
    for (let x = 0; x < WIDE; x++)
      for (let k = 0; k < 4; k++)
        d[(r * WIDE + x) * 4 + k] = Math.min(255, Math.max(0, Math.round((r < ROWS ? original : now)(x, r % ROWS, k))));
  d.fill(sign, ROWS * 2 * WIDE * 4);
  return d;
}

describe('packed pictures are compared with their originals', () => {
  it('lets a picture pass that lost no more than packing takes', () => {
    for (const look of [cloth, stone]) expect(alike(answer(look, packed(look)), ROWS, SIGN)).toBe(true);
    expect(alike(answer(plain, packed(plain, 1.5)), ROWS, SIGN)).toBe(true);
  });
  it('refuses another picture', () => {
    expect(alike(answer(cloth, packed(stone)), ROWS, SIGN)).toBe(false);
    expect(alike(answer(stone, packed(cloth)), ROWS, SIGN)).toBe(false);
    expect(alike(answer(cloth, plain), ROWS, SIGN)).toBe(false);
    expect(alike(answer(plain, packed(cloth)), ROWS, SIGN)).toBe(false);
  });
  it('refuses black, white and another shade of the same colour', () => {
    expect(
      alike(
        answer(cloth, () => 0),
        ROWS,
        SIGN,
      ),
    ).toBe(false);
    expect(
      alike(
        answer(cloth, () => 255),
        ROWS,
        SIGN,
      ),
    ).toBe(false);
    expect(
      alike(
        answer(plain, (x, r, k) => plain(x, r, k) + 12),
        ROWS,
        SIGN,
      ),
    ).toBe(false);
  });
  it('refuses a picture of which a single part went missing', () => {
    const torn: Look = (x, r, k) => (r === 5 ? 0 : packed(cloth, 1)(x, r, k));
    expect(alike(answer(cloth, torn), ROWS, SIGN)).toBe(false);
  });
  it('refuses an answer to an earlier question', () => {
    expect(alike(answer(cloth, packed(cloth), SIGN - 1), ROWS, SIGN)).toBe(false);
    expect(alike(new Uint8Array((ROWS * 2 + 1) * WIDE * 4), ROWS, SIGN)).toBe(false);
  });
});
