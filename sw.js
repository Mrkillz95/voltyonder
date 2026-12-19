/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// VoltYonder offline support: keeps the app itself available with no signal.
// Maps, routes, elevation and weather always come fresh from the network.
const CACHE = 'voltyonder-v36';
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'js/vehicles.js',
  'js/model.js',
  'js/app.js',
  'js/plus.js',
  'js/navlang.js',
  'js/nav.js',
  'js/fun.js',
  'js/play.js',
  'js/community.js',
  'js/perks.js',
  'js/wx.js',
  'js/board.js',
  'js/game.js',
  'js/profile.js',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Own files: network first so updates show straight away, cache when offline.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(hit => hit || caches.match('index.html')))
  );
});
