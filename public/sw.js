// Strict Cache-First Service Worker (minimizes ArvanCloud S3/CDN requests)
const SHELL_CACHE = 'atish-menu-v77';
const STATIC_CACHE = 'atish-static-v2'; // Persistent cache for images, fonts, icons & hashed assets (survives app deploys!)

const PRECACHE_SHELL = [
  '/',
  '/index.html',
  '/manifest.json'
];

const PRECACHE_STATIC = [
  '/fonts/vazirmatn.css',
  '/fonts/vazirmatn-arabic.woff2',
  '/images/logo.webp',
  '/images/atish-hero-american-beast.webp'
];

const isImmutableStatic = (url) => {
  const p = url.pathname;
  return (
    p.startsWith('/images/') ||
    p.startsWith('/video/') ||
    p.startsWith('/fonts/') ||
    p.startsWith('/icons/') ||
    p.startsWith('/assets/')
  );
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_SHELL)),
      caches.open(STATIC_CACHE).then(async (cache) => {
        // Only fetch static assets that aren't already cached (0 wasted S3/CDN requests on updates!)
        await Promise.all(
          PRECACHE_STATIC.map(async (asset) => {
            const existing = await cache.match(asset);
            if (!existing) {
              try {
                await cache.add(asset);
              } catch (_) {}
            }
          })
        );
      })
    ])
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          // Keep current SHELL_CACHE and persistent STATIC_CACHE; purge only old shell versions
          if (key !== SHELL_CACHE && key !== STATIC_CACHE) {
            return caches.delete(key);
          }
        })
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Strategy 1: HTML Navigation (Network First so updates appear immediately, offline fallback)
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then(async (networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(event.request, copy));
            return networkResponse;
          }
          const cached = (await caches.match('/index.html')) || (await caches.match('/'));
          return cached || networkResponse;
        })
        .catch(() => caches.match('/index.html') || caches.match('/'))
    );
    return;
  }

  // Strategy 2: Strict Cache-First for immutable images, fonts, icons & Vite hashed /assets/
  // ZERO background re-fetches = ~95% fewer ArvanCloud S3/CDN requests!
  if (isImmutableStatic(url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(event.request).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;

          return fetch(event.request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                cache.put(event.request, networkResponse.clone());
              }
              return networkResponse;
            })
            .catch(() => {
              if (event.request.destination === 'image') {
                return cache.match('/images/logo.webp');
              }
              return new Response('Offline', { status: 503, statusText: 'Offline' });
            });
        })
      )
    );
    return;
  }

  // Strategy 3: Other same-origin files (e.g. manifest.json) — Cache First
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;
      return fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(event.request, copy));
          }
          return networkResponse;
        })
        .catch(() => new Response('Offline', { status: 503, statusText: 'Offline' }));
    })
  );
});
