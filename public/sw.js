// Hand-rolled service worker. Deliberately small: the only thing worth caching
// here is the app shell, and Vite already content-hashes every asset, which is
// what makes a cache-first strategy safe for them.
//
// Rules, and why:
//   /assets/*   cache-first      — filenames are content-hashed, so a hit can
//                                  never be stale; a new build = a new URL.
//   /fonts/*    cache-first      — the self-hosted woff2, so the installed app
//                                  keeps its type offline. Names are NOT hashed:
//                                  bump FONTS when a file in public/fonts changes.
//   navigation  network-first    — always prefer a fresh index.html so a deploy
//                                  is picked up immediately; fall back to the
//                                  cached shell only when actually offline.
//   everything else              — straight to the network.
//
// Explicitly NOT cached:
//   * Supabase (auth + user data — must never be served stale, and caching
//     authed responses risks leaking one user's rows to the next).
//   * Wiki cat icons. They're cross-origin and opaque, and browsers pad opaque
//     entries to ~7 MB each for quota accounting — ~900 icons would blow the
//     origin's storage budget. The normal HTTP cache handles them fine.

const VERSION = 'v1'
const SHELL = `shell-${VERSION}`
const ASSETS = `assets-${VERSION}`
const FONTS = 'fonts-v1'
const KEEP = new Set([SHELL, ASSETS, FONTS])

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(['/', '/manifest.webmanifest']))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return // wiki icons, Supabase, etc.

  // App shell: network-first so deploys land straight away.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone()
          caches.open(SHELL).then((c) => c.put('/', copy))
          return res
        })
        .catch(() => caches.match('/', { ignoreSearch: true }).then((r) => r ?? Response.error())),
    )
    return
  }

  // Hashed build output: safe to serve from cache indefinitely.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ??
          fetch(request).then((res) => {
            // Never store the HTML a missing file can be answered with.
            if (res.ok && !/html/.test(res.headers.get('content-type') ?? '')) {
              const copy = res.clone()
              caches.open(ASSETS).then((c) => c.put(request, copy))
            }
            return res
          }),
      ),
    )
    return
  }

  // Fonts: cache-first as well. Only a real font is stored, never the HTML a
  // missing path gets rewritten to (vercel.json sends every path to index.html).
  if (url.pathname.startsWith('/fonts/')) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ??
          fetch(request).then((res) => {
            if (res.ok && /font|woff/.test(res.headers.get('content-type') ?? '')) {
              const copy = res.clone()
              caches.open(FONTS).then((c) => c.put(request, copy))
            }
            return res
          }),
      ),
    )
  }
})
