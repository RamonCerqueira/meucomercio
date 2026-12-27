// Nunca interceptar autenticação, API, documentos ou recibos.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    url.origin !== location.origin ||
    event.request.method !== "GET" ||
    !url.pathname.startsWith("/_next/static/")
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open("mc-static-v1");
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const r = await fetch(event.request);
      if (r.ok && !r.redirected) await cache.put(event.request, r.clone());
      return r;
    })(),
  );
});
