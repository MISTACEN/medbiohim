/**
 * Пак 20, стр. 129: контракт автопоиска неисправных маршрутов.
 *
 * Живой прогон показал ложные срабатывания: у префиксов, где объявлены только
 * подпути (chemistry/resolve, files/upload, practice/grade-open), корень
 * отвечает 501 от намеренного catch-all `v1.all("*")`. Это не дефект маршрута:
 * 62 префикса отвечают 401 (гейт входа), 1 — 200, 20 — 501 на корне.
 * Тест фиксирует правила классификации и разбор index.ts, чтобы скрипт снова
 * не начал красить прод в красный.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { classify, extractRoutePrefixes, isDefectKind } from "../tools/ops/route-smoke.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("classify: 2xx/3xx — ok, 401/403 — гейт входа, а не дефект", () => {
  assert.equal(classify(200), "ok");
  assert.equal(classify(204), "ok");
  assert.equal(classify(302), "ok");
  assert.equal(classify(401), "auth-gate");
  assert.equal(classify(403), "auth-gate");
  assert.equal(isDefectKind(classify(200)), false);
  assert.equal(isDefectKind(classify(401)), false);
  assert.equal(isDefectKind(classify(403)), false);
});

test("classify: 501/405 на корне — «только подпути», не дефект", () => {
  assert.equal(classify(501), "info:subroutes-only");
  assert.equal(classify(405), "info:method-only");
  assert.equal(isDefectKind(classify(501)), false);
  assert.equal(isDefectKind(classify(405)), false);
});

test("classify: 404, 5xx и неожиданные статусы — дефекты", () => {
  assert.equal(classify(404), "defect:not-found");
  assert.equal(classify(500), "defect:server-error");
  assert.equal(classify(502), "defect:server-error");
  assert.equal(classify(503), "defect:server-error");
  assert.equal(classify(418), "defect:unexpected");
  for (const status of [404, 500, 502, 503, 418]) {
    assert.equal(isDefectKind(classify(status)), true, `${status} должен считаться дефектом`);
  }
});

test("extractRoutePrefixes: собирает v1.route и одиночные v1.get/post, схлопывает дубли", () => {
  const source = [
    'v1.route("/auth", auth);',
    'v1.route("/questions", questions);',
    'v1.route("/questions", questionTraps);',
    'v1.get("/plans", (c) => c.json({}));',
    "v1.post(\"/files/upload\", handler);",
    'v1.all("*", (c) => c.json({}, 501));',
  ].join("\n");
  assert.deepEqual(extractRoutePrefixes(source), ["/auth", "/files/upload", "/plans", "/questions"]);
});

test("реальный index.ts: префиксов много, ключевые маршруты на месте", async () => {
  const index = await readFile(path.join(root, "workers", "api", "src", "index.ts"), "utf8");
  const prefixes = extractRoutePrefixes(index);
  assert.ok(prefixes.length >= 60, `ожидались десятки префиксов, получено ${prefixes.length}`);
  for (const expected of ["/auth", "/questions", "/tests", "/subjects", "/chemistry", "/practice"]) {
    assert.ok(prefixes.includes(expected), `в списке нет ${expected}`);
  }
  // Catch-all `v1.all("*")` не должен попасть в список проверяемых маршрутов.
  assert.equal(prefixes.includes("*"), false);
});
