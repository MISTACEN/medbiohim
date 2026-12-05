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

  const isCode = CODE_EXTENSIONS.test(url.pathname);
  const isImmutable = IMMUTABLE_EXTENSIONS.test(url.pathname);
  // Всё остальное (RSC-запросы `?_rsc=`, манифест, JSON) воркер не трогает:
  // respondWith обязан получить Response, иначе браузер пишет
  // «Failed to convert value to 'Response'» и RSC-переходы падают с ERR_FAILED.
  if (!isCode && !isImmutable) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);

    if (isCode) {
      try {
        const response = await fetch(request);
        if (response.ok && response.type === "basic") {
          // waitUntil внутри respondWith уже недействителен — ждём запись сами.
          await cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      } catch {
        const cached = await cache.match(request);
        if (cached) return cached;
        return new Response("", { status: 504, statusText: "Offline" });
      }
    }

    // Картинки и шрифты: кэш первый, обновление в фоне.
    const cached = await cache.match(request);
    if (cached) {
      fetch(request)
        .then((response) => (response.ok && response.type === "basic" ? cache.put(request, response.clone()) : undefined))
        .catch(() => {});
      return cached;
    }
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch {
      return new Response("", { status: 504, statusText: "Offline" });
    }
  })());
});
