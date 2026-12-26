import { readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';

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
      dir = join(c.root, c.build.outDir);
    },
    closeBundle() {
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

export default defineConfig({
  // Relative URLs so the build runs from any folder (GitHub Pages, itch.io, a plain file server).
  base: './',
  plugins: [preact({ prefreshEnabled: false }), dataAsJson()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1800,
    // the licences of everything bundled travel with the build
    license: { fileName: 'licences.md' },
    assetsInlineLimit: 2048,
    modulePreload: { polyfill: false },
  },
});
