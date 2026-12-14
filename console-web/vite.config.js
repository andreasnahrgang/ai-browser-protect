import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// console-web is served same-origin behind the reverse proxy, so every API call
// is a relative path (no CORS, no token in the browser). The dev server proxies
// /api to a local console-api process instead.
const apiTarget = process.env.CONSOLE_API_URL ?? 'http://127.0.0.1:8787';

export default defineConfig({
  plugins: [svelte()],
  // Only same-origin module imports: the result is a CSP-friendly static build.
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022' },
  server: {
    port: 5173,
    proxy: { '/api': { target: apiTarget, changeOrigin: false } },
  },
});
