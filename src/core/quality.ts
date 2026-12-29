export type QualityId = 'low' | 'medium' | 'high' | 'ultra';
export interface Quality {
  dpr: number;
  shadow: number;
  shadowR: number;
  /** how many times sharper shadows are close to the camera; 1: as sharp as elsewhere */ fine: number;
  /** the shadows of leaves close to the camera move with the wind */ sway: boolean;
  /** size of the one shadow picture of the whole valley */ far: number;
  grass: number;
  grassReach: number;
  lod: number;
  ao: boolean;
  bloom: boolean;
  aa: boolean;
  terrain: number;
  /** size of the pictures people and equipment wear */ people: number;
  /** surfaces of 1024 pixels instead of 512, where the graphics card packs them */ sharp: boolean;
  fx: 1024 | 512;
  /** simpler ground, light and water */ ease: boolean;
  /** steps a ray takes from the water to find the shore; 0: hills only */ mirror: number;
}
export const QUALITY: Record<QualityId, Quality> = {
  low: {
    dpr: 1,
    shadow: 1024,
    shadowR: 38,
    fine: 1,
    sway: false,
    far: 1024,
    grass: 0.35,
    grassReach: 0.4,
    lod: 0.55,
    ao: false,
    bloom: false,
    aa: false,
    terrain: 0.75,
    people: 0.5,
    sharp: false,
    fx: 512,
    ease: true,
    mirror: 0,
  },
  medium: {
    dpr: 1.25,
    shadow: 1536,
    shadowR: 54,
    fine: 4,
    sway: false,
    far: 2048,
    grass: 0.7,
    grassReach: 0.8,
    lod: 0.85,
    ao: false,
    bloom: true,
    aa: true,
    terrain: 1,
    people: 1,
    sharp: true,
    fx: 1024,
    ease: false,
    mirror: 10,
  },
  high: {
    dpr: 1.5,
    shadow: 2048,
    shadowR: 64,
    fine: 4,
    sway: false,
    far: 2048,
    grass: 1,
    grassReach: 1,
    lod: 1.1,
    ao: true,
    bloom: true,
    aa: true,
    terrain: 1.15,
    people: 1,
    sharp: true,
    fx: 1024,
    ease: false,
    mirror: 16,
  },
  ultra: {
    dpr: 2,
    shadow: 3072,
    shadowR: 84,
    fine: 4,
    sway: true,
    far: 4096,
    grass: 1.5,
    grassReach: 1.3,
    lod: 1.6,
    ao: true,
    bloom: true,
    aa: true,
    terrain: 1.4,
    people: 1,
    sharp: true,
    fx: 1024,
    ease: false,
    mirror: 24,
  },
};
