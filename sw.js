// Kargo Rota v4.5 Service Worker — Çevrimdışı Koruma, Karo Limiti & Anlık Güncelleme
const CACHE_VERSIYON = 'kargo-rota-v4.5';
const HARITA_CACHE = 'kargo-rota-tiles-v2';
const MAX_HARITA_KARO = 450;

const ONBELLEK_DOSYALAR = [
  './',
  './index.html',
  './manifest.json',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/leaflet-rotate@0.2.8/dist/leaflet-rotate-src.js',
  'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/lz-string@1.5.0/libs/lz-string.min.js'
];

async function haritaKaroLimitUygula(cache) {
  try {
    const keys = await cache.keys();
    if (keys.length > MAX_HARITA_KARO) {
      const silinecek = keys.slice(0, keys.length - MAX_HARITA_KARO);
      await Promise.all(silinecek.map((k) => cache.delete(k)));
    }
  } catch (e) {}
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_VERSIYON).then((cache) =>
      Promise.allSettled(ONBELLEK_DOSYALAR.map((url) => cache.add(url)))
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_VERSIYON && k !== HARITA_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  const canliApi =
    url.hostname.includes('nominatim.openstreetmap.org') ||
    url.hostname.includes('photon.komoot.io') ||
    url.hostname.includes('router.project-osrm.org') ||
    url.hostname.includes('api.tomtom.com');
  if (canliApi) return;

  const haritaKaroMu =
    url.hostname.includes('tile.openstreetmap.org') ||
    url.hostname.includes('arcgisonline.com') ||
    url.hostname.includes('basemaps.cartocdn.com');

  if (haritaKaroMu) {
    event.respondWith(
      caches.open(HARITA_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          const agIstegi = fetch(req)
            .then((res) => {
              if (res && res.status === 200) {
                cache.put(req, res.clone()).then(() => haritaKaroLimitUygula(cache));
              }
              return res;
            })
            .catch(() => cached);
          return cached || agIstegi;
        })
      )
    );
    return;
  }

  if (
    req.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('ortak-hafiza.json')
  ) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const kopya = res.clone();
            caches.open(CACHE_VERSIYON).then((c) => c.put(req, kopya));
          }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const kopya = res.clone();
            caches.open(CACHE_VERSIYON).then((c) => c.put(req, kopya));
          }
          return res;
        })
        .catch(() => new Response('', { status: 503 }));
    })
  );
});
