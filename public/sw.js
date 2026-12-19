// MediVault service worker: makes the app installable and lets it open without a network.
// Data still comes live from the cloud database; only the app's own files are cached.
const CACHE = 'medivault-shell-v1'
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png']

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())) })
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return   // cloud API, fonts, AI model: always network
  const save = (res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) } return res }
  if (req.mode === 'navigate') {   // pages: newest version first, cached copy when offline
    e.respondWith(fetch(req).then(save).catch(() => caches.match(req).then((r) => r || caches.match('./index.html'))))
  } else if (url.pathname.includes('/assets/')) {   // hashed build files never change: cache first
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then(save)))
  } else {
    e.respondWith(fetch(req).then(save).catch(() => caches.match(req)))
  }
})
