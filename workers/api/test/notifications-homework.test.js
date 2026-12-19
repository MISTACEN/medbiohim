/**
 * У-650: уведомления о ДЗ (in-app `kind=homework`) и cron напоминаний.
 *
 * Поднимается настоящая джоба `src/jobs/homework-reminders.ts` и хелперы
 * `src/lib/notifications.ts` на фейковом Supabase (без сети и без БД):
 * проверяем, что в `notifications` пишется `kind: "homework"` с нужными
 * получателями и ключом `payload.key`, что повторный запуск не дублирует
 * строки и что напоминание уходит в привязанный Telegram (binding бота).
 *
 * Run: node --test test/notifications-homework.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Исходники Worker'а используют относительные импорты без расширений.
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

const { runHomeworkReminderSweep } = await import("../src/jobs/homework-reminders.ts");
const { notifyHomeworkAssigned, HOMEWORK_KIND } = await import("../src/lib/notifications.ts");

const GROUP = "a1000000-0000-4000-8000-000000000001";
const AUTHOR = "11111111-1111-4111-8111-111111111111";
const U1 = "22222222-2222-4222-8222-222222222222";
const U2 = "33333333-3333-4333-8333-333333333333";
const U3 = "44444444-4444-4444-8444-444444444444";
const U4 = "55555555-5555-4555-8555-555555555555";

// 20.12 23:59 по Владивостоку (+10) — это 20.12 13:59 UTC.
const DUE_AT = "2026-12-20T13:59:00.000Z";
// Напоминание «за 2 часа» наступает в 11:59 UTC.
const NOW = "2026-12-20T11:59:00.000Z";

let nextSeq = 0;
const newId = () => `bbbbbbbb-bbbb-4bbb-8bbb-${String(++nextSeq).padStart(12, "0")}`;

/** Мини-клиент Supabase: eq/neq/not/gte/lte/in/contains/order/limit, insert, update. */
function makeDb(state) {
  const rows = (table) => (state.tables[table] ||= []);

  function from(table) {
    const query = { table, filters: [], limit: null, action: "select", pending: null, patch: null };

    function matches(row) {
      for (const filter of query.filters) {
        if (filter.type === "eq") {
          if (String(row?.[filter.column]) !== String(filter.value)) return false;
        } else if (filter.type === "neq") {
          if (String(row?.[filter.column]) === String(filter.value)) return false;
        } else if (filter.type === "not_is_null") {
          if (row?.[filter.column] === null || row?.[filter.column] === undefined) return false;
        } else if (filter.type === "gte") {
          if (!(String(row?.[filter.column] ?? "") >= String(filter.value))) return false;
        } else if (filter.type === "lte") {
          if (!(String(row?.[filter.column] ?? "") <= String(filter.value))) return false;
        } else if (filter.type === "in") {
          const set = new Set(filter.values.map((value) => String(value)));
          if (!set.has(String(row?.[filter.column]))) return false;
        } else if (filter.type === "contains") {
          const payload = row?.[filter.column] || {};
          for (const [key, value] of Object.entries(filter.value)) {
            if (JSON.stringify(payload?.[key]) !== JSON.stringify(value)) return false;
          }
        }
      }
      return true;
    }

    function execute() {
      if (query.action === "insert") {
        if (state.failInsert?.[table]) return { data: null, error: state.failInsert[table] };
        const inserted = (Array.isArray(query.pending) ? query.pending : [query.pending]).map((row) => ({
          id: row.id ?? newId(),
          created_at: row.created_at ?? new Date().toISOString(),
          ...row,
        }));
        rows(table).push(...inserted);
        return { data: inserted, error: null };
      }
      if (query.action === "update") {
        const target = rows(table).filter(matches);
        for (const row of target) Object.assign(row, query.patch);
        return { data: target, error: null };
      }
      let out = rows(table).filter(matches);
      if (typeof query.limit === "number") out = out.slice(0, query.limit);
      return { data: out, error: null };
    }

    const api = {
      select() {
        return api;
      },
      insert(value) {
        query.action = "insert";
        query.pending = value;
        return api;
      },
      update(patch) {
        query.action = "update";
        query.patch = patch;
        return api;
      },
      eq(column, value) {
        query.filters.push({ type: "eq", column, value });
        return api;
      },
      neq(column, value) {
        query.filters.push({ type: "neq", column, value });
        return api;
      },
      not(column, operator, value) {
        if (operator === "is" && value === null) query.filters.push({ type: "not_is_null", column });
        return api;
      },
      gte(column, value) {
        query.filters.push({ type: "gte", column, value });
        return api;
      },
      lte(column, value) {
        query.filters.push({ type: "lte", column, value });
        return api;
      },
      in(column, values) {
        query.filters.push({ type: "in", column, values });
        return api;
      },
      contains(column, value) {
        query.filters.push({ type: "contains", column, value });
        return api;
      },
      order() {
        return api;
      },
      limit(value) {
        query.limit = value;
        return api;
      },
      maybeSingle() {
        const result = execute();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error });
      },
      single() {
        const result = execute();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error });
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve(execute()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }

  return { from };
}

