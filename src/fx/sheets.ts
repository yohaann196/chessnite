import * as THREE from 'three';
import { BASE, letGo } from '../core/assets';
import { worldU } from '../world/light';

/** The moving pictures: an explosion, a puff of smoke, a flame, and one sheet of small things. */
export const SHEETS = ['blast', 'puff', 'flame', 'bits'] as const;
/** first picture and number of pictures on the sheet of small things */
export const BIT = {
  star: [0, 4],
  jet: [4, 4],
  glow: [8, 1],
  spark: [9, 1],
  wave: [10, 1],
  drop: [11, 1],
  clod: [12, 4],
  stone: [16, 4],
  splinter: [20, 4],
  leaf: [24, 2],
  flake: [26, 1],
  ember: [27, 1],
  spray: [28, 4],
  wisp: [32, 4],
} as const;
export type SpriteId = 'blast' | 'puff' | 'flame' | keyof typeof BIT;

/** The four channels lie side by side in one grey picture; put them back on top of each other. */
export async function loadSheets(size: 1024 | 512): Promise<THREE.DataArrayTexture> {
  const out = new Uint8Array(size * size * 4 * SHEETS.length),
    c = document.createElement('canvas'),
    w = size * 2;
  c.width = c.height = w;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const files = await Promise.all(
    SHEETS.map(async (n) => {
      const r = await fetch(`${BASE}fx/${n}.webp`);
      if (!r.ok) throw new Error(`fx/${n}: ${r.status}`);
      return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' });
    }),
  );
  files.forEach((bmp, k) => {
    g.drawImage(bmp, 0, 0, w, w);
    bmp.close();
    const d = g.getImageData(0, 0, w, w).data;
    let o = size * size * 4 * k;
    // first row at the bottom
    for (let y = size - 1; y >= 0; y--)
      for (let x = 0; x < size; x++) {
        const a = (y * w + x) * 4,
          b = a + size * w * 4;
        out[o++] = d[a];
        out[o++] = d[a + size * 4];
        out[o++] = d[b];
        out[o++] = d[b + size * 4];
      }
  });
  const t = new THREE.DataArrayTexture(out, size, size, SHEETS.length);
  t.format = THREE.RGBAFormat;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  letGo(t);
  return t;
}

/** What everything that floats in the air needs to know. */
export const airU = {
  uDepth: { value: null as THREE.Texture | null },
  /** one divided by the picture's size, near and far */ uView: { value: new THREE.Vector4(1, 1, 0.1, 1000) },
  uSunDir: worldU.uSunDir,
  /** light on a white wall that faces the sun */ uSun: { value: new THREE.Color(1.4, 1.3, 1.1) },
  uSkyLight: { value: new THREE.Color(0.5, 0.6, 0.7) },
  uGroundLight: { value: new THREE.Color(0.25, 0.24, 0.2) },
};
/** How much of something at this depth is in front of the world, fading over `soft` metres. */
export const IN_FRONT = /* glsl */ `
#ifdef SOFT
uniform highp sampler2D uDepth; uniform vec4 uView;
float inFront(float z, float soft) { float d = texture2D(uDepth, gl_FragCoord.xy * uView.xy).r; float w = (uView.z * uView.w) / ((uView.w - uView.z) * d - uView.w); return clamp((z - w) / max(soft, -z * .004), 0., 1.); }
#else
float inFront(float z, float soft) { return 1.; }
#endif
`;
