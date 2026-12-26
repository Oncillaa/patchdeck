/* Bump the shell version whenever any listed runtime asset changes. */
const base = new URL(self.registration.scope);
const prefix = 'patchdeck-shell:' + base.pathname + ':';
const bucket = prefix + '1.0.0-3-night-lab';
const shellPath = [
  'index.html', 'manifest.webmanifest', 'docs/mark.svg', 'icons/192.png', 'icons/512.png',
  'src/app.js', 'src/core.js', 'src/i18n.js', 'src/session.js', 'src/offline.js', 'src/demo.js', 'src/style.css','assets/rainline-hero.jpg','assets/rainline-loop.webp',
];
const allowed = new Set(shellPath.map(path => new URL(path, base).href));
const entry = new URL('index.html', base);
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(bucket);
    try {
      // Only public application assets. Do not retain query strings, user inputs or uploads.
      await cache.addAll([...allowed].map(url => new Request(url, {
        credentials: 'omit', cache: 'reload', redirect: 'error',
      })));
      await self.skipWaiting();
    } catch (error) {
      await caches.delete(bucket);
      throw error;
    }
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(prefix) && k !== bucket).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== base.origin) return;
  const isEntry = req.mode === 'navigate' && (url.pathname === base.pathname || url.pathname === entry.pathname);
  const knownEntry = isEntry && (!url.search || /^\?lang=(ru|en)$/.test(url.search));
  const key = knownEntry ? entry.href : req.url;
  if (!allowed.has(key) || (url.search && !knownEntry)) return;
  event.respondWith((async () => {
    // matches() does not recreate a removed cache while an old tab is still controlled.
    const cached = await caches.match(key, {cacheName: bucket});
    return cached || fetch(req);
  })());
});
