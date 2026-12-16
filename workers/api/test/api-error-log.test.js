// Мониторинг ошибок API (пак 20, стр. 128): поведение записи без сети и БД —
// подставной клиент, как в account-deletion-job.test.js.
import assert from "node:assert/strict";
import test from "node:test";

import {
  API_ERROR_LOG_TABLE,
  logApiError,
  normalizeErrorMessage,
  normalizeErrorRoute,
  summarizeApiErrors,
} from "../src/lib/api-error-log.ts";

/** Клиент-двойник: фиксирует вставки и отдаёт заданную ошибку. */
function fakeClient(error = null) {
  const inserted = [];
  const client = {
    from: (table) => {
      assert.equal(table, API_ERROR_LOG_TABLE);
      return {
        insert: async (row) => {
          inserted.push(row);
          return { error };
        },
      };
    },
  };
  return { client, inserted };
}

test("успешная запись кладёт нормализованную строку и возвращает true", async () => {
  const { client, inserted } = fakeClient();
  const result = await logApiError(client, {
    route: "/api/v1/questions/9f8c1a2b-3c4d-5e6f-a1b2-c3d4e5f6a7b8?with=query",
    method: "post",
    status: 500.4,
    code: "INTERNAL",
    requestId: "req-1234567890abcdef",
    message: "boom\nwith newlines",
  });
  assert.equal(result, true);
  assert.equal(inserted.length, 1);
  // id-сегмент свернулся в :id, query отрезан, метод в верхнем регистре.
  assert.deepEqual(inserted[0], {
    route: "/api/v1/questions/:id",
    method: "POST",
    status: 500,
    code: "INTERNAL",
    request_id: "req-1234567890abcdef",
    message: "boom with newlines",
  });
});

test("ошибка записи не бросает: предупреждение и false", async () => {
  const { client } = fakeClient({ message: "table missing" });
  const result = await logApiError(client, { route: "/x", method: "GET", status: 503, code: "UPSTREAM" });
  assert.equal(result, false);
});

test("без клиента или без обязательных полей — тихий отказ", async () => {
  assert.equal(await logApiError(null, { route: "/x", method: "GET", status: 500, code: "E" }), false);
  assert.equal(await logApiError(undefined, { route: "/x", method: "GET", status: 500, code: "E" }), false);
  const { client, inserted } = fakeClient();
  assert.equal(await logApiError(client, { route: "", method: "GET", status: 500, code: "E" }), false);
  assert.equal(await logApiError(client, { route: "/x", method: "", status: 500, code: "E" }), false);
  // Не-числовой статус отклонён.
  assert.equal(
    await logApiError(client, { route: "/x", method: "GET", status: Number.NaN, code: "E" }),
    false,
  );
  assert.equal(inserted.length, 0);
});

test("normalizeErrorRoute сворачивает id и ограничивает глубину", () => {
  assert.equal(normalizeErrorRoute("/api/v1/subjects/ab12cd34-5678-90ab-cdef/plan"), "/api/v1/subjects/:id/plan");
  assert.equal(normalizeErrorRoute("/health/"), "/health");
  assert.equal(normalizeErrorRoute("?only=query"), "/");
  assert.equal(normalizeErrorRoute("/a/b/c/d/e/f"), "/a/b/c/d/e/f");
  assert.equal(normalizeErrorRoute("/diagnosticum/attempt/0123456789abcdef0"), "/diagnosticum/attempt/:id");
});

test("normalizeErrorMessage чистит и урезает текст", () => {
  assert.equal(normalizeErrorMessage(null), null);
  assert.equal(normalizeErrorMessage("   "), null);
  assert.equal(normalizeErrorMessage("a\nb\tc"), "a b c");
  assert.equal(normalizeErrorMessage("x".repeat(400)).length, 300);
});

test("summarizeApiErrors агрегирует по маршруту и сортирует по частоте", () => {
  const rows = [
    { route: "/api/v1/tests", method: "GET", status: 500, code: "INTERNAL" },
    { route: "/api/v1/tests", method: "GET", status: 500, code: "INTERNAL" },
    { route: "/api/v1/tests", method: "GET", status: 500, code: "INTERNAL" },
    { route: "/api/v1/questions/123", method: "POST", status: 400, code: "BAD_REQUEST" },
    { route: "/api/v1/tests", method: "POST", status: 500, code: "INTERNAL" },
  ];
  const summary = summarizeApiErrors(rows, 10);
  assert.equal(summary[0].count, 3);
  assert.equal(summary[0].route, "/api/v1/tests");
  assert.equal(summary.length, 3);
  // Лимит работает.
  assert.equal(summarizeApiErrors(rows, 1).length, 1);
  assert.deepEqual(summarizeApiErrors(null), []);
});

test("summarizeApiErrors сворачивает id-сегменты: агрегат не размывается", () => {
  const summary = summarizeApiErrors(
    [
      { route: "/questions/aaaaaaaaaaaaaaaaaaaa", method: "GET", status: 404, code: "NOT_FOUND" },
      { route: "/questions/bbbbbbbbbbbbbbbbbbbb", method: "GET", status: 404, code: "NOT_FOUND" },
    ],
    10,
  );
  assert.equal(summary.length, 1);
  assert.equal(summary[0].count, 2);
  assert.equal(summary[0].route, "/questions/:id");
});
