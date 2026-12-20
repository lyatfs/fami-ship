import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'FAMI_');
  const target = env.FAMI_API_TARGET || 'http://127.0.0.1:3300';
  const url = new URL(target);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('FAMI_API_TARGET must be an HTTP(S) origin without credentials or path.');
  }
  const apiProxy = { '/api/': { target: url.origin, changeOrigin: true } };
  return {
  root: 'dist',
  base: './',
  publicDir: false,
  server: { host: '127.0.0.1', port: 4173, strictPort: true, proxy: apiProxy },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, proxy: apiProxy },
  build: { outDir: '../build', emptyOutDir: true },
  };
});
