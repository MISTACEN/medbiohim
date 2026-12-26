/**
 * OS-WORKFLOW-JOBS (инкремент 1): GET /api/v1/jobs и сборка статуса задач.
 *
 * Проверяем на настоящем коде маршрута и настоящем requireAdmin, подменён
 * только край lib/supabase (пользователь и сервисный клиент — фейковые):
 *  - доступ: гость 401, студент 403, админ 200;
 *  - без service_role все 6 задач честно "skipped", а не «всё ок»;
 *  - с фейковой БД статусы выводятся из реальных следов (due-запросы,
 *    расхождение курса групп, processed_at, пункты на завтра, уведомления);
 *  - отсутствующая таблица — "unknown" (table_missing), исключение — "error",
 *    и сбой одной задачи не обнуляет остальные.
 *
 * Run: node --test test/jobs-status.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const ADMIN_TOKEN = "admin-token";
const STUDENT_TOKEN = "student-token";

const USERS = {
  [ADMIN_TOKEN]: { id: "22222222-2222-4222-8222-222222222222", email: "admin@example.test" },
  [STUDENT_TOKEN]: { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" },
};
const ROLES = {
  [ADMIN_TOKEN]: ["admin"],
  [STUDENT_TOKEN]: ["student"],
};

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_JOBS__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.users[token];
  if (!user) return null;
  return { user, accessToken: token };
}
function rolesDb(roles) {
  return {
    from(table) {
      const api = {
        select() { return api; },
        eq() { return api; },
        limit() { return api; },
        then(onFulfilled, onRejected) {
          const data = table === "user_roles" ? roles.map((code) => ({ roles: { code } })) : [];
          return Promise.resolve({ data, error: null }).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}
export function createUserClient(_env, accessToken) {
  return rolesDb(globalThis.__MBH_JOBS__.roles[accessToken] || []);
}
export function createServiceClient() {
  return globalThis.__MBH_JOBS__.service;
}
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() { return null; }
export function isConfigured() { return true; }
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through to the real resolver */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/lib/supabase.ts")) {
      return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

function setState(service = null) {
  const state = { users: USERS, roles: ROLES, service };
  globalThis.__MBH_JOBS__ = state;
  return state;
}

/** Клиент-двойник: запоминает вызовы и отдаёт ответ по таблице. */
function makeService(handlers = {}) {
  const calls = [];
  function from(table) {
    const state = {
      table,
      columns: "",
      head: false,
      filters: [],
      orderBy: null,
      limit: null,
    };
    const query = {
      select(columns, options) {
        state.columns = columns || "";
        state.head = Boolean(options && options.head);
        return query;
      },
      eq(col, value) { state.filters.push(["eq", col, value]); return query; },
      neq(col, value) { state.filters.push(["neq", col, value]); return query; },
      is(col, value) { state.filters.push(["is", col, value]); return query; },
      not(col, op, value) { state.filters.push(["not", col, op, value]); return query; },
      lt(col, value) { state.filters.push(["lt", col, value]); return query; },
      lte(col, value) { state.filters.push(["lte", col, value]); return query; },
      gte(col, value) { state.filters.push(["gte", col, value]); return query; },
      order(col, options) { state.orderBy = [col, options]; return query; },
      limit(n) { state.limit = n; return query; },
      maybeSingle() {
        const result = resolve(state);
        const rows = Array.isArray(result.data) ? result.data : [];
        return Promise.resolve({ data: rows[0] ?? null, error: result.error ?? null });
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve(resolve(state)).then(onFulfilled, onRejected);
      },
    };
    return query;
  }
  function resolve(state) {
    calls.push({
      table: state.table,
      columns: state.columns,
      head: state.head,
      filters: state.filters,
      orderBy: state.orderBy,
      limit: state.limit,
    });
    const handler = handlers[state.table];
    if (handler === undefined) return { data: [], error: null, count: 0 };
    if (typeof handler === "function") return handler(state);
    return handler;
  }
  return { from, calls };
}

const NOW = new Date("2026-12-20T12:00:00.000Z");
const HOUR_AGO = new Date(NOW.getTime() - 3600_000).toISOString();
const TEN_MIN_AGO = new Date(NOW.getTime() - 10 * 60_000).toISOString();

