/**
 * Экономия трафика в service worker (Save-Data / 2G-3G).
 *
 * Сам воркер Network Information API не видит, поэтому клиент после регистрации
 * присылает признак сообщением `medbiohim:save-data` (см. PwaRegister.tsx и
 * connection.ts). Здесь проверяется поведение воркера, а не текст файла:
 * с включённой экономией фоновая перепроверка картинок/шрифтов не должна
 * порождать ни одного сетевого запроса, а без неё — должна (иначе свежесть
 * картинок после релиза теряется).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Загружает настоящий sw.js с подставными self/caches/fetch и отдаёт обработчики. */
async function loadWorker({ cached = true } = {}) {
  const source = await readFile(path.join(root, "public", "sw.js"), "utf8");
  const handlers = new Map();
  const network = [];
  const cachedResponse = cached ? new Response("cached-bytes", { status: 200 }) : undefined;
  const cache = {
    add: async () => {},
    match: async () => cachedResponse,
    put: async () => {},
  };
  const self = {
    location: new URL("https://medbiohim.test/sw.js?v=v1"),
    addEventListener: (type, fn) => handlers.set(type, fn),
    skipWaiting: () => {},
    clients: { claim: async () => {} },
  };
  const caches = { open: async () => cache, keys: async () => [], delete: async () => true };
  const fetchImpl = async (request) => {
    network.push(String(request.url || request));
    return new Response("fresh-bytes", { status: 200, headers: { "Content-Type": "image/png" } });
  };
  new Function("self", "caches", "fetch", "Response", "URL", source)(self, caches, fetchImpl, Response, URL);
  return { handlers, network };
}

function fetchEvent(url) {
  const request = { method: "GET", url, mode: "same-origin", cache: "default", headers: { get: () => null } };
  const event = { request, waitUntil: () => {}, respondWith: (promise) => { event.response = promise; } };
  return event;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test("без экономии трафика картинка из кэша обновляется в фоне (одна сеть)", async () => {
  const { handlers, network } = await loadWorker({ cached: true });
  const event = fetchEvent("https://medbiohim.test/icon-192.png");
  handlers.get("fetch")(event);
  const response = await event.response;
  assert.equal(await response.text(), "cached-bytes", "из кэша отдаётся кэш, а не сеть");
  await flush();
  assert.deepEqual(network, ["https://medbiohim.test/icon-192.png"], "фоновая перепроверка должна случиться");
});

test("с экономией трафика фоновая перепроверка картинок не идёт в сеть", async () => {
  const { handlers, network } = await loadWorker({ cached: true });
  handlers.get("message")({ data: { type: "medbiohim:save-data", value: true } });

  const event = fetchEvent("https://medbiohim.test/hero.webp");
  handlers.get("fetch")(event);
  const response = await event.response;
  assert.equal(await response.text(), "cached-bytes", "картинка всё равно отдаётся из кэша");
  await flush();
  assert.deepEqual(network, [], "при Save-Data воркер не должен ходить в сеть за обновлением");
});

test("с экономией трафика отсутствующая в кэше картинка всё равно грузится", async () => {
  const { handlers, network } = await loadWorker({ cached: false });
  handlers.get("message")({ data: { type: "medbiohim:save-data", value: true } });

  const event = fetchEvent("https://medbiohim.test/figure.png");
  handlers.get("fetch")(event);
  const response = await event.response;
  assert.equal(await response.text(), "fresh-bytes", "экономия не должна ломать первую загрузку");
  assert.equal(network.length, 1, "без кэша картинка берётся из сети один раз");
});

test("чужое сообщение не включает экономию, а снятие флага возвращает перепроверку", async () => {
  const { handlers, network } = await loadWorker({ cached: true });
  const run = async (url) => {
    const event = fetchEvent(url);
    handlers.get("fetch")(event);
    await event.response;
    await flush();
  };

  handlers.get("message")({ data: { type: "medbiohim:other", value: true } });
  await run("https://medbiohim.test/a.png");
  assert.equal(network.length, 1, "неизвестное сообщение не должно выключать перепроверку");

  handlers.get("message")({ data: { type: "medbiohim:save-data", value: true } });
  await run("https://medbiohim.test/b.png");
  assert.equal(network.length, 1, "после включения экономии новых запросов нет");

  handlers.get("message")({ data: { type: "medbiohim:save-data", value: false } });
  await run("https://medbiohim.test/c.png");
  assert.equal(network.length, 2, "снятие экономии возвращает фоновую перепроверку");
});

test("клиент передаёт признак экономии в воркер после регистрации", async () => {
  const register = await readFile(path.join(root, "src", "components", "pwa", "PwaRegister.tsx"), "utf8");
  assert.match(register, /postMessage\(\{\s*type:\s*"medbiohim:save-data"/, "PwaRegister должен слать признак экономии");
  assert.match(register, /navigator\.serviceWorker\.ready/, "сообщение идёт после готовности воркера");
  assert.match(register, /isDataSaver\(readConnection\(\)\)/, "признак вычисляется общим предикатом");
});
