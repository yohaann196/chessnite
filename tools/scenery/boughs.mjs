/**
 * Pictures of whole boughs. The photographs show single twigs of half a metre; on the large cards that make up a crown from
 * further away their leaves would come out as big as a forearm. So many of those twigs are laid out as one bough here.
 */
import sharp from 'sharp';

const SIZE = 512,
  N = SIZE * 2,
  clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)),
  mix = (a, b, t) => a + (b - a) * t,
  dice = (seed) => {
    let i = 0;
    return () => {
      const s = Math.sin((seed * 17.3 + i++ * 1.713) * 127.1 + 311.7) * 43758.5453;
      return s - Math.floor(s);
    };
  };

/** A picture whose colours are already multiplied by how solid it is. */
class Pic {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.d = new Float32Array(w * h * 4);
  }
  /** adds what is found between the pixels at x, y to `o` */
  at(x, y, o) {
    const i = Math.floor(x),
      j = Math.floor(y),
      fx = x - i,
      fy = y - j;
    for (let k = 0; k < 4; k++) {
      const a = i + (k & 1),
        b = j + (k >> 1),
        w = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
      if (a < 0 || b < 0 || a >= this.w || b >= this.h || !w) continue;
      const q = (b * this.w + a) * 4;
      for (let c = 0; c < 4; c++) o[c] += this.d[q + c] * w;
    }
  }
}
async function read(file, size) {
  const { data, info } = await sharp(file).resize(size).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    p = new Pic(info.width, info.height);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    for (let c = 0; c < 3; c++) p.d[i + c] = data[i + c] * a;
    p.d[i + 3] = a;
  }
  return p;
}

/** The sheet a bough is laid out on. Angles count clockwise from straight up. */
class Sheet extends Pic {
  constructor() {
    super(N, N);
  }
  each(x0, y0, x1, y1, pad, f) {
    for (let y = Math.max(0, Math.floor(Math.min(y0, y1) - pad)); y < Math.min(N, Math.max(y0, y1) + pad); y++)
      for (let x = Math.max(0, Math.floor(Math.min(x0, x1) - pad)); x < Math.min(N, Math.max(x0, x1) + pad); x++) f(x, y);
  }
  over(x, y, r, g, b, a) {
    const q = (y * N + x) * 4,
      k = 1 - a;
    this.d[q] = this.d[q] * k + r;
    this.d[q + 1] = this.d[q + 1] * k + g;
    this.d[q + 2] = this.d[q + 2] * k + b;
    this.d[q + 3] = this.d[q + 3] * k + a;
  }
  stem(x0, y0, x1, y1, w0, w1, [r, g, b], light) {
    const dx = x1 - x0,
      dy = y1 - y0;
    this.each(x0, y0, x1, y1, w0, (x, y) => {
      const t = clamp(((x + 0.5 - x0) * dx + (y + 0.5 - y0) * dy) / (dx * dx + dy * dy)),
        a = clamp(mix(w0, w1, t) / 2 + 0.5 - Math.hypot(x + 0.5 - x0 - dx * t, y + 0.5 - y0 - dy * t));
      if (a > 0) this.over(x, y, r * a * light, g * a * light, b * a * light, a);
    });
  }
  /** Lays `pic` down with the middle of its lower edge at x, y: `l` long, `w` wide to either side. */
  stamp(pic, x, y, angle, l, w, light, flip, taper = false) {
    const dx = Math.sin(angle),
      dy = -Math.cos(angle),
      c = [0, 0, 0, 0];
    this.each(Math.min(x, x + dx * l), Math.min(y, y + dy * l), Math.max(x, x + dx * l), Math.max(y, y + dy * l), w, (px, py) => {
      const u = px + 0.5 - x,
        v = py + 0.5 - y,
        along = (u * dx + v * dy) / l,
        side = (v * dx - u * dy) / w;
      if (along < -0.02 || along > 1.02 || Math.abs(side) > 1.02) return;
      c.fill(0);
      pic.at((side * flip * 0.5 + 0.5) * pic.w - 0.5, (1 - along) * pic.h - 0.5, c);
      // a shoot is narrow where it grows out of the wood
      const e = taper ? clamp((clamp(along * 3.4 + 0.12) - Math.abs(side)) * 5 + 0.5) : 1;
      if (c[3] * e > 0.01) this.over(px, py, c[0] * light * e, c[1] * light * e, c[2] * light * e, c[3] * e);
    });
  }
  /** At half the size, without gaps so fine that they would only sparkle against the sky, as light as the twig it is made of. */
  done(twig, close = 4) {
    const pic = Buffer.alloc(SIZE * SIZE * 4),
      a = new Float32Array(SIZE * SIZE),
      lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
      srgb = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055),
      mean = (d, n, at) => {
        const m = [0, 0, 0];
        let k = 0;
        for (let i = 0; i < n; i++)
          if (at(i) > 0.43) {
            k++;
            for (let c = 0; c < 3; c++) m[c] += lin(d(i, c));
          }
        return m.map((v) => v / k);
      };
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const o = y * SIZE + x,
          c = [0, 1, 2, 3].map((q) => {
            const i = (y * 2 * N + x * 2) * 4 + q;
            return (this.d[i] + this.d[i + 4] + this.d[i + N * 4] + this.d[i + N * 4 + 4]) / 4;
          });
        for (let q = 0; q < 3; q++) pic[o * 4 + q] = Math.min(255, c[q] / Math.max(0.02, c[3]));
        a[o] = clamp((c[3] - 0.12) * 1.45);
      }
    const want = mean(
        (i, c) => twig.d[i * 4 + c] / twig.d[i * 4 + 3],
        twig.w * twig.h,
        (i) => twig.d[i * 4 + 3],
      ),
      have = mean(
        (i, c) => pic[i * 4 + c],
        a.length,
        (i) => a[i],
      ),
      r = close * close + 2;
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        let s = 0,
          n = 0;
        for (let j = -close; j <= close; j++)
          for (let i = -close; i <= close; i++) {
            if (i * i + j * j > r) continue;
            n++;
            if (x + i >= 0 && y + j >= 0 && x + i < SIZE && y + j < SIZE) s += a[(y + j) * SIZE + x + i];
          }
        const o = (y * SIZE + x) * 4;
        for (let c = 0; c < 3; c++) pic[o + c] = Math.min(255, srgb((lin(pic[o + c]) * want[c]) / have[c]));
        pic[o + 3] = 255 * Math.max(a[o / 4], clamp((s / n - 0.5) * 5));
      }
    return pic;
  }
}

