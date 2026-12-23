// CourseFlow's offline worker. __VERSION__ and __FILES__ are filled in by the build (scripts/offlinePlugin.ts).
// Only this site's own files are cached. Requests to other services (your account, videos) are never touched.
const PREFIX = 'courseflow-'
const CACHE = PREFIX + '__VERSION__'
const FILES = __FILES__

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))))
})

// A new version takes over only when every tab of the old one is closed, so an open page never loses its files.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || req.headers.has('range')) return
  if (new URL(req.url).origin !== self.location.origin) return

  // The page itself: the newest from the network, the kept copy when there is no connection.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.open(CACHE).then((c) => c.match('./index.html'))))
    return
  }

  // Everything else: the kept copy first (built files never change under the same name).
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const kept = await cache.match(req, { ignoreVary: true })
      if (kept) return kept
      const res = await fetch(req)
      if (res.ok && res.type === 'basic') void cache.put(req, res.clone())
      return res
    }),
  )
})

// Tapping the daily reminder brings CourseFlow forward.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((all) => (all.length ? all[0].focus() : self.clients.openWindow('./'))),
  )
})
