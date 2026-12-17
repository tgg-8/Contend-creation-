import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  root: 'web',
  plugins: [svelte()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: {
    // Für `npm run dev:web`: Server-Anfragen an `wrangler dev` weiterreichen.
    proxy: { '/api': { target: 'http://localhost:8787', ws: true } },
  },
});
