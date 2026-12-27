/* TriLog - service worker : cache pour le mode hors ligne */
const CACHE = 'trilog-v2';
const FICH = [
  './', './index.html', './style.css', './app.js',
  './manifest.webmanifest', './icon.svg', './icon-maskable.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICH)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

/* Réseau d'abord, cache en secours : l'application se met à jour
   quand la connexion est disponible, et reste consultable hors ligne. */
self.addEventListener('fetch', (e) => {
  e.respondWith(
    fetch(e.request).catch(() => caches.match(e.request))
  );
});
