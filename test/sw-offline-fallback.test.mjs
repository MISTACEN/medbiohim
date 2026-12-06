/**
 * PWA offline-fallback: service worker должен:
 *  1) кэшировать /offline.html при установке;
 *  2) подменять неудачную HTML-навигацию офлайн-страницей;
 *  3) не трогать /api/, /auth/ и логин (данные и сессия — только сеть);
 *  4) не трогать не-GET запросы.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("service worker caches offline.html on install", async () => {
  const source = await readFile(path.join(root, "public", "sw.js"), "utf8");
  assert.match(source, /cache\.add\(\s*["']\/offline\.html["']\s*\)/, "install должен кэшировать /offline.html");
});

test("service worker falls back to offline.html for failed navigations", async () => {
  const source = await readFile(path.join(root, "public", "sw.js"), "utf8");
  assert.match(source, /request\.mode\s*===\s*["']navigate["']/, "навигация должна обрабатываться отдельно");
  assert.match(source, /cache\.match\(\s*["']\/offline\.html["']\s*\)/, "фолбэк должен читаться из кэша");
  // Навигация сначала идёт в сеть — кэшировать HTML-ответы нельзя (чтобы не
  // показывать устаревшие страницы приложений).
  const navigateBlock = source.slice(source.indexOf('request.mode === "navigate"'));
  assert.ok(navigateBlock.indexOf("fetch(request)") < navigateBlock.indexOf("cache.match"), "сначала сеть, потом фолбэк");
});

test("service worker keeps api, auth and login on network only", async () => {
  const source = await readFile(path.join(root, "public", "sw.js"), "utf8");
  assert.match(source, /\/api\//, "исключение /api/ обязательно");
  assert.match(source, /\/auth\//, "исключение /auth/ обязательно");
  assert.match(source, /login/, "исключение login обязательно");
  assert.match(source, /request\.method\s*!==\s*["']GET["']/, "не-GET не перехватывается");
  // Исключения должны стоять до navigate-ветки, иначе навигация на /login попадёт в фолбэк.
  const guard = source.indexOf('url.pathname.startsWith("/api/")');
  const navigate = source.indexOf('request.mode === "navigate"');
  assert.ok(guard > -1 && navigate > -1 && guard < navigate, "исключения до ветки навигации");
});

test("offline page exists, is self-contained and offers retry", async () => {
  const source = await readFile(path.join(root, "public", "offline.html"), "utf8");
  assert.match(source, /<html lang="ru">/);
  assert.match(source, /location\.reload/, "должна быть кнопка повторной попытки");
  // Самодостаточность: страница не тянет ВНЕШНИЙ JS/стили (инлайн-скрипт
  // зеркала верcel↔layero выполняется офлайн и разрешён).
  assert.doesNotMatch(source, /<script[^>]+src=/, "офлайн-страница не тянет внешний JS");
  assert.doesNotMatch(source, /<link[^>]+href="/, "без внешних стилей — только инлайновые");
  // Зеркало: обе площадки и ссылка, сохраняющая путь.
  assert.match(source, /medbiohim\.vercel\.app/);
  assert.match(source, /medbiohim\.layero\.app/);
  assert.match(source, /location\.pathname/);
});

test("код обновляется из сети первым, картинки — из кэша", async () => {
  const source = await readFile(path.join(root, "public", "sw.js"), "utf8");
  // JS/CSS: сеть первая — иначе после релиза студент видит прошлую сборку.
  const codeBlock = source.slice(source.indexOf("CODE_EXTENSIONS.test(url.pathname)"));
  assert.ok(codeBlock.indexOf("await fetch(request)") < codeBlock.indexOf("cache.match(request)"),
    "для js/css сеть должна идти раньше кэша");
  // Картинки/шрифты: кэш первый, обновление в фоне.
  const immutableBlock = source.slice(source.indexOf("Картинки и шрифты: кэш первый"));
  assert.ok(immutableBlock.indexOf("cache.match(request)") < immutableBlock.indexOf("await fetch(request)"),
    "картинки можно отдавать из кэша");
  assert.doesNotMatch(source, /STATIC_EXTENSIONS/, "старый общий список расширений не должен остаться");
});

/**
 * B-184: ключ кэша статики должен зависеть от релиза. Регистрация передаёт
 * отпечаток сборки в адресе воркера (`/sw.js?v=<build>`), воркер строит из
 * него имя кэша; без параметра остаётся прежний `medbiohim-static-v1`.
 */
async function loadWorker(scriptUrl) {
  const source = await readFile(path.join(root, "public", "sw.js"), "utf8");
  const cache = { add: async () => {}, match: async () => undefined, put: async () => {} };
  const self = {
    location: new URL(scriptUrl),
    addEventListener: () => {},
    skipWaiting: () => {},
    clients: { claim: async () => {} },
  };
  const caches = { open: async () => cache, keys: async () => [], delete: async () => true };
  const body = source + "\nreturn CACHE_NAME;";
  return new Function("self", "caches", "fetch", "Response", "URL", body)(
    self, caches, async () => new Response(""), Response, URL,
  );
}

test("B-184: смена версии релиза меняет ключ кэша статики", async () => {
  const first = await loadWorker("https://medbiohim.test/sw.js?v=sha-aaa");
  const second = await loadWorker("https://medbiohim.test/sw.js?v=sha-bbb");
  assert.equal(first, "medbiohim-static-sha-aaa");
  assert.equal(second, "medbiohim-static-sha-bbb");
  assert.notEqual(first, second, "новый релиз обязан открывать новый ключ, иначе студент видит старый кэш");
});

