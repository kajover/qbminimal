// Lets the page show notifications through the service worker, which phones require.
// It also answers with the app's own files that the page has kept (src/lib/appFiles.ts): their names
// change with their contents, so a kept one is never out of date. The page itself and qBittorrent's
// API always come from the server.
self.addEventListener('install', event => {
  self.skipWaiting()
  // Where the browser can, the page and the API pass this script by.
  if (event.addRoutes) {
    event.waitUntil(Promise.all([
      event.addRoutes({ condition: { requestMode: 'navigate' }, source: 'network' }),
      event.addRoutes({ condition: { urlPattern: new URLPattern({ pathname: '*/api/*' }) }, source: 'network' }),
    ]).catch(() => {}))
  }
})
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

const FILES = new URL('assets/', self.registration.scope).href
self.addEventListener('fetch', event => {
  const { method, url } = event.request
  if (method !== 'GET' || !url.startsWith(FILES)) return
  event.respondWith(
    caches.match(url, { ignoreVary: true }).catch(() => undefined).then(kept => kept || fetch(event.request)),
  )
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      // Behind a proxy, another app may share the address with this one.
      const open = list.find(page => page.url.startsWith(self.registration.scope))
      if (open) return open.focus()
      return self.clients.openWindow(self.registration.scope)
    }),
  )
})
