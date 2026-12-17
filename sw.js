// ==========================================
// STUDYTRACK SERVICE WORKER
// ==========================================

const CACHE_NAME = "studytrack-v4";

const FILES_TO_CACHE = [
    "./",
    "./index.html",
    "./StudyTrack.html",
    "./login.html",
    "./register.html",
    "./profile.html",
    "./reset-password.html",
    "./style.css",
    "./styleweb.css",
    "./script.js",
    "./webscript.js",
    "./manifest.json",
    "./icon-192.png",
    "./icon-512.png"
];

// INSTALL
self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(FILES_TO_CACHE))
            .then(() => self.skipWaiting())
    );
});

// ACTIVATE
self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then(cacheNames =>
            Promise.all(
                cacheNames.map(cacheName => {
                    if (
                        cacheName.startsWith("studytrack-") &&
                        cacheName !== CACHE_NAME
                    ) {
                        return caches.delete(cacheName);
                    }
                })
            )
        ).then(() => self.clients.claim())
    );
});

// FETCH
self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET") return;

    const requestURL = new URL(event.request.url);

    if (requestURL.origin !== self.location.origin) return;

    event.respondWith(
        fetch(event.request)
            .then(networkResponse => {
                if (networkResponse && networkResponse.status === 200) {
                    const responseCopy = networkResponse.clone();

                    caches.open(CACHE_NAME).then(cache => {
                        cache.put(event.request, responseCopy);
                    });
                }

                return networkResponse;
            })
            .catch(async () => {
                const cachedResponse = await caches.match(event.request);

                return cachedResponse || new Response(
                    "You are offline. This resource is not available in the cache.",
                    {
                        status: 503,
                        headers: {
                            "Content-Type": "text/plain"
                        }
                    }
                );
            })
    );
});
