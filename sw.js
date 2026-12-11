// Service worker: rende l'app utilizzabile offline.
// Incrementa VERSIONE a ogni rilascio per aggiornare la cache.
const VERSIONE = 'nutriapp-v2';

const FILE_APP = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'js/db.js',
  'js/nutrienti.js',
  'js/off.js',
  'js/scanner.js',
  'data/alimenti-base.json',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSIONE).then((c) => c.addAll(FILE_APP)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((chiavi) => Promise.all(chiavi.filter((k) => k !== VERSIONE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// File dell'app: cache prima, poi aggiornamento in background (stale-while-revalidate).
// Richieste ad altri domini (Open Food Facts): sempre dalla rete, mai in cache.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  e.respondWith((async () => {
    const cache = await caches.open(VERSIONE);
    const chiave = req.mode === 'navigate' ? 'index.html' : req;
    const inCache = await cache.match(chiave, { ignoreSearch: req.mode === 'navigate' });
    const rete = fetch(req)
      .then((r) => {
        if (r.ok && r.type === 'basic') cache.put(chiave, r.clone());
        return r;
      })
      .catch(() => null);
    if (inCache) {
      e.waitUntil(rete);
      return inCache;
    }
    return (await rete) || new Response('Offline', { status: 503, statusText: 'Offline' });
  })());
});
