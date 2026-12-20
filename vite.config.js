import { defineConfig } from 'vite';

const apiProxy = { '/api/': 'http://127.0.0.1:3300' };

export default defineConfig({
  root: 'dist',
  base: './',
  publicDir: false,
  server: { host: '127.0.0.1', port: 4173, strictPort: true, proxy: apiProxy },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, proxy: apiProxy },
  build: { outDir: '../build', emptyOutDir: true },
});
