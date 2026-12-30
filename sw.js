// Construct U Service Worker (v1.36.0) — Offline-First PWA Shell for iOS, iPadOS, Android, Tablets & Desktop
const CACHE_NAME = 'construct-u-shell-v1360';
const SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './favicon.ico',
  './favicon-32.png',
  './favicon-16.png',
  './favicon.svg',
  './construct-u-icon-192.png',
  './construct-u-icon-512.png',
  './model-hub.js',
  './api-highway.js',
  './web-navigator.js',
  './legal-gate.js',
  './media-studio.js',
  './body-organs.js',
  './ide-module.js',
  './tinyasr-client.js',
  './rsi-skill-pack-openfrontier.json',
  './chat-voice.js',
  './chat-module.js',
  './app.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => { })).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Never intercept local FEQ (:8080) or Bridge (:8766) API calls
  if (url.port === '8080' || url.port === '8766' || url.pathname.startsWith('/v1/')) return;
  if (url.origin !== self.location.origin) return;
  // Network-first for HTML/JS/CSS so updates land immediately, falling back to cache offline
  event.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => { });
      }
      return res;
    }).catch(() => caches.match(req))
  );
});
