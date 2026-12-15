/* Service Worker خفيف وآمن (Network-First) لتفعيل تثبيت PWA على الهواتف بدون تخزين قديم */
const CACHE_NAME = 'aghrab-pwa-v7';
const STATIC_ASSETS = ['/assets/logo-icon.png', '/assets/favicon.png', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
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
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // لا نكشّف أو نخزّن مسارات الـ API أو Socket.io أو لوحة التحكم أبداً
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/') || url.pathname.includes('portal')) {
    return;
  }
  event.respondWith(
    fetch(req).catch(() => caches.match(req))
  );
});
