import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import path from 'path';

export default defineConfig({
  root: './frontend',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './frontend/src'),
    },
  },
  build: {
    outDir: '../dist/frontend',
    sourcemap: true,
    emptyOutDir: true,
  },
  server: {
    port: 3000,
    // Forward API calls to `wrangler dev` (default port 8787).
    proxy: {
      '/api': 'http://localhost:8787',
      // Stored listing photos are served by the Worker too (/img/<id>/<n>).
      '/img': 'http://localhost:8787',
    },
  },
  css: {
    // Configure PostCSS inline so it is always picked up regardless of the
    // Vite root. Point Tailwind at the config explicitly.
    postcss: {
      plugins: [
        tailwindcss({ config: path.resolve(__dirname, 'tailwind.config.ts') }),
        autoprefixer(),
      ],
    },
  },
});
