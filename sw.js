/* ==========================================================================
   OFFLINE & CHINA-MAINLAND EDGE SERVICE WORKER (sw.js)
   - Immutable Cache-First for woff2 fonts & vendor SDKs
   - Stale-While-Revalidate for versioned static CSS/JS (?v=...)
   - Network-First (3.5s timeout fallback) for HTML navigations
   - Strictly bypasses dynamic JSON APIs & Realtime proxies
   ========================================================================== */
const SW_VERSION = 'rudy-blog-sw-v20261231-1';
const STATIC_CACHE = `static-${SW_VERSION}`;

const BYPASS_PREFIXES = [
  '/sb/', '/work-notes', '/art-music', '/art-podcast', '/visit-logs', '/site-pulse', '/visit',
  '/site-config', '/mentors', '/gh', '/moment-', '/telegram-message',
  '/private-'
];

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((n) => (n.startsWith('static-rudy-blog-sw-') && n !== STATIC_CACHE) || n.startsWith('cabin-assets-'))
          .map((n) => caches.delete(n))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (_e) { return; }

  const p = url.pathname;
  if (BYPASS_PREFIXES.some((prefix) => p.startsWith(prefix))) return;

  const isSameOrigin = url.origin === self.location.origin;
  const isLocalDev = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
  if (isLocalDev && isSameOrigin) return;

  // 1. Immutable Fonts & Vendor SDKs: Cache-First
  if (isSameOrigin && /\/(fonts\/.*\.(woff2|woff)|js\/vendor\/.*\.js)$/i.test(p)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(req).then((hit) => {
          if (hit) return hit;
          return fetch(req).then((netRes) => {
            if (netRes && netRes.ok && (netRes.type === 'basic' || netRes.type === 'cors')) {
              cache.put(req, netRes.clone()).catch(() => {});
            }
            return netRes;
          });
        })
      )
    );
    return;
  }

  if (!isSameOrigin) return;

  // 2. HTML Pages: Network-First with 3.5s fast fallback to cached copy on shaky mobile networks
  if (req.mode === 'navigate' || p.endsWith('.html') || p === '/') {
    event.respondWith(
      Promise.race([
        fetch(req).then((netRes) => {
          if (netRes && netRes.ok) {
            caches.open(STATIC_CACHE).then((c) => c.put(req, netRes.clone())).catch(() => {});
          }
          return netRes;
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('nav-timeout')), 3500))
      ]).catch(() =>
        caches.open(STATIC_CACHE).then((c) => c.match(req)).then((cached) => cached || fetch(req))
      )
    );
    return;
  }

  // 3. Static JS / CSS / Manifest: Stale-While-Revalidate (instant paint on repeat visits)
  if (/\.(js|css|json)$/i.test(p)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          const reval = fetch(req).then((netRes) => {
            if (netRes && netRes.ok) cache.put(req, netRes.clone()).catch(() => {});
            return netRes;
          }).catch(() => cached);
          return cached || reval;
        })
      )
    );
  }
});
