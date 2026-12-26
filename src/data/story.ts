import type { ItemId, MatId } from '../actors/actor.ts';
import { look } from './skins.ts';
import type { PieceId, PieceLook, Rarity } from './types.ts';

/** People, quests and bosses of the adventure. Text only; the rules live in `src/modes/adventure.ts`. */
export type NpcId = 'zugzwang' | 'patzer' | 'blitz' | 'olong' | 'skewer' | 'farmer' | 'perpetua' | 'bridget' | 'passante';
export interface Npc {
  id: NpcId;
  name: string;
  piece: PieceId;
  x: number;
  z: number;
  yaw: number;
  look: PieceLook;
  idle?: string;
  /** things to say when there is no quest */ chat: string[];
}

const W = (o: Parameters<typeof look>[0], eye = '#5a4632', style: Parameters<typeof look>[2] = 'round') => look(o, eye, style);
export const NPCS: Npc[] = [
  {
    id: 'zugzwang',
    name: 'Grandpa Zugzwang',
    piece: 'king',
    x: 55.2,
    z: 254.6,
    yaw: Math.PI,
    idle: 'foldarms',
    look: W(
      {
        skin: { color: '#d9b48c' },
        head: { color: '#e9dfc8', color2: '#b8a47e', pattern: 'marble', rough: 0.4 },
        clothA: { color: '#7a5b3a' },
        clothB: { color: '#3f6b46' },
        cape: { color: '#4f7f58' },
        metal: { color: '#b98b45', metal: 1, rough: 0.5 },
      },
      '#4a6b4a',
      'happy',
    ),
    chat: [
      'I would move, but every square I could move to is worse than this one.',
      'In my day we had one opening and we were grateful for it.',
      'Never resign. Somebody might bring biscuits.',
      'You look like someone about to play a brilliant move. Or trip over that bench.',
    ],
  },
  {
    id: 'patzer',
    name: 'Madame Patzer',
    piece: 'queen',
    x: 57.6,
    z: 262.2,
    yaw: Math.PI,
    idle: undefined,
    look: W(
      {
        skin: { color: '#c98f6b' },
        head: { color: '#f0e6d2', color2: '#cbb48a', pattern: 'marble' },
        clothA: { color: '#c2543f' },
        clothB: { color: '#7a2d3a' },
        cape: { color: '#e0a63f' },
        accent: { color: '#ffd23f', glow: 1 },
      },
      '#7a3a2a',
      'happy',
    ),
    chat: ['Everything must go. Mostly to you, mostly at full price.'],
  },
  {
    id: 'blitz',
    name: 'Blitz',
    piece: 'pawn',
    x: 37.4,
    z: 256.6,
    yaw: 1.2,
    look: W(
      {
        skin: { color: '#b57a52' },
        head: { color: '#ffe9a8', color2: '#f2b233', pattern: 'plastic', rough: 0.35 },
        clothA: { color: '#f25a3c' },
        clothB: { color: '#2d2f45' },
        accent: { color: '#ffe14d', glow: 2 },
      },
      '#f25a3c',
      'star',
    ),
    chat: [
      'Can’t talk, three seconds left on my clock!',
      'I pre-moved this conversation yesterday.',
      'Shift to sprint. Shift is my whole personality.',
    ],
  },
  {
    id: 'olong',
    name: 'Captain O’Long',
    piece: 'rook',
    x: 3.4,
    z: 9.2,
    yaw: Math.PI,
    look: W(
      {
        skin: { color: '#8a5a3c' },
        head: { color: '#dfe6ee', color2: '#9fb0c4', pattern: 'brick', rough: 0.5 },
        clothA: { color: '#36507a' },
        clothB: { color: '#c9a24a' },
        metal: { color: '#cfd8e2', metal: 1, rough: 0.35 },
      },
      '#36507a',
      'angry',
    ),
    chat: [
      'Castle early. Castle often. Castle at people if you have to.',
      'Those towers have leaned like that since the last siege. We call it character.',
      'If you see a straight road, somebody is standing at the other end with a cannon. Usually me.',
    ],
  },
  {
    id: 'skewer',
    name: 'Old Skewer',
    piece: 'bishop',
    x: -233.6,
    z: 338.2,
    yaw: 3.0,
    idle: undefined,
    look: W(
      {
        skin: { color: '#caa07a' },
        head: { color: '#e6e0d0', color2: '#a89f86', pattern: 'wood' },
        clothA: { color: '#e0b93c' },
        clothB: { color: '#3c6a8a' },
        cape: { color: '#d8a72c' },
      },
      '#3c6a8a',
    ),
    chat: [
      'Two fish, one line, one hook. That is a skewer, lad.',
      'The sea has no squares. I find that restful.',
      'Swim if you must, but nobody ever won a battle doing the backstroke.',
    ],
  },
  {
    id: 'farmer',
    name: 'Farmer Fianchetto',
    piece: 'pawn',
    x: 253.6,
    z: 243.4,
    yaw: 2.6,
    look: W(
      {
        skin: { color: '#e0b48c' },
        head: { color: '#f3e3b8', color2: '#d8b56a', pattern: 'wood' },
        clothA: { color: '#5b8a3c' },
        clothB: { color: '#7a5330' },
        leather: { color: '#6a4526' },
      },
      '#4a7a30',
      'happy',
    ),
    chat: [
      'I plant on the long diagonal. Best light on the island.',
      'The scarecrows are getting nervous. So am I.',
      'Mind the wheat, it was a pawn structure once.',
    ],
  },
  {
    id: 'perpetua',
    name: 'Perpetua',
    piece: 'queen',
    x: 142.4,
    z: 58.6,
    yaw: 1.4,
    idle: undefined,
    look: W(
      {
        skin: { color: '#7a4e36' },
        head: { color: '#cfe9ee', color2: '#7fb9c8', pattern: 'frost', rough: 0.3 },
        clothA: { color: '#2f8a9a' },
        clothB: { color: '#1f4f6a' },
        cape: { color: '#46b4c0' },
        accent: { color: '#8ff0ff', glow: 1.5 },
      },
      '#1f7a8a',
    ),
    chat: [
      'I walk to the lake. I walk back. I walk to the lake. I could do this forever.',
      'Nobody wins here. Nobody loses either. Lovely, isn’t it?',
    ],
  },
  {
    id: 'bridget',
    name: 'Bridget',
    piece: 'rook',
    x: 268.4,
    z: 92.6,
    yaw: 0.2,
    look: W(
      {
        skin: { color: '#d8a27c' },
        head: { color: '#d8cbb4', color2: '#8f8168', pattern: 'brick' },
        clothA: { color: '#a5562c' },
        clothB: { color: '#4a5a3a' },
      },
      '#8a4a26',
      'angry',
    ),
    chat: ['Bridge is free. Conversation costs extra.', 'Eight ranks north of here is trouble. Eight ranks south is lunch.'],
  },
  {
    id: 'passante',
    name: 'En Passante',
    piece: 'pawn',
    x: 5.6,
    z: -222,
    yaw: 0.3,
    look: W(
      {
        skin: { color: '#5a3a2c' },
        head: { color: '#cfc4dc', color2: '#6a4a8a', pattern: 'smoke', rough: 0.4 },
        clothA: { color: '#3a2f4f' },
        clothB: { color: '#b0305a' },
        cape: { color: '#b0305a' },
        accent: { color: '#ff7ab0', glow: 1.5 },
      },
      '#b0305a',
      'visor',
    ),
    chat: [
      'You did not see me. I passed you two sentences ago.',
      'Walk beside a problem, then take it from behind. That is the whole trick.',
    ],
  },
];

