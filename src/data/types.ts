/** Shared data types. Nothing in `src/data` may import the renderer. */

export type PieceId = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';
export const PIECES: PieceId[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export const RARITIES: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
export const RARITY_COLOR: Record<Rarity, string> = {
  common: '#9aa7b4',
  uncommon: '#5ec433',
  rare: '#2f9bff',
  epic: '#b14bf4',
  legendary: '#ff9d2e',
};

/** Procedural surface patterns drawn by the character shader. */
export const PATTERNS = {
  none: 0,
  marble: 1,
  lava: 2,
  stars: 3,
  honeycomb: 4,
  brick: 5,
  frost: 6,
  circuit: 7,
  mirror: 8,
  damask: 9,
  glass: 10,
  stripes: 11,
  scales: 12,
  checker: 13,
  sand: 14,
  smoke: 15,
  slime: 16,
  wood: 17,
  plastic: 18,
  leaf: 19,
} as const;
export type PatternId = keyof typeof PATTERNS;

export interface SlotStyle {
  color: string;
  /** second colour for the pattern */
  color2?: string;
  rough?: number;
  metal?: number;
  /** emissive strength; patterns decide which part glows */
  glow?: number;
  pattern?: PatternId;
  scale?: number;
  speed?: number;
}

export type SlotName = 'skin' | 'head' | 'clothA' | 'clothB' | 'leather' | 'metal' | 'cape' | 'accent';
export type EyeStyle = 'round' | 'angry' | 'visor' | 'happy' | 'star' | 'hollow';

export interface PieceLook {
  slots: Record<SlotName, SlotStyle>;
  eye: string;
  eyeStyle?: EyeStyle;
  rim?: string;
  /** colour of the weapon's glowing parts */
  weapon?: { metal?: SlotStyle; body?: SlotStyle; glow?: string };
}
