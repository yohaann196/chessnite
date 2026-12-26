import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { parsePack } from '../world/meshpack.ts';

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
  return t;
}

/** A vertical strip of square tiles, bottom row first so uv space matches glTF. */
export async function loadLayers(path: string, srgb: boolean) {
  const im = await pixels(path),
    s = im.width;
  return arrayTexture(im.data, s, im.height / s, srgb);
}

/** Strip whose right half is coverage. */
export async function loadLeafLayers(path: string) {
  const im = await pixels(path),
    s = im.width / 2,
    n = im.height / s,
    out = new Uint8Array(s * s * 4 * n),
    d = im.data;
  for (let y = 0; y < im.height; y++)
    for (let x = 0; x < s; x++) {
      const a = (y * im.width + x) * 4,
        b = (y * im.width + x + s) * 4,
        o = (y * s + x) * 4;
      out[o] = d[a];
      out[o + 1] = d[a + 1];
      out[o + 2] = d[a + 2];
      out[o + 3] = d[b];
    }
  return arrayTexture(out, s, n, true);
}

export const loadPack = async (path: string) => parsePack(await fetchBin(path));