export type Reward = { coins: number; elo: number; items?: Partial<Record<ItemId | MatId, number>>; arms?: Rarity };
export type Step =
  | { do: 'talk'; who: NpcId; text: string; lines: string[] }
  | { do: 'dummies'; n: number; text: string }
  | { do: 'build'; n: number; text: string }
  | { do: 'open'; n: number; text: string }
  | { do: 'camp'; id: string; text: string }
  | { do: 'shop'; text: string }
  | { do: 'shrine'; id: string; text: string }
  | { do: 'boss'; id: BossId; text: string }
  | { do: 'waves'; n: number; text: string }
  | { do: 'reach'; place: string; text: string; seconds?: number };
export interface Quest {
  id: string;
  title: string;
  text: string;
  giver: NpcId;
  steps: Step[];
  reward: Reward;
  /** main quests only: needed Elo as a hint */ elo?: number;
}

/** What Zugzwang says about your piece in the first lesson. */
export const PIECE_LESSON: Record<PieceId, string> = {
  pawn: 'You are a Pawn, so your bolts fly straight and then cut in diagonally at the very end. Six captures in one life and you promote to a Queen. People forget that about Pawns.',
  knight:
    'You are a Knight, so everything you fire turns a corner. Two parts out, one part across. Stand behind something and shoot anyway.',
  bishop:
    'You are a Bishop, so your bolts zig and zag along the diagonals and meet on the target. They bounce off walls, too. Very undignified. Very effective.',
  rook: 'You are a Rook. Straight lines, nothing else, but whatever stands on that line will regret it. Line up two of them and you will see what I mean.',
  queen:
    'You are a Queen. Rook and Bishop at once, in all directions, dressed better than both. You do break easily, so do not stand still.',
  king: 'You are a King, bless you, so you reach exactly one square. One very loud square. Get close, and let your pawns take the blame.',
};

