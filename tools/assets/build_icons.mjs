// Pick the interface icons out of the game-icons.net set (CC BY 3.0) and write them as path data.
//   npm i --no-save @iconify-json/game-icons
//   node tools/assets/build_icons.mjs node_modules/@iconify-json/game-icons/icons.json
import fs from 'node:fs';
const USE = {
  pawn: 'chess-pawn', knight: 'chess-knight', bishop: 'chess-bishop', rook: 'chess-rook', queen: 'chess-queen', king: 'chess-king',
  pawn_q: 'sprint', pawn_f: 'crossed-slashes', pawn_x: 'minions', knight_q: 'horseshoe', knight_f: 'trident', knight_x: 'cavalry', bishop_q: 'divert', bishop_f: 'holy-symbol', bishop_x: 'split-cross',
  rook_q: 'stone-tower', rook_f: 'defensive-wall', rook_x: 'cannon', queen_q: 'wingfoot', queen_f: 'star-formation', queen_x: 'jewel-crown', king_q: 'rally-the-troops', king_f: 'convergence-target', king_x: 'crowned-explosion',
  mini: 'potion-ball', big: 'round-potion', med: 'health-potion', bomb: 'unlit-bomb', wood: 'log', stone: 'stone-block', marble: 'ionic-column', wall: 'brick-wall', floor: 'platform', ramp: 'stairs',
  shield: 'checked-shield', heart: 'hearts', coins: 'crown-coin', swords: 'crossed-swords', camp: 'camping-tent', boss: 'crowned-skull', shrine: 'empty-chessboard', shop: 'shop', quest: 'scroll-unfurled', map: 'treasure-map', timer: 'hourglass', trophy: 'trophy', book: 'open-book',
  settings: 'cog', pause: 'pause-button', play: 'play-button', exit: 'exit-door', pickaxe: 'war-pick', aim: 'crosshair', reload: 'cycle', jump: 'jump-across', roll: 'acrobatic', hand: 'hand', emote: 'party-popper', lock: 'padlock', check: 'check-mark', glider: 'parachute', storm: 'sands-of-time',
  help: 'help', sound: 'speaker', locker: 'clothes', laurels: 'laurels', medal: 'star-medal', hammer: 'brick-wall',
  sicilian: 'crossed-swords', friedliver: 'steak', carokann: 'stone-wall', london: 'clock-tower', kingsindian: 'indian-palace', ruylopez: 'bull-horns', english: 'teapot', italian: 'pizza-slice', vienna: 'violin', queensgambit: 'queen-crown',
};
const d = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), out = {};
for (const [k, n] of Object.entries(USE)) { const body = (d.icons[n] ?? d.icons[d.aliases?.[n]?.parent])?.body; if (!body) throw new Error(`no icon ${n}`); out[k] = [...body.matchAll(/ d="([^"]+)"/g)].map((m) => m[1].replace(/(\d+\.\d)\d+/g, '$1')).join(''); }
fs.writeFileSync(new URL('../../src/ui/icons.ts', import.meta.url), `/** Interface icons from https://game-icons.net by Lorc, Delapouite and contributors, CC BY 3.0. Written by tools/assets/build_icons.mjs. */\nexport const ICONS = ${JSON.stringify(out, null, 1).replace(/"([a-z_]+)":/g, '$1:').replace(/"/g, "'")} as const;\nexport type IconId = keyof typeof ICONS;\n`);
console.log(Object.keys(out).length, 'icons', fs.statSync(new URL('../../src/ui/icons.ts', import.meta.url)).size, 'bytes');
