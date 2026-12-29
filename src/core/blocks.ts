export type Kind = 'bc7' | 'astc';

/** What a byte of an sRGB picture means in light, and back. */
const LIGHT = Float32Array.from({ length: 256 }, (_, i) => ((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))(i / 255)),
  FINE = 4096,
  CODE = Uint8Array.from({ length: FINE + 1 }, (_, i) =>
    Math.round(255 * ((c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055))(i / FINE)),
  );

/** The same picture in half the size. Colours are mixed as light, everything else as it is. */
export function half(px: Uint8Array, s: number, srgb: boolean): Uint8Array {
  const n = s >> 1,
    out = new Uint8Array(n * n * 4);
  for (let y = 0, o = 0; y < n; y++)
    for (let x = 0; x < n; x++, o += 4) {
      const a = (2 * y * s + 2 * x) * 4,
        b = a + s * 4;
      for (let c = 0; c < 3; c++)
        out[o + c] = srgb
          ? CODE[(((LIGHT[px[a + c]] + LIGHT[px[a + 4 + c]] + LIGHT[px[b + c]] + LIGHT[px[b + 4 + c]]) * FINE) / 4 + 0.5) | 0]
          : (px[a + c] + px[a + 4 + c] + px[b + c] + px[b + 4 + c] + 2) >> 2;
      out[o + 3] = 255;
    }
  return out;
}

const R = new Float32Array(16),
  G = new Float32Array(16),
  B = new Float32Array(16),
  /** which step between the two ends each pixel takes */ ix = new Uint8Array(16),
  /** the two ends */ e = new Float32Array(6),
  /** and the bit that all channels of an end share */ bit = new Uint8Array(2);

/** Moves an end to the nearest colour that the format can write down. */
function snap(k: 0 | 1, r: number, g: number, b: number, astc: boolean) {
  const at = k * 3;
  if (astc) {
    e[at] = Math.min(255, Math.max(0, Math.round(r)));
    e[at + 1] = Math.min(255, Math.max(0, Math.round(g)));
    e[at + 2] = Math.min(255, Math.max(0, Math.round(b)));
    return;
  }
  // seven bits a channel and one more that all of them share
  const even = (v: number) => 2 * Math.min(127, Math.max(0, Math.floor(v * 0.5 + 0.5))),
    odd = (v: number) => 2 * Math.min(127, Math.max(0, Math.floor(v * 0.5))) + 1,
    r0 = even(r),
    g0 = even(g),
    b0 = even(b),
    r1 = odd(r),
    g1 = odd(g),
    b1 = odd(b),
    first = (r0 - r) ** 2 + (g0 - g) ** 2 + (b0 - b) ** 2 <= (r1 - r) ** 2 + (g1 - g) ** 2 + (b1 - b) ** 2;
  bit[k] = first ? 0 : 1;
  e[at] = first ? r0 : r1;
  e[at + 1] = first ? g0 : g1;
  e[at + 2] = first ? b0 : b1;
}

/**
 * Packs a square picture without holes into blocks of 4 × 4 pixels, BC7 (mode 6) or ASTC. Does on the processor what the
 * shader in squeeze.ts does on the graphics card, for pictures that arrive while the card has other things to do.
 */
