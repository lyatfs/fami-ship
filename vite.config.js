import { defineConfig } from 'vite';

// Only the Vite server reads this setting. Authentication and shipment requests
// must use the same backend, even when the Gemini key lives on a team server.
export function apiTarget(value) {
  if (!value?.trim()) return 'http://127.0.0.1:3300';
  const invalid = () => new Error('FAMI_API_TARGET cần địa chỉ HTTPS của backend FAMI Ship hoặc HTTP trên máy cục bộ.');
  let url;
  try { url = new URL(value); } catch { throw invalid(); }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
      url.username || url.password || url.search || url.hash || !['/', '/api', '/api/'].includes(url.pathname)) {
    throw invalid();
  }
  return url.origin;
}

const target = apiTarget(process.env.FAMI_API_TARGET);
const apiProxy = { '/api/': { target, changeOrigin: true, secure: true } };
// Keep the shared server's browser session separate from the local demo.
const port = target === 'http://127.0.0.1:3300' ? 4173 : 4174;

export default defineConfig({
  root: 'dist',
  base: './',
  publicDir: false,
  server: { host: '127.0.0.1', port, strictPort: true, proxy: apiProxy },
  preview: { host: '127.0.0.1', port, strictPort: true, proxy: apiProxy },
  build: { outDir: '../build', emptyOutDir: true },
});
