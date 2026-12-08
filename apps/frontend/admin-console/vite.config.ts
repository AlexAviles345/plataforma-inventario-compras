import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const fromSource = (relativePath: string) =>
  fileURLToPath(new URL(`./src/${relativePath}`, import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const development = mode === 'development';

  return {
    base: development ? '/' : '/front-1/',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': fromSource(''),
        '@shared': fromSource('app/shared'),
        '@modules': fromSource('app/modules'),
        '@auth': fromSource('app/auth'),
      },
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: {
        '/api-1': {
          target: env.AUTH_PROXY_TARGET || 'http://127.0.0.1:3001',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api-1/, '/api/auth'),
          cookiePathRewrite: { '/api/auth': '/api-1' },
        },
        '/api-2': {
          target: env.INVENTORY_PROXY_TARGET || 'http://127.0.0.1:8081',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api-2/, '/api/inventory'),
        },
        '/api-3': {
          target: env.PURCHASES_PROXY_TARGET || 'http://127.0.0.1:8000',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api-3/, '/api/purchases'),
        },
      },
    },
    preview: {
      host: '127.0.0.1',
      port: 4173,
      strictPort: true,
    },
  };
});
