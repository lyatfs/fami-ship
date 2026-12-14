import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function vendorChunk(id) {
  if (!id.includes('/node_modules/')) return;
  if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
  if (/node_modules\/(@fluentui|@griffel|tabster)\//.test(id)) return 'fluent';
  if (/node_modules\/(motion|motion-dom|motion-utils|framer-motion)\//.test(id))
    return 'motion';
}

export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 4173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: { outDir: 'build', rollupOptions: { output: { manualChunks: vendorChunk } } },
});
