import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const proxyTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:5000';
const distDir = fileURLToPath(new URL('./dist/', import.meta.url));
// Local builds and `npm run dev` read the repo-root gitignored `.env` so the
// public VITE_SUPABASE_* values are baked in. Vite still only exposes VITE_*
// variables to the client; backend secrets never enter the bundle. The Docker
// build context has no repo-root `.env` and keeps using its build args.
const envDir = fileURLToPath(new URL('..', import.meta.url));

function buildVersionFile() {
  return {
    name: 'memospace-build-version',
    apply: 'build',
    closeBundle() {
      fs.mkdirSync(distDir, { recursive: true });
      const buildId = `${process.env.BUILD_REF || 'local'}-${Date.now().toString(36)}`;
      fs.writeFileSync(path.join(distDir, 'version.txt'), `${buildId}\n`);
    },
  };
}

export default defineConfig({
  envDir,
  plugins: [react(), buildVersionFile()],
  server: {
    port: 5173,
    proxy: {
      '/api/socket.io': { target: proxyTarget, ws: true, changeOrigin: true },
      '/api': { target: proxyTarget, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