test("B-184: без версии в адресе остаётся прежний ключ v1", async () => {
  assert.equal(await loadWorker("https://medbiohim.test/sw.js"), "medbiohim-static-v1");
  assert.equal(await loadWorker("https://medbiohim.test/sw.js?v=%20%20"), "medbiohim-static-v1");
});

test("B-184: регистрация передаёт отпечаток сборки, next.config его отдаёт", async () => {
  const register = await readFile(path.join(root, "src", "components", "pwa", "PwaRegister.tsx"), "utf8");
  assert.ok(register.includes("/sw.js?v=${encodeURIComponent(BUILD_VERSION)}"), "адрес воркера версионирован");
  assert.ok(register.includes('from "@/lib/build-version"'), "версия из общего отпечатка сборки");
  const config = await readFile(path.join(root, "next.config.ts"), "utf8");
  assert.ok(config.includes("NEXT_PUBLIC_BUILD_ID: BUILD_FINGERPRINT"), "отпечаток сборки проброшен в клиент");
});

test("B-184: activate удаляет прежние версии кэша по общему префиксу", async () => {
  const source = await readFile(path.join(root, "public", "sw.js"), "utf8");
  assert.ok(source.includes("key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME"), "старые ключи убираются");
});

/**
 * B-241: в браузере оставался прежний воркер, а консоль показывала
 * «The FetchEvent … resulted in a network error response: the promise was
 * rejected» и «Failed to convert value to 'Response'». Причины и что держим:
 *  1) провал `cache.add("/offline.html")` больше не отменяет install — иначе
 *     новый воркер не встаёт и старый живёт вечно;
 *  2) любой отказ внутри respondWith превращается в 503-Response, а не в
 *     сетевую ошибку;
 *  3) платформенные пути Cloudflare (`/cdn-cgi/`) и сам `sw.js` не трогаем —
 *     иначе ломается проверка браузера («код 99») и обновление воркера.
 */
async function loadWorkerWithHandlers({ scriptUrl = "https://medbiohim.test/sw.js?v=v1", cachesImpl, fetchImpl } = {}) {
  const source = await readFile(path.join(root, "public", "sw.js"), "utf8");
  const handlers = new Map();
  const self = {
    location: new URL(scriptUrl),
    addEventListener: (type, fn) => handlers.set(type, fn),
    skipWaiting: () => {},
    clients: { claim: async () => {} },
  };
  const caches = cachesImpl || { open: async () => ({ add: async () => {}, match: async () => undefined, put: async () => {} }), keys: async () => [], delete: async () => true };
  const fetchFn = fetchImpl || (async () => new Response(""));
  new Function("self", "caches", "fetch", "Response", "URL", source)(self, caches, fetchFn, Response, URL);
  return { handlers };
}

function fetchEvent(request) {
  const event = { request, waitUntil: () => {}, respondWith: (promise) => { event.response = promise; } };
  return event;
}

test("B-241: провал кэширования offline.html не отменяет установку воркера", async () => {
  const { handlers } = await loadWorkerWithHandlers({
    cachesImpl: {
      open: async () => ({ add: async () => { throw new Error("404"); }, match: async () => undefined, put: async () => {} }),
      keys: async () => [],
      delete: async () => true,
    },
  });
  let waited;
  handlers.get("install")({ waitUntil: (promise) => { waited = promise; } });
  await waited; // не должно отклониться
});

test("B-241: отказ навигации и кэша отдаёт Response, а не rejected promise", async () => {
  const { handlers } = await loadWorkerWithHandlers({
    cachesImpl: {
      open: async () => { throw new Error("storage disabled"); },
      keys: async () => [],
      delete: async () => true,
    },
    fetchImpl: async () => { throw new Error("offline"); },
  });
  const event = fetchEvent({ method: "GET", url: "https://medbiohim.test/subjects", mode: "navigate", cache: "default" });
  handlers.get("fetch")(event);
  const response = await event.response;
  assert.ok(response instanceof Response, "respondWith обязан получить Response");
  assert.equal(response.status, 503);
});

test("B-241: RSC-запрос и проверка браузера Cloudflare не перехватываются", async () => {
  const { handlers } = await loadWorkerWithHandlers();

  const rsc = fetchEvent({ method: "GET", url: "https://medbiohim.test/subjects?_rsc=abc", mode: "cors", cache: "default" });
  handlers.get("fetch")(rsc);
  assert.equal(rsc.response, undefined, "RSC отдаёт сеть, воркер не вмешивается");

  const challenge = fetchEvent({
    method: "GET",
    url: "https://medbiohim.test/cdn-cgi/challenge-platform/scripts/jsd/main.js",
    mode: "no-cors",
    cache: "default",
  });
  handlers.get("fetch")(challenge);
  assert.equal(challenge.response, undefined, "скрипт JS-challenge не кэшируется и не подменяется");

  const worker = fetchEvent({ method: "GET", url: "https://medbiohim.test/sw.js?v=v1", mode: "same-origin", cache: "default" });
  handlers.get("fetch")(worker);
  assert.equal(worker.response, undefined, "сам воркер — только сеть");
});
