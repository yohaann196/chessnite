import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  // Relative URLs so the build runs from any folder (GitHub Pages, itch.io, a plain file server).
  base: './',
  plugins: [preact({ prefreshEnabled: false })],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    assetsInlineLimit: 2048,
    modulePreload: { polyfill: false },
  },
  server: { host: true },
});
