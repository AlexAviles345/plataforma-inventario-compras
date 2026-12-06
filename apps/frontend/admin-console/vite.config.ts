import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const fromSource = (relativePath: string) =>
  fileURLToPath(new URL(`./src/${relativePath}`, import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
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
        '/inventario': {
          target: 'http://127.0.0.1:5174',
          changeOrigin: true,
          ws: true,
        },
        '/compras': {
          target: 'http://127.0.0.1:5175',
          changeOrigin: true,
          ws: true,
        },
        '/api/auth': {
          target: env.AUTH_PROXY_TARGET || 'http://127.0.0.1:3001',
          changeOrigin: true,
        },
        '/api/inventory': {
          target: env.INVENTORY_PROXY_TARGET || 'http://127.0.0.1:8081',
          changeOrigin: true,
        },
        '/api/purchases': {
          target: env.PURCHASES_PROXY_TARGET || 'http://127.0.0.1:8000',
          changeOrigin: true,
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