/**
 * Twigs along a bent stem. Near by the bough is slim and ends in a point, as it grows. With `round` they fan out towards the
 * end, so that it is about as wide as it is long: on the large cards further away a point would make a crown look splintered.
 */
export async function bough(file, { seed, wood, twigs, round = false, size = round ? 0.42 : 0.45 }) {
  const twig = await read(file, Math.round(N * size)),
    sheet = new Sheet(),
    r = dice(seed),
    top = round ? 0.52 : 1 - size * 0.86,
    lean = (t) => N * (0.5 + 0.05 * Math.sin(t * 3.4)),
    up = (t) => N * (1 - t * top),
    laid = [];
  for (let i = 0; i < 12; i++)
    sheet.stem(lean(i / 12), up(i / 12), lean((i + 1) / 12), up((i + 1) / 12), mix(13, 5, i / 12), mix(13, 5, (i + 1) / 12), wood, 0.9);
  if (round) {
    // the last five make the round end, and those that point sideways lie underneath
    for (let i = 0; i < twigs; i++) {
      const end = i - (twigs - 5),
        t = end >= 0 ? 1 - 0.04 * Math.abs(end - 2) : 0.14 + (0.74 * i) / (twigs - 5),
        a = end >= 0 ? (end - 2) * 0.46 + 0.2 * (r() - 0.5) : (i % 2 ? 1 : -1) * (mix(1.42, 1.02, t) + 0.24 * (r() - 0.5));
      laid.push([t, a, (end >= 0 ? 1.02 : mix(0.86, 1.08, t)) * (0.86 + 0.24 * r()), Math.abs(a) + 0.5 * r()]);
    }
    laid.sort((p, q) => q[3] - p[3]);
  } else {
    for (let i = 0; i < twigs - 1; i++) {
      const t = 0.16 + (0.78 * i) / (twigs - 1) + 0.06 * (r() - 0.5);
      laid.push([t, (i % 2 ? 1 : -1) * (mix(1.15, 0.5, t) + 0.3 * (r() - 0.5)), mix(1.02, 0.8, t) * (0.86 + 0.24 * r())]);
    }
    laid.push([1, 0.1 * (r() - 0.5), 1]);
  }
  for (const [t, a, k] of laid)
    sheet.stamp(twig, lean(t), up(t), a, N * size * k, (N * size * k) / 2, mix(0.76, 1.05, t) * (0.9 + 0.19 * r()), r() < 0.5 ? -1 : 1);
  return sheet.done(twig, 2);
}

