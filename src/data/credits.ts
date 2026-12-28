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
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'OFL 1.1': 'https://openfontlicense.org/',
};
export const CREDITS: { title: string; list: Credit[] }[] = [
  {
    title: 'Music',
    list: [
      {
        what: 'Undaunted, Stay the Course, Industrial Cinematic, Urban Gauntlet, The Complex, Black Vortex, At Launch, For the Fallen',
        who: 'Kevin MacLeod (incompetech.com)',
        licence: 'CC BY 4.0',
        url: 'https://incompetech.com',
        note: 'Cut into loops and levelled.',
      },
    ],
  },
  {
    title: 'Sound',
    list: [
      {
        what: 'The Free Firearm Sound Library',
        who: 'its makers and their Kickstarter backers',
        licence: CC0,
        url: `${OGA}the-free-firearm-sound-library`,
      },
      { what: 'RPG, interface and sci-fi packs', who: 'Kenney', licence: CC0, url: 'https://kenney.nl' },
      { what: 'RPG, breaking, bang and mixed packs', who: 'rubberduck', licence: CC0, url: 'https://opengameart.org/users/rubberduck' },
      { what: 'RPG Sound Pack and Swishes', who: 'artisticdude', licence: CC0, url: `${OGA}rpg-sound-pack` },
      { what: 'Footsteps', who: 'Fantozzi', licence: CC0, url: `${OGA}fantozzis-footsteps-grasssand-stone` },
      { what: 'Birds, crickets and wind', who: 'isaiah658, Ted Kerr and SketchMan3', licence: CC0, url: `${OGA}ambient-bird-sounds` },
    ],
  },
  {
    title: 'People and weapons',
    list: [
      {
        what: 'Rocketbox avatars',
        who: 'Microsoft',
        licence: 'MIT',
        url: 'https://github.com/microsoft/Microsoft-Rocketbox',
        note: 'Dressed and equipped anew.',
      },
      { what: 'Universal Animation Library 1 and 2', who: 'Quaternius', licence: CC0, url: 'https://quaternius.com' },
      { what: 'AKM, MK2 grenade, rifle scope', who: 'LonesomeDucky', licence: CC0, url: `${OGA}akm` },
      { what: 'Sniper rifle KSR-29', who: 'taradavies', licence: CC0, url: `${OGA}sniper-rifle-ksr-29` },
      { what: 'M4A1 rifle', who: 'nisu', licence: CC0, url: `${OGA}m4a1-assault-rifle` },
      { what: 'Hunting rifle, flamethrower, sticky bomb', who: 'Lucian Pavel', licence: CC0, url: `${OGA}hunting-rifle` },
      { what: 'Pistol', who: 'loafbrr_1', licence: CC0, url: `${OGA}pistol-5` },
      { what: 'M9 knife', who: 'khairul169', licence: CC0, url: `${OGA}m9-knife-pbr` },
      { what: 'Weapon boxes', who: 'Yughues', licence: CC0, url: `${OGA}weapon-box-pack` },
    ],
  },
  {
    title: 'The valley',
    list: [
      { what: 'Surfaces, skies and small objects', who: 'Poly Haven and its artists', licence: CC0, url: 'https://polyhaven.com' },
      {
        what: 'Trees and bushes, grown with ez-tree',
        who: 'Daniel Greenheck',
        licence: 'MIT',
        url: 'https://github.com/dgreenheck/ez-tree',
      },
      { what: 'Body of the jeep', who: 'artie31', licence: CC0, url: `${OGA}soviet-military-off-road-vehicle` },
      { what: 'Fern', who: 'Yughues', licence: 'CC BY 3.0', url: `${OGA}free-fern-plant`, note: 'Simplified and recoloured.' },
      { what: 'Grass and weeds', who: 'Yughues', licence: CC0, url: `${OGA}grass-pack-02` },
    ],
  },
  {
    title: 'Letters and code',
    list: [
      { what: 'Archivo', who: 'The Archivo Project Authors', licence: 'OFL 1.1', url: 'https://github.com/Omnibus-Type/Archivo' },
      { what: 'Barlow Condensed, on signs', who: 'The Barlow Project Authors', licence: 'OFL 1.1', url: 'https://github.com/jpt/barlow' },
      {
        what: 'Libre Caslon Text, on stone',
        who: 'The Libre Caslon Text Project Authors',
        licence: 'OFL 1.1',
        url: 'https://github.com/thundernixon/Libre-Caslon',
      },
      { what: 'AgX colours', who: 'Troy Sobotka, Benjamin Wrensch', licence: 'MIT', url: 'https://github.com/sobotka/AgX' },
      {
        what: 'three.js, three-mesh-bvh, postprocessing, N8AO, Preact, howler.js, nipplejs, simplex-noise',
        who: 'their contributors',
        licence: 'MIT, Zlib and CC0',
        url: 'https://threejs.org',
      },
    ],
  },
];