function setup(overrides = {}) {
  const state = {
    tables: {
      homeworks: [
        {
          id: "hw-old",
          title: "Реферат по ЦНС",
          due_at: DUE_AT,
          due_date: "2026-12-20",
          group_id: GROUP,
          status: "open",
          created_by: AUTHOR,
          created_at: "2026-12-10T00:00:00.000Z",
          subjects: [{ name: "Гистология" }],
        },
        {
          id: "hw-new",
          title: "Задачи по биохимии",
          due_at: "2026-12-25T13:59:00.000Z",
          due_date: "2026-12-25",
          group_id: GROUP,
          status: "open",
          created_by: AUTHOR,
          created_at: "2026-12-20T10:30:00.000Z",
          subjects: { name: "Биохимия" },
        },
        {
          id: "hw-arch",
          title: "Архивное",
          due_at: DUE_AT,
          due_date: "2026-12-20",
          group_id: GROUP,
          status: "archived",
          created_by: AUTHOR,
          created_at: "2026-12-20T10:30:00.000Z",
          subjects: { name: "Биохимия" },
        },
      ],
      group_memberships: [
        { group_id: GROUP, user_id: U1, role_in_group: "student", is_active: true },
        { group_id: GROUP, user_id: U2, role_in_group: "student", is_active: true },
        { group_id: GROUP, user_id: U3, role_in_group: "student", is_active: true },
        { group_id: GROUP, user_id: U4, role_in_group: "student", is_active: false },
      ],
      // U2 уже отметил выполнение, U3 сдал работу — им напоминание не нужно.
      homework_progress: [{ homework_id: "hw-old", user_id: U2, completed: true }],
      homework_submissions: [{ homework_id: "hw-old", user_id: U3, status: "submitted" }],
      telegram_accounts: [{ user_id: U1, telegram_user_id: 900001 }],
      notifications: [],
      ...(overrides.tables || {}),
    },
    failInsert: overrides.failInsert || null,
  };
  state.db = makeDb(state);
  return state;
}

function telegramEnv(calls, extra = {}) {
  return {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_ANON_KEY: "anon",
    TELEGRAM_NOTIFY_URL: "https://bot.example/api/notify",
    TELEGRAM_INTERNAL_SECRET: "internal-secret",
    TELEGRAM_BOT: {
      async fetch(url, init) {
        calls.push({ url, init });
        return { ok: true, status: 200 };
      },
    },
    ...extra,
  };
}

const silent = () => {};

test("без service-role ключа джоба не запускается и честно говорит почему", async () => {
  const logs = [];
  const result = await runHomeworkReminderSweep(
    { SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "anon" },
    { now: NOW, log: (message) => logs.push(message) }
  );
  assert.equal(result.skipped, true);
  assert.equal(result.reason, "service_role_missing");
  assert.equal(result.notified, 0);
  assert.match(logs.join(" "), /service_role/);
});

test("новое ДЗ → in-app kind=homework участникам группы; старое ДЗ → напоминание за 2 часа (лично, TG в личку)", async () => {
  const state = setup();
  const tgCalls = [];
  const result = await runHomeworkReminderSweep(telegramEnv(tgCalls), {
    now: NOW,
    createClient: () => state.db,
    log: silent,
  });

  assert.equal(result.skipped, false);
  assert.equal(result.found, 1, "в окне напоминаний только hw-old (hw-new далеко, архив исключён)");
  assert.equal(result.reminders, 1);
  assert.equal(result.assigned, 3, "hw-new → три активных участника группы");
  assert.equal(result.notified, 1, "напоминание hw-old получил только U1");
  assert.equal(result.duplicates, 0);
  assert.equal(result.telegram, 1);
  assert.equal(result.failed, 0);

  const notifications = state.tables.notifications;
  assert.equal(notifications.length, 4);

  // Назначение ДЗ: kind=homework, получатели — активные участники, кроме автора.
  const assigned = notifications.filter((row) => row.payload.event === "assigned");
  assert.deepEqual(assigned.map((row) => row.user_id).sort(), [U1, U2, U3].sort());
  for (const row of assigned) {
    assert.equal(row.kind, HOMEWORK_KIND);
    assert.equal(row.kind, "homework");
    assert.equal(row.href, "/homework");
    assert.equal(row.payload.homework_id, "hw-new");
    assert.equal(row.payload.key, "homework-assigned:hw-new");
    assert.equal(row.title, "Новое задание: «Задачи по биохимии»");
    assert.equal(row.body, "Биохимия · Срок: 25.12 в 23:59");
  }
  assert.ok(!assigned.some((row) => row.user_id === AUTHOR), "автор задания не уведомляется");
  assert.ok(!assigned.some((row) => row.user_id === U4), "неактивный участник не уведомляется");
  assert.ok(!assigned.some((row) => row.payload.homework_id === "hw-arch"), "архивное ДЗ не уведомляется");

  // Напоминание: только U1 (U2 выполнил, U3 сдал), ключ личный.
  const reminder = notifications.find((row) => row.payload.event === "reminder");
  assert.equal(reminder.user_id, U1);
  assert.equal(reminder.kind, "homework");
  assert.equal(reminder.href, "/homework");
  assert.equal(reminder.title, "Скоро срок: «Реферат по ЦНС»");
  assert.equal(reminder.body, "⏰ Через 2 часа сдать: «Реферат по ЦНС» — Гистология, срок 20.12 в 23:59");
  assert.deepEqual(reminder.payload, {
    event: "reminder",
    homework_id: "hw-old",
    offset_hours: 2,
    due_at: DUE_AT,
    key: `homework-reminder:${U1}:hw-old:2`,
  });

  // Telegram: личное сообщение привязанному аккаунту через binding бота.
  assert.equal(tgCalls.length, 1);
  assert.equal(tgCalls[0].url, "https://bot.example/api/notify");
  assert.equal(tgCalls[0].init.method, "POST");
  assert.equal(tgCalls[0].init.headers["x-medbiohim-internal"], "internal-secret");
  const tgBody = JSON.parse(tgCalls[0].init.body);
  assert.equal(tgBody.chat_id, 900001);
  assert.match(tgBody.html, /Через 2 часа сдать: «Реферат по ЦНС»/);
});