export function pack(px: Uint8Array, s: number, kind: Kind, out: Uint32Array, o = 0) {
  const astc = kind === 'astc',
    STEPS = astc ? 7 : 15,
    last = s - 1;
  for (let by = 0; by < s; by += 4)
    for (let bx = 0; bx < s; bx += 4, o += 4) {
      let mr = 0,
        mg = 0,
        mb = 0;
      for (let i = 0; i < 16; i++) {
        const p = (Math.min(last, by + (i >> 2)) * s + Math.min(last, bx + (i & 3))) * 4;
        mr += R[i] = px[p];
        mg += G[i] = px[p + 1];
        mb += B[i] = px[p + 2];
      }
      mr /= 16;
      mg /= 16;
      mb /= 16;
      // the line along which the block's colours lie
      let rr = 0,
        rg = 0,
        rb = 0,
        gg = 0,
        gb = 0,
        bb = 0;
      for (let i = 0; i < 16; i++) {
        const r = R[i] - mr,
          g = G[i] - mg,
          b = B[i] - mb;
        rr += r * r;
        rg += r * g;
        rb += r * b;
        gg += g * g;
        gb += g * b;
        bb += b * b;
      }
      let x = rb,
        y = gb,
        z = bb;
      if (rr >= gg && rr >= bb) ((x = rr), (y = rg), (z = rb));
      else if (gg >= bb) ((x = rg), (y = gg), (z = gb));
      for (let i = 0; i < 5; i++) {
        const m = 1 / Math.max(1e-6, Math.abs(x), Math.abs(y), Math.abs(z)),
          p = x * m,
          q = y * m,
          r = z * m;
        x = rr * p + rg * q + rb * r;
        y = rg * p + gg * q + gb * r;
        z = rb * p + gb * q + bb * r;
      }
      const m = 1 / Math.max(1e-6, Math.sqrt(x * x + y * y + z * z));
      x *= m;
      y *= m;
      z *= m;
      let t0 = 1e9,
        t1 = -1e9;
      for (let i = 0; i < 16; i++) {
        const t = (R[i] - mr) * x + (G[i] - mg) * y + (B[i] - mb) * z;
        if (t < t0) t0 = t;
        if (t > t1) t1 = t;
      }
      snap(0, mr + x * t0, mg + y * t0, mb + z * t0, astc);
      snap(1, mr + x * t1, mg + y * t1, mb + z * t1, astc);
      // which step between the ends each pixel takes, then the ends that suit those steps best
      for (let n = 0; ; n++) {
        const dr = e[3] - e[0],
          dg = e[4] - e[1],
          db = e[5] - e[2],
          l = dr * dr + dg * dg + db * db,
          k = l > 0 ? STEPS / l : 0;
        let aa = 0,
          ab = 0,
          cc = 0,
          ar = 0,
          ag = 0,
          abl = 0,
          br = 0,
          bg = 0,
          bbl = 0;
        for (let i = 0; i < 16; i++) {
          const v = ((R[i] - e[0]) * dr + (G[i] - e[1]) * dg + (B[i] - e[2]) * db) * k + 0.5,
            j = v < 0 ? 0 : v > STEPS ? STEPS : v | 0,
            w = j / STEPS,
            u = 1 - w;
          ix[i] = j;
          aa += u * u;
          ab += u * w;
          cc += w * w;
          ar += R[i] * u;
          ag += G[i] * u;
          abl += B[i] * u;
          br += R[i] * w;
          bg += G[i] * w;
          bbl += B[i] * w;
        }
        const det = aa * cc - ab * ab;
        if (n > 1 || det < 1e-3) break;
        snap(0, (ar * cc - br * ab) / det, (ag * cc - bg * ab) / det, (abl * cc - bbl * ab) / det, astc);
        snap(1, (br * aa - ar * ab) / det, (bg * aa - ag * ab) / det, (bbl * aa - abl * ab) / det, astc);
      }
      // ASTC wants the darker end first, BC7 the first step in the lower half, because it is written with one bit less
      const turn = astc ? e[3] + e[4] + e[5] < e[0] + e[1] + e[2] : ix[0] > 7,
        a = turn ? 3 : 0,
        b = 3 - a,
        flip = turn ? STEPS : 0;
      if (astc) {
        const r = e[b],
          g = e[b + 1],
          bl = e[b + 2];
        let z = bl >> 7,
          w = 0;
        // the weights of three bits run backwards from the end
        for (let i = 0; i < 16; i++) {
          const v = flip ? STEPS - ix[i] : ix[i],
            back = ((v & 1) << 2) | (v & 2) | (v >> 2),
            at = 125 - 3 * i;
          if (at >= 96) w |= back << (at - 96);
          else {
            z |= back << (at - 64);
            if (at === 95) w |= back >> 1;
          }
        }
        out[o] = 83 | (8 << 13) | (e[a] << 17) | (r << 25);
        out[o + 1] = (r >> 7) | (e[a + 1] << 1) | (g << 9) | (e[a + 2] << 17) | (bl << 25);
        out[o + 2] = z;
        out[o + 3] = w;
        continue;
      }
      const g1 = e[b + 1] >> 1;
      let u = bit[turn ? 0 : 1] | ((flip ? STEPS - ix[0] : ix[0]) << 1),
        v = 0;
      for (let i = 1; i < 8; i++) u |= (flip ? STEPS - ix[i] : ix[i]) << (4 * i);
      for (let i = 8; i < 16; i++) v |= (flip ? STEPS - ix[i] : ix[i]) << (4 * i - 32);
      out[o] = 64 | ((e[a] >> 1) << 7) | ((e[b] >> 1) << 14) | ((e[a + 1] >> 1) << 21) | (g1 << 28);
      out[o + 1] = (g1 >> 4) | ((e[a + 2] >> 1) << 3) | ((e[b + 2] >> 1) << 10) | (127 << 17) | (127 << 24) | (bit[turn ? 1 : 0] << 31);
      out[o + 2] = u;
      out[o + 3] = v;
    }
  return o;
}

/** How many bytes a square picture takes with all its smaller sizes. */
export function weight(s: number) {
  let n = 0;
  for (; s; s >>= 1) n += Math.ceil(s / 4) ** 2 * 16;
  return n;
}
/** A square picture and all its smaller sizes, packed, one after the other. */
export function packAll(px: Uint8Array, s: number, srgb: boolean, kind: Kind, out: Uint32Array) {
  for (let o = 0; ; px = half(px, s, srgb), s >>= 1) {
    o = pack(px, s, kind, out, o);
    if (s === 1) return;
  }
}
