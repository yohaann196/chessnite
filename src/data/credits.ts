/** Everyone whose work is in the game. Shown under Settings; CREDITS.md has the long version. */
export interface Credit {
  what: string;
  who: string;
  licence: string;
  url: string;
  note?: string;
}
const OGA = 'https://opengameart.org/content/',
  CC0 = 'CC0';
export const LICENCES: Record<string, string> = {
  CC0: 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'OFL 1.1': 'https://openfontlicense.org/',
};
export const CREDITS: { title: string; list: Credit[] }[] = [
  {
    title: 'Music',
    list: [
      {
        what: 'Woodland Fantasy',
        who: 'Matthew Pablo, matthewpablo.com',
        licence: 'CC BY 3.0',
        url: `${OGA}woodland-fantasy`,
        note: 'Levelled and made to loop.',
      },
      { what: 'In the Lobby', who: 'Umplix', licence: CC0, url: `${OGA}in-the-lobby` },
      { what: 'Medieval: Exploration, Victory and Defeat', who: 'RandomMind', licence: CC0, url: `${OGA}medieval-exploration` },
      { what: 'Battle Theme A', who: 'cynicmusic', licence: CC0, url: `${OGA}battle-theme-a` },
      { what: 'Determined Pursuit', who: 'Emma_MA', licence: CC0, url: `${OGA}determined-pursuit-epic-orchestra-loop` },
      { what: 'Epic Boss Battle', who: 'Juhani Junkala (SubspaceAudio)', licence: CC0, url: `${OGA}boss-battle-music` },
    ],
  },
  {
    title: 'Sound',
    list: [
      { what: 'RPG, interface, digital and sci-fi packs', who: 'Kenney', licence: CC0, url: 'https://kenney.nl' },
      { what: 'RPG, breaking, bang and sci-fi packs', who: 'rubberduck', licence: CC0, url: 'https://opengameart.org/users/rubberduck' },
      { what: 'RPG Sound Pack and Swishes', who: 'artisticdude', licence: CC0, url: `${OGA}rpg-sound-pack` },
      { what: 'Footsteps', who: 'Fantozzi', licence: CC0, url: `${OGA}fantozzis-footsteps-grasssand-stone` },
      { what: 'Hoofbeats', who: 'EZduzziteh', licence: CC0, url: `${OGA}horse-trotting` },
      {
        what: 'Birds, crickets, wind and waves',
        who: 'isaiah658, Ted Kerr, SketchMan3 and jasinski',
        licence: CC0,
        url: `${OGA}ambient-bird-sounds`,
      },
    ],
  },
  {
    title: 'Art',
    list: [
      {
        what: 'Interface icons',
        who: 'Lorc, Delapouite, Skoll, sbed, Caro Asercion, Guard13007, DarkZaitzev, HeavenlyDog and Zajkonur',
        licence: 'CC BY 3.0',
        url: 'https://game-icons.net',
        note: 'Recoloured.',
      },
      { what: 'Clothes, animations, village, props and nature', who: 'Quaternius', licence: CC0, url: 'https://quaternius.com' },
      { what: 'Stylized Chess Pieces', who: 'Lyricsz', licence: CC0, url: `${OGA}stylized-chess-pieces` },
      { what: 'Hand-painted ground', who: 'rubberduck', licence: CC0, url: `${OGA}handpainted-grass-texture-pack` },
      { what: 'Particle Pack', who: 'Kenney', licence: CC0, url: `${OGA}particle-pack-80-sprites` },
      { what: 'Lilita One', who: 'Juan Montoreano', licence: 'OFL 1.1', url: 'https://fonts.google.com/specimen/Lilita+One' },
      { what: 'Barlow Condensed', who: 'Jeremy Tribby', licence: 'OFL 1.1', url: 'https://fonts.google.com/specimen/Barlow+Condensed' },
    ],
  },
  {
    title: 'Puzzles and code',
    list: [
      { what: 'Shrine puzzles', who: 'Lichess', licence: CC0, url: 'https://database.lichess.org/#puzzles' },
      {
        what: 'three.js, three-mesh-bvh, postprocessing, N8AO, Preact, howler.js, chess.js, nipplejs and simplex-noise',
        who: 'their contributors',
        licence: 'MIT, BSD, Zlib and CC0',
        url: 'https://threejs.org',
      },
    ],
  },
];
