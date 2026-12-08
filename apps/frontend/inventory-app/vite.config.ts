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
    base: development ? '/' : '/inventario/',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': fromSource(''),
      },
    },
    server: {
      host: '127.0.0.1',
      port: 5174,
      strictPort: true,
      proxy: {
        '/api/auth': {
          target: env.AUTH_PROXY_TARGET || 'http://127.0.0.1:3001',
          changeOrigin: true,
        },
        '/api/inventory': {
          target: env.INVENTORY_PROXY_TARGET || 'http://127.0.0.1:8081',
          changeOrigin: true,
        },
      },
    },
    preview: {
      host: '127.0.0.1',
      port: 4174,
      strictPort: true,
    },
  };
});
