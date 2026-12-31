// SK-Music-Studio service worker.
// Deliberately minimal and safe: it only cache-first serves the content-hashed
// files under /assets/ (their names change whenever their content changes).
// Everything else — the app shell, the /ext content proxy, API calls — always
// goes to the network untouched, so the studio can never be stuck on a stale
// build because of this worker.
const CACHE = "sk-studio-assets-v1";

self.addEventListener("install", event => {
    self.skipWaiting();
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", event => {
    const request = event.request;
    if (request.method !== "GET") {return}
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) {return}
    if (!url.pathname.startsWith("/assets/")) {return}
    event.respondWith(
        caches.open(CACHE).then(async cache => {
            const cached = await cache.match(request);
            if (cached) {return cached}
            const response = await fetch(request);
            if (response.ok) {cache.put(request, response.clone())}
            return response;
        })
    );
});
