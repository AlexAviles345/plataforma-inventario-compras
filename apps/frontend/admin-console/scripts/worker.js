import { PrecacheController } from 'workbox-precaching';
import { setCacheNameDetails } from 'workbox-core';

setCacheNameDetails({ prefix: 'td-frontend' });
const cache = new PrecacheController();
cache.addToCacheList(__PRECACHE__);
self.addEventListener('install', (event) =>
  event.waitUntil(cache.install(event)),
);
self.addEventListener('activate', (event) => {
  event.waitUntil(cache.activate(event).then(() => self.clients.claim()));
});
self.addEventListener('message', (event) => {
  if (event.data !== 'UPDATE') return;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      if (windows.length === 1) await self.skipWaiting();
      else event.source?.postMessage('CLOSE_OTHER_WINDOWS');
    })(),
  );
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    request.headers.has('Authorization') ||
    /^\/(api(-[123])?|docs|health)(\/|$)/.test(url.pathname)
  )
    return;
  if (cache.getCacheKeyForURL(url.href)) {
    event.respondWith(
      cache.matchPrecache(url.href).then((hit) => hit ?? fetch(request)),
    );
  } else if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(
        async () =>
          (await cache.matchPrecache('/front-1/offline.html')) ??
          Response.error(),
      ),
    );
  }
});