export const QUESTS: Quest[] = [
  {
    id: 'opening',
    title: 'Opening Move',
    giver: 'zugzwang',
    text: 'Learn the basics in Pawn’s Landing.',
    reward: { coins: 150, elo: 60, items: { mini: 2 } },
    steps: [
      {
        do: 'talk',
        who: 'zugzwang',
        text: 'Talk to Grandpa Zugzwang by the golden pawn',
        lines: [
          'You fell out of the sky, landed on your feet and knocked nothing over. That already puts you ahead of most of my students.',
          'The Ebony King has declared this whole island his side of the board. Eight ranks, eight files, and every square of it is suddenly very gloomy.',
          '@piece',
          'There are training dummies east of the plaza. Go and be rude to them.',
        ],
      },
      { do: 'dummies', n: 3, text: 'Knock down the training dummies' },
      { do: 'build', n: 3, text: 'Build three pieces of cover [build]' },
      { do: 'open', n: 1, text: 'Open a chest inside one of the houses' },
      {
        do: 'talk',
        who: 'zugzwang',
        text: 'Return to Grandpa Zugzwang',
        lines: [
          'Shoots, builds and rummages through other people’s houses. A natural.',
          'Drink the blue bottles for shield and the green ones for health. Do not drink my tea.',
          'Now for something that shoots back.',
        ],
      },
    ],
  },
  {
    id: 'capture',
    title: 'First Capture',
    giver: 'zugzwang',
    text: 'Ebony scouts have set up camp on f1.',
    reward: { coins: 200, elo: 70, items: { bomb: 2, med: 1 } },
    steps: [
      { do: 'camp', id: 'c1', text: 'Clear the Ebony camp on f1' },
      {
        do: 'talk',
        who: 'zugzwang',
        text: 'Tell Zugzwang the camp is gone',
        lines: [
          'All of them? Marvellous. I heard the shouting from here.',
          'They will be back. They always set the pieces up again. But every camp you clear is a camp that is not here.',
          'You could use better arms. Madame Patzer runs the Pawn Shop. She is honest, in the sense that the prices are written down.',
        ],
      },
    ],
  },
  {
    id: 'pawnshop',
    title: 'The Pawn Shop',
    giver: 'patzer',
    text: 'Better arms, and a puzzle older than the island.',
    reward: { coins: 250, elo: 80, items: { big: 1 } },
    steps: [
      {
        do: 'talk',
        who: 'patzer',
        text: 'Visit Madame Patzer at the Pawn Shop',
        lines: [
          'A customer! With legs! They told me you were just a rumour.',
          'Buy something, darling. Anything. First purchase is half price, because I am soft and also because nobody has come in since Tuesday.',
        ],
      },
      { do: 'shop', text: 'Buy something from the Pawn Shop' },
      {
        do: 'talk',
        who: 'patzer',
        text: 'Ask Patzer about the stone boards',
        lines: [
          'The big stone boards in the hills? Shrines. Someone left a game unfinished on each of them.',
          'Find the winning move and the shrine teaches you something. Nobody in this town ever has. We are more of a checkers crowd.',
          'The nearest one is just north-east, on f2.',
        ],
      },
      { do: 'shrine', id: 's1', text: 'Solve the puzzle shrine on f2' },
    ],
  },
  {
    id: 'forked',
    title: 'Forked Road',
    giver: 'olong',
    text: 'Sir Lopez is raiding the south from Knight’s Hollow.',
    reward: { coins: 400, elo: 110, items: { big: 1, bomb: 2 } },
    elo: 1000,
    steps: [
      {
        do: 'talk',
        who: 'olong',
        text: 'Meet Captain O’Long in Tilted Rooks',
        lines: [
          'You are the one clearing camps? I pictured someone taller.',
          'The name is O’Long. Castle O’Long. I hold this town, and lately that is all I do, because Sir Lopez keeps jumping over my walls.',
          'He sits in Knight’s Hollow, south-west of here. When the ground lights up in an L, do not be standing on it.',
          'Take him off the board and the whole south can breathe.',
        ],
      },
      { do: 'boss', id: 'lopez', text: 'Defeat Sir Lopez in Knight’s Hollow' },
      {
        do: 'talk',
        who: 'olong',
        text: 'Report to Captain O’Long',
        lines: [
          'Lopez, beaten in his own stable. The horses must be delighted.',
          'Bad news travels in straight lines, though. The Ebony army is marching on this town. Right now, in fact.',
        ],
      },
    ],
  },
  {
    id: 'center',
    title: 'Control the Center',
    giver: 'olong',
    text: 'Whoever holds the center holds the game.',
    reward: { coins: 450, elo: 110, items: { med: 2, big: 1 }, arms: 'rare' },
    elo: 1150,
    steps: [
      { do: 'waves', n: 3, text: 'Defend the fountain in Tilted Rooks' },
      {
        do: 'talk',
        who: 'olong',
        text: 'Talk to Captain O’Long',
        lines: [
          'Three waves and the fountain still works. I may cry. In a straight line, down my face.',
          'Now we hit back. Archbishop Zwisch holds the Basilica in the west, Warden Roque the Rampart in the north-east. Between them they guard every road to the capital.',
          'Pick your order. Zwisch fights on the diagonals, Roque on the ranks and files. You know what to do with that.',
        ],
      },
    ],
  },
  {
    id: 'fortress',
    title: 'Break the Fortress',
    giver: 'olong',
    text: 'Two fortresses guard the road north.',
    reward: { coins: 700, elo: 150, items: { big: 2, med: 2 }, arms: 'epic' },
    elo: 1350,
    steps: [
      { do: 'boss', id: 'zwisch', text: 'Defeat Archbishop Zwisch in the Basilica' },
      { do: 'boss', id: 'roque', text: 'Defeat Warden Roque at the Rampart' },
    ],
  },
  {
    id: 'queentrade',
    title: 'Queen Trade',
    giver: 'passante',
    text: 'The palace is watched. Somebody inside wants to talk.',
    reward: { coins: 900, elo: 160, items: { big: 2, med: 2, bomb: 3 } },
    elo: 1650,
    steps: [
      {
        do: 'talk',
        who: 'passante',
        text: 'Find En Passante on the road to the palace',
        lines: [
          'Keep walking. Good. Now stop. Good. Nobody saw that except everybody.',
          'Queen Desperado has the key to the Citadel. She is not loyal to the King, she is just winning at the moment.',
          'She throws everything at you, in every direction, at once. Survive that and she will trade.',
        ],
      },
      { do: 'boss', id: 'desperado', text: 'Defeat Queen Desperado at the Gambit Palace' },
    ],
  },
  {
    id: 'checkmate',
    title: 'Checkmate',
    giver: 'zugzwang',
    text: 'Only one piece left that matters.',
    reward: { coins: 2000, elo: 250, arms: 'legendary' },
    elo: 1850,
    steps: [
      { do: 'boss', id: 'ebonezer', text: 'Checkmate King Ebonezer in the Citadel' },
      {
        do: 'talk',
        who: 'zugzwang',
        text: 'Tell Grandpa Zugzwang how it ended',
        lines: [
          'So. He tipped over at last. Did he shake your hand? No? They never do.',
          'You know what happens to the pieces after the game? King and pawn go back in the same box. I always liked that.',
          'The board will be set up again tomorrow. Camps, bosses, the lot. Same sixty-four squares, and you still have not seen half of what fits on them.',
          'Your move.',
        ],
      },
    ],
  },
];

