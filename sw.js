/**
 * Warhammer 40,000 — 11th Edition HD-2D Visual Dice Arena & Battle Forge
 * Offline-First Progressive Web App Service Worker
 * - Core app shell (HTML/CSS/JS/data): Network-First with cache fallback so updates apply immediately when online AND run 100% offline on phones!
 * - HD-2D PNG sprites & icons: Cache-First so 1,162 sprites load instantaneously on mobile after first view.
 */
const CACHE_NAME = 'w40k-arena-hd2d-v51006-meta-202612301626';
const SPRITE_CACHE_NAME = 'w40k-arena-sprites-v350';

const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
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
  './ui/sfx.js',
  './ui/arena.js',
  './ui/army-builder.js',
  './ui/meta-stats.js',
  './ui/tabletop-map.js',
  './ui/fast-roller.js',
  './ui/live-sync.js',
  './ui/scoreboard.js',
  './ui/qr.js',
  './ui/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME && k !== SPRITE_CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Only handle same-origin HTTP(S) requests
  if (url.origin !== self.location.origin) return;

  // Cache-first for sprites & icon images (stored in dedicated persistent SPRITE_CACHE_NAME so 6-hr data syncs never wipe offline tournament packs!)
  if (url.pathname.includes('/assets/sprites/') || url.pathname.includes('/assets/icons/')) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(SPRITE_CACHE_NAME).then((cache) => cache.put(url.origin + url.pathname, copy)).catch(() => {});
          }
          return resp;
        });
      })
    );
    return;
  }

  // Navigation requests (including shared query URLs like ?v=arena&... or ?v=army&...):
  // Network-first (revalidating HTTP cache), falling back to cached ./index.html when offline!
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy)).catch(() => {});
          }
          return resp;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true }).then((r) => r || caches.match('./')))
    );
    return;
  }

  // Background live-update checks (?t=timestamp) bypass Cache Storage writes so repeated phone re-opens never bloat storage!
  if (url.searchParams.has('t') || url.searchParams.has('_cb')) {
    event.respondWith(
      fetch(req, { cache: 'no-store' }).catch(() => caches.match(url.origin + url.pathname))
    );
    return;
  }

  // Core scripts & CSS: Network-first (revalidating HTTP cache) stored under canonical path key (no duplicate ?v= bloat)
  const canonicalKey = url.origin + url.pathname;
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((resp) => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(canonicalKey, copy)).catch(() => {});
        }
        return resp;
      })
      .catch(() => caches.match(canonicalKey).then((r) => r || caches.match(req, { ignoreSearch: true })))
  );
});
