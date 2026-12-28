import type { HeroId } from './types.ts';

/** What an agent wears. Every outfit comes with its own version of the weapon, so it changes how they shoot. */
export interface Outfit {
  /** also the name of the model */ id: string;
  hero: HeroId;
  name: string;
  weapon: string;
  /** 0: owned from the start */ price: number;
  unlock?: { kind: 'level' | 'boss' | 'relays' | 'win'; value: number | string; text: string };
  line: string;
}
export const OUTFITS: Outfit[] = [
  { id: 'mulan', hero: 'mulan', name: 'Vanguard', weapon: 'rifle', price: 0, line: 'Field camouflage, headset, plate carrier.' },
  { id: 'mulan_2', hero: 'mulan', name: 'Garrison', weapon: 'rifle_2', price: 900, line: 'Grey service dress and a marksman’s optic.' },
  { id: 'mulan_3', hero: 'mulan', name: 'Night Watch', weapon: 'rifle_3', price: 1400, line: 'Black multicam, night vision, suppressed.' },
  { id: 'hood', hero: 'hood', name: 'Greenwood', weapon: 'bow', price: 0, line: 'Scrim hood and a woodland smock.' },
  { id: 'hood_2', hero: 'hood', name: 'Nightfall', weapon: 'bow_2', price: 900, line: 'Dark hood, explosive tips.' },
  {
    id: 'hood_3',
    hero: 'hood',
    name: 'Highland',
    weapon: 'bow_3',
    price: 0,
    unlock: { kind: 'relays', value: 8, text: 'Bring all eight relays back on the air' },
    line: 'Ghillie strips in heather brown, burning tips.',
  },
  {
    id: 'red',
    hero: 'red',
    name: 'Scarlet',
    weapon: 'shotgun',
    price: 0,
    line: 'The red hood is not regulation. Nobody has said so twice.',
  },
  { id: 'red_2', hero: 'red', name: 'Huntress', weapon: 'shotgun_2', price: 900, line: 'Waxed green, slugs.' },
  { id: 'red_3', hero: 'red', name: 'Winter Coat', weapon: 'shotgun_3', price: 1400, line: 'White over crimson, burning shot.' },
  { id: 'nemo', hero: 'nemo', name: 'Deepwater', weapon: 'heavy', price: 0, line: 'Dry suit and rebreather.' },
  { id: 'nemo_2', hero: 'nemo', name: 'Salvage', weapon: 'heavy_2', price: 1100, line: 'Orange suit from the salvage tug.' },
  {
    id: 'nemo_3',
    hero: 'nemo',
    name: 'Abyss',
    weapon: 'heavy_3',
    price: 0,
    unlock: { kind: 'boss', value: 'ahab', text: 'Defeat Ahab' },
    line: 'Black suit, red lenses.',
  },
  { id: 'drac', hero: 'drac', name: 'Nocturne', weapon: 'smg', price: 0, line: 'Dark coat, collar up, quiet boots.' },
  { id: 'drac_2', hero: 'drac', name: 'Carpathian', weapon: 'smg_2', price: 900, line: 'Olive wool and a face scarf.' },
  { id: 'drac_3', hero: 'drac', name: 'Crimson', weapon: 'smg_3', price: 1600, line: 'A red lining he claims was already there.' },
  { id: 'frost', hero: 'frost', name: 'Whiteout', weapon: 'sniper', price: 0, line: 'Snow camouflage and tape on everything.' },
  { id: 'frost_2', hero: 'frost', name: 'Taiga', weapon: 'sniper_2', price: 900, line: 'Pine green for below the snow line.' },
  {
    id: 'frost_3',
    hero: 'frost',
    name: 'Polar Night',
    weapon: 'sniper_3',
    price: 0,
    unlock: { kind: 'level', value: 20, text: 'Reach level 20' },
    line: 'Midnight blue, semi-automatic.',
  },
  { id: 'henry', hero: 'henry', name: 'Steel Driver', weapon: 'launcher', price: 0, line: 'Tunnel overalls under armour.' },
  { id: 'henry_2', hero: 'henry', name: 'Foundry', weapon: 'launcher_2', price: 1100, line: 'Leather and bare steel.' },
  {
    id: 'henry_3',
    hero: 'henry',
    name: 'Big Bend',
    weapon: 'launcher_3',
    price: 0,
    unlock: { kind: 'boss', value: 'mordred', text: 'Defeat Mordred' },
    line: 'Olive kit and a gas mask.',
  },
  { id: 'bunyan', hero: 'bunyan', name: 'Timber', weapon: 'lmg', price: 0, line: 'Checked shirt, chest rig, sleeves up.' },
  { id: 'bunyan_2', hero: 'bunyan', name: 'Blue Ox', weapon: 'lmg_2', price: 1100, line: 'Work blue, tracer in the belt.' },
  { id: 'bunyan_3', hero: 'bunyan', name: 'Firebreak', weapon: 'lmg_3', price: 1400, line: 'Fire crew jacket.' },
  { id: 'icarus', hero: 'icarus', name: 'Skybound', weapon: 'seeker', price: 0, line: 'Flight suit and harness.' },
  { id: 'icarus_2', hero: 'icarus', name: 'Night Flight', weapon: 'seeker_2', price: 1100, line: 'Black suit, cluster munitions.' },
  {
    id: 'icarus_3',
    hero: 'icarus',
    name: 'Sunward',
    weapon: 'seeker_3',
    price: 0,
    unlock: { kind: 'win', value: 1, text: 'Win a round of Last Squad' },
    line: 'Desert suit that has seen too much sun.',
  },
];
export const OUTFIT: Record<string, Outfit> = Object.fromEntries(OUTFITS.map((o) => [o.id, o]));
export const outfitsOf = (h: HeroId) => OUTFITS.filter((o) => o.hero === h);
export const DEFAULT_OUTFIT = Object.fromEntries(OUTFITS.filter((o) => o.id === o.hero).map((o) => [o.hero, o.id])) as Record<
  HeroId,
  string
>;
