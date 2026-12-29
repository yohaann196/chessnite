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
  // name in the game, photograph, sunniest brightness kept
  LIST = [
    ['morning', 'kloofendal_38d_partly_cloudy_puresky'],
    ['day', 'kloofendal_48d_partly_cloudy_puresky'],
    ['evening', 'evening_road_01_puresky'],
    ['night', 'qwantani_moonrise_puresky'],
    ['storm', 'overcast_soil_puresky'],
  ],
  BELOW = 5;
mkdirSync(OUT, { recursive: true });
const info = {};
await Promise.all(
  LIST.map(async ([id, file]) => {
    const l = new HDRLoader();
    l.type = FloatType;
    const b = readFileSync(path.join(process.argv[2], `${file}.hdr`)),
      { data, width: W, height: H } = l.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)),
      C = data.length / (W * H),
      rows = Math.round(((90 + BELOW) / 180) * H),
      lum = (i) => 0.2126 * data[i * C] + 0.7152 * data[i * C + 1] + 0.0722 * data[i * C + 2];
    let at = 0;
    for (let i = 0; i < W * rows; i++) if (lum(i) > lum(at)) at = i;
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
