// Keeps a full copy of the app on the device, so it opens with no signal.
// Raise VERSION here, and APP in app.js, whenever any file changes. A new copy takes over as soon as it
// is saved, even with another tab open; the page reloads into it once no workout is open.
const VERSION = 'lift-log-18';
const FILES = ['./', 'index.html', 'app.js', 'garmin.js', 'sync.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png',
  ...[400, 500, 600].map(w => `fonts/barlow-latin-${w}-normal.woff2`),
  ...[600, 700].map(w => `fonts/barlow-condensed-latin-${w}-normal.woff2`)];

self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));

// Only this app's own old copies: other sites on the same address keep theirs.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(
  ks.filter(k => k.startsWith('lift-log-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true }))
    .then(r => r || fetch(e.request)));
});
