// Offline support: app files are cached; bump VERSION after every update.
const VERSION = 'v13';
const CACHE = 'trip-pocket-' + VERSION;
const FILES = ['./', 'index.html', 'style.css', 'data.js', 'app.js', 'manifest.json', 'img/plane.jpg', 'img/logo-mark.png', 'img/logo-word.png', 'img/logo-name.png', 'icons/roshaket-180.png?v=2', 'icons/roshaket-192.png?v=2', 'icons/roshaket-512.png?v=2', 'icons/favicon-32.png?v=2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // APIs go straight to network
  // network first (so updates arrive), fall back to cache when offline
  // (with a 4s timeout so a weak airport Wi-Fi doesn't hang the app)
  // cache: 'no-cache' = always ask GitHub if there's a newer version (skips the 10-minute browser cache)
  const net = Promise.race([fetch(e.request, { cache: 'no-cache' }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]);
  e.respondWith(
    net.then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
