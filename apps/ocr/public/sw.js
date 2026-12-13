// Cache only the OCR app shell: never mirror arbitrary same-origin documents or model downloads.
const SHELL = 'omnidoc-shell-v2'
const shellUrl = new URL('./', self.registration.scope).href

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL)
    try { await cache.add(new Request(shellUrl, { cache: 'reload' })) } catch { /* first visit may be offline */ }
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.startsWith('omnidoc-shell-') && name !== SHELL).map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || request.mode !== 'navigate' || url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return
  event.respondWith(fetch(request).then((response) => {
    if (response.ok) void caches.open(SHELL).then((cache) => cache.put(shellUrl, response.clone()))
    return response
  }).catch(async () => (await caches.match(shellUrl)) ?? Response.error()))
})
