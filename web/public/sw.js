// Network first, cached copy when offline. API calls are never cached here.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || /^\/(api|docs|openapi)/.test(url.pathname)) return // /docs is html too, but not the app
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        // the app shell is the only html page: never save an icon as the app, nor the app as a missing script
        const html = !!res.headers.get('content-type')?.includes('text/html')
        if (res.ok && (e.request.mode === 'navigate') === html) {
          const copy = res.clone()
          caches.open('pour').then((c) => c.put(e.request.mode === 'navigate' ? '/' : e.request, copy))
        }
        return res
      })
      .catch(() => caches.match(e.request.mode === 'navigate' ? '/' : e.request, { ignoreVary: true })),
  )
})
