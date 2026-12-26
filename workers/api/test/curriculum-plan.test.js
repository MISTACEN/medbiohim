/**
 * CURR-02: каталог по учебному плану — GET /api/v1/curriculum-plan.
 *
 * Поднимается настоящий роутер `src/routes/curriculum-plan.ts` с настоящим
 * `middleware/auth.ts` (requireAuth). Подменён только слой аутентификации
 * и клиент БД (фейковый Supabase), поэтому проверяется поведение:
 *  - пустые позиции (`subject_id = null` и контейнер без контента) возвращаются;
 *  - позиции без слага и на неактивной строке `subjects` не отсеиваются;
 *  - фильтр по курсу (и семестру/специальности/потоку) работает;
 *  - статус наполнения empty/partial/full считается по тестам, материалам и лекциям
 *    (лекции ищутся по слагу и его алиасам: organic_chemistry → chemistry_organic_physical);
 *  - ошибка БД — честный 503, ошибка вспомогательных счётчиков — degraded;
 *  - некорректный фильтр — 422 до запроса в БД.
 *
 * Run: node --test test/curriculum-plan.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";

import { Hono } from "hono";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_CURR_PLAN__;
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

/** Мини-клиент Supabase: select/eq/is/in/order/limit + thenable. */
function makeDb(tables, state) {
  function from(table) {
    const query = { table, filters: [], inFilter: null, orders: [], limit: null };
    const rows = () => tables[table] || [];

    function execute() {
      state.queries.push({
        table,
        eq: query.filters.map(([c, v]) => `${c}=${v}`),
        is: query.filters.filter(([, , op]) => op === "is").map(([c, v]) => `${c} is ${v}`),
        in: query.inFilter ? `${query.inFilter[0]} in (...)` : null,
      });
      if (state.errors?.[table]) return { data: null, error: { message: state.errors[table] } };
      let out = rows().slice();
      for (const [column, value, op] of query.filters) {
        if (op === "is") out = out.filter((row) => (row?.[column] ?? null) === value);
        else out = out.filter((row) => String(row?.[column]) === String(value));
      }
      if (query.inFilter) {
        const [column, values] = query.inFilter;
        const allowed = new Set(values.map(String));
        out = out.filter((row) => allowed.has(String(row?.[column])));
      }
      for (const { column, ascending } of [...query.orders].reverse()) {
        out.sort((a, b) => {
          const left = a?.[column] ?? "";
          const right = b?.[column] ?? "";
          if (left === right) return 0;
          return (left < right ? -1 : 1) * (ascending ? 1 : -1);
        });
      }
      if (typeof query.limit === "number") out = out.slice(0, query.limit);
      return { data: out, error: null };
    }

    const api = {
      select() { return api; },
      eq(column, value) { query.filters.push([column, value, "eq"]); return api; },
      is(column, value) { query.filters.push([column, value, "is"]); return api; },
      in(column, values) { query.inFilter = [column, values]; return api; },
      order(column, options) {
        query.orders.push({ column, ascending: options?.ascending !== false });
        return api;
      },
      limit(value) { query.limit = value; return api; },
      then(resolve, reject) {
        return Promise.resolve(execute()).then(resolve, reject);
      },
    };
    return api;
  }
  return { from };
}

const SUBJ_EMPTY = "b1000000-0000-4000-8000-000000000001"; // без контента, неактивен, slug = null
const SUBJ_FULL = "b1000000-0000-4000-8000-000000000002"; // тесты + материалы + лекции (алиас)
const SUBJ_PARTIAL = "b1000000-0000-4000-8000-000000000003"; // только тесты
const SUBJ_EXAMONLY = "b1000000-0000-4000-8000-000000000004"; // только экзаменационные вопросы

