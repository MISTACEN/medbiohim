import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * B-250: «вылет сессии» после простоя.
 *
 * Тест — не про поведение браузера, а про инварианты, без которых сессию нельзя
 * считать устойчивой:
 *   - service worker не перехватывает /api и /auth (иначе он кеширует или
 *     подменяет ответ refresh и приносит пустые/устаревшие куки);
 *   - единственная точка, которая зовёт /api/auth/refresh, — модуль сессии
 *     (любой второй вызов = вторая ротация refresh-токена);
 *   - кратковременный отказ Supabase (429/403/408) в маршруте refresh не
 *     считается отказом в токене: иначе один сбой навсегда чистит куки.
 */

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFile(path.join(ROOT, rel), "utf8");

test("service worker не перехватывает /api и /auth до respondWith", async () => {
  const sw = await read("public/sw.js");
  const handler = sw.slice(sw.indexOf('self.addEventListener("fetch"'));
  assert.ok(handler.length > 0, "в sw.js нет обработчика fetch");
  const guard = handler.indexOf('url.pathname.startsWith("/api/")');
  assert.ok(guard > 0, "в sw.js нет раннего выхода для /api/");
  // Первый перехват в обработчике — только после проверки префиксов путей.
  const firstIntercept = handler.indexOf("respondGuarded(event");
  assert.ok(firstIntercept > 0, "в обработчике нет respondWith");
  assert.ok(
    guard < firstIntercept,
    "выход для /api/ должен стоять до первого respondWith: иначе SW подменяет ответ API"
  );
  // "/auth/" и страницы входа тоже не кешируются.
  assert.match(sw, /url\.pathname\.startsWith\("\/auth\/"\)/);
  assert.match(sw, /url\.pathname\.includes\("login"\)/);
});

test("service worker для навигации ходит в сеть, а не отдаёт оболочку из кеша", async () => {
  const sw = await read("public/sw.js");
  const navigation = sw.slice(sw.indexOf('request.mode === "navigate"'));
  // Сеть — первая попытка: страницу из кэша воркер отдаёт только в catch.
  // Успешный ответ он дополнительно кладёт в кэш страниц (У-112, вторая часть),
  // но это уже после сети, а не вместо неё.
  assert.match(navigation, /const response = await fetch\(request\)/);
  const catchAt = navigation.indexOf("catch");
  const fetchAt = navigation.indexOf("await fetch(request)");
  assert.ok(fetchAt > 0 && fetchAt < catchAt, "сеть должна быть первой попыткой");
  assert.match(navigation, /pages\.match\(request\)/);
  assert.ok(
    navigation.indexOf("pages.match(request)") > catchAt,
    "кэш страниц — только в офлайн-ветке",
  );
});

test("refresh зовётся только из src/lib/auth/session.ts", async () => {
  const roots = ["src/lib", "src/components", "src/app"];
  const hits = [];
  async function walk(dir) {
    for (const entry of await readdir(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.posix.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (["__tests__", "node_modules"].includes(entry.name)) continue;
        await walk(rel);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(entry.name)) continue;
      const source = await readFile(path.join(ROOT, rel), "utf8");
      if (rel === "src/app/api/auth/refresh/route.ts") continue;
      if (source.includes("/api/auth/refresh") && !rel.endsWith("src/lib/auth/session.ts")) {
        hits.push(rel);
      }
    }
  }
  for (const dir of roots) await walk(dir);
  assert.deepEqual(hits, [], "refresh-эндпоинт дёргают мимо single-flight модуля сессии");
});

test("маршрут refresh считает 429/403/408 временным сбоем, а не отказом в токене", async () => {
  const route = await read("src/app/api/auth/refresh/route.ts");
  assert.match(
    route,
    /TRANSIENT_UPSTREAM_STATUS = new Set\(\[403, 408, 425, 429\]\)/,
    "rate limit / CSRF / таймаут Supabase не должны превращаться в 401 INVALID_REFRESH"
  );
  assert.match(route, /transient: res\.status >= 500 \|\| TRANSIENT_UPSTREAM_STATUS\.has\(res\.status\)/);
  // Куки чистятся только когда refresh-токен действительно отвергнут.
  const handler = route.slice(route.indexOf("const outcome = await refreshWithSingleFlight"));
  const transientAt = handler.indexOf("outcome.transient");
  const clearAt = handler.indexOf("clearAuthCookies(");
  const invalidAt = handler.indexOf("INVALID_REFRESH");
  assert.ok(clearAt > 0 && invalidAt > 0, "маршрут должен чистить куки на отказ токена");
  assert.ok(
    transientAt > 0 && transientAt < clearAt,
    "сначала проверка transient, потом очистка кук"
  );
});
