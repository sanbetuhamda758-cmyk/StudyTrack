// ==========================================
// STUDYTRACK SERVICE WORKER
// ==========================================

const CACHE_NAME = "studytrack-v3";

// FILES REQUIRED FOR STUDYTRACK
const FILES_TO_CACHE = [
    "./StudyTrack.html",
    "./style.css",
    "./script.js",
    "./manifest.json",
    "./icons/icon-192.png",
    "./icons/icon-512.png"
];

// ==========================================
// 1. INSTALL SERVICE WORKER
// ==========================================

self.addEventListener("install", (event) => {

    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => {
                return cache.addAll(FILES_TO_CACHE);
            })
            .then(() => self.skipWaiting())
    );

});

// ==========================================
// 2. ACTIVATE SERVICE WORKER
// ==========================================

self.addEventListener("activate", (event) => {

    event.waitUntil(

        caches.keys().then((cacheNames) => {

            return Promise.all(

                cacheNames.map((cacheName) => {

                    if (
                        cacheName.startsWith("studytrack-") &&
                        cacheName !== CACHE_NAME
                    ) {
                        return caches.delete(cacheName);
                    }

                })

            );

        }).then(() => self.clients.claim())

    );

});

// ==========================================
// 3. HANDLE NETWORK REQUESTS
// ==========================================

self.addEventListener("fetch", (event) => {

    if (event.request.method !== "GET") {
        return;
    }

    const requestURL = new URL(event.request.url);

    // Handle only requests from this application
    if (requestURL.origin !== self.location.origin) {
        return;
    }

    event.respondWith(

        fetch(event.request)

            .then((networkResponse) => {

                if (
                    networkResponse &&
                    networkResponse.status === 200
                ) {

                    const responseCopy = networkResponse.clone();

                    caches.open(CACHE_NAME).then((cache) => {
                        cache.put(event.request, responseCopy);
                    });

                }

                return networkResponse;

            })

            .catch(async () => {

                const cachedResponse = await caches.match(event.request);

                if (cachedResponse) {
                    return cachedResponse;
                }

                return new Response(
                    "You are offline. This resource is not available in the cache.",
                    {
                        status: 503,
                        statusText: "Service Unavailable",
                        headers: {
                            "Content-Type": "text/plain"
                        }
                    }
                );

            })

    );

});