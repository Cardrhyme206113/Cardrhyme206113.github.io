// Horizon-only cross-origin isolation. No unrelated pages or requests are changed.
self.addEventListener("install", e => e.waitUntil(self.skipWaiting()));
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url), scope = new URL(self.registration.scope);
  if (e.request.method !== "GET" || u.origin !== scope.origin || u.pathname !== scope.pathname) return;
  e.respondWith((async () => {
    const r = await fetch(e.request);
    if (!r.ok || r.type === "opaque") return r;
    const h = new Headers(r.headers);
    h.set("Cross-Origin-Opener-Policy", "same-origin");
    h.set("Cross-Origin-Embedder-Policy", "require-corp");
    h.set("Cross-Origin-Resource-Policy", "same-origin");
    // Micro embeds binary data in a Windows-1252 HTML document.
    if ((h.get("Content-Type") || "").includes("text/html")) h.set("Content-Type", "text/html; charset=windows-1252");
    return new Response(r.body, {status:r.status,statusText:r.statusText,headers:h});
  })());
});
