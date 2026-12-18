// Service worker de autodestrucción: limpia cachés viejas y se desregistra.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const claves = await caches.keys();
    await Promise.all(claves.map((k) => caches.delete(k)));
    await self.registration.unregister();
    const clientes = await self.clients.matchAll({ type: 'window' });
    for (const c of clientes) c.navigate(c.url).catch(() => {});
  })());
});
