import type { Inventory } from '../actors/actor';
import { BRAND } from '../data/brand';
import { DEFAULT_OUTFIT, OUTFIT } from '../data/outfits';
import type { PerkId } from '../data/perks';
import { HEROES, type Grade, type HeroId } from '../data/types';
import type { QualityId } from './quality';

export interface Settings {
  quality: QualityId | 'auto';
  /** the whole screen for the game; as long as nobody chose, phones get it and computers do not */
  full?: boolean;
  sensitivity: number;
  invertY: boolean;
  fov: number;
  music: number;
  sfx: number;
  shake: number;
  /** damage numbers */ numbers: boolean;
  subtitles: boolean;
  /** help with aiming on a gamepad or a touch screen */ assist: number;
  fps: boolean;
  /** 0 recruit, 1 regular, 2 veteran */ level: 0 | 1 | 2;
}
/** Where one stands in the campaign. */
export interface CampaignSave {
  mission: number;
  step: number;
  /** progress inside the step: things already done */ marks: string[];
  heroes: HeroId[];
  hero: HeroId;
  /** agents who go along */ team: HeroId[];
  /** agents just found, on their way to the camp with you */ found: HeroId[];
  relays: string[];
  /** cleared places, and when, in seconds played */ camps: Record<string, number>;
  cases: number[];
  places: string[];
  /** step of each job that was taken on, -1 when it is over */ jobs: Record<string, number>;
  /** the job one follows now, instead of the mission */ job: string | null;
  pos: [number, number, number] | null;
  inv: Partial<Inventory>;
  gun: { id: string; grade: Grade } | null;
  grade: Grade;
  hour: number;
  done: boolean;
}
export interface Save {
  v: 1;
  cash: number;
  /** experience, shared by all modes */ xp: number;
  /** training, for operations and the campaign */ perks: Partial<Record<PerkId, number>>;
  owned: string[];
  hero: HeroId;
  outfits: Record<HeroId, string>;
  emote: string;
  settings: Settings;
  campaign: CampaignSave | null;
  stats: {
    /** last squad */ rounds: number;
    wins: number;
    best: number;
    ops: number;
    opsWon: number;
    kills: number;
    heads: number;
    /** longest hit in metres */ far: number;
    time: number;
  };
  leaders: string[];
  /** operations that went well: the hardest grade, and the best time on it in seconds */ ops: Record<
    string,
    { grade: 0 | 1 | 2; t: number }
  >;
  /** who goes along on operations */ team: HeroId[];
  relays: number;
  /** hints that have been read, places that have been shown */ seen: string[];
  /** what was played last, for the button on the first page */ last: 'operation' | 'campaign' | 'squad';
}
export const newCampaign = (): CampaignSave => ({
  mission: 0,
  step: 0,
  marks: [],
  heroes: ['nemo'],
  hero: 'nemo',
  team: [],
  found: [],
  relays: [],
  camps: {},
  cases: [],
  places: [],
  jobs: {},
  job: null,
  pos: null,
  inv: { mini: 2, med: 1, bomb: 1, wood: 40, stone: 20 },
  gun: null,
  grade: 0,
  hour: 17.2,
  done: false,
});
const fresh = (): Save => ({
  v: 1,
  cash: 1200,
  xp: 0,
  perks: {},
  owned: Object.values(DEFAULT_OUTFIT),
  hero: 'mulan',
  outfits: { ...DEFAULT_OUTFIT },
  emote: 'thumbsup',
  settings: {
    quality: 'auto',
    sensitivity: 1,
    invertY: false,
    fov: 70,
    music: 0.55,
    sfx: 0.85,
    shake: 1,
    numbers: false,
    subtitles: true,
    assist: 1,
    fps: false,
    level: 1,
  },
  campaign: null,
  stats: { rounds: 0, wins: 0, best: 0, ops: 0, opsWon: 0, kills: 0, heads: 0, far: 0, time: 0 },
  leaders: [],
  ops: {},
  team: ['hood', 'red'],
  relays: 0,
  seen: [],
  last: 'operation',
});
const KEY = `${BRAND.slug}.save.v1`,
  /** what the game was called before */ OLD = 'chessnite.save.v1';

interface OldSave {
  coins?: number;
  owned?: string[];
  settings?: Partial<Settings>;
  stats?: { games?: number; wins?: number; captures?: number; best?: number; time?: number };
}
/** Settings, money and numbers come along from the old game; its story has nothing to do with this one. */
export function fromOld(d: OldSave): Save {
  const f = fresh(),
    s = d.settings ?? {},
    t = d.stats ?? {};
  for (const k of ['quality', 'sensitivity', 'invertY', 'fov', 'music', 'sfx', 'shake', 'assist', 'fps'] as const)
    if (s[k] !== undefined) (f.settings as unknown as Record<string, unknown>)[k] = s[k];
  f.cash = Math.max(f.cash, d.coins ?? 0) + Math.max(0, (d.owned?.length ?? 0) - 6) * 400;
  Object.assign(f.stats, { rounds: t.games ?? 0, wins: t.wins ?? 0, best: t.best ?? 0, kills: t.captures ?? 0, time: t.time ?? 0 });
  return f;
}

/** Progress in localStorage. Private windows and sandboxed frames may refuse, so every access is guarded. */
export class SaveFile {
  data: Save = fresh();
  private timer: ReturnType<typeof setTimeout> | 0 = 0;
  ok = true;
  /** nobody has played here before */ first = true;
  constructor() {
    try {
      const s = localStorage.getItem(KEY),
        old = s ? null : localStorage.getItem(OLD);
      if (old) {
        this.data = fromOld(JSON.parse(old) as OldSave);
        this.first = false;
      } else if (s) {
        const d = JSON.parse(s) as Partial<Save>,
          f = fresh();
        this.first = false;
        this.data = {
          ...f,
          ...d,
          settings: { ...f.settings, ...d.settings },
          outfits: { ...f.outfits, ...d.outfits },
          stats: { ...f.stats, ...d.stats },
          campaign: d.campaign ? { ...newCampaign(), ...d.campaign } : null,
        };
      }
      const x = this.data;
      x.owned = [...new Set([...Object.values(DEFAULT_OUTFIT), ...x.owned])].filter((o) => OUTFIT[o]);
      if (!HEROES.includes(x.hero)) x.hero = 'mulan';
      x.team = [...new Set(x.team.filter((h) => HEROES.includes(h) && h !== x.hero))].slice(0, 2);
      for (const h of HEROES) if (x.team.length < 2 && h !== x.hero && !x.team.includes(h)) x.team.push(h);
      for (const h of HEROES) if (OUTFIT[x.outfits[h]]?.hero !== h || !x.owned.includes(x.outfits[h])) x.outfits[h] = DEFAULT_OUTFIT[h];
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
  owns(outfit: string) {
    return this.data.owned.includes(outfit);
  }
  unlock(outfit: string) {
    if (this.owns(outfit)) return false;
    this.data.owned.push(outfit);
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
