// Network first, cached copy when offline. API calls are never cached here.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone()
          caches.open('pour').then((c) => c.put(e.request.mode === 'navigate' ? '/' : e.request, copy))
        }
        return res
      })
      .catch(() => caches.match(e.request.mode === 'navigate' ? '/' : e.request, { ignoreVary: true })),
  )
})
