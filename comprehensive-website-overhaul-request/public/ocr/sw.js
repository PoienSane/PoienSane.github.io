// Cache only this app's shell and versioned app assets, never user documents or model downloads.
const SHELL = 'omnidoc-shell-v3'
const scopeUrl = new URL(self.registration.scope)
const shellUrl = new URL('./', scopeUrl).href
const assetPrefix = `${scopeUrl.pathname.replace(/\/$/, '')}/assets/`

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
  if (request.method !== 'GET' || url.origin !== scopeUrl.origin) return
  const isNavigation = request.mode === 'navigate' && url.pathname.startsWith(scopeUrl.pathname)
  const isAppAsset = url.pathname.startsWith(assetPrefix) && (
    ['script', 'style', 'worker'].includes(request.destination) || /\.(?:txt|json)$/.test(url.pathname)
  )
  if (!isNavigation && !isAppAsset) return

  if (isNavigation) {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) void caches.open(SHELL).then((cache) => cache.put(shellUrl, response.clone()))
      return response
    }).catch(async () => (await caches.match(shellUrl)) ?? Response.error()))
    return
  }

  event.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((response) => {
    if (response.ok) void caches.open(SHELL).then((cache) => cache.put(request, response.clone()))
    return response
  })))
})
