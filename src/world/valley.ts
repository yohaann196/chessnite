import { atOnce } from '../core/turns.ts';
import { Heightfield } from './heightfield.ts';

interface Head {
  min: number;
  n: number;
  m: number;
  t: number;
  plants: number;
  g: number;
  /** number of lamps */ lamps?: number;
  order: [string, number][];
}
export interface Plant {
  type: number;
  x: number;
  z: number;
  ry: number;
  s: number;
  v: number;
}

/** Decoded output of tools/world/bake.ts. */
export class Valley {
  field!: Heightfield;
  head!: Head;
  weightsA!: Uint8Array;
  weightsB!: Uint8Array;
  normalAo!: Uint8Array;
  tints!: Uint8Array[];
  plants: Plant[] = [];
  nav!: Uint8Array;
  /** lamps and what each of them can see, for lamps.ts */ lamps?: Uint8Array;
  /** which ways out of a cell of `nav` are shut by a wall */ shut?: Uint8Array;
  /** What the ground is made of, for footsteps, dust and impacts. */
  surface(x: number, z: number): Surface {
    const m = this.head.m,
      i = Math.max(0, Math.min(m - 1, Math.floor(((x + 512) * m) / 1024))),
      j = Math.max(0, Math.min(m - 1, Math.floor(((z + 512) * m) / 1024))),
      q = (j * m + i) * 4;
    let best = 100,
      name: Surface = 'grass';
    for (let k = 0; k < 4; k++) {
      if (this.weightsA[q + k] > best) {
        best = this.weightsA[q + k];
        name = SURFACES[k];
      }
      if (this.weightsB[q + k] > best) {
        best = this.weightsB[q + k];
        name = SURFACES[k + 4];
      }
    }
    return name;
  }
}
export type Surface = 'grass' | 'path' | 'cobble' | 'sand' | 'rock' | 'snow' | 'soil' | 'litter' | 'needles' | 'wood' | 'stone' | 'water';
const SURFACES: Surface[] = ['path', 'cobble', 'sand', 'rock', 'snow', 'soil', 'litter', 'needles'];
export const decodeValley = (buf: ArrayBuffer): Valley => atOnce(decoding(buf));
export function* decoding(buf: ArrayBuffer) {
  const len = new DataView(buf).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as Head;
  const S: Record<string, Uint8Array> = {};
  let off = 4 + len;
  for (const [k, n] of head.order) {
    S[k] = new Uint8Array(buf, off, n);
    off += n;
  }
  const o = new Valley();
  o.head = head;
  const { n, m, t } = head;
  const q = new Uint16Array(n * n),
    H = new Float32Array(n * n);
  for (let j = 0, k = 0; j < n; j++) {
    for (let i = 0; i < n; i++, k++) {
      const z = S.lo8[k] | (S.hi8[k] << 8),
        r = (z >>> 1) ^ -(z & 1);
      q[k] = (i ? q[k - 1] : 0) + (j ? q[k - n] : 0) - (i && j ? q[k - n - 1] : 0) + r;
      H[k] = q[k] / 100 + head.min;
    }
    yield;
  }
  o.field = new Heightfield(H, n, (n - 1) / 2);
  const M = m * m;
  o.weightsA = new Uint8Array(M * 4);
  o.weightsB = new Uint8Array(M * 4);
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < M; i++) {
      o.weightsA[i * 4 + k] = S.weights[k * M + i];
      o.weightsB[i * 4 + k] = S.weights[(k + 4) * M + i];
    }
    yield;
  }
  const N = n - 1;
  o.normalAo = new Uint8Array(N * N * 4);
  let ao = 0;
  for (let j = 0, k = 0; j < N; j++) {
    for (let i = 0; i < N; i++, k++) {
      const a = j * n + i,
        h00 = H[a],
        h10 = H[a + 1],
        h01 = H[a + n],
        h11 = H[a + n + 1],
        dx = (h00 + h01 - h10 - h11) / 2,
        dz = (h00 + h10 - h01 - h11) / 2,
        l = 1 / Math.sqrt(dx * dx + dz * dz + 1);
      ao = (ao + S.ao[k]) & 255;
      o.normalAo[k * 4] = (dx * l * 0.5 + 0.5) * 255;
      o.normalAo[k * 4 + 1] = (dz * l * 0.5 + 0.5) * 255;
      o.normalAo[k * 4 + 2] = Math.min(255, ao * 4.6);
      // 0 where a floor covers the ground, so that no grass grows through it
      o.normalAo[k * 4 + 3] = (S.bare[k >> 3] >> (k & 7)) & 1 ? 0 : 255;
    }
    yield;
  }
  o.tints = [];
  for (let k = 0; k < 3; k++) {
    const a = new Uint8Array(t * t * 4);
    for (let c = 0; c < 4; c++) {
      let l = 0;
      for (let i = 0; i < t * t; i++) {
        l = (l + S.tint[(k * 4 + c) * t * t + i]) & 255;
        a[i * 4 + c] = l;
      }
      yield;
    }
    o.tints.push(a);
  }
  const p = S.plants,
    c = head.plants;
  for (let i = 0; i < c; i++)
    o.plants.push({
      type: p[i],
      x: (p[c + i] | (p[2 * c + i] << 8)) / 63 - 512,
      z: (p[3 * c + i] | (p[4 * c + i] << 8)) / 63 - 512,
      ry: (p[5 * c + i] / 255) * Math.PI * 2,
      s: p[6 * c + i] / 80,
      v: p[7 * c + i] / 255,
    });
  yield;
  o.nav = S.nav.slice();
  if (S.shut) o.shut = S.shut.slice();
  if (S.lamps) o.lamps = S.lamps.slice();
  return o;
}