function baseTables() {
  return {
    curriculum_plan: [
      {
        id: "p0000000-0000-4000-8000-000000000001", specialty_slug: "mbh", stream: null,
        course_number: 1, semester: 1, position_key: "c1s1-p001-empty", name: "Пустая позиция без контейнера",
        control_type: "Зачет", lecture_hours: 10, practice_hours: 20, self_study_hours: 30,
        total_hours: 60, credits: "2.0", order_index: 1, is_active: true, subject_id: null,
      },
      {
        id: "p0000000-0000-4000-8000-000000000002", specialty_slug: "mbh", stream: null,
        course_number: 1, semester: 1, position_key: "c1s1-p002-inactive", name: "Неактивная строка без слага",
        control_type: "Зачет", lecture_hours: 10, practice_hours: 20, self_study_hours: 30,
        total_hours: 60, credits: "2.0", order_index: 2, is_active: true, subject_id: SUBJ_EMPTY,
      },
      {
        id: "p0000000-0000-4000-8000-000000000003", specialty_slug: "mbh", stream: null,
        course_number: 1, semester: 2, position_key: "c1s2-p003-full", name: "Полная дисциплина",
        control_type: "Экзамен", lecture_hours: 30, practice_hours: 60, self_study_hours: 54,
        total_hours: 144, credits: "4.0", order_index: 3, is_active: true, subject_id: SUBJ_FULL,
      },
      {
        id: "p0000000-0000-4000-8000-000000000004", specialty_slug: "mbh", stream: null,
        course_number: 2, semester: 3, position_key: "c2s3-p004-partial", name: "Частично наполненная дисциплина",
        control_type: "Зачет", lecture_hours: 12, practice_hours: 36, self_study_hours: 24,
        total_hours: 72, credits: "2.0", order_index: 4, is_active: true, subject_id: SUBJ_PARTIAL,
      },
      {
        id: "p0000000-0000-4000-8000-000000000005", specialty_slug: "mbh", stream: "flow-1",
        course_number: 2, semester: 3, position_key: "c2s3-p005-examonly", name: "Только вопросы к экзамену",
        control_type: "Экзамен", lecture_hours: 0, practice_hours: 0, self_study_hours: 72,
        total_hours: 72, credits: "2.0", order_index: 5, is_active: true, subject_id: SUBJ_EXAMONLY,
      },
      {
        // неактивная позиция плана не попадает в ответ
        id: "p0000000-0000-4000-8000-000000000006", specialty_slug: "mbh", stream: null,
        course_number: 3, semester: 5, position_key: "c3s5-p006-archived", name: "Отключённая позиция",
        control_type: null, lecture_hours: 0, practice_hours: 0, self_study_hours: 0,
        total_hours: 0, credits: "0.0", order_index: 6, is_active: false, subject_id: null,
      },
    ],
    subjects: [
      { id: SUBJ_EMPTY, name: "Неактивная строка без слага", slug: null, is_active: false, color_hex: null },
      { id: SUBJ_FULL, name: "Полная дисциплина", slug: "chemistry_organic_physical", is_active: true, color_hex: "#fff" },
      { id: SUBJ_PARTIAL, name: "Частично наполненная дисциплина", slug: "математический_анализ", is_active: true, color_hex: null },
      { id: SUBJ_EXAMONLY, name: "Только вопросы к экзамену", slug: "history", is_active: true, color_hex: null },
    ],
    tests: [
      { subject_id: SUBJ_FULL, is_published: true, archived_at: null },
      { subject_id: SUBJ_FULL, is_published: false, archived_at: null },
      { subject_id: SUBJ_PARTIAL, is_published: true, archived_at: null },
    ],
    materials: [
      { subject_id: SUBJ_FULL, is_published: true },
      { subject_id: SUBJ_FULL, is_published: true },
    ],
    exam_questions: [
      { subject_id: SUBJ_FULL, is_published: true },
      { subject_id: SUBJ_EXAMONLY, is_published: true },
    ],
    histology_lectures: [
      // слаг лежит алиасом к chemistry_organic_physical
      { subject_slug: "organic_chemistry", is_published: true },
      { subject_slug: "organic_chemistry", is_published: false },
    ],
  };
}

function setup({ tables = baseTables(), errors = null } = {}) {
  const state = { user: USER, tables, errors, queries: [] };
  state.db = makeDb(tables, state);
  globalThis.__MBH_CURR_PLAN__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: curriculumPlan } = await import("../src/routes/curriculum-plan.ts");
    const app = new Hono();
    app.route("/api/v1/curriculum-plan", curriculumPlan);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path) {
  const app = await compose();
  const response = await app.request(path, { method: "GET", headers: {} }, {});
  const text = await response.text();
  let body = null;
  if (text) {
    try { body = JSON.parse(text); } catch { body = text; }
  }
  return { status: response.status, body };
}

