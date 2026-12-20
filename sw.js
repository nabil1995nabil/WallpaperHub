"use strict";
// WallpaperHub service worker: static-asset cache + offline fallback.
// API and admin traffic is never cached.
const CACHE_VERSION = "wallpaperhub-v1";
const CORE_ASSETS = [
    "/offline.html",
    "/manifest.webmanifest",
    "/assets/logo/wallpaperhub-w-logo.svg",
    "/assets/logo/icon-192.png",
    "/css/theme.css"
];
const STATIC_EXTENSIONS = /\.(?:css|js|mjs|json|png|jpg|jpeg|webp|gif|svg|ico|avif|woff|woff2|ttf)$/i;

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_VERSION)
            .then((cache) => cache.addAll(CORE_ASSETS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/admin")) return;

    if (request.mode === "navigate") {
        event.respondWith(
            fetch(request).catch(async () => {
                const cache = await caches.open(CACHE_VERSION);
                return (await cache.match(request)) || cache.match("/offline.html");
            })
        );
        return;
    }

    if (!STATIC_EXTENSIONS.test(url.pathname)) return;
    event.respondWith(
        caches.open(CACHE_VERSION).then(async (cache) => {
            const cached = await cache.match(request);
            const network = fetch(request).then((response) => {
                if (response.ok) cache.put(request, response.clone());
                return response;
            }).catch(() => cached);
            return cached || network;
        })
    );
});
