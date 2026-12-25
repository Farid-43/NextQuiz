import react from '@vitejs/plugin-react';
import { realpathSync } from 'node:fs';
import { defineConfig } from 'vite';

// https://vitejs.dev/config/
// PWA plugin DISABLED — it caches stale JS and breaks login/auth flows.
// Can be re-enabled for production release once all bugs are resolved.
export default defineConfig({
  // Rollup resolves index.html to its real path, including on Windows junctions.
  root: realpathSync(new URL('.', import.meta.url)),
  plugins: [
    react(),
  ],
  server: {
    port: 5173,
    proxy: {
      // Proxy API requests to backend during development
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      // Proxy Socket.io during development
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true,
      },
      // Proxy image media during development
      '/media': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
