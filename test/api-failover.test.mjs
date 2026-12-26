import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const route = await fs.readFile(new URL("../src/app/api/v1/[...path]/route.ts", import.meta.url), "utf8");

test("Vercel production API proxy targets Cloudflare Worker из env (без зашитого хоста автора)", () => {
  // MIGRATE-16: дефолт с хостом автора удалён — форк задаёт CLOUDFLARE_API_ORIGIN сам.
  assert.doesNotMatch(route, /ryazansevegor|workers\.dev/);
  assert.match(route, /process\.env\.CLOUDFLARE_API_ORIGIN/);
  assert.match(route, /x-medbiohim-proxy", "cloudflare-only"/);
  assert.doesNotMatch(route, /SPACEWEB_API_ORIGIN|SAFE_SPACEWEB_ORIGIN|spaceweb-fallback|api-shadow/);
});

test("Cloudflare API proxy returns a clear upstream failure without legacy fallback", () => {
  assert.match(route, /if \(!upstream\)/);
  assert.match(route, /Cloudflare API недоступен/);
  assert.match(route, /source = "cloudflare-unavailable"/);
});

test("REL-001: прокси передаёт единый x-request-id в Worker и в ошибку 502", () => {
  // Входящий id принимается только безопасного вида, иначе генерируется свой.
  assert.match(route, /function proxyRequestId\(req: NextRequest\): string/);
  assert.match(route, /\[A-Za-z0-9\._-\]\{1,64\}/);
  assert.match(route, /crypto\.randomUUID\(\)\.replace\(\/-\/g, ""\)\.slice\(0, 16\)/);
  // Один id уходит в Worker (init.headers) и возвращается в 502 (тело + заголовок).
  assert.match(route, /const rid = proxyRequestId\(req\);/);
  assert.match(route, /\(init\.headers as Headers\)\.set\("x-request-id", rid\)/);
  assert.doesNotMatch(route, /requestId: "proxy"/, "502 больше не отдаёт статичный requestId \"proxy\"");
  assert.match(route, /requestId: rid,/);
  assert.match(route, /headers: \{ "x-request-id": rid \}/);
  // Успешный ответ тоже несёт x-request-id, даже если upstream его не прислал.
  assert.match(route, /out\.headers\.set\("x-request-id", out\.headers\.get\("x-request-id"\) \|\| rid\)/);
});

test("Cloudflare proxy preserves caller request context and uses a bounded timeout", () => {
  // Худший случай воркера — 16 с на внешних провайдеров + 10 + 8 + 6 с на три
  // прохода Workers AI (этапы закреплены в workers/api/test/ai-provider-budget).
  // Зашитые 18 с обрывали ответ до запасного пути.
  const init = route.match(/const init = requestInit\(req, bodyBuffer, (\d+)\)/);
  assert.ok(init, "прокси обязан строить init через requestInit");
  const timeoutMs = Number(init[1]);
  assert.ok(timeoutMs >= 40000, `таймаут прокси ${timeoutMs} мс обрывает запасной путь`);

  const seconds = Number(route.match(/export const maxDuration = (\d+)/)?.[1] ?? 0);
  assert.ok(seconds * 1000 >= timeoutMs, `maxDuration ${seconds} с меньше таймаута прокси ${timeoutMs} мс`);
  assert.ok(seconds <= 60, `maxDuration ${seconds} с выходит за лимит платформы`);

  // Список заголовков прокси зафиксирован: bootstrap-маршрут удалён
  // (test/bootstrap-route-removed.test.mjs) — секретный заголовок больше не
  // должен пробрасываться. `sec-fetch-site` добавлен осознанно: по нему
  // origin-guard в воркере отличает браузерный cross-site запрос от серверного
  // (B-031), сам воркер этот заголовок не подделывает.
  assert.match(route, /\["content-type", "authorization", "accept", "x-request-id", "sec-fetch-site"\]/);
  assert.ok(
    !/\["content-type", "authorization", "accept", "x-request-id", "sec-fetch-site", "x-bootstrap-secret"\]/.test(route),
    "bootstrap-заголовок удалён из allowlist прокси",
  );
});

test("диагностические заголовки каталога пробрасываются через прокси", () => {
  // Белый список ответа — это цикл, читающий `upstream.headers.get(h)` и
  // переносящий значение в `out.headers`; запросный список читает `req.headers`.
  const responseList = route.match(
    /for \(const h of (\[[^\]]+\])\) \{\s*\n\s*const value = upstream\.headers\.get\(h\);/,
  );
  assert.ok(responseList, "не найден цикл белого списка заголовков ответа");
  const responseHeaders = JSON.parse(responseList[1]);
  assert.ok(
    responseHeaders.includes("x-mbh-catalog-ms"),
    "x-mbh-catalog-ms обязан пробрасываться из ответа воркера клиенту",
  );
  assert.ok(
    responseHeaders.includes("x-mbh-catalog-source"),
    "x-mbh-catalog-source обязан пробрасываться из ответа воркера клиенту",
  );
  // Прежние заголовки ответа не потеряны.
  for (const h of ["content-type", "location", "content-disposition", "etag", "last-modified", "x-request-id"]) {
    assert.ok(responseHeaders.includes(h), `заголовок ответа ${h} пропал из белого списка`);
  }

  // Запросный белый список не изменился: диагностические заголовки не уходят вверх.
  const requestList = route.match(
    /for \(const h of (\[[^\]]+\])\) \{\s*\n\s*const v = req\.headers\.get\(h\);/,
  );
  assert.ok(requestList, "не найден цикл белого списка заголовков запроса");
  assert.deepEqual(
    JSON.parse(requestList[1]),
    ["content-type", "authorization", "accept", "x-request-id", "sec-fetch-site"],
    "запросный белый список прокси должен остаться прежним",
  );
});
