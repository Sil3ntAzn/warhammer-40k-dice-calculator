/**
 * Warhammer 40,000 — 11th Edition HD-2D Visual Dice Arena & Battle Forge
 * Offline-First Progressive Web App Service Worker
 * - Core app shell (HTML/CSS/JS/data): Network-First with cache fallback so updates apply immediately when online AND run 100% offline on phones!
 * - HD-2D PNG sprites & icons: Cache-First so 1,162 sprites load instantaneously on mobile after first view.
 */
const CACHE_NAME = 'w40k-arena-hd2d-v71401-meta-202701021541';
const SPRITE_CACHE_NAME = 'w40k-arena-sprites-v350';
const APP_SCOPE = self.registration.scope;
const INDEX_URL = new URL('./index.html', APP_SCOPE).href;

const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/battlefields/hive.webp',
  './assets/battlefields/mars.webp',
  './assets/battlefields/ice.webp',
  './assets/battlefields/tomb.webp',
  './data/rules-11th.js',
  './data/errata-live-11th.js',
  './data/gw-faction-faqs-11th.js',
  './data/datasheets-11th.js',
  './data/datasheets-roster-11th.js',
  './data/datasheets-legends-11th.js',
  './data/enhancements-11th.js',
  './data/enhancements-roster-11th.js',
  './data/codex-11th.js',
  './data/meta-stats-11th.js',
  './data/meta-lists-11th.js',
  './data/unit-prices-thrifthammer.js',
  './data/unit-models.js',
  './engine/dice-engine.js',
  './engine/simulation-worker.js',
  './ui/sfx.js',
  './ui/weapon-sprites.js',
  './ui/arena.js',
  './ui/arena-replay.js',
  './ui/arena-library.js',
  './ui/army-builder.js',
  './ui/meta-stats.js',
  './ui/tabletop-map.js',
  './ui/fast-roller.js',
  './ui/live-sync.js',
  './ui/scoreboard.js',
  './ui/qr.js',
  './ui/app.js'
];

const CORE_URLS = new Set(CORE_ASSETS.map((asset) => new URL(asset, APP_SCOPE).href));

self.addEventListener('install', (event) => {
  const requests = Array.from(CORE_URLS, (url) => new Request(url, { cache: 'reload' }));
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(requests))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith('w40k-arena-hd2d-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

function cacheResponse(event, cacheName, key, response) {
  const copy = response.clone();
  event.waitUntil(
    caches.open(cacheName).then((cache) => cache.put(key, copy)).catch(() => {})
  );
}

async function fetchWithFallback(event, key) {
  const response = await fetch(event.request, { cache: 'no-cache' }).catch(() => null);
  if (response && response.ok) {
    cacheResponse(event, CACHE_NAME, key, response);
    return response;
  }
  const cached = await caches.match(key, { cacheName: CACHE_NAME }).catch(() => null);
  return cached || response || Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  if (!req.url.startsWith(APP_SCOPE)) return;
  const url = new URL(req.url);
  const canonicalKey = url.origin + url.pathname;
  const assetPath = canonicalKey.slice(APP_SCOPE.length);

  if (req.mode === 'navigate') {
    if (canonicalKey === APP_SCOPE || canonicalKey === INDEX_URL) {
      event.respondWith(fetchWithFallback(event, INDEX_URL));
    }
  } else if (assetPath.startsWith('assets/sprites/') || assetPath.startsWith('assets/icons/')) {
    event.respondWith((async () => {
      const cached = await caches.match(canonicalKey, { cacheName: SPRITE_CACHE_NAME }).catch(() => null)
        || await caches.match(canonicalKey, { cacheName: CACHE_NAME }).catch(() => null);
      if (cached) return cached;
      const response = await fetch(req);
      if (response.ok) cacheResponse(event, SPRITE_CACHE_NAME, canonicalKey, response);
      return response;
    })());
  } else if (CORE_URLS.has(canonicalKey)) {
    // Store one copy per asset, regardless of the version query string.
    event.respondWith(fetchWithFallback(event, canonicalKey));
  }
});
