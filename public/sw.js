const CACHE_NAME = "tastea-pwa-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || !req.url.startsWith(self.location.origin)) {
    return;
  }

  event.respondWith(
    fetch(req).catch(async () => {
      const cached =
        (await caches.match(req)) ||
        (await caches.match(req, { ignoreSearch: true })) ||
        (req.mode === "navigate" ? await caches.match("/index.html") : null);

      return (
        cached ||
        new Response("Offline", {
          status: 503,
          statusText: "Service Unavailable",
        })
      );
    }),
  );
});
