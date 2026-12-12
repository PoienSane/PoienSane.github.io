/* Generated during build. All assets are same-origin and scoped to /chess/. */
const CACHE = __CACHE_NAME__;
const ASSETS = __PRECACHE_URLS__;
let warming = null;
const notify = async (message) => {
  for (const client of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) client.postMessage(message);
};
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
async function warm() {
  if (warming) return warming;
  warming = (async () => {
    const cache = await caches.open(CACHE);
    let done = 0;
    const missing = [];
    for (const url of ASSETS) {
      if (await cache.match(url)) done++; else missing.push(url);
    }
    await notify({ type: 'OFFLINE_PROGRESS', done, total: ASSETS.length });
    let cursor = 0, failed = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (cursor < missing.length) {
        const url = missing[cursor++];
        let ok = false;
        for (let attempt = 0; attempt < 2 && !ok; attempt++) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 30000);
          try {
            const response = await fetch(url, { cache: 'reload', signal: controller.signal });
            const contentType = response.headers.get('content-type') || '';
            if (!response.ok || response.type === 'opaque' || (url !== '/chess/index.html' && /text\/html/i.test(contentType))) throw new Error('download failed');
            await cache.put(url, response);
            done++; ok = true;
          } catch { /* Preserve successful files and retry only missing assets. */ }
          finally { clearTimeout(timer); }
        }
        if (!ok) failed++;
        if (done % 10 === 0 || done + failed === ASSETS.length) await notify({ type: 'OFFLINE_PROGRESS', done, total: ASSETS.length });
      }
    }));
    // Keep previous caches: old tabs may still need their hashed assets.
    await notify({ type: failed ? 'OFFLINE_ERROR' : 'OFFLINE_READY', done, total: ASSETS.length, failed });
  })().finally(() => { warming = null; });
  return warming;
}
self.addEventListener('message', event => {
  if (event.data?.type === 'PREPARE_OFFLINE') event.waitUntil(warm().catch(() => notify({ type: 'OFFLINE_ERROR', done: 0, total: ASSETS.length, failed: 1 })));
  if (event.data?.type === 'CHECK_OFFLINE') event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const checks = await Promise.all(ASSETS.map(url => cache.match(url)));
    const done = checks.filter(Boolean).length;
    event.source?.postMessage({ type: done === ASSETS.length ? 'OFFLINE_READY' : 'OFFLINE_ERROR', done, total: ASSETS.length });
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith('/chess/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try { const response = await fetch(event.request, { signal: controller.signal }); if (response.ok) return response; throw new Error('navigation failed'); }
      catch { return (await (await caches.open(CACHE)).match('/chess/index.html')) || (await caches.match('/chess/index.html')) || Response.error(); }
      finally { clearTimeout(timer); }
    })());
    return;
  }
  event.respondWith((async () => (await caches.match(event.request)) || fetch(event.request))());
});