test("повторный запуск cron не дублирует ни in-app уведомления, ни Telegram", async () => {
  const state = setup();
  const tgCalls = [];
  const env = telegramEnv(tgCalls);
  const deps = { now: NOW, createClient: () => state.db, log: silent };

  const first = await runHomeworkReminderSweep(env, deps);
  assert.equal(first.notified, 1);
  assert.equal(first.assigned, 3);
  assert.equal(state.tables.notifications.length, 4);
  assert.equal(tgCalls.length, 1);

  const second = await runHomeworkReminderSweep(env, deps);
  assert.equal(second.notified, 0);
  assert.equal(second.assigned, 0);
  assert.equal(second.duplicates, 1, "ключ homework-reminder:U1:hw-old:2 уже есть");
  assert.equal(second.telegram, 0);
  assert.equal(state.tables.notifications.length, 4, "дублей в notifications нет");
  assert.equal(tgCalls.length, 1, "повторное TG-сообщение не отправлено");
});

test("Telegram не настроен — in-app напоминание всё равно пишется, ошибок нет", async () => {
  const state = setup();
  const result = await runHomeworkReminderSweep(
    { SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_KEY: "svc" },
    { now: NOW, createClient: () => state.db, log: silent }
  );
  assert.equal(result.notified, 1);
  assert.equal(result.telegram, 0);
  assert.equal(result.failed, 0);
  assert.ok(state.tables.notifications.some((row) => row.payload.event === "reminder"));
});

test("сбой записи в БД: джоба сообщает db_unavailable, а не «всё ок»", async () => {
  const boom = {
    from() {
      throw new Error("db down");
    },
  };
  const result = await runHomeworkReminderSweep(telegramEnv([]), {
    now: NOW,
    createClient: () => boom,
    log: silent,
  });
  assert.equal(result.skipped, true);
  assert.equal(result.reason, "db_unavailable");
  assert.ok(result.failed >= 1);
});

test("notifyHomeworkAssigned: автор исключён, существующее уведомление пропущено, личное ДЗ — никому", async () => {
  const state = setup({
    tables: {
      group_memberships: [
        { group_id: GROUP, user_id: AUTHOR, role_in_group: "starosta", is_active: true },
        { group_id: GROUP, user_id: U1, role_in_group: "student", is_active: true },
        { group_id: GROUP, user_id: U2, role_in_group: "student", is_active: true },
      ],
      notifications: [
        { user_id: U2, kind: "homework", payload: { event: "assigned", homework_id: "hw-1", key: "homework-assigned:hw-1" } },
      ],
    },
  });
  const homework = {
    id: "hw-1",
    title: "Конспект",
    due_at: DUE_AT,
    due_date: "2026-12-20",
    group_id: GROUP,
    created_by: AUTHOR,
    subjects: { name: "Гистология" },
  };

  const first = await notifyHomeworkAssigned(state.db, homework);
  assert.deepEqual(first, { recipients: 2, inserted: 1, skipped: 1 });
  const fresh = state.tables.notifications.filter((row) => row.payload.key === "homework-assigned:hw-1");
  assert.equal(fresh.length, 2, "U2 уже было, U1 добавлен");
  const added = fresh.find((row) => row.user_id === U1);
  assert.equal(added.kind, "homework");
  assert.equal(added.payload.homework_id, "hw-1");

  const again = await notifyHomeworkAssigned(state.db, homework);
  assert.equal(again.inserted, 0);
  assert.equal(again.skipped, 2);
  assert.equal(state.tables.notifications.length, 2, "повтор ничего не добавил");

  const personal = await notifyHomeworkAssigned(state.db, { ...homework, id: "hw-personal", group_id: null });
  assert.deepEqual(personal, { recipients: 0, inserted: 0, skipped: 0 });
  assert.equal(state.tables.notifications.length, 2);
});
