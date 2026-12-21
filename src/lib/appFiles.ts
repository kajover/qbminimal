// Keeps the app's own files in the browser between visits. qBittorrent lets browsers hold on to them
// for 12 hours only; after that every visit loaded them again, which takes a while on a slow
// connection. Their names change with their contents, so a kept file is never out of date. sw.js
// answers with them, which browsers only allow over https (or on this device itself).
const PREFIX = 'qbminimal-files-'
const NAME = PREFIX + __APP_VERSION__
// After the start, when the other pages have been preloaded too.
const WAIT_MS = 8000

export async function storeAppFiles(urls: string[]) {
  const cache = await caches.open(NAME)
  await Promise.all(urls.map(async url => {
    if (await cache.match(url)) return
    // Mostly from the browser's own cache, as the page has just loaded it.
    const response = await fetch(url)
    // A proxy's sign-in page can come in place of a file, and mustn't be kept as one.
    const isPage = (response.headers.get('content-type') ?? '').includes('text/html')
    if (response.ok && !response.redirected && !isPage) await cache.put(url, response)
  }))
  // Other versions' files go once this one's are in.
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== NAME) await caches.delete(name)
}

export function keepAppFiles() {
  if (typeof caches === 'undefined') return
  setTimeout(() => {
    const folder = new URL('assets/', document.baseURI).href
    const urls = performance.getEntriesByType('resource').map(entry => entry.name).filter(url => url.startsWith(folder))
    // Blocked or full storage only costs the next visit its head start.
    storeAppFiles([...new Set(urls)]).catch(() => {})
  }, WAIT_MS)
}
