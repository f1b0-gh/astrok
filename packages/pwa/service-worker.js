// The build supplies a digest and aliases for each reviewed public asset.
const prefix = catalog.namespace + ':' + self.registration.scope + ':';
const current = prefix + catalog.version;
const aliases = new Map();
for (const entry of catalog.entries) {
  for (const path of entry.routes) aliases.set(path, entry.routes[0]);
}
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(current);
      try {
        for (const { routes, sha256 } of catalog.entries) {
          const path = routes[0];
          const response = await fetch(path, {
            credentials: 'omit',
            cache: 'no-store',
            redirect: 'error',
          });
          if (!response.ok) throw Error('Missing ' + path);
          const digest = await crypto.subtle.digest(
            'SHA-256',
            await response.clone().arrayBuffer(),
          );
          const hex = Array.from(new Uint8Array(digest), (v) =>
            v.toString(16).padStart(2, '0'),
          ).join('');
          if (hex !== sha256) throw Error('Build changed while saving ' + path);
          await cache.put(path, response);
        }
      } catch (error) {
        await caches.delete(current);
        throw error;
      }
    })(),
  );
});
// Let open tabs finish with their build before retiring it. Never replay requests.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== current) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('authorization')) return;
  const url = new URL(request.url);
  if (
    url.origin !== location.origin ||
    url.search ||
    url.pathname === '/api' ||
    url.pathname.startsWith('/api/')
  )
    return;
  const key = aliases.get(url.pathname);
  if (key) {
    event.respondWith(
      caches.match(key, { cacheName: current }).then((cached) => cached ?? fetch(request)),
    );
  } else if (catalog.offlinePage && request.mode === 'navigate' && url.pathname === catalog.base) {
    event.respondWith(
      fetch(request).catch(async () => {
        const fallback = await caches.match(aliases.get(catalog.offlinePage), {
          cacheName: current,
        });
        return fallback ?? Response.error();
      }),
    );
  }
});