function hasFilter(state, kind, col) {
  return state.filters.some((entry) => entry[0] === kind && entry[1] === col);
}

/** Нормальная база: у каждой задачи есть свой наблюдаемый след. */
function healthyHandlers(overrides = {}) {
  return {
    account_deletion_requests: (state) => {
      if (state.head) {
        return { count: hasFilter(state, "lte", "scheduled_for") ? 0 : 2, data: null, error: null };
      }
      return { data: [{ executed_at: HOUR_AGO }], error: null };
    },
    groups: {
      data: [
        { id: "g1", name: "МБХ 201", admission_year: 2025, course_number: 2, is_active: true },
        { id: "g2", name: "МБХ 301", admission_year: 2024, course_number: 3, is_active: true },
        { id: "g3", name: "Архив", admission_year: 2023, course_number: 1, is_active: false },
      ],
      error: null,
    },
    activity_events: { count: 0, data: null, error: null },
    ai_events: (state) => {
      if (state.head) return { count: 0, data: null, error: null };
      return { data: [{ processed_at: HOUR_AGO }], error: null };
    },
    study_plans: { count: 2, data: null, error: null },
    study_agent_items: (state) => {
      if (state.head) return { count: 4, data: null, error: null };
      return { data: [{ created_at: HOUR_AGO }], error: null };
    },
    notifications: { data: [{ created_at: TEN_MIN_AGO }], error: null },
    homeworks: { count: 1, data: null, error: null },
    ...overrides,
  };
}

let modulesPromise = null;
async function modules() {
  if (!modulesPromise) {
    modulesPromise = Promise.all([
      import("../src/routes/jobs-status.ts"),
      import("../src/routes/admin-ai-events.ts"),
    ]).then(([route, aiEvents]) => ({ route, aiEvents }));
  }
  return modulesPromise;
}

test("реестр: 6 задач, оба cron из wrangler.toml, ручной запуск только у ai-events", async () => {
  const { route } = await modules();
  assert.equal(route.JOBS.length, 6);
  assert.deepEqual(
    route.JOBS.map((job) => job.id),
    ["account-deletion", "course-rollover", "activity-prune", "ai-events", "exam-agent", "homework-reminders"],
  );
  assert.equal(route.CRON_NIGHTLY, "17 3 * * *");
  assert.equal(route.CRON_HOURLY, "17 * * * *");
  for (const job of route.JOBS) {
    assert.ok(job.crons.length > 0, `${job.id}: расписание задано`);
    assert.ok(job.log_prefix.startsWith("["), `${job.id}: префикс лога`);
  }
  const manual = route.JOBS.filter((job) => job.manual_trigger).map((job) => job.id);
  assert.deepEqual(manual, ["ai-events"]);
  // Ручной триггер действительно существует в воркере тем же путём.
  const aiEvents = await modules();
  assert.match(
    JSON.stringify(aiEvents.aiEvents.default.routes.map((r) => `${r.method} ${r.path}`)),
    /POST \/ai-events\/run/,
  );
});

test("без service_role все задачи skipping, а не зелёные", async () => {
  const { route } = await modules();
  const payload = await route.collectJobsStatus({ APP_ENV: "development" }, { service: null, now: NOW });
  assert.equal(payload.service_role, false);
  assert.equal(payload.run_history.available, false);
  assert.equal(payload.jobs.length, 6);
  for (const job of payload.jobs) {
    assert.equal(job.status, "skipped", `${job.id}: пропущена без ключа`);
    assert.equal(job.status_label, "Пропускается");
    assert.equal(job.last_seen_at, null);
  }
});

