const cacheName = "pan-shell-v1:" + self.registration.scope;
const shell = [
  "./",
  "./index.html",
  "./logo.svg",
  "./config.js",
  "./ui.woff2",
  "./island.jpg",
  "./manifest.webmanifest",
].map((p) => new URL(p, self.registration.scope).href);
self.addEventListener("install", (e) =>
  e.waitUntil(caches.open(cacheName).then((c) => c.addAll(shell))),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// Only cache the application shell, never authorization calls, signed URLs or user files.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !shell.includes(e.request.url)) return;
  e.respondWith(
    (async () => {
      const c = await caches.open(cacheName);
      try {
        const res = await fetch(e.request);
        if (res.ok) await c.put(e.request, res.clone());
        return res;
      } catch {
        return (await c.match(e.request)) || Response.error();
      }
    })(),
  );
});
