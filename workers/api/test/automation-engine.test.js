/**
 * OS-AUTOMATION-1 — движок автоматизаций на фейковой БД (без сети и прод-БД).
 *
 * Проверяем §4/§6/§7 дизайна: выключатель, отсутствие service-role, тихий
 * выход без таблиц (42P01), срабатывание time.daily_at и
 * event.test_attempt_completed, идемпотентность по dedupe_key, лимит
 * max_runs_per_day, лимит 3 карточек srs.create_card в сутки и адресата
 * scope (только user_id владельца/адресата).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Исходники Worker'а используют относительные импорты без расширений —
// хук только для загрузчика (как в account-deletion-job.test.js).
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
});
test.after(() => hooks.deregister());

const { runAutomationSweep } = await import("../src/jobs/automation-engine.ts");

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const RULE_A = "c1000000-0000-4000-8000-000000000001";
const NOW = "2026-12-22T00:10:00Z"; // 10:10 во Владивостоке, вторник, 2026-12-22
const NOW_ISO = new Date(NOW).toISOString();

const ENV = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "anon" };
const ENABLED = { ...ENV, AUTOMATIONS_ENABLED: "1" };

function makeDb(state) {
  return {
    from(tableName) {
      const ctx = { table: tableName, op: "select", payload: null, filters: [], orders: [], limit: null };
      const rowsOf = () => (state.tables[ctx.table] || (state.tables[ctx.table] = []));
      const matches = (row) =>
        ctx.filters.every(([kind, column, value]) => {
          if (kind === "eq") return String(row[column] ?? "") === String(value ?? "");
          if (kind === "gte") return String(row[column] ?? "") >= String(value ?? "");
          if (kind === "lte") return String(row[column] ?? "") <= String(value ?? "");
          return true;
        });
      const exec = () => {
        if (state.missing.has(tableName)) {
          return { data: null, error: { code: "42P01", message: `relation "public.${tableName}" does not exist` } };
        }
        const rows = rowsOf();
        if (ctx.op === "insert") {
          const items = Array.isArray(ctx.payload) ? ctx.payload : [ctx.payload];
          const created = [];
          for (const item of items) {
            const row = { id: globalThis.crypto.randomUUID(), created_at: NOW_ISO, ...item };
            if (ctx.table === "automation_runs") {
              if (rows.some((r) => r.rule_id === row.rule_id && r.dedupe_key === row.dedupe_key)) {
                return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
              }
            }
            rows.push(row);
            created.push(row);
          }
          return { data: created, error: null };
        }
        if (ctx.op === "update") {
          const hit = rows.filter(matches);
          for (const row of hit) Object.assign(row, ctx.payload);
          return { data: hit, error: null };
        }
        let hit = rows.filter(matches).map((row) => ({ ...row }));
        for (const [column, ascending] of [...ctx.orders].reverse()) {
          hit.sort((a, b) => {
            const av = String(a[column] ?? "");
            const bv = String(b[column] ?? "");
            if (av < bv) return ascending ? -1 : 1;
            if (av > bv) return ascending ? 1 : -1;
            return 0;
          });
        }
        if (ctx.limit != null) hit = hit.slice(0, ctx.limit);
        return { data: hit, error: null };
      };
      const single = (maybe) => {
        const result = exec();
        if (result.error) return Promise.resolve({ data: null, error: result.error });
        const row = (result.data || [])[0] ?? null;
        if (!row && !maybe) return Promise.resolve({ data: null, error: { code: "PGRST116", message: "no rows" } });
        return Promise.resolve({ data: row, error: null });
      };
      const query = {
        select() {
          return query;
        },
        insert(payload) {
          ctx.op = "insert";
          ctx.payload = payload;
          return query;
        },
        update(payload) {
          ctx.op = "update";
          ctx.payload = payload;
          return query;
        },
        eq(column, value) {
          ctx.filters.push(["eq", column, value]);
          return query;
        },
        gte(column, value) {
          ctx.filters.push(["gte", column, value]);
          return query;
        },
        lte(column, value) {
          ctx.filters.push(["lte", column, value]);
          return query;
        },
        order(column, options) {
          ctx.orders.push([column, options?.ascending !== false]);
          return query;
        },
        limit(n) {
          ctx.limit = n;
          return query;
        },
        maybeSingle() {
          return single(true);
        },
        single() {
          return single(false);
        },
        then(resolve, reject) {
          return Promise.resolve(exec()).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

function ruleRow(overrides = {}) {
  return {
    id: RULE_A,
    owner_id: USER,
    title: "Правило",
    trigger: { code: "time.daily_at", params: { at: "09:00", days: [1, 2, 3, 4, 5, 6, 7] } },
    conditions: [],
    actions: [{ type: "notify.inapp", params: { title: "Привет", body: "", href: "/" } }],
    scope: { kind: "self" },
    is_active: true,
    max_runs_per_day: 20,
    version: 1,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
    last_run_at: null,
    ...overrides,
  };
}

function fakeState({ rules = [], runs = [], events = [], missing = [] } = {}) {
  const state = {
    missing: new Set(missing),
    tables: {
      automation_rules: rules.map(ruleRow),
      automation_runs: runs.map((row) => ({ created_at: NOW_ISO, result: [], ...row })),
      activity_events: events,
      notifications: [],
      srs_cards: [],
      group_memberships: [],
    },
  };
  state.db = makeDb(state);
  return state;
}

const run = (state, { env = ENABLED, now = NOW, ...deps } = {}) =>
  runAutomationSweep(env, { createClient: () => state.db, now, log: () => {}, ...deps });

test("1. глобальный выключатель: без AUTOMATIONS_ENABLED=\"1\" движок молчит (fail-closed)", async () => {
  const state = fakeState({ rules: [ruleRow({})] });
  const result = await run(state, { env: ENV });
  assert.equal(result.skipped, true);
  assert.equal(result.reason, "disabled");
  assert.equal(result.rules, 0);
  assert.equal(state.tables.notifications.length, 0);
  assert.equal(state.tables.automation_runs.length, 0);
});

test("2. без service_role → skipped: service_role_missing (честный отказ, не нули)", async () => {
  const result = await runAutomationSweep(ENABLED, { now: NOW, createClient: () => null, log: () => {} });
  assert.equal(result.skipped, true);
  assert.equal(result.reason, "service_role_missing");
});

test("3. таблицы нет (42P01) → тихий skipped: table_missing, cron не падает", async () => {
  const state = fakeState({ missing: ["automation_rules"] });
  const result = await run(state);
  assert.equal(result.skipped, true);
  assert.equal(result.reason, "table_missing");
  assert.equal(result.failed, 0);
});

test("4. time.daily_at: уведомление ровно одно за день, повтор тика → duplicate", async () => {
  const state = fakeState({
    rules: [
      ruleRow({
        trigger: { code: "time.daily_at", params: { at: "09:00", days: [1, 2, 3, 4, 5] } },
        actions: [
          {
            type: "notify.inapp",
            params: { title: "Доброе утро, {date}", body: "День недели: {weekday}", href: "/today" },
          },
        ],
        version: 3,
      }),
    ],
  });

  const first = await run(state);
  assert.equal(first.skipped, false);
  assert.equal(first.rules, 1);
  assert.equal(first.matched, 1);
  assert.equal(first.runs, 1);
  assert.equal(first.notifications, 1);
  assert.equal(state.tables.notifications.length, 1);
  const note = state.tables.notifications[0];
  assert.equal(note.user_id, USER, "уведомление только владельцу правила");
  assert.equal(note.kind, "automation");
  assert.equal(note.title, "Доброе утро, 2026-12-22");
  assert.equal(note.body, "День недели: 2");
  assert.equal(note.href, "/today");
  assert.equal(note.payload.rule_id, RULE_A);
  assert.equal(note.payload.key, `rule ${RULE_A}:time.daily_at:2026-12-22:2026-12-22`);
  assert.ok(note.payload.run_id, "run_id в payload для трассировки");

  assert.equal(state.tables.automation_runs.length, 1);
  const savedRun = state.tables.automation_runs[0];
  assert.equal(savedRun.status, "done");
  assert.equal(savedRun.trigger_code, "time.daily_at");
  assert.equal(savedRun.object_type, "day");
  assert.equal(savedRun.object_id, "2026-12-22");
  assert.equal(savedRun.rule_version, 3);
  assert.equal(savedRun.result[0].type, "notify.inapp");
  assert.equal(savedRun.result[0].ok, true);
  assert.equal(savedRun.result[0].ref, note.id);
  assert.equal(state.tables.automation_rules[0].last_run_at, NOW_ISO);

  const second = await run(state);
  assert.equal(second.runs, 0);
  assert.equal(second.duplicates, 1, "повтор отсечён уникальным (rule_id, dedupe_key)");
  assert.equal(second.notifications, 0);
  assert.equal(state.tables.notifications.length, 1, "вторая строка в notifications не появилась");
  assert.equal(state.tables.automation_runs.length, 1);
});

test("5. выключенное правило не исполняется; несовпавшее условие — тоже", async () => {
  const state = fakeState({
    rules: [
      ruleRow({ id: "c1000000-0000-4000-8000-000000000010", is_active: false }),
      ruleRow({
        id: "c1000000-0000-4000-8000-000000000011",
        trigger: { code: "event.test_attempt_completed", params: {} },
        conditions: [{ field: "percent", op: "lte", value: 60 }],
      }),
    ],
    events: [
      {
        id: "e1",
        user_id: USER,
        kind: "test_finished",
        ref_id: "attempt-1",
        payload: { percent: 80, score: 8, max_score: 10 },
        created_at: NOW_ISO,
      },
    ],
  });
  const result = await run(state);
  assert.equal(result.rules, 1, "выключенное правило не попало в выборку is_active=true");
  assert.equal(result.matched, 0);
  assert.equal(result.runs, 0);
  assert.equal(state.tables.notifications.length, 0);
  assert.equal(state.tables.automation_runs.length, 0);
});

test("6. event.test_attempt_completed: факты из activity_events, шаблон {percent}", async () => {
  const state = fakeState({
    rules: [
      ruleRow({
        trigger: { code: "event.test_attempt_completed", params: {} },
        conditions: [{ field: "percent", op: "lte", value: 60 }],
        actions: [
          {
            type: "notify.inapp",
            params: { title: "Тест: {percent}%", body: "Балл {score} из {max_score}", href: "/tests" },
          },
        ],
      }),
    ],
    events: [
      {
        id: "e1",
        user_id: USER,
        kind: "test_finished",
        ref_id: "attempt-1",
        payload: { percent: 40, score: 4, max_score: 10 },
        created_at: NOW_ISO,
      },
      // Чужое событие не должно попасть в правило владельца.
      {
        id: "e2",
        user_id: OTHER,
        kind: "test_finished",
        ref_id: "attempt-2",
        payload: { percent: 10, score: 1, max_score: 10 },
        created_at: NOW_ISO,
      },
    ],
  });

  const first = await run(state);
  assert.equal(first.runs, 1);
  assert.equal(first.notifications, 1);
  const note = state.tables.notifications[0];
  assert.equal(note.user_id, USER);
  assert.equal(note.title, "Тест: 40%");
  assert.equal(note.body, "Балл 4 из 10");
  assert.equal(note.href, "/tests");
  assert.equal(note.payload.key, `rule ${RULE_A}:event.test_attempt_completed:attempt:attempt-1:2026-12-22`);
  assert.equal(state.tables.automation_runs[0].object_type, "test_attempt");
  assert.equal(state.tables.automation_runs[0].object_id, "attempt:attempt-1");

  const second = await run(state);
  assert.equal(second.duplicates, 1);
  assert.equal(state.tables.notifications.length, 1);
});

test("7. max_runs_per_day: сверх лимита → skipped: limit_exceeded, правило не выключается", async () => {
  const state = fakeState({
    rules: [ruleRow({ max_runs_per_day: 1 })],
    runs: [
      {
        id: "d1000000-0000-4000-8000-000000000001",
        rule_id: RULE_A,
        owner_id: USER,
        dedupe_key: "old-key",
        status: "done",
        result: [],
        created_at: NOW_ISO,
      },
    ],
  });
  const result = await run(state);
  assert.equal(result.matched, 1);
  assert.equal(result.runs, 0);
  assert.equal(result.skippedRuns, 1);
  assert.equal(state.tables.notifications.length, 0);
  const skipped = state.tables.automation_runs.find((row) => row.status === "skipped");
  assert.ok(skipped, "служебная skipped-строка записана");
  assert.equal(skipped.error, "limit_exceeded");
  assert.equal(state.tables.automation_rules[0].is_active, true, "правило не выключается");
});

test("8. srs.create_card: не больше 3 карточек в сутки, 4-я → skipped: srs_card_limit", async () => {
  const events = [1, 2, 3, 4].map((n) => ({
    id: `e${n}`,
    user_id: USER,
    kind: "test_finished",
    ref_id: `attempt-${n}`,
    payload: { percent: 30 + n, score: 3, max_score: 10 },
    created_at: NOW_ISO,
  }));
  const state = fakeState({
    rules: [
      ruleRow({
        trigger: { code: "event.test_attempt_completed", params: {} },
        actions: [
          {
            type: "srs.create_card",
            params: { front: "Вопрос {percent}", back: "Ответ {score}", max_cards: 1 },
          },
        ],
      }),
    ],
    events,
  });
  const result = await run(state);
  assert.equal(result.srsCards, 3, "ровно три карточки за сутки на владельца");
  assert.equal(state.tables.srs_cards.length, 3);
  for (const card of state.tables.srs_cards) {
    assert.equal(card.user_id, USER);
    assert.equal(card.source_type, "personal");
    assert.equal(card.source_id, null);
    assert.match(card.front, /^Вопрос 3\d$/);
  }
  assert.equal(result.runs, 4, "каждый кандидат захватил свою строку журнала");
  const skipped = state.tables.automation_runs.find((row) => row.status === "skipped");
  assert.ok(skipped, "4-я карточка попала в skipped");
  assert.equal(skipped.error, "srs_card_limit");
  assert.equal(skipped.status, "skipped");
});

test("9. scope student:<id>: уведомление пишется адресату, а не владельцу правила", async () => {
  const state = fakeState({
    rules: [
      ruleRow({
        scope: { kind: `student:${OTHER}` },
        actions: [{ type: "notify.inapp", params: { title: "Напоминание ученику", body: "", href: "/today" } }],
      }),
    ],
  });
  const result = await run(state);
  assert.equal(result.notifications, 1);
  assert.equal(state.tables.notifications.length, 1);
  assert.equal(state.tables.notifications[0].user_id, OTHER, "user_id — адресат scope, не владелец правила");
  assert.notEqual(state.tables.notifications[0].user_id, USER);
});
