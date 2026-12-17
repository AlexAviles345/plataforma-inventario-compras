import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src/', import.meta.url)),
      '@shared': fileURLToPath(new URL('./src/app/shared', import.meta.url)),
      '@modules': fileURLToPath(new URL('./src/app/modules', import.meta.url)),
      '@auth': fileURLToPath(new URL('./src/app/auth', import.meta.url)),
    },
  },
  test: {
    maxWorkers: 1,
    testTimeout: 15000,
    hookTimeout: 30000,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    exclude: [
      'e2e/**',
      'e2e-shared/**',
      'node_modules/**',
      'dist/**',
      'test-results-shared/**',
    ],
    restoreMocks: true,
  },
});
