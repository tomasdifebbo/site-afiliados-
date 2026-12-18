// Service Worker leve para habilitar instalação PWA (Android/Chrome/Edge)
// sem fazer cache de APIs, painel admin ou links de afiliado.

const BYPASS_PREFIXES = [
  "/api/",
  "/admin",
  "/go/",
  "/go-cat/",
  "/go-ml/",
  "/_next/webpack-hmr",
];

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (BYPASS_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    return;
  }

  event.respondWith(fetch(request));
});
