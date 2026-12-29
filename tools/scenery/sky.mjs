/**
 * Photographed skies (Poly Haven, CC0) as small pictures.  node tools/scenery/sky.mjs <folder with the .hdr files>
 * Keeps everything from 5 degrees below the horizon up. Brightness is stored as (value / 8) ^ (1 / 2.4) after `gain`.
 */
import sharp from 'sharp';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { FloatType } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const ROOT = path.join(import.meta.dirname, '../..'),
  OUT = path.join(ROOT, 'public/assets/sky'),
  // name in the game, photograph, and from how many degrees on the haze around its moon stays: the game's own moon stands higher
  LIST = [
    ['morning', 'kloofendal_38d_partly_cloudy_puresky'],
    ['day', 'kloofendal_48d_partly_cloudy_puresky'],
    ['evening', 'evening_road_01_puresky'],
    ['night', 'qwantani_moonrise_puresky', 24],
    ['storm', 'overcast_soil_puresky'],
  ],
  BELOW = 5;
/**
 * Takes the sun or moon out of a sky and leaves its haze: near it nothing gets brighter than it is `r` degrees away.
 * What counts as glow is the difference to the same height on the other side of the sky.
 */
function dim(data, W, H, C, at, r) {
  const deg = H / 180,
    RAD = Math.PI / 180,
    cx = at % W,
    el = 90 - (Math.floor(at / W) + 0.5) / deg,
    mid = (v) => v.sort((a, b) => a - b)[v.length >> 1],
    away = (x, e) => {
      const d = ((x - cx) / deg) * RAD;
      return Math.acos(Math.min(1, Math.sin(e * RAD) * Math.sin(el * RAD) + Math.cos(e * RAD) * Math.cos(el * RAD) * Math.cos(d))) / RAD;
    },
    base = Array.from({ length: H }, (_, y) =>
      [0, 1, 2].map((q) => mid(Array.from({ length: W / 4 }, (_, i) => data[(y * W + ((cx + (W * 3) / 8 + i) % W)) * C + q]))),
    ),
    ring = [0, 1, 2].map((q) => {
      const v = [];
      for (let y = Math.floor((84 - el) * deg); y < (96 - el) * deg; y++)
        for (let x = 0; x < W; x++) if (Math.abs(away(x, 90 - (y + 0.5) / deg) - r) < 1) v.push(data[(y * W + x) * C + q] - base[y][q]);
      return mid(v);
    });
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const a = away(x, 90 - (y + 0.5) / deg),
        k = Math.min(1, Math.max(0, (r * 3 - a) / r)),
        w = k * k * (3 - 2 * k);
      if (w > 0)
        for (let q = 0; q < 3; q++) {
          const i = (y * W + x) * C + q,
            g = (data[i] - base[y][q]) / ring[q];
          if (g > 0) data[i] += (base[y][q] + (ring[q] * g) / (1 + g ** 3) ** (1 / 3) - data[i]) * w;
        }
    }
}
mkdirSync(OUT, { recursive: true });
const info = {};
await Promise.all(
  LIST.map(async ([id, file, clear]) => {
    const l = new HDRLoader();
    l.type = FloatType;
    const b = readFileSync(path.join(process.argv[2], `${file}.hdr`)),
      { data, width: W, height: H } = l.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)),
      C = data.length / (W * H),
      rows = Math.round(((90 + BELOW) / 180) * H),
      lum = (i) => 0.2126 * data[i * C] + 0.7152 * data[i * C + 1] + 0.0722 * data[i * C + 2];
    let at = 0;
    for (let i = 0; i < W * rows; i++) if (lum(i) > lum(at)) at = i;
    if (clear) dim(data, W, H, C, at, clear);
    const all = Float32Array.from({ length: (W * H) / 2 }, (_, i) => lum(i)).sort(),
      gain = 0.42 / all[all.length >> 1],
      avg = (a, z) => {
        const s = [0, 0, 0];
        for (let y = a; y < z; y++)
          for (let x = 0; x < W; x++) for (let q = 0; q < 3; q++) s[q] += Math.min(8, data[(y * W + x) * C + q] * gain);
        return s.map((v) => +(v / ((z - a) * W)).toFixed(4));
      },
      // what a level surface under it receives: high parts of the sky count for more than low ones
      level = () => {
        const s = [0, 0, 0];
        let n = 0;
        for (let y = 0; y < H / 2; y++) {
          const e = ((y + 0.5) / H) * Math.PI,
            w = Math.sin(e) * Math.cos(e);
          for (let x = 0; x < W; x++) for (let q = 0; q < 3; q++) s[q] += w * Math.min(8, data[(y * W + x) * C + q] * gain);
          n += w * W;
        }
        return s.map((v) => +(v / n).toFixed(4));
      },
      px = Buffer.alloc(W * rows * 3);
    for (let i = 0; i < W * rows; i++)
      for (let q = 0; q < 3; q++) px[i * 3 + q] = Math.round(255 * (Math.min(8, data[i * C + q] * gain) / 8) ** (1 / 2.4));
    const o = await sharp(px, { raw: { width: W, height: rows, channels: 3 } })
      .webp({ quality: 97, effort: 6, smartSubsample: true })
      .toFile(path.join(OUT, `${id}.webp`));
    const deg = H / 180;
    info[id] = {
      from: file,
      sun: [+(((at % W) + 0.5) / W).toFixed(4), +(90 - (Math.floor(at / W) + 0.5) / deg).toFixed(2)],
      rows: +(rows / H).toFixed(5),
      horizon: avg(Math.round(87 * deg), Math.round(89.6 * deg)),
      low: avg(Math.round(70 * deg), Math.round(84 * deg)),
      top: avg(0, Math.round(45 * deg)),
      level: level(),
    };
    console.log(id, `${W}x${rows}`, (o.size / 1024).toFixed(0), 'KB', JSON.stringify(info[id]));
  }),
);
writeFileSync(path.join(ROOT, 'src/data/skies.json'), JSON.stringify(Object.fromEntries(LIST.map(([k]) => [k, info[k]])), null, 1) + '\n');
