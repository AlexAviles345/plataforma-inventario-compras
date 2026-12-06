import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src/', import.meta.url)),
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
