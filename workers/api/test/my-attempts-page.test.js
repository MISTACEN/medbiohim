import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("история попыток: предмет, период и страницы вместо жёсткой сотни (P-88)", async () => {
  const route = await source("../src/routes/my.ts");
  const handler = route.slice(route.indexOf('my.get("/attempts"'));
  assert.ok(handler.length > 0, "маршрут истории попыток должен существовать");
  // Фильтры и пагинация читаются из query.
  assert.match(handler, /c\.req\.query\("subject_id"\)/);
  assert.match(handler, /c\.req\.query\("from"\)/);
  assert.match(handler, /c\.req\.query\("to"\)/);
  assert.match(handler, /Number\(c\.req\.query\("offset"\)\)/);
  assert.match(handler, /range\(offset, offset \+ limit - 1\)/);
  // Total возвращается клиенту, чтобы был «показано N из M».
  assert.match(handler, /count: "exact"/);
  assert.match(handler, /total: count \?\?/);
  // Предмет фильтруется по связанной таблице, а не по несуществующей колонке.
  assert.match(handler, /eq\("tests\.subject_id", subjectId\)/);
  // Некорректный UUID не уходит в PostgREST.
  assert.match(handler, /VALIDATION_ERROR/);
});

test("история попыток: клиент листает страницами", async () => {
  const api = await source("../../../src/lib/api/tests.ts");
  assert.match(api, /export async function listMyAttemptsPage/);
  assert.match(api, /q\.set\("offset", String\(query\.offset\)\)/);

  const hook = await source("../../../src/components/tests-hub/catalog/useTestsCatalog.ts");
  assert.match(hook, /listMyAttemptsPage\(\{ \.\.\.attemptsFilters, limit: ATTEMPTS_PAGE, offset \}\)/);
  assert.match(hook, /loadMoreAttempts: \(\) => loadAttempts\(attempts\.length\)/);
});
