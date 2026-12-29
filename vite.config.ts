import { readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { split } from './tools/scenery/split.mjs';
import { later } from './tools/scenery/later.ts';

/**
 * Models and world data leave the build as JSON. Some hosts refuse files they do not know, and hardly any host
 * compresses them; this way the game runs everywhere and loads faster. `fetchBin` in src/core/assets.ts reads it.
 */
const dataAsJson = (): Plugin => {
  let dir = 'dist';
  return {
    name: 'data-as-json',
    apply: 'build',
    configResolved: (c) => {
      dir = resolve(c.root, c.build.outDir);
    },
    async closeBundle() {
      // the finest shapes come later, see src/world/near.ts
      const world = join(dir, 'assets/world'),
        { main, near } = await split(readFileSync(join(world, 'structures.bin')), later);
      writeFileSync(join(world, 'structures.bin'), main);
      writeFileSync(join(world, 'near.bin'), near);
      for (const f of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
        if (!/\.(glb|bin)$/.test(f)) continue;
        const file = join(dir, f),
          data = readFileSync(file),
          packed = data[0] === 0x1f && data[1] === 0x8b ? data : gzipSync(data, { level: 9 });
        writeFileSync(`${file}.json`, JSON.stringify({ gzip: packed.toString('base64') }));
        unlinkSync(file);
      }
    },
  };
};

/**
 * What a link to the game shows in a chat. The picture needs its full address, which only the place that puts the game
 * online knows: it passes it on as SITE_URL (see .github/workflows/pages.yml).
 */
const linkPreview = (): Plugin => ({
  name: 'link-preview',
  transformIndexHtml(html) {
    if (!process.env.SITE_URL) return;
    const site = process.env.SITE_URL.replace(/\/*$/, '/'),
      about = /name="description"\s+content="([^"]+)"/.exec(html)![1],
      tags = {
        'og:type': 'website',
        'og:site_name': 'Grid North',
        'og:title': 'Grid North',
        'og:description': about,
        'og:url': site,
        'og:image': `${site}assets/ui/share.jpg`,
        'og:image:width': '1200',
        'og:image:height': '630',
        'og:image:alt': 'Three operators walk up the shelled main street of a mountain town.',
      };
    return [
      ...Object.entries(tags).map(([property, content]) => ({ tag: 'meta', attrs: { property, content } })),
      { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
    ];
  },
});

export default defineConfig({
  // Relative URLs so the build runs from any folder (GitHub Pages, itch.io, a plain file server).
  base: './',
  plugins: [preact({ prefreshEnabled: false }), dataAsJson(), linkPreview()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1800,
    // the licences of everything bundled travel with the build
    license: { fileName: 'licences.md' },
    assetsInlineLimit: 2048,
    modulePreload: { polyfill: false },
  },
});
