import { afterEach, describe, expect, it, vi } from 'vitest';
import { newCampaign, SaveFile } from '../../src/core/save';
import { DEFAULT_OUTFIT } from '../../src/data/outfits';

const KEY = 'grid-north.save.v1';
const store = (text: string | null, key = KEY) => {
  const m = new Map<string, string>();
  if (text !== null) m.set(key, text);
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) });
  return m;
};
afterEach(() => vi.unstubAllGlobals());

describe('save file', () => {
  it('starts fresh when there is nothing, and when there is nonsense', () => {
    for (const t of [null, '', '{', 'null', '[]', '"hello"', '42']) {
      store(t);
      const s = new SaveFile();
      expect(s.data.hero, String(t)).toBe('mulan');
      expect(s.data.settings.quality, String(t)).toBe('auto');
      expect(s.data.owned, String(t)).toContain(DEFAULT_OUTFIT.nemo);
      expect(s.data.team, String(t)).toHaveLength(2);
    }
  });
  it('fills in what an older save did not know about', () => {
    store(JSON.stringify({ cash: 77, settings: { music: 0.1 }, campaign: { mission: 3 } }));
    const s = new SaveFile();
    expect(s.data.cash).toBe(77);
    expect(s.data.settings.music).toBe(0.1);
    expect(s.data.settings.fov).toBeGreaterThan(40);
    expect(s.data.campaign).toEqual({ ...newCampaign(), mission: 3 });
    expect(s.first).toBe(false);
  });
  it('drops outfits that do not exist or belong to somebody else', () => {
    store(JSON.stringify({ owned: ['hood_2', 'made-up'], outfits: { hood: 'hood_2', nemo: 'red', red: 'made-up', frost: 'frost_2' } }));
    const { owned, outfits } = new SaveFile().data;
    expect(owned).toContain('hood_2');
    expect(owned).not.toContain('made-up');
    expect(outfits.hood).toBe('hood_2');
    expect(outfits.nemo).toBe('nemo');
    expect(outfits.red).toBe('red');
    expect(outfits.frost, 'not bought yet').toBe('frost');
  });
  it('a team is two others, whoever one plays', () => {
    store(JSON.stringify({ hero: 'red', team: ['red', 'nobody', 'nemo', 'nemo'] }));
    const { team } = new SaveFile().data;
    expect(team[0]).toBe('nemo');
    expect(team).toHaveLength(2);
    expect(team).not.toContain('red');
  });
  it('settings, money and numbers come along from the game’s first version', () => {
    store(
      JSON.stringify({
        coins: 5000,
        owned: Array(8).fill('x'),
        settings: { invertY: true },
        stats: { games: 9, wins: 2, captures: 31 },
        adv: { elo: 1234 },
      }),
      'chessnite.save.v1',
    );
    const s = new SaveFile();
    expect(s.data.cash).toBe(5800);
    expect(s.data.settings.invertY).toBe(true);
    expect(s.data.stats).toMatchObject({ rounds: 9, wins: 2, kills: 31 });
    expect(s.data.campaign).toBeNull();
  });
  it('writes what it reads', () => {
    const m = store(null),
      a = new SaveFile();
    a.data.cash = 4321;
    a.unlock('icarus_2');
    a.write();
    expect(JSON.parse(m.get(KEY)!).cash).toBe(4321);
    expect(new SaveFile().data).toEqual(a.data);
  });
  it('keeps the settings when everything else is deleted', () => {
    store(null);
    const s = new SaveFile();
    s.data.settings.fov = 88;
    s.data.cash = 9;
    s.reset();
    expect(s.data.settings.fov).toBe(88);
    expect(s.data.cash).toBeGreaterThan(9);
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
    expect(s.data.cash).toBeGreaterThan(0);
  });
});
