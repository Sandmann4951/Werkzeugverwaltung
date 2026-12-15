// Service Worker: App offline verfügbar machen (Daten liegen ohnehin lokal in IndexedDB).
// Bei jeder Änderung an den Dateien VERSION erhöhen, damit Tablets das Update laden.
const VERSION = 'wzv-v1.0.3';
const FILES = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/store.js', './js/db.js', './js/model.js', './js/ui.js', './js/icons.js', './js/scanner.js',
  './js/views/common.js', './js/views/actions.js', './js/views/dashboard.js', './js/views/items.js',
  './js/views/checks.js', './js/views/labels.js', './js/views/settings.js',
  './vendor/qrcode.js', './vendor/jsQR.js', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Netzwerk zuerst (damit Updates sofort ankommen), offline aus dem Cache
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    // cache: 'no-cache' = immer beim Server nachfragen (sonst hält der Browser-Cache alte Dateien bis zu 10 Min.)
    fetch(e.request, { cache: 'no-cache' }).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))),
  );
});