test("следы в БД дают честные статусы: ok / pending и детали", async () => {
  const { route } = await modules();
  const service = makeService(
    healthyHandlers({
      account_deletion_requests: (state) => {
        if (state.head) {
          return { count: hasFilter(state, "lte", "scheduled_for") ? 1 : 3, data: null, error: null };
        }
        return { data: [{ executed_at: HOUR_AGO }], error: null };
      },
      groups: {
        data: [
          { id: "g1", name: "МБХ 201", admission_year: 2025, course_number: 2, is_active: true },
          { id: "g2", name: "МБХ 301", admission_year: 2024, course_number: 1, is_active: true },
          { id: "g3", name: "Архив", admission_year: 2023, course_number: 1, is_active: false },
        ],
        error: null,
      },
      activity_events: { count: 5, data: null, error: null },
    }),
  );
  const payload = await route.collectJobsStatus({}, { service, now: NOW });
  const byId = Object.fromEntries(payload.jobs.map((job) => [job.id, job]));

  assert.equal(payload.service_role, true);
  assert.equal(byId["account-deletion"].status, "pending");
  assert.equal(byId["account-deletion"].details.due, 1);
  assert.equal(byId["account-deletion"].details.active, 3);
  assert.equal(byId["account-deletion"].last_seen_at, HOUR_AGO);
  assert.match(byId["account-deletion"].evidence, /просрочено запросов на удаление: 1/);

  // 2026-12-20 → учебный год 2026: g2 (2024) должен быть на 3 курсе, а стоит 1.
  assert.equal(byId["course-rollover"].status, "pending");
  assert.equal(byId["course-rollover"].details.checked, 2);
  assert.equal(byId["course-rollover"].details.mismatched, 1);
  assert.equal(byId["course-rollover"].details.academic_year_start, 2026);

  assert.equal(byId["activity-prune"].status, "pending");
  assert.equal(byId["activity-prune"].details.old_rows, 5);

  assert.equal(byId["ai-events"].status, "ok");
  assert.equal(byId["ai-events"].last_seen_at, HOUR_AGO);
  assert.deepEqual(byId["ai-events"].details.pending, 0);
  assert.equal(byId["ai-events"].manual_trigger.path, "/api/v1/admin/ai-events/run");

  assert.equal(byId["exam-agent"].status, "ok");
  assert.equal(byId["exam-agent"].details.day, "2026-12-21");
  assert.equal(byId["exam-agent"].details.active_plans, 2);
  assert.equal(byId["exam-agent"].details.items_for_day, 4);

  assert.equal(byId["homework-reminders"].status, "ok");
  assert.equal(byId["homework-reminders"].last_seen_at, TEN_MIN_AGO);
});

test("здоровая база без работы для cron: account-deletion ok, activity-prune ok, course-rollover ok", async () => {
  const { route } = await modules();
  const payload = await route.collectJobsStatus({}, { service: makeService(healthyHandlers()), now: NOW });
  const byId = Object.fromEntries(payload.jobs.map((job) => [job.id, job]));
  assert.equal(byId["account-deletion"].status, "ok");
  assert.equal(byId["account-deletion"].last_seen_at, HOUR_AGO);
  assert.equal(byId["course-rollover"].status, "ok");
  assert.equal(byId["course-rollover"].details.mismatched, 0);
  assert.equal(byId["activity-prune"].status, "ok");
});

test("старый след — stale, а не ok", async () => {
  const { route } = await modules();
  const old = new Date(NOW.getTime() - 50 * 3600_000).toISOString();
  const payload = await route.collectJobsStatus(
    {},
    {
      service: makeService(
        healthyHandlers({
          account_deletion_requests: (state) => {
            if (state.head) return { count: 0, data: null, error: null };
            return { data: [{ executed_at: old }], error: null };
          },
          ai_events: (state) => {
            if (state.head) return { count: 0, data: null, error: null };
            return { data: [{ processed_at: old }], error: null };
          },
          notifications: { data: [{ created_at: old }], error: null },
        }),
      ),
      now: NOW,
    },
  );
  const byId = Object.fromEntries(payload.jobs.map((job) => [job.id, job]));
  assert.equal(byId["account-deletion"].status, "stale");
  assert.equal(byId["ai-events"].status, "stale");
  assert.equal(byId["homework-reminders"].status, "stale");
});

