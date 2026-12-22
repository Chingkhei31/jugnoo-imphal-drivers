/* sw.js: lets staff install this website as an app and makes it open faster.
   It only keeps copies of this website's own files (page, styles, scripts, icons).
   Driver data is never stored here: every record still comes from the private
   Google backend after sign-in. version.json is never cached, so updates still
   arrive as before. */
'use strict';
const CACHE = 'jdms-shell-1';
const SHELL = new URL('./', self.registration.scope).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;          // Google backend, fonts: untouched
  if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('/sw.js')) return;
  if (req.mode === 'navigate') { e.respondWith(page(req)); return; }
  if (url.searchParams.has('v') || url.pathname.includes('/icons/')) e.respondWith(asset(req, url));
});

// The page: always the newest from the internet; the saved copy only when offline.
async function page(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(SHELL, res.clone());
    return res;
  } catch (err) {
    const saved = await cache.match(SHELL);
    if (saved) return saved;
    throw err;
  }
}

// Styles, scripts and icons carry their version in the address (?v=...),
// so a saved copy is exact. Older versions of the same file are dropped.
async function asset(req, url) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(req);
  if (saved) return saved;
  const res = await fetch(req);
  if (res.ok && res.type === 'basic') {
    await cache.put(req, res.clone());
    for (const k of await cache.keys()) {
      const ku = new URL(k.url);
      if (ku.pathname === url.pathname && ku.search !== url.search) cache.delete(k);
    }
  }
  return res;
}
