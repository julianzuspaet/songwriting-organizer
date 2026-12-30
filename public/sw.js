// Service Worker: hält die App-Dateien vor, damit sie auch ohne Netz startet.
// Drive-Anfragen und die Google-Anmeldung laufen immer übers Netz.
const CACHE = 'songwriting-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Seite selbst: erst Netz (neue Version), sonst Kopie
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          const kopie = r.clone();
          caches.open(CACHE).then((c) => c.put(e.request, kopie));
          return r;
        })
        .catch(() => caches.match(e.request).then((r) => r || caches.match('./'))),
    );
    return;
  }
  // Skripte, Styles, Bilder: Kopie, sonst Netz (Dateinamen enthalten einen Hash)
  e.respondWith(
    caches.match(e.request).then(
      (treffer) =>
        treffer ||
        fetch(e.request).then((r) => {
          if (r.ok) {
            const kopie = r.clone();
            caches.open(CACHE).then((c) => c.put(e.request, kopie));
          }
          return r;
        }),
    ),
  );
});