test("маршрут требует авторизацию и отдаёт позиции плана", async () => {
  const route = await source("../src/routes/curriculum-plan.ts");
  assert.match(route, /curriculumPlan\.get\("\/", requireAuth/);
  // Не режет позиции без слага и не требует is_active у контейнера.
  assert.doesNotMatch(route, /if \(!slug\) continue/);
  assert.doesNotMatch(route, /eq\("slug"/);
});

test("пустые позиции возвращаются: без контейнера и с пустым неактивным контейнером без слага", async () => {
  setup();
  const res = await request("/api/v1/curriculum-plan");
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  const { items, summary } = res.body.data;
  assert.equal(items.length, 5, "неактивная позиция плана отсеяна, остальные пять на месте");

  const noContainer = items.find((i) => i.position_key === "c1s1-p001-empty");
  assert.ok(noContainer, "позиция без subject_id возвращается");
  assert.equal(noContainer.subject_id, null);
  assert.equal(noContainer.subject, null);
  assert.equal(noContainer.has_content, false);
  assert.equal(noContainer.content_status, "empty");
  assert.equal(noContainer.total_hours, 60);
  assert.equal(noContainer.credits, 2);

  const inactiveNoSlug = items.find((i) => i.position_key === "c1s1-p002-inactive");
  assert.ok(inactiveNoSlug, "позиция на неактивной строке без слага не отсеивается");
  assert.equal(inactiveNoSlug.subject_id, SUBJ_EMPTY);
  assert.equal(inactiveNoSlug.subject.id, SUBJ_EMPTY);
  assert.equal(inactiveNoSlug.subject.slug, null);
  assert.equal(inactiveNoSlug.subject.is_active, false);
  assert.equal(inactiveNoSlug.content_status, "empty");
  assert.equal(inactiveNoSlug.tests_count, 0);

  assert.deepEqual(summary, { total: 5, empty: 2, partial: 2, full: 1 });
});

test("статус наполнения: full = тесты + материалы + лекции (лекции по алиасу слага), partial/empty", async () => {
  setup();
  const res = await request("/api/v1/curriculum-plan");
  const { items } = res.body.data;

  const full = items.find((i) => i.subject_id === SUBJ_FULL);
  assert.equal(full.content_status, "full");
  assert.equal(full.has_content, true);
  // неопубликованный тест и неопубликованная лекция не считаются
  assert.equal(full.tests_count, 1);
  assert.equal(full.materials_count, 2);
  assert.equal(full.lectures_count, 1, "лекция organic_chemistry засчитана предмету chemistry_organic_physical");
  assert.equal(full.exam_questions_count, 1);

  const partial = items.find((i) => i.subject_id === SUBJ_PARTIAL);
  assert.equal(partial.content_status, "partial");
  assert.equal(partial.tests_count, 1);
  assert.equal(partial.materials_count, 0);
  assert.equal(partial.lectures_count, 0);

  const examOnly = items.find((i) => i.subject_id === SUBJ_EXAMONLY);
  assert.equal(examOnly.content_status, "partial");
  assert.equal(examOnly.has_content, true);
  assert.equal(examOnly.exam_questions_count, 1);
  assert.equal(examOnly.tests_count, 0);
});

test("фильтр по курсу: возвращает только позиции курса и передаёт фильтр в БД", async () => {
  const state = setup();
  const res = await request("/api/v1/curriculum-plan?course=2");
  assert.equal(res.status, 200);
  const { items } = res.body.data;
  assert.equal(items.length, 2);
  assert.ok(items.every((i) => i.course_number === 2));
  assert.equal(res.body.data.filters.course, 2);

  const planQuery = state.queries.find((q) => q.table === "curriculum_plan");
  assert.ok(planQuery, "запрос к curriculum_plan был");
  assert.ok(planQuery.eq.includes("course_number=2"));
  assert.ok(planQuery.eq.includes("is_active=true"));

  const course1 = await request("/api/v1/curriculum-plan?course=1&semester=2");
  assert.equal(course1.body.data.items.length, 1);
  assert.equal(course1.body.data.items[0].position_key, "c1s2-p003-full");
});

test("фильтры specialty и stream (общий поток = is stream null)", async () => {
  const state = setup();
  const bySpecialty = await request("/api/v1/curriculum-plan?specialty=mbh");
  assert.equal(bySpecialty.status, 200);
  const q1 = state.queries.filter((q) => q.table === "curriculum_plan").at(-1);
  assert.ok(q1.eq.includes("specialty_slug=mbh"));

  const common = await request("/api/v1/curriculum-plan?stream=common");
  const q2 = state.queries.filter((q) => q.table === "curriculum_plan").at(-1);
  assert.ok(q2.is.includes("stream is null"));
  assert.ok(common.body.data.items.every((i) => i.stream === null));
  assert.equal(common.body.data.items.length, 4);

  const flow = await request("/api/v1/curriculum-plan?stream=flow-1");
  const q3 = state.queries.filter((q) => q.table === "curriculum_plan").at(-1);
  assert.ok(q3.eq.includes("stream=flow-1"));
  assert.equal(flow.body.data.items.length, 1);
  assert.equal(flow.body.data.items[0].position_key, "c2s3-p005-examonly");
});

test("некорректные фильтры: 422 VALIDATION_ERROR до запроса в БД", async () => {
  const state = setup();
  for (const query of ["course=9", "course=abc", "semester=13", "semester=0", "specialty=bad slug!", "stream=!!!"]) {
    const res = await request(`/api/v1/curriculum-plan?${query}`);
    assert.equal(res.status, 422, `ожидался 422 на ${query}`);
    assert.equal(res.body.ok, false);
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
  }
  assert.equal(state.queries.length, 0, "валидация происходит до обращения к БД");
});

test("ошибка БД на curriculum_plan: 503 DB_UNAVAILABLE", async () => {
  setup({ errors: { curriculum_plan: "connection refused" } });
  const res = await request("/api/v1/curriculum-plan");
  assert.equal(res.status, 503);
  assert.equal(res.body.ok, false);
  assert.equal(res.body.error.code, "DB_UNAVAILABLE");
});

test("сбой вспомогательных счётчиков не роняет каталог, но помечается degraded", async () => {
  const tables = baseTables();
  setup({ tables, errors: { materials: "materials unavailable" } });
  const res = await request("/api/v1/curriculum-plan");
  assert.equal(res.status, 200);
  assert.equal(res.body.data.content_counts_degraded, true);
  assert.equal(res.body.data.items.length, 5);
  const empty = res.body.data.items.find((i) => i.position_key === "c1s1-p001-empty");
  assert.equal(empty.has_content, false);
});
