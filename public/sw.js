const CACHE_NAME = 'care-pwa-v100';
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

  // 1. HTML navigations (/, /index.html): NETWORK-FIRST so deploys NEVER point to stale deleted JS chunks!
  const isNavigation =
    request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname.endsWith('/index.html') ||
    url.pathname === '/index.html';

  if (isNavigation) {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request).then((c) => c || caches.match('/index.html')))
    );
    return;
  }

  // 2. Immutable hashed Vite bundles (/assets/*) & static icons: CACHE-FIRST (with valid content-type guard!)
  const isImmutableAsset =
    url.pathname.startsWith('/assets/') ||
    /\.(png|svg|ico|webp|jpg|jpeg|woff2?|webmanifest)$/i.test(url.pathname);

  if (isImmutableAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const ct = (response.headers.get('content-type') || '').toLowerCase();
            const isAssetJsOrCss = url.pathname.startsWith('/assets/') && /\.(js|css)$/i.test(url.pathname);
            // Never accidentally cache an HTML 404 fallback page under a .js/.css URL
            if (!isAssetJsOrCss || !ct.includes('text/html')) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
            }
          }
          return response;
        });
      })
    );
    return;
  }

  // 3. Other same-origin static files: Network-first with cache fallback
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
