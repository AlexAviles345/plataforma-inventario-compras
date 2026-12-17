import { build } from 'vite';
import { getManifest } from 'workbox-build';

const { manifestEntries, warnings } = await getManifest({
  globDirectory: 'dist',
  globPatterns: [
    'assets/*.{js,css}',
    'icons/*.svg',
    'offline.html',
    'theme-init.js',
  ],
  modifyURLPrefix: { '': '/inventario/' },
});
if (warnings.length) throw new Error(warnings.join('\n'));

await build({
  configFile: false,
  publicDir: false,
  define: {
    __PRECACHE__: JSON.stringify(manifestEntries),
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    emptyOutDir: false,
    lib: {
      entry: 'scripts/worker.js',
      formats: ['iife'],
      name: 'TDInventoryWorker',
      fileName: () => 'sw.js',
    },
  },
});
