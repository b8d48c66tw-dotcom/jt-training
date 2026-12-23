// Offline cache. Bump VERSION whenever app files change so phones pick up the update.
const VERSION = 'jt-training-v33';
const FILES = [
  './', './index.html', './manifest.webmanifest', './css/app.css', './fonts/barlow-400.woff2', './fonts/barlow-500.woff2', './fonts/barlow-600.woff2', './fonts/barlow-700.woff2', './fonts/barlow-condensed-600.woff2', './fonts/barlow-condensed-700.woff2',
  './js/app.js', './js/core.js', './js/store.js', './js/seed.js', './js/block2.js', './js/plan.js', './js/util.js', './js/timer.js', './js/charts.js', './js/visual.js', './js/media.js',
  './js/screens/today.js', './js/screens/week.js', './js/screens/session.js', './js/screens/log.js',
  './js/screens/progress.js', './js/screens/food.js', './js/screens/settings.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // App files plus every exercise photo and illustration, so guided sessions work offline at the gym.
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(FILES).then(() => fetch('./img/ex/list.json'))
        .then((r) => r.json())
        .then((list) => c.addAll(list.map((f) => `./img/ex/${f}`)))
        .then(() => fetch('./img/ill/list.json'))
        .then((r) => r.json())
        .then((list) => c.addAll(list.map((f) => `./img/ill/${f}`)))
        .then(() => fetch('./img/ai/list.json'))
        .then((r) => r.json())
        .then((list) => c.addAll(list.map((f) => `./img/ai/${f}`)))
        .then(() => fetch('./voice/list.json'))
        .then((r) => r.json())
        .then((keys) => c.addAll(['./voice/list.json', ...keys.map((k) => `./voice/${k}.mp3`)])))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Network first (so updates arrive when online), cache as the offline fallback.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
  );
});
