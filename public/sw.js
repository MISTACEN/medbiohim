// Префикс кэша статики. Версия добавляется из URL регистрации
// (`/sw.js?v=<отпечаток сборки>`): релиз открывает новый ключ, а прежние
// кэши удаляются в activate. Без версии в URL — прежний ключ v1.
const CACHE_PREFIX = "medbiohim-static-";
function releaseVersion() {
  try {
    const raw = new URL(self.location.href).searchParams.get("v") || "";
    const safe = raw.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 64);
    return safe || "v1";
  } catch {
    return "v1";
  }
}
const CACHE_NAME = CACHE_PREFIX + releaseVersion();
// Картинки и шрифты не меняются по тому же адресу — их можно отдавать из кэша
// и обновлять в фоне.
const IMMUTABLE_EXTENSIONS = /\.(?:woff2?|ttf|otf|svg|png|jpe?g|webp|ico)$/i;
// Код (js/css) меняется при каждом релизе под тем же адресом. Кэш-первый
// отдавал бы прошлую сборку до следующего захода, поэтому для кода — сеть
// первая, кэш только как офлайн-фолбэк.
const CODE_EXTENSIONS = /\.(?:css|js)$/i;

self.addEventListener("install", (event) => {
  // Offline-fallback для HTML-навигации: без сети пользователь видит
  // понятную страницу вместо браузерной ошибки.
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.add("/offline.html")));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/") || url.pathname.includes("login")) return;

  // HTML-навигация: сеть как есть, при сбое — офлайн-страница.
  // API-ответы и auth не кэшируются и не подменяются.
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch {
        const cache = await caches.open(CACHE_NAME);
        const fallback = await cache.match("/offline.html");
        return fallback || new Response("Нет подключения к сети", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/_next/data/")) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);

    if (CODE_EXTENSIONS.test(url.pathname)) {
      try {
        const response = await fetch(request);
        if (response.ok && response.type === "basic") {
          event.waitUntil(cache.put(request, response.clone()));
        }
        return response;
      } catch {
        const cached = await cache.match(request);
        if (cached) return cached;
        throw new Error("Нет сети и нет копии файла");
      }
    }

    if (!IMMUTABLE_EXTENSIONS.test(url.pathname)) return;

    const cached = await cache.match(request);
    if (cached) {
      event.waitUntil(fetch(request).then((response) => {
        if (response.ok && response.type === "basic") return cache.put(request, response.clone());
      }).catch(() => {}));
      return cached;
    }
    const response = await fetch(request);
    if (response.ok && response.type === "basic") event.waitUntil(cache.put(request, response.clone()));
    return response;
  })());
});
