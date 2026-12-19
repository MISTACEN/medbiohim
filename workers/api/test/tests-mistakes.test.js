/**
 * У-752: дневник ошибок — GET /tests/mistakes.
 *
 * Поднимаем настоящий Hono-роутер с фейковым Supabase и подменённым
 * requireAuth: проверяем, что наружу уходят только свои неверные ответы,
 * работают пагинация/фильтры по предмету и датам, а мусорные параметры дают
 * 422. Отдельно — скан исходника: маршрут под requireAuth и только GET
 * (никаких delete/post/patch).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";

import { Hono } from "hono";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const S1 = "e1000000-0000-4000-8000-000000000001";
const S2 = "e1000000-0000-4000-8000-000000000002";
const T1 = "d1000000-0000-4000-8000-000000000001";
const T2 = "d1000000-0000-4000-8000-000000000002";
const A1 = "a1000000-0000-4000-8000-000000000001";
const A2 = "a1000000-0000-4000-8000-000000000002";
const A3 = "a1000000-0000-4000-8000-000000000003";
const Q1 = "b1000000-0000-4000-8000-000000000001";
const Q2 = "b1000000-0000-4000-8000-000000000002";
const Q3 = "b1000000-0000-4000-8000-000000000003";
const Q4 = "b1000000-0000-4000-8000-000000000004";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_MISTAKES__;
  c.set("user", state.user);
  c.set("accessToken", "fake-access-token");
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/middleware/auth.ts")) {
      return { format: "module", source: AUTH_STUB, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const at = (row, path) => path.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), row);

function nestedAttempt(attemptId, { userId = USER, testId = T1, title = "Биохимия: контрольная", subjectId = S1, subjectName = "Биохимия" } = {}) {
  return {
    id: attemptId,
    user_id: userId,
    test_id: testId,
    started_at: "2026-12-01T09:00:00.000Z",
    finished_at: "2026-12-01T09:30:00.000Z",
    tests: {
      id: testId,
      title,
      subject_id: subjectId,
      subjects: { name: subjectName },
    },
  };
}

function answerRow(id, { attemptId, questionId, answerText = "неверный вариант", isCorrect = false, gradedAt = "2026-12-10T10:00:00.000Z", userId = USER, testId = T1, title = "Биохимия: контрольная", subjectId = S1, subjectName = "Биохимия" } = {}) {
  return {
    id,
    attempt_id: attemptId,
    question_id: questionId,
    answer_text: answerText,
    is_correct: isCorrect,
    score: isCorrect ? 1 : 0,
    grading_status: "deterministic",
    graded_at: gradedAt,
    test_attempts: nestedAttempt(attemptId, { userId, testId, title, subjectId, subjectName }),
  };
}

const QUESTIONS = [
  { id: Q1, text: "Какой фермент расщепляет гликоген?", type: "mcq" },
  { id: Q2, text: "Где синтезируется инсулин?", type: "mcq" },
  { id: Q3, text: "Какая ткань выстилает альвеолы?", type: "mcq" },
  { id: Q4, text: "Что такое апоптоз?", type: "open" },
];

const ANSWERS = [
  answerRow("f1000000-0000-4000-8000-000000000001", { attemptId: A1, questionId: Q1, answerText: "амилаза", gradedAt: "2026-12-10T10:00:00.000Z" }),
  answerRow("f1000000-0000-4000-8000-000000000002", { attemptId: A1, questionId: Q2, answerText: "печень", gradedAt: "2026-12-09T10:00:00.000Z" }),
  answerRow("f1000000-0000-4000-8000-000000000003", { attemptId: A1, questionId: Q3, answerText: "верно", isCorrect: true, gradedAt: "2026-12-08T10:00:00.000Z" }),
  answerRow("f1000000-0000-4000-8000-000000000004", { attemptId: A2, questionId: Q3, answerText: "эпителий бронхов", gradedAt: "2026-12-05T10:00:00.000Z", testId: T2, title: "Гистология: зачёт", subjectId: S2, subjectName: "Гистология" }),
  answerRow("f1000000-0000-4000-8000-000000000005", { attemptId: A2, questionId: Q4, answerText: "не знаю", gradedAt: "2026-11-30T10:00:00.000Z", testId: T2, title: "Гистология: зачёт", subjectId: S2, subjectName: "Гистология" }),
  answerRow("f1000000-0000-4000-8000-000000000006", { attemptId: A3, questionId: Q1, answerText: "чужой ответ", gradedAt: "2026-12-11T10:00:00.000Z", userId: OTHER }),
];

function makeDb({ tables = {}, failTable = null } = {}) {
  const calls = [];
  const table = (name) => {
    const equals = {};
    const gtes = {};
    const ltes = {};
    const orders = [];
    let inFilter = null;
    let limit = null;
    let range = null;
    let countMode = false;

    const builder = {
      select(_columns, options = {}) { if (options.count) countMode = true; return builder; },
      eq(column, value) { equals[column] = value; return builder; },
      gte(column, value) { gtes[column] = value; return builder; },
      lte(column, value) { ltes[column] = value; return builder; },
      in(column, values) { inFilter = { column, values }; return builder; },
      order(column, options = {}) { orders.push([column, options]); return builder; },
      limit(value) { limit = value; return builder; },
      range(from, to) { range = [from, to]; return builder; },
      then(resolve, reject) { return execute().then(resolve, reject); },
    };

    function matchingRows() {
      const source = tables[name] || [];
      return source.filter((row) => {
        for (const [column, value] of Object.entries(equals)) {
          const actual = at(row, column);
          if (actual === undefined || String(actual) !== String(value)) return false;
        }
        for (const [column, value] of Object.entries(gtes)) {
          const actual = at(row, column);
          if (actual == null || String(actual) < String(value)) return false;
        }
        for (const [column, value] of Object.entries(ltes)) {
          const actual = at(row, column);
          if (actual == null || String(actual) > String(value)) return false;
        }
        if (inFilter && !inFilter.values.some((value) => String(at(row, inFilter.column)) === String(value))) return false;
        return true;
      });
    }

    async function execute() {
      calls.push({ table: name, equals: { ...equals }, gtes: { ...gtes }, ltes: { ...ltes }, range, limit });
      if (failTable === name) return { data: null, error: { message: "boom" }, count: null };
      let rows = matchingRows();
      const total = rows.length;
      if (orders.length) {
        rows = [...rows].sort((left, right) => {
          for (const [column, options] of orders) {
            const a = at(left, column);
            const b = at(right, column);
            if (a === b) continue;
            if (a == null) return 1;
            if (b == null) return -1;
            const cmp = a > b ? 1 : -1;
            return options.ascending === false ? -cmp : cmp;
          }
          return 0;
        });
      }
      if (limit != null) rows = rows.slice(0, limit);
      if (range) rows = rows.slice(range[0], range[1] + 1);
      return { data: rows, error: null, count: countMode ? total : null };
    }

    return builder;
  };
  return { db: { from: table }, calls };
}

function setup(tables = { test_answers: ANSWERS, questions: QUESTIONS }, options = {}) {
  const fake = makeDb({ tables, ...options });
  globalThis.__MBH_MISTAKES__ = { user: { id: USER, email: "student@example.com" }, db: fake.db, calls: fake.calls };
  return fake;
}

async function call(path, init = {}) {
  const { registerMistakesRoutes } = await import("../src/routes/tests/mistakes.ts");
  const app = new Hono();
  registerMistakesRoutes(app);
  const response = await app.request(`/mistakes${path}`, init, {});
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { response, body };
}

test("дневник: только свои неверные ответы, с текстом вопроса и тестом", async () => {
  setup();
  const { response, body } = await call("?limit=2");
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.ok, true);
  assert.equal(body.data.total, 4);
  assert.equal(body.data.items.length, 2);
  assert.equal(body.data.has_more, true);
  assert.deepEqual(body.data.items.map((item) => item.id), [
    "f1000000-0000-4000-8000-000000000001",
    "f1000000-0000-4000-8000-000000000002",
  ]);
  const first = body.data.items[0];
  assert.equal(first.question_text, "Какой фермент расщепляет гликоген?");
  assert.equal(first.answer_text, "амилаза");
  assert.equal(first.test_id, T1);
  assert.equal(first.test_title, "Биохимия: контрольная");
  assert.equal(first.subject_name, "Биохимия");
  assert.equal(first.is_correct, undefined, "флаг is_correct не нужен: в журнале только ошибки");
  // Правильный ответ и чужая ошибка в выдачу не попали.
  assert.equal(body.data.items.some((item) => item.id === "f1000000-0000-4000-8000-000000000003"), false);
  assert.equal(body.data.items.some((item) => item.id === "f1000000-0000-4000-8000-000000000006"), false);
});

test("дневник: вторая страница отдаёт остаток и закрывает has_more", async () => {
  setup();
  const { response, body } = await call("?limit=2&offset=2");
  assert.equal(response.status, 200);
  assert.equal(body.data.items.length, 2);
  assert.deepEqual(body.data.items.map((item) => item.id), [
    "f1000000-0000-4000-8000-000000000004",
    "f1000000-0000-4000-8000-000000000005",
  ]);
  assert.equal(body.data.has_more, false);
  assert.equal(body.data.total, 4);
});

test("дневник: фильтр по предмету", async () => {
  setup();
  const { response, body } = await call(`?subject_id=${S2}`);
  assert.equal(response.status, 200);
  assert.equal(body.data.total, 2);
  assert.equal(body.data.items.every((item) => item.subject_id === S2), true);
  assert.deepEqual(body.data.subjects, [{ id: S2, name: "Гистология" }]);
});

test("дневник: фильтр по датам (границы включительно)", async () => {
  setup();
  const { response, body } = await call("?from=2026-12-08&to=2026-12-10");
  assert.equal(response.status, 200);
  assert.equal(body.data.total, 2);
  assert.deepEqual(body.data.items.map((item) => item.id), [
    "f1000000-0000-4000-8000-000000000001",
    "f1000000-0000-4000-8000-000000000002",
  ]);
});

test("дневник: offset и limit страницы уходят в запрос, limit ограничен сотней", async () => {
  const fake = setup();
  const { response, body } = await call("?limit=500&offset=1");
  assert.equal(response.status, 200);
  assert.equal(body.data.limit, 100);
  assert.equal(body.data.offset, 1);
  const answerCall = fake.calls.find((entry) => entry.table === "test_answers");
  assert.deepEqual(answerCall.range, [1, 100]);
});

test("дневник: некорректные параметры — 422 VALIDATION", async () => {
  setup();
  for (const query of [
    "?subject_id=not-a-uuid",
    "?from=2026-13-40",
    "?to=10.12.2026",
    "?from=2026-12-10&to=2026-12-01",
    "?limit=0",
    "?offset=-5",
  ]) {
    const { response, body } = await call(query);
    assert.equal(response.status, 422, query);
    assert.equal(body.error?.code, "VALIDATION", query);
  }
});

test("дневник: сбой БД — 503 DB_UNAVAILABLE, а не пустой журнал", async () => {
  setup({ test_answers: ANSWERS, questions: QUESTIONS }, { failTable: "test_answers" });
  const { response, body } = await call("");
  assert.equal(response.status, 503);
  assert.equal(body.error?.code, "DB_UNAVAILABLE");
});

test("дневник: маршрут только GET, DELETE отвечает 404", async () => {
  setup();
  const { response } = await call("", { method: "DELETE" });
  assert.equal(response.status, 404);
});

test("дневник: скан исходника — requireAuth и ни одного delete/post/patch", () => {
  const source = readFileSync(new URL("../src/routes/tests/mistakes.ts", import.meta.url), "utf8");
  assert.match(source, /tests\.get\("\/mistakes",\s*requireAuth/, "маршрут обязан быть под requireAuth");
  assert.equal(/tests\.(delete|post|put|patch)\(/.test(source), false, "дневник ошибок — только чтение");
  assert.match(source, /\.eq\("test_attempts\.user_id",\s*user\.id\)/, "выборка обязана фильтроваться по своему user_id");
});