test("нет таблицы — unknown (table_missing), а не ошибка и не успех", async () => {
  const { route } = await modules();
  const payload = await route.collectJobsStatus(
    {},
    {
      service: makeService(
        healthyHandlers({
          ai_events: { data: null, error: { code: "PGRST205", message: "Could not find the table" } },
          activity_events: { data: null, error: { code: "42P01", message: "relation does not exist" } },
        }),
      ),
      now: NOW,
    },
  );
  const byId = Object.fromEntries(payload.jobs.map((job) => [job.id, job]));
  assert.equal(byId["ai-events"].status, "unknown");
  assert.equal(byId["ai-events"].details.reason, "table_missing");
  assert.match(byId["ai-events"].evidence, /не найдена/);
  assert.equal(byId["activity-prune"].status, "unknown");
  assert.equal(byId["activity-prune"].details.reason, "table_missing");
  // Остальные задачи посчитаны как обычно.
  assert.equal(byId["exam-agent"].status, "ok");
  assert.equal(byId["homework-reminders"].status, "ok");
});

test("исключение в одной задаче — error только у неё, остальные живы", async () => {
  const { route } = await modules();
  const logs = [];
  const payload = await route.collectJobsStatus(
    {},
    {
      service: makeService(
        healthyHandlers({
          groups: () => {
            throw new Error("network down");
          },
        }),
      ),
      now: NOW,
      log: (message, data) => logs.push([message, data]),
    },
  );
  const byId = Object.fromEntries(payload.jobs.map((job) => [job.id, job]));
  assert.equal(byId["course-rollover"].status, "error");
  assert.match(byId["course-rollover"].evidence, /network down/);
  assert.equal(byId["ai-events"].status, "ok");
  assert.equal(byId["homework-reminders"].status, "ok");
  assert.match(JSON.stringify(logs), /course-rollover/);
});

async function request(app, path, { token } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await app.request(path, { method: "GET", headers }, { APP_ENV: "development" });
  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: response.status, body: parsed };
}

test("GET /jobs: гость 401, студент 403, админ 200", async () => {
  const { route } = await modules();
  const app = new Hono();
  app.route("/", route.default);
  setState(null);

  const guest = await request(app, "/jobs");
  assert.equal(guest.status, 401);
  assert.equal(guest.body.error.code, "UNAUTHORIZED");

  const student = await request(app, "/jobs", { token: STUDENT_TOKEN });
  assert.equal(student.status, 403);
  assert.equal(student.body.error.code, "FORBIDDEN");

  const admin = await request(app, "/jobs", { token: ADMIN_TOKEN });
  assert.equal(admin.status, 200);
  assert.equal(admin.body.ok, true);
  assert.equal(admin.body.data.jobs.length, 6);
  assert.equal(admin.body.data.service_role, false);
  for (const job of admin.body.data.jobs) {
    assert.equal(job.status, "skipped");
    assert.ok(!("probe" in job), "функция проверки не утекает в JSON");
  }
});

test("GET /jobs с сервисным клиентом отдаёт статусы из БД", async () => {
  const { route } = await modules();
  const app = new Hono();
  app.route("/", route.default);
  // Маршрут берёт реальное «сейчас», поэтому следы задаём относительно Date.now().
  const fresh = new Date(Date.now() - 10 * 60_000).toISOString();
  setState(
    makeService(
      healthyHandlers({
        account_deletion_requests: (state) => {
          if (state.head) return { count: 0, data: null, error: null };
          return { data: [{ executed_at: fresh }], error: null };
        },
        ai_events: (state) => {
          if (state.head) return { count: 0, data: null, error: null };
          return { data: [{ processed_at: fresh }], error: null };
        },
        study_agent_items: (state) => {
          if (state.head) return { count: 4, data: null, error: null };
          return { data: [{ created_at: fresh }], error: null };
        },
        notifications: { data: [{ created_at: fresh }], error: null },
      }),
    ),
  );

  const response = await app.request(
    "/jobs",
    { method: "GET", headers: { Authorization: `Bearer ${ADMIN_TOKEN}` } },
    { APP_ENV: "development", SUPABASE_SERVICE_ROLE_KEY: "test-key" },
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.data.service_role, true);
  const byId = Object.fromEntries(body.data.jobs.map((job) => [job.id, job]));
  assert.equal(byId["ai-events"].status, "ok");
  assert.equal(byId["exam-agent"].status, "ok");
  assert.equal(byId["homework-reminders"].status, "ok");
  // Секретов и строк подключения в ответе нет.
  const text = JSON.stringify(body);
  assert.doesNotMatch(text, /test-key/);
  assert.doesNotMatch(text, /supabase\.co/);
});