/** A spruce bough, some two metres long: the photograph gives three single shoots, and three hundred of those make the bough. */
export async function spruce(file) {
  const twig = await read(file, 1024),
    sheet = new Sheet(),
    r = dice(71),
    wood = [96, 72, 50],
    long = 112,
    thick = 38,
    // clean shoots in the photograph: tip, foot, half the width, how light
    shoots = [
      [904, 556, 700, 716, 48, 1.06],
      [788, 794, 604, 826, 34, 1.08],
      [424, 2, 412, 150, 50, 0.84],
    ].map(([tx, ty, fx, fy, half, light]) => {
      const pic = new Pic(thick, long),
        l = Math.hypot(fx - tx, fy - ty),
        dx = (fx - tx) / l,
        dy = (fy - ty) / l;
      for (let y = 0; y < long; y++)
        for (let x = 0; x < thick; x++) {
          const o = [0, 0, 0, 0];
          for (let k = 0; k < 16; k++) {
            const a = ((y + ((k % 4) + 0.5) / 4) / long) * l,
              b = (((x + ((k >> 2) + 0.5) / 4) / thick) * 2 - 1) * half;
            twig.at(tx + dx * a - dy * b, ty + dy * a + dx * b, o);
          }
          for (let c = 0; c < 4; c++) pic.d[(y * thick + x) * 4 + c] = (o[c] / 16) * (c < 3 ? light : 1);
        }
      return pic;
    }),
    shoot = (x, y, a, l, w, light) => sheet.stamp(shoots[Math.floor(r() * shoots.length)], x, y, a, l, w, light, r() < 0.5 ? -1 : 1, true),
    // a side branch bends towards the tip and carries shoots left and right
    side = (x, y, a, l, light) => {
      const n = Math.max(2, Math.round(l / 24)),
        step = l / n;
      for (let i = 0; i < n; i++) {
        const t = i / n,
          x1 = x + Math.sin(a) * step,
          y1 = y - Math.cos(a) * step;
        sheet.stem(x, y, x1, y1, mix(4.5, 2, t), mix(4.5, 2, t + 1 / n), wood, light);
        shoot(x, y, a + 0.2 * (r() - 0.5), 54, 13, light * mix(0.6, 0.86, t));
        if (i && r() < 0.93) {
          const turn = (i % 2 ? 1 : -1) * (0.72 + 0.4 * (r() - 0.5));
          shoot(x, y, a + turn, mix(80, 54, t) * (0.6 + r() * 0.6), 15, light * mix(0.66, 0.98, t));
        }
        x = x1;
        y = y1;
        a = a * 0.975 + 0.05 * (r() - 0.5);
      }
      shoot(x, y, a, 76 * (0.85 + r() * 0.3), 16, light * 1.08);
    },
    lean = (t) => N / 2 + 26 * Math.sin(t * 4.2),
    up = (t) => N * (1 - t * 0.93),
    pairs = 18;
  for (let i = 0; i < pairs; i++) {
    const t = (i + 0.35 + 0.3 * r()) / pairs,
      l = N * (0.4 * (1 - t) ** 0.85 * (0.62 + 0.38 * clamp(t / 0.16)) + 0.04),
      [a, b] = [i / pairs, (i + 1) / pairs];
    sheet.stem(lean(a), up(a), lean(b), up(b), mix(11, 3, a), mix(11, 3, b), wood, 0.9);
    side(
      lean(t),
      up(t),
      (i % 2 ? 1 : -1) * (mix(1.12, 0.6, t) + 0.26 * (r() - 0.5)),
      l * (0.5 + r() * 0.74),
      (0.84 + 0.24 * t) * (0.88 + 0.2 * r()),
    );
  }
  shoot(lean(1), N * 0.078, 0, 76, 18, 1.1);
  return sheet.done(twig);
}
