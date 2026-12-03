/* Yükdeposu-web Service Worker — offline shell + web push + background sync */
/* eslint-disable no-restricted-globals */

const SW_VERSION = 'yukdeposu-web-sw-v1';
const STATIC_CACHE = `${SW_VERSION}-static`;
const RUNTIME_CACHE = `${SW_VERSION}-runtime`;
const OFFLINE_URL = '/offline.html';

const PRECACHE_URLS = [
  '/offline.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
];

// ---- Install: precache offline shell ----
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      await cache.addAll(PRECACHE_URLS);
      await self.skipWaiting();
    })(),
  );
});

// ---- Activate: purge old versions, take control ----
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => (n.startsWith('ulax-sw-') || n.startsWith('yukdeposu-web-sw-')) && !n.startsWith(SW_VERSION))
          .map((n) => caches.delete(n)),
      );
      await self.clients.claim();
    })(),
  );
});

// ---- Fetch: NetworkFirst for navigations, CacheFirst for hashed assets ----
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Skip API/server-fn/mcp/oauth/auth paths (never cache dynamic backend)
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/_serverFn') ||
    url.pathname.startsWith('/.mcp') ||
    url.pathname.startsWith('/.lovable') ||
    url.pathname.startsWith('/.well-known') ||
    url.pathname.startsWith('/auth')
  ) return;

  // HTML navigations: NetworkFirst → cached shell → offline.html
  if (req.mode === 'navigate' || req.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          const cache = await caches.open(RUNTIME_CACHE);
          cache.put(req, fresh.clone()).catch(() => {});
          return fresh;
        } catch {
          const cached = await caches.match(req);
          if (cached) return cached;
          const offline = await caches.match(OFFLINE_URL);
          return offline || Response.error();
        }
      })(),
    );
    return;
  }

  // Hashed build assets & images/fonts: CacheFirst
  const isAsset =
    url.pathname.startsWith('/_build/') ||
    url.pathname.startsWith('/assets/') ||
    /\.(?:js|css|woff2?|ttf|otf|png|jpg|jpeg|svg|webp|avif|ico)$/i.test(url.pathname);

  if (isAsset) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        try {
          const fresh = await fetch(req);
          if (fresh.ok) {
            const cache = await caches.open(RUNTIME_CACHE);
            cache.put(req, fresh.clone()).catch(() => {});
          }
          return fresh;
        } catch {
          return cached || Response.error();
        }
      })(),
    );
  }
});

// ---- Push notifications ----
self.addEventListener('push', (event) => {
  let payload = { title: 'Yükdeposu-web', body: 'Yeni bildirim' };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    if (event.data) payload.body = event.data.text();
  }

  const options = {
    body: payload.body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { link: payload.link || '/panel', type: payload.type || 'generic' },
    vibrate: [80, 40, 80],
    tag: payload.tag || payload.type || 'yukdeposu-web',
    renotify: true,
    requireInteraction: false,
  };

  event.waitUntil(self.registration.showNotification(payload.title || 'Yükdeposu-web', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = event.notification.data?.link || '/panel';
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of all) {
        if ('focus' in client) {
          await client.focus();
          if ('navigate' in client) {
            try { await client.navigate(link); } catch {}
          }
          return;
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(link);
    })(),
  );
});

// ---- Background Sync outbox (queued POSTs) ----
// IndexedDB helper
function openOutbox() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('yukdeposu-web-outbox', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('queue', { keyPath: 'id', autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function drainOutbox() {
  const db = await openOutbox();
  const tx = db.transaction('queue', 'readwrite');
  const store = tx.objectStore('queue');
  const all = await new Promise((r) => { const q = store.getAll(); q.onsuccess = () => r(q.result || []); });
  for (const item of all) {
    try {
      const res = await fetch(item.url, {
        method: item.method || 'POST',
        headers: item.headers || { 'Content-Type': 'application/json' },
        body: item.body,
        credentials: 'include',
      });
      if (res.ok) {
        await new Promise((r) => {
          const del = store.delete(item.id);
          del.onsuccess = r; del.onerror = r;
        });
      }
    } catch {
      // leave in queue for next sync
    }
  }
}
self.addEventListener('sync', (event) => {
  if (event.tag === 'yukdeposu-web-outbox') event.waitUntil(drainOutbox());
});
self.addEventListener('message', (event) => {
  if (event.data?.type === 'DRAIN_OUTBOX') event.waitUntil(drainOutbox());
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
