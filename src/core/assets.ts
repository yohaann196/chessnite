import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import LEAF from '../data/leafmeans.json';
import { parsePack } from '../world/meshpack.ts';
import { inTurns } from './turns.ts';

/** Everything under public/assets. Relative so the build works from any folder. */
export const BASE = `${import.meta.env.BASE_URL}assets/`;

async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf, 0, 2);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf; // not packed, or the server already unpacked it
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
function bytes(base64: string): ArrayBuffer {
  const s = atob(base64),
    out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

/** Models and world data. The build turns them into JSON (see vite.config.ts); `npm run dev` serves the files themselves. */
export async function fetchBin(path: string): Promise<ArrayBuffer> {
  const built = import.meta.env.PROD,
    r = await fetch(BASE + path + (built ? '.json' : ''));
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return gunzip(built ? bytes(((await r.json()) as { gzip: string }).gzip) : await r.arrayBuffer());
}
export const loadModel = async (loader: GLTFLoader, path: string) => loader.parseAsync(await fetchBin(path), '');

async function pixels(path: string): Promise<ImageData> {
  const r = await fetch(BASE + path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  bmp.close();
  return g.getImageData(0, 0, c.width, c.height);
}

/** The graphics card keeps the only copy of this picture. */
export function letGo(t: THREE.Texture) {
  t.onUpdate = () => {
    (t.image as { data: unknown }).data = null;
  };
}
function arrayTexture(data: Uint8Array | Uint8ClampedArray, size: number, layers: number, srgb: boolean) {
  const t = new THREE.DataArrayTexture(
    new Uint8Array(data.buffer, data.byteOffset, data.byteLength) as Uint8Array<ArrayBuffer>,
    size,
    size,
    layers,
  );
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  letGo(t);
  return t;
}

/** The sheet of photographed twigs, blades and flowers: colours in one picture, holes in another. */
export async function loadLeaves() {
  const [c, a] = await Promise.all([pixels('world/leaves_c.webp'), pixels('world/leaves_a.webp')]);
  return inTurns(leaves(c, a));
}
function* leaves(c: ImageData, a: ImageData) {
  const size = 512,
    cols = c.width / size,
    n = LEAF.list.length,
    out = new Uint8Array(size * size * 4 * n);
  for (let k = 0; k < n; k++) {
    for (let y = 0; y < size; y++) {
      const from = ((Math.floor(k / cols) * size + y) * cols + (k % cols)) * size * 4,
        to = (k * size + y) * size * 4;
      for (let x = 0; x < size * 4; x += 4) {
        out[to + x] = c.data[from + x];
        out[to + x + 1] = c.data[from + x + 1];
        out[to + x + 2] = c.data[from + x + 2];
        out[to + x + 3] = a.data[from + x];
      }
    }
    yield;
  }
  const t = arrayTexture(out, size, n, true);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export const loadPack = async (path: string) => parsePack(await fetchBin(path));

/** A picture as a texture, made smaller first when the graphics card is a small one. */
export async function picture(path: string, srgb: boolean, scale = 1): Promise<THREE.Texture> {
  const r = await fetch(BASE + path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  const blob = await r.blob(),
    opts: ImageBitmapOptions = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
  let bmp = await createImageBitmap(blob, opts);
  if (scale < 1) {
    const small = await createImageBitmap(bmp, {
      ...opts,
      resizeWidth: Math.round(bmp.width * scale),
      resizeHeight: Math.round(bmp.height * scale),
      resizeQuality: 'medium',
    });
    bmp.close();
    bmp = small;
  }
  const t = new THREE.Texture(bmp);
  t.flipY = false;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}
