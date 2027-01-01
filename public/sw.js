const CACHE_NAME = 'care-pwa-v62';
const APP_SHELL = [
  '/',
  '/index.html',
  '/theme-init.js',
  '/care-icon.svg?v=3',
  '/favicon.svg?v=3',
  '/favicon-32.png?v=3',
  '/icon-192.png?v=3',
  '/icon-512.png?v=3',
  '/icon-maskable-192.png?v=3',
  '/icon-maskable-512.png?v=3',
  '/apple-touch-icon.png?v=3',
  '/manifest.webmanifest?v=3',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 1. Immutable hashed Vite bundles (/assets/*) & static icons: CACHE-FIRST (0ms instant load!)
  const isImmutableAsset =
    url.pathname.startsWith('/assets/') ||
    /\.(png|svg|ico|webp|jpg|jpeg|woff2?|webmanifest)$/i.test(url.pathname);

  if (isImmutableAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return response;
        });
      })
    );
    return;
  }

  // 2. HTML navigations (/, /index.html): STALE-WHILE-REVALIDATE (renders in 0ms, updates silently!)
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return response;
        })
        .catch(() => cached || caches.match('/index.html'));

      return cached || networkFetch;
    })
  );
});
