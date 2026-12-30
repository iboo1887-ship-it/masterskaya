import { defineConfig } from 'vite';
// Относительные пути: сборка работает и на Vercel, и на GitHub Pages.
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 900 } });