export const FAVOURS: (Quest & { after: number })[] = [
  {
    id: 'delivery',
    title: 'Blitz Delivery',
    giver: 'blitz',
    after: 1,
    text: 'Carry a parcel to the Fields before the flag falls.',
    reward: { coins: 220, elo: 30 },
    steps: [{ do: 'reach', place: 'fields', seconds: 62, text: 'Run to Fianchetto Fields before time runs out' }],
  },
  {
    id: 'wheat',
    title: 'Trampled on the Diagonal',
    giver: 'farmer',
    after: 2,
    text: 'An Ebony camp is flattening the wheat.',
    reward: { coins: 240, elo: 40, items: { med: 1 } },
    steps: [{ do: 'camp', id: 'c3', text: 'Clear the camp on f3' }],
  },
  {
    id: 'fish',
    title: 'Something Fishy',
    giver: 'skewer',
    after: 3,
    text: 'Raiders keep eating the catch.',
    reward: { coins: 300, elo: 45, items: { big: 1 } },
    steps: [{ do: 'camp', id: 'c4', text: 'Clear the camp on a2' }],
  },
  {
    id: 'toll',
    title: 'Paying the Toll',
    giver: 'bridget',
    after: 4,
    text: 'The camp across the river has stopped paying. Also stopped being polite.',
    reward: { coins: 340, elo: 50, items: { bomb: 2 } },
    steps: [{ do: 'camp', id: 'c6', text: 'Clear the camp on h4' }],
  },
  {
    id: 'still',
    title: 'Still Water',
    giver: 'perpetua',
    after: 3,
    text: 'A shrine on the east coast has kept Perpetua awake for years.',
    reward: { coins: 300, elo: 60 },
    steps: [{ do: 'shrine', id: 's5', text: 'Solve the puzzle shrine on h3' }],
  },
  {
    id: 'watch',
    title: 'Night Watch',
    giver: 'olong',
    after: 5,
    text: 'A forward camp is spying on Tilted Rooks.',
    reward: { coins: 420, elo: 60, items: { big: 1, med: 1 } },
    steps: [{ do: 'camp', id: 'c7', text: 'Clear the camp on c5' }],
  },
];
/** What a favour's giver says when offering it and after. */
export const FAVOUR_LINES: Record<string, { ask: string[]; yes: string; done: string[] }> = {
  delivery: {
    ask: [
      'You! Legs! Working ones! This parcel has to be in Fianchetto Fields in one minute and I have already used up fifty-nine of mine.',
      'Follow the road east. Do not stop to look at the scenery, it is a trap.',
    ],
    yes: 'Start the clock',
    done: ['It arrived? In time? And it was still ticking? Great, great, great. Here.'],
  },
  wheat: {
    ask: [
      'Every night they march through my field corner to corner. Diagonals! In wheat!',
      'Their camp is north-west of here. Kindly flatten something of theirs.',
    ],
    yes: 'I’ll handle it',
    done: ['Peace and quiet. The scarecrows send their regards.'],
  },
  fish: {
    ask: ['Raiders to the north. Came for the fish, stayed for the fish.', 'I would go myself, but I am old and I do not want to.'],
    yes: 'Leave it to me',
    done: ['Good lad, good lass, good whatever you are. Have a bottle. It is only slightly salty.'],
  },
  toll: {
    ask: ['There is a camp north of the river. Used to pay the toll. Then they realised I am one person.', 'Go and be two people for me.'],
    yes: 'Toll collected',
    done: ['They paid in full, then. I can hear it from the smoke.'],
  },
  still: {
    ask: [
      'There is a shrine out east, on the h-file. White to play, or black, I forget. I have been thinking about it since the lake was smaller.',
      'If you solve it, do not tell me the answer. Just tell me that there is one.',
    ],
    yes: 'I’ll find it',
    done: ['There is one. Good. I can sleep now. After one more walk.'],
  },
  watch: {
    ask: [
      'Somebody on c5 is counting my guards. It does not take long, there is one.',
      'Clear them out and I will find you something from the armoury.',
    ],
    yes: 'Consider it done',
    done: ['Good work. The armoury is one cupboard, but it is a good cupboard.'],
  },
};

