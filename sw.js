/* Resilient static PWA shell. Only same-origin documents and static assets are cached.
   Supabase API, Auth, Storage and personal responses are not cached by this service worker. */
const CACHE_NAME = "miespacio-static-v3";
const ROOT_URL = new URL("./", self.location.href).href;
const OFFLINE_HTML = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#fbf6f0"><title>MiEspacioParaCelebrar sin conexión</title><body style="margin:0;min-height:100vh;display:grid;place-content:center;padding:24px;background:#fbf6f0;color:#172820;font:16px/1.6 system-ui,sans-serif;text-align:center"><main><h1>MiEspacioParaCelebrar</h1><p>No se ha podido conectar con la web en este momento.</p><p>Vuelve a intentarlo cuando la conexión esté disponible.</p><button onclick="location.reload()" style="border:0;border-radius:999px;padding:12px 20px;background:#172820;color:#fff;font:inherit">Reintentar</button></main></body></html>`;

async function cacheStaticReferences(cache, html) {
  const references = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/gi)].map((match) => match[1]);
  const assets = [...new Set(references.map((reference) => new URL(reference, ROOT_URL))
    .filter((url) => url.origin === self.location.origin && /\.(?:js|css)(?:$|\?)/i.test(url.href))
    .map((url) => url.href))];

  await Promise.all(assets.map(async (assetUrl) => {
    try {
      const response = await fetch(new Request(assetUrl, { cache: "reload" }));
      if (response.ok && response.type === "basic") {
        await cache.put(assetUrl, response.clone());
      }
    } catch {
      // A single optional asset must not block installation.
    }
  }));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(new Request(ROOT_URL, { cache: "reload" }));
      if (response.ok && response.type === "basic") {
        await cache.put(ROOT_URL, response.clone());
        await cacheStaticReferences(cache, await response.clone().text());
      }
    } catch {
      // A temporary origin failure must not prevent service-worker installation.
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith("miespacio-static-") && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isNavigation = request.mode === "navigate";
  const isStaticAsset = ["script", "style", "image", "font"].includes(request.destination);
  if (!isNavigation && !isStaticAsset) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(request, { signal: controller.signal });
      const missingAsset = isStaticAsset && response.status === 404;
      if (response.ok && response.type === "basic") {
        await cache.put(request, response.clone()).catch(() => {});
        if (isNavigation && url.href === ROOT_URL) {
          await cache.put(ROOT_URL, response.clone()).catch(() => {});
        }
        return response;
      }
      if (response.status >= 500 || missingAsset) {
        const cached = await cache.match(request) || (isNavigation && url.href === ROOT_URL ? await cache.match(ROOT_URL) : undefined);
        if (cached) return cached;
        if (isNavigation && response.status >= 500) {
          return new Response(OFFLINE_HTML, {
            status: 503,
            headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
          });
        }
      }
      return response;
    } catch {
      const cached = await cache.match(request) || (isNavigation && url.href === ROOT_URL ? await cache.match(ROOT_URL) : undefined);
      if (cached) return cached;
      if (isNavigation) {
        return new Response(OFFLINE_HTML, {
          status: 503,
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
        });
      }
      throw new Error("Recurso estático temporalmente no disponible");
    } finally {
      clearTimeout(timeout);
    }
  })());
});
