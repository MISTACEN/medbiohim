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
// Страницы, которые студент уже открывал: HTML кладём рядом со статикой, чтобы
// после перезагрузки без сети приложение поднималось, а не показывало заглушку.
const PAGES_CACHE = CACHE_PREFIX + "pages-" + releaseVersion();
const MAX_PAGES = 20;
// Картинки и шрифты не меняются по тому же адресу — их можно отдавать из кэша
// и обновлять в фоне.
const IMMUTABLE_EXTENSIONS = /\.(?:woff2?|ttf|otf|svg|png|jpe?g|webp|ico)$/i;
// Код (js/css) меняется при каждом релизе под тем же адресом. Кэш-первый
// отдавал бы прошлую сборку до следующего захода, поэтому для кода — сеть
// первая, кэш только как офлайн-фолбэк.
const CODE_EXTENSIONS = /\.(?:css|js)$/i;
// Адреса, по которым обновление из сети уже запрашивали в этой сессии воркера:
// повторно не ходим (см. обработку картинок ниже).
const REVALIDATED = new Set();
// Экономия трафика (Save-Data / 2G-3G). Клиент сообщает признак после
// регистрации воркера (`navigator.connection`) — сам воркер Network Information
// API не видит. При включённой экономии фоновое обновление кэша картинок и
// шрифтов выключается целиком: адрес не меняется, а лишний поход в сеть на
// каждой странице — это трафик и батарея студента.
let SAVE_DATA = false;

self.addEventListener("message", (event) => {
  const payload = event.data;
  if (!payload || payload.type !== "medbiohim:save-data") return;
  SAVE_DATA = Boolean(payload.value);
});

// Последний рубеж для respondWith: отказ промиса браузер показывает как
// «network error response: the promise was rejected» и страница не грузится
// вовсе. Лучше честная 503 с текстом, чем пустой экран.
function offlineResponse() {
  return new Response("Нет подключения к сети", {
    status: 503,
    statusText: "Offline",
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

function respondGuarded(event, promise) {
  event.respondWith(Promise.resolve(promise).catch(() => offlineResponse()));
}

/** Держим не больше MAX_PAGES страниц: старые вытесняем по времени ответа. */
async function trimPages(cache) {
  try {
    const keys = await cache.keys();
    if (keys.length <= MAX_PAGES) return;
    const dated = await Promise.all(
      keys.map(async (key) => ({ key, at: (await cache.match(key))?.headers.get("date") || "" })),
    );
    dated.sort((a, b) => a.at.localeCompare(b.at));
    for (const stale of dated.slice(0, keys.length - MAX_PAGES)) await cache.delete(stale.key);
  } catch {}
}

self.addEventListener("install", (event) => {
  // Offline-fallback для HTML-навигации: без сети пользователь видит
  // понятную страницу вместо браузерной ошибки.
  // B-241: сбой кэширования офлайн-страницы (404, офлайн в момент установки,
  // квота) не должен отменять установку. Раньше `cache.add` без catch ронял
  // install, новый воркер отбрасывался — и в браузере навсегда оставался
  // прежний, который ломал RSC и отдавал не-Response.
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.add("/offline.html"))
      .catch(() => {})
  );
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

  // Платформенные пути Cloudflare (JS-challenge, Turnstile, cdn-cgi) воркер не
  // трогает: кэш или подмена скрипта проверки даёт браузеру «Не удалось
  // проверить ваш браузер» с кодом ошибки и режет вход целиком.
  if (url.pathname.startsWith("/cdn-cgi/")) return;
  // Сам воркер — только сеть, иначе обновление может застрять в кэше.
  if (url.pathname === "/sw.js") return;
  // Классическая ловушка Cache API: only-if-cached с чужим mode браузер
  // отвергает уже после respondWith.
  if (request.cache === "only-if-cached" && request.mode !== "same-origin") return;

  // HTML-навигация: сеть как есть, при сбое — офлайн-страница.
  // API-ответы и auth не кэшируются и не подменяются.
  if (request.mode === "navigate") {
    respondGuarded(event, (async () => {
      try {
        const response = await fetch(request);
        // Кладём HTML только успешной навигации: страницу входа и ошибки
        // офлайн не отдаём, иначе после обрыва студент упрётся в форму входа.
        if (response.ok && !url.pathname.includes("login")) {
          const pages = await caches.open(PAGES_CACHE);
          await pages.put(request, response.clone()).catch(() => {});
          await trimPages(pages);
        }
        return response;
      } catch {
        const pages = await caches.open(PAGES_CACHE);
        const cachedPage = await pages.match(request);
        if (cachedPage) return cachedPage;
        const cache = await caches.open(CACHE_NAME);
        const fallback = await cache.match("/offline.html");
        return fallback || offlineResponse();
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

  respondGuarded(event, (async () => {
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
        return offlineResponse();
      }
    }

    // Картинки и шрифты: кэш первый, обновление в фоне.
    const cached = await cache.match(request);
    if (cached) {
      // Обновляем в фоне не более одного раза за сессию воркера: адрес картинки
      // не меняется, а повторный поход в сеть на каждое открытие страницы — это
      // лишние мегабайты и батарея у студента. Новый релиз всё равно открывает
      // новый ключ кэша (CACHE_NAME), поэтому свежесть не теряется.
      // При Save-Data / 2G-3G не обновляем вообще: фоновые походы в сеть
      // заметны по трафику и разряду именно на медленном канале.
      if (!SAVE_DATA && !REVALIDATED.has(request.url)) {
        REVALIDATED.add(request.url);
        fetch(request)
          .then((response) => (response.ok && response.type === "basic" ? cache.put(request, response.clone()) : undefined))
          .catch(() => {});
      }
      return cached;
    }
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch {
      return offlineResponse();
    }
  })());
});
