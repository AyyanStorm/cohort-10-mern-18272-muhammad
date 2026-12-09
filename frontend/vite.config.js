import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In production the built assets are served by nginx, which proxies /api to
// the backend container. This proxy only matters for `npm run dev`.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_DEV_API_TARGET || 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
