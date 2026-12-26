import type { Inventory } from '../actors/actor';
import type { PerkId } from '../data/perks';
import { DEFAULT_SKIN, SKIN } from '../data/skins';
import type { PieceId, Rarity } from '../data/types';
import type { QualityId } from './quality';

export interface Settings {
  quality: QualityId | 'auto';
  sensitivity: number;
  invertY: boolean;
  fov: number;
  music: number;
  sfx: number;
  shake: number;
  numbers: boolean;
  path: boolean;
  assist: number;
  fps: boolean;
}
export interface AdventureSave {
  elo: number;
  perks: Partial<Record<PerkId, number>>;
  quest: number;
  step: number;
  count: number;
  bosses: string[];
  camps: Record<string, number>;
  chests: number[];
  shrines: string[];
  places: string[];
  pos: [number, number, number] | null;
  inv: Partial<Inventory>;
  rarity: Rarity;
  hour: number;
  bounties: number;
  done: boolean;
  /** 1 accepted, 2 ready to hand in, 3 finished */ favours: Record<string, number>;
  intro: boolean;
}
export interface Save {
  v: 1;
  coins: number;
  owned: string[];
  piece: PieceId;
  skins: Record<PieceId, string>;
  emote: string;
  settings: Settings;
  adv: AdventureSave | null;
  stats: { games: number; wins: number; captures: number; best: number; puzzles: number; time: number };
  seen: string[];
  name: string;
}
export const newAdventure = (): AdventureSave => ({
  elo: 800,
  perks: {},
  quest: 0,
  step: 0,
  count: 0,
  bosses: [],
  camps: {},
  chests: [],
  shrines: [],
  places: [],
  pos: null,
  inv: { mini: 2, wood: 60 },
  rarity: 'common',
  hour: 9.5,
  bounties: 0,
  done: false,
  favours: {},
  intro: false,
});
const fresh = (): Save => ({
  v: 1,
  coins: 1000,
  owned: Object.values(DEFAULT_SKIN),
  piece: 'pawn',
  skins: { ...DEFAULT_SKIN },
  emote: 'dance',
  settings: {
    quality: 'auto',
    sensitivity: 1,
    invertY: false,
    fov: 72,
    music: 0.65,
    sfx: 0.8,
    shake: 1,
    numbers: true,
    path: true,
    assist: 1,
    fps: false,
  },
  adv: null,
  stats: { games: 0, wins: 0, captures: 0, best: 0, puzzles: 0, time: 0 },
  seen: [],
  name: 'You',
});
const KEY = 'chessnite.save.v1';

/** Progress in localStorage. Private windows and sandboxed frames may refuse, so every access is guarded. */
export class SaveFile {
  data: Save = fresh();
  private timer: ReturnType<typeof setTimeout> | 0 = 0;
  ok = true;
  constructor() {
    try {
      const s = localStorage.getItem(KEY);
      if (s) {
        const d = JSON.parse(s) as Partial<Save>,
          f = fresh();
        this.data = {
          ...f,
          ...d,
          settings: { ...f.settings, ...d.settings },
          skins: { ...f.skins, ...d.skins },
          stats: { ...f.stats, ...d.stats },
          adv: d.adv ? { ...newAdventure(), ...d.adv } : null,
        };
        this.data.owned = [...new Set([...f.owned, ...(d.owned ?? [])])].filter((x) => SKIN[x]);
        for (const p of Object.keys(this.data.skins) as PieceId[])
          if (SKIN[this.data.skins[p]]?.piece !== p) this.data.skins[p] = DEFAULT_SKIN[p];
      }
    } catch {
      this.ok = false;
    }
  }
  write() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      this.ok = false;
    }
  }
  /** Save soon, at most once a second. */
  touch() {
    if (!this.timer)
      this.timer = setTimeout(() => {
        this.timer = 0;
        this.write();
      }, 900);
  }
  owns(skin: string) {
    return this.data.owned.includes(skin);
  }
  unlock(skin: string) {
    if (this.owns(skin)) return false;
    this.data.owned.push(skin);
    this.touch();
    return true;
  }
  reset() {
    const s = this.data.settings;
    this.data = fresh();
    this.data.settings = s;
    this.write();
  }
}
