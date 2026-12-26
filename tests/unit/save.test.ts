import { afterEach, describe, expect, it, vi } from 'vitest';
import { newAdventure, SaveFile } from '../../src/core/save';
import { DEFAULT_SKIN } from '../../src/data/skins';

const KEY = 'chessnite.save.v1';
const store = (text: string | null) => {
  const m = new Map<string, string>();
  if (text !== null) m.set(KEY, text);
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) });
  return m;
};
afterEach(() => vi.unstubAllGlobals());

describe('save file', () => {
  it('starts fresh when there is nothing, and when there is nonsense', () => {
    for (const t of [null, '', '{', 'null', '[]', '"hello"', '42']) {
      store(t);
      const s = new SaveFile();
      expect(s.data.piece, String(t)).toBe('pawn');
      expect(s.data.settings.quality, String(t)).toBe('auto');
      expect(s.data.owned, String(t)).toContain(DEFAULT_SKIN.queen);
    }
  });
  it('fills in what an older save did not know about', () => {
    store(JSON.stringify({ coins: 77, settings: { music: 0.1 }, adv: { elo: 1234 } }));
    const s = new SaveFile();
    expect(s.data.coins).toBe(77);
    expect(s.data.settings.music).toBe(0.1);
    expect(s.data.settings.fov).toBeGreaterThan(40);
    expect(s.data.adv).toEqual({ ...newAdventure(), elo: 1234 });
  });
  it('drops skins that no longer exist or sit on the wrong piece', () => {
    store(JSON.stringify({ owned: ['neoncitadel', 'made-up'], skins: { rook: 'neoncitadel', queen: 'recruit', king: 'made-up' } }));
    const s = new SaveFile();
    expect(s.data.owned).toContain('neoncitadel');
    expect(s.data.owned).not.toContain('made-up');
    expect(s.data.skins.rook).toBe('neoncitadel');
    expect(s.data.skins.queen).toBe(DEFAULT_SKIN.queen);
    expect(s.data.skins.king).toBe(DEFAULT_SKIN.king);
  });
  it('writes what it reads', () => {
    const m = store(null),
      a = new SaveFile();
    a.data.coins = 4321;
    a.unlock('discoking');
    a.write();
    expect(JSON.parse(m.get(KEY)!).coins).toBe(4321);
    expect(new SaveFile().data).toEqual(a.data);
  });
  it('keeps going when the browser refuses storage', () => {
    vi.stubGlobal('localStorage', {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('denied');
      },
    });
    const s = new SaveFile();
    expect(() => s.write()).not.toThrow();
    expect(s.ok).toBe(false);
    expect(s.data.coins).toBeGreaterThan(0);
  });
});