export type BossId = 'lopez' | 'zwisch' | 'roque' | 'desperado' | 'ebonezer';
export interface BossInfo {
  id: BossId;
  name: string;
  title: string;
  piece: PieceId;
  place: string;
  x: number;
  z: number;
  yaw: number;
  level: number;
  hp: number;
  dmg: number;
  scale: number;
  skin: string;
  adds: PieceId[];
  reward: { coins: number; elo: number; skin?: string };
  lines: { spot: string; phase: [string, string]; win: string; lose: string };
  look: PieceLook;
}
export const BOSSES: BossInfo[] = [
  {
    id: 'lopez',
    name: 'Sir Lopez',
    title: 'The Horse You Rode In On',
    piece: 'knight',
    place: 'hollow',
    x: -149,
    z: 157,
    yaw: -2.2,
    level: 5,
    hp: 8,
    dmg: 0.46,
    scale: 1.55,
    skin: 'nightmare',
    adds: ['pawn', 'pawn'],
    reward: { coins: 400, elo: 120, skin: 'nightmare' },
    look: look(
      {
        skin: { color: '#2a2030' },
        head: { color: '#1c1a24', color2: '#ff5a2a', pattern: 'lava', glow: 1.4, rough: 0.5, speed: 0.5 },
        clothA: { color: '#4a2030' },
        clothB: { color: '#8a1f2c' },
        metal: { color: '#6a5a68', metal: 1, rough: 0.35 },
        cape: { color: '#7a1a26' },
        accent: { color: '#ff7a3a', glow: 3 },
      },
      '#ffb02e',
      'angry',
      '#ff6a3a',
    ),
    lines: {
      spot: 'Two forward, one across. That is where you will be standing, and that is where I will land.',
      phase: ['You read my first line. Congratulations. I have others.', 'Enough prancing!'],
      win: 'Neigh.',
      lose: 'Outmanoeuvred… by someone who walks…',
    },
  },
  {
    id: 'zwisch',
    name: 'Archbishop Zwisch',
    title: 'Never Takes the Straight Road',
    piece: 'bishop',
    place: 'basilica',
    x: -238,
    z: -70,
    yaw: 0.8,
    level: 9,
    hp: 10.5,
    dmg: 0.47,
    scale: 1.65,
    skin: 'voidcaller',
    adds: ['bishop', 'pawn'],
    reward: { coins: 600, elo: 150, skin: 'voidcaller' },
    look: look(
      {
        skin: { color: '#241a34' },
        head: { color: '#15102a', color2: '#8a4dff', pattern: 'smoke', glow: 1, rough: 0.35 },
        clothA: { color: '#2c1f52' },
        clothB: { color: '#5a2d9a' },
        metal: { color: '#c9a64a', metal: 1, rough: 0.3 },
        cape: { color: '#3c2378' },
        accent: { color: '#b98aff', glow: 3 },
      },
      '#d6b3ff',
      'hollow',
      '#9a6aff',
    ),
    lines: {
      spot: 'Come at me directly. Everyone does. It is what makes them so easy to reach.',
      phase: ['You stand on the light squares. I own the light squares.', 'Then I shall take the dark ones as well!'],
      win: 'Bless you.',
      lose: 'An unexpected move… in between…',
    },
  },
  {
    id: 'roque',
    name: 'Warden Roque',
    title: 'Holds the Whole File',
    piece: 'rook',
    place: 'rampart',
    x: 318,
    z: -300,
    yaw: 0,
    level: 10,
    hp: 9.5,
    dmg: 0.5,
    scale: 1.8,
    skin: 'neoncitadel',
    adds: ['rook', 'pawn', 'pawn'],
    reward: { coins: 650, elo: 160, skin: 'neoncitadel' },
    look: look(
      {
        skin: { color: '#1c2430' },
        head: { color: '#161c28', color2: '#2fd9ff', pattern: 'circuit', glow: 1.6, rough: 0.35, speed: 0.7 },
        clothA: { color: '#22324a' },
        clothB: { color: '#123a5a' },
        metal: { color: '#5a7086', metal: 1, rough: 0.3 },
        cape: { color: '#1a3a5a' },
        accent: { color: '#4fe6ff', glow: 3 },
      },
      '#8ff4ff',
      'visor',
      '#3fd0ff',
    ),
    lines: {
      spot: 'This rank is mine. That file is mine. You are standing on both.',
      phase: ['Raise the walls!', 'I do not retreat. I have never found the diagonal.'],
      win: 'Next.',
      lose: 'The file… is open…',
    },
  },
  {
    id: 'desperado',
    name: 'Queen Desperado',
    title: 'Nothing Left to Lose',
    piece: 'queen',
    place: 'palace',
    x: -78,
    z: -296,
    yaw: 0,
    level: 13,
    hp: 16,
    dmg: 0.6,
    scale: 1.6,
    skin: 'galaxyqueen',
    adds: ['bishop', 'knight', 'rook'],
    reward: { coins: 800, elo: 190, skin: 'galaxyqueen' },
    look: look(
      {
        skin: { color: '#3a1530' },
        head: { color: '#2a0f2e', color2: '#ff4fa0', pattern: 'stars', glow: 1.4, rough: 0.3 },
        clothA: { color: '#5a1748' },
        clothB: { color: '#a0206a' },
        metal: { color: '#f0c060', metal: 1, rough: 0.25 },
        cape: { color: '#7a1a56', color2: '#ffb0e0', pattern: 'damask' },
        accent: { color: '#ff8ad0', glow: 3 },
      },
      '#ffd0ec',
      'angry',
      '#ff5aa8',
    ),
    lines: {
      spot: 'If I am going to be taken anyway, darling, I am taking everything with me.',
      phase: ['Ranks! Files! Diagonals! Pick one, I am on it!', 'Fine! All of them! At once!'],
      win: 'Dress better next time.',
      lose: 'Fine. Take the key. I was tired of him anyway.',
    },
  },
  {
    id: 'ebonezer',
    name: 'King Ebonezer',
    title: 'The Other Side of the Board',
    piece: 'king',
    place: 'citadel',
    x: 78,
    z: -338,
    yaw: 0,
    level: 16,
    hp: 12,
    dmg: 0.48,
    scale: 2.1,
    skin: 'monarch',
    adds: ['queen', 'rook', 'bishop', 'knight'],
    reward: { coins: 1200, elo: 260 },
    look: look(
      {
        skin: { color: '#1a141c' },
        head: { color: '#17131a', color2: '#ff2f3f', pattern: 'marble', glow: 0.5, rough: 0.18 },
        clothA: { color: '#2a1f2c' },
        clothB: { color: '#7a121f' },
        metal: { color: '#e0b04a', metal: 1, rough: 0.25 },
        cape: { color: '#6a0f1c', color2: '#c0303a', pattern: 'damask' },
        accent: { color: '#ff4a4a', glow: 3.4 },
      },
      '#ff5a4a',
      'angry',
      '#ff3a4a',
    ),
    lines: {
      spot: 'You crossed eight ranks to stand in front of me. Promotion, is it? Not on my board.',
      phase: ['One step at a time. That is all I have ever needed.', 'Every square. EVERY square. There is nowhere left for you to go!'],
      win: 'Resign.',
      lose: 'No legal… moves…',
    },
  },
];
/** Things villagers say. */
export const CHATTER = [
  'Have you tried castling?',
  'I was nearly promoted once. Turned out to be a different rank.',
  'The fountain is lovely this time of game.',
  'My cousin moved two squares on his first day. Show-off.',
  'If it rains, stand on the light squares.',
  'We are eight neighbours and nobody has ever gone backwards.',
  'I saw a light in the hills. Somebody finished a puzzle.',
  'Mind the grass, it’s checkered.',
  'They say the peak is square a8. Bring a coat.',
];
export const SHOP: { id: string; name: string; text: string; price: number; item?: ItemId; mats?: number; arms?: Rarity }[] = [
  { id: 'mini', name: 'Small Shield Potion', text: '+25 shield, up to 50', price: 40, item: 'mini' },
  { id: 'big', name: 'Shield Potion', text: '+50 shield', price: 90, item: 'big' },
  { id: 'med', name: 'Endgame Elixir', text: 'Restores 100 health', price: 70, item: 'med' },
  { id: 'bomb', name: 'Blunder Bomb', text: 'A terrible move, for them', price: 60, item: 'bomb' },
  { id: 'mats', name: 'Builder’s bundle', text: '60 wood, 40 stone, 20 marble', price: 60, mats: 1 },
  { id: 'uncommon', name: 'Uncommon arms', text: '+10% damage', price: 200, arms: 'uncommon' },
  { id: 'rare', name: 'Rare arms', text: '+20% damage', price: 500, arms: 'rare' },
  { id: 'epic', name: 'Epic arms', text: '+30% damage', price: 1100, arms: 'epic' },
  { id: 'legendary', name: 'Legendary arms', text: '+40% damage', price: 2200, arms: 'legendary' },
];
