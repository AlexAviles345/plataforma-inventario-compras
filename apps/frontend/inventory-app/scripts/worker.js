import { setCacheNameDetails } from 'workbox-core';
import { PrecacheController } from 'workbox-precaching';

setCacheNameDetails({ prefix: 'td-inventory' });
const cache = new PrecacheController();
cache.addToCacheList(__PRECACHE__);

self.addEventListener('install', (event) =>
  event.waitUntil(cache.install(event)),
);
self.addEventListener('activate', (event) => {
  event.waitUntil(cache.activate(event).then(() => self.clients.claim()));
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
          (await cache.matchPrecache('/front-2/offline.html')) ??
          Response.error(),
      ),
    );
  }
});
