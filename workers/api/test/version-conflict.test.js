/**
 * OS-STORAGE-SYNC-2 / OS-114: конфликт версий 409 VERSION_CONFLICT.
 *
 * Проверяем контракт хелпера `src/lib/version-conflict.ts`: совпало / не совпало /
 * нет ожидания / пусто / строки / числа, разбор If-Match и полей тела, форму
 * ответа fail("VERSION_CONFLICT", …, 409) и строку-подключение guardVersion.
 *
 * Run: cd workers/api && node --test test/version-conflict.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  VERSION_CONFLICT_CODE,
  VERSION_CONFLICT_MESSAGE,
  detectVersionConflict,
  guardVersion,
  normalizeVersion,
  parseVersionExpectation,
  sameVersion,
  versionConflictResult,
  versionStamp,
} from "../src/lib/version-conflict.ts";

const T1 = "2026-12-21T10:00:00.000Z";
const T2 = "2026-12-21T10:05:00.000Z";

// --- detectVersionConflict: совпало / не совпало ---------------------------------
test("совпало: то же время, то же число, та же строка — конфликта нет", () => {
  assert.equal(detectVersionConflict(T1, T1), null);
  assert.equal(detectVersionConflict(3, 3), null);
  assert.equal(detectVersionConflict("v3", "v3"), null);
  assert.equal(detectVersionConflict(0, 0), null);
});

test("не совпало: 409 VERSION_CONFLICT с текущей версией сервера", () => {
  assert.deepEqual(detectVersionConflict(T1, T2), { status: 409, code: "VERSION_CONFLICT", current: T2 });
  assert.deepEqual(detectVersionConflict(2, 3), { status: 409, code: "VERSION_CONFLICT", current: 3 });
  assert.deepEqual(detectVersionConflict("v2", "v3"), { status: 409, code: "VERSION_CONFLICT", current: "v3" });
  assert.equal(VERSION_CONFLICT_CODE, "VERSION_CONFLICT");
});

test("нет ожидания: пусто, null, undefined, «*» — пишем без проверки", () => {
  for (const expected of [undefined, null, "", "   ", "*", 'W/"*"']) {
    assert.equal(detectVersionConflict(expected, T2), null, `ожидание ${JSON.stringify(expected)}`);
  }
  // Даже если текущей версии нет — проверять нечего.
  assert.equal(detectVersionConflict(undefined, null), null);
});

test("пусто на сервере при ожидании клиента — конфликт, current=null", () => {
  for (const current of [null, undefined, "", "  "]) {
    assert.deepEqual(detectVersionConflict(T1, current), {
      status: 409,
      code: "VERSION_CONFLICT",
      current: null,
    });
  }
});

// --- строки и числа --------------------------------------------------------------
test("строки: кавычки, W/ и пробелы не мешают совпадению", () => {
  assert.equal(sameVersion('W/"v3"', "v3"), true);
  assert.equal(sameVersion('"v3"', "v3"), true);
  assert.equal(sameVersion("  v3  ", "v3"), true);
  assert.equal(detectVersionConflict('W/"v3"', "v3"), null);
  assert.equal(detectVersionConflict("v3", "v4")?.code, "VERSION_CONFLICT");
  // ISO-время — по моменту: с миллисекундами и без — одна версия.
  assert.equal(sameVersion("2026-12-21T10:00:00Z", T1), true);
  assert.equal(sameVersion("2026-12-21 10:00:00Z", T1), true);
  assert.equal(sameVersion("2026-12-21T10:00:00Z", T2), false);
});

test("числа: строка и число равны, 3 и 3.0 равны, 0 — валидное ожидание", () => {
  assert.equal(sameVersion("3", 3), true);
  assert.equal(sameVersion(3, "3"), true);
  assert.equal(sameVersion(3, 3.0), true);
  assert.equal(sameVersion("3", 4), false);
  assert.equal(detectVersionConflict("3", 3), null);
  assert.deepEqual(detectVersionConflict("3", 4), { status: 409, code: "VERSION_CONFLICT", current: 4 });
  // 0 — не «пусто»: ожидание нулевой версии проверяется, а не пропускается.
  assert.deepEqual(detectVersionConflict(0, 1), { status: 409, code: "VERSION_CONFLICT", current: 1 });
  assert.equal(normalizeVersion(0), 0);
});

// --- разбор запроса --------------------------------------------------------------
test("If-Match из заголовка: W/\"…\", \"…\" и число", () => {
  assert.deepEqual(parseVersionExpectation({ headers: { "If-Match": `W/"${T1}"` } }), {
    source: "if-match",
    value: T1,
  });
  assert.deepEqual(parseVersionExpectation({ headers: { "if-match": '"7"' } }), {
    source: "if-match",
    value: 7,
  });
  // Объект Headers (как c.req.raw.headers) читается через get().
  assert.deepEqual(
    parseVersionExpectation({ headers: new Headers({ "If-Match": 'W/"v9"' }) }),
    { source: "if-match", value: "v9" },
  );
});

test("If-Match: * пропускает к телу; тело: expected_version → base_updated_at", () => {
  assert.deepEqual(
    parseVersionExpectation({
      headers: { "If-Match": "*" },
      body: { expected_version: 2, base_updated_at: T1 },
    }),
    { source: "expected_version", value: 2 },
  );
  assert.deepEqual(parseVersionExpectation({ body: { base_updated_at: T1 } }), {
    source: "base_updated_at",
    value: T1,
  });
  assert.deepEqual(
    parseVersionExpectation({ headers: { "if-match": 'W/"v1"' }, body: { expected_version: 2 } }),
    { source: "if-match", value: "v1" },
  );
  // Пустые значения пропускаются.
  assert.deepEqual(
    parseVersionExpectation({ headers: { "if-match": "" }, body: { expected_version: "", base_updated_at: T1 } }),
    { source: "base_updated_at", value: T1 },
  );
  // Ожидания нет вовсе.
  assert.equal(parseVersionExpectation({ headers: {}, body: { title: "x" } }), null);
  assert.equal(parseVersionExpectation({}), null);
  assert.equal(parseVersionExpectation(null), null);
});

// --- ответ 409 -------------------------------------------------------------------
test("versionConflictResult: единый формат fail(VERSION_CONFLICT, …, 409)", () => {
  const stamp = { id: "lec-1", updated_at: T2, version_no: 4 };
  const { body, status } = versionConflictResult(
    detectVersionConflict(T1, T2),
    "rid-1",
  );
  assert.equal(status, 409);
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "VERSION_CONFLICT");
  assert.equal(body.error.message, VERSION_CONFLICT_MESSAGE);
  assert.ok(body.error.message.length > 0 && !/[A-Za-z]{4,}/.test(body.error.message));
  assert.deepEqual(body.error.details, { current: T2 });
  assert.equal(body.requestId, "rid-1");

  const full = versionConflictResult(detectVersionConflict(T1, T2), "rid-2");
  assert.deepEqual(full.body.error.details, { current: T2 });
  assert.equal(typeof full.body.requestId, "string");

  const withStamp = versionConflictResult({ status: 409, code: "VERSION_CONFLICT", current: stamp });
  assert.deepEqual(withStamp.body.error.details, { current: stamp });
});

test("versionStamp: id, updated_at, version_no из строки БД", () => {
  assert.deepEqual(versionStamp({ id: 42, updated_at: T2, version_no: "4" }), {
    id: "42",
    updated_at: T2,
    version_no: 4,
  });
  assert.equal(versionStamp(null), null);
  assert.equal(versionStamp({}), null);
  assert.deepEqual(versionStamp({ id: "x" }), { id: "x", updated_at: null, version_no: null });
});

// --- строка для PATCH-маршрута ---------------------------------------------------
test("guardVersion: совпало — null, не совпало — готовый 409 с details.current", () => {
  const row = { id: "lec-1", updated_at: T2, version_no: 4 };
  assert.equal(guardVersion({ body: { base_updated_at: T2 } }, row, "rid"), null);
  assert.equal(guardVersion({ headers: { "If-Match": `W/"${T2}"` } }, row, "rid"), null);
  assert.equal(guardVersion({ body: { title: "без версии" } }, row, "rid"), null);

  const conflict = guardVersion({ headers: { "If-Match": `W/"${T1}"` } }, row, "rid-9");
  assert.ok(conflict);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.error.code, "VERSION_CONFLICT");
  assert.deepEqual(conflict.body.error.details, {
    current: { id: "lec-1", updated_at: T2, version_no: 4 },
  });
  assert.equal(conflict.body.requestId, "rid-9");

  // Строка с одной только версией: сравнение идёт по version_no.
  assert.equal(guardVersion({ body: { expected_version: 3 } }, { id: "q-1", version_no: 3 }, "r"), null);
  assert.equal(guardVersion({ body: { expected_version: 2 } }, { id: "q-1", version_no: 3 }, "r")?.status, 409);
  // Записи нет — ожидание не совпало, current = null.
  assert.deepEqual(guardVersion({ body: { expected_version: 1 } }, null, "r")?.body.error.details, {
    current: null,
  });
});
