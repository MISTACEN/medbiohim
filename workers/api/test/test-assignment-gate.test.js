import test from "node:test";
import assert from "node:assert/strict";

import { assignmentGate, assignmentTimeLimit } from "../src/routes/tests/assignment-gate.ts";

/**
 * Стаб Supabase-клиента: цепочка `from().select().eq().in().not().limit()`
 * резолвится в то, что вернул handler по имени таблицы и фильтрам.
 * `state.columns` — строка select, чтобы отличить count-запрос лимита попыток
 * от чтения активной попытки (там select другой).
 */
function fakeDb(handler) {
  return {
    from(table) {
      const state = { table, columns: null, filters: {}, count: null };
      const api = {
        select(columns, options) {
          state.columns = columns;
          if (options && options.count) state.count = options.count;
          return api;
        },
        eq(column, value) {
          state.filters[column] = value;
          return api;
        },
        in(column, values) {
          state.filters[column] = values;
          return api;
        },
        not(column, operator, value) {
          state.filters[`${column}.${operator}`] = value;
          return api;
        },
        limit() {
          return api;
        },
        then(resolve, reject) {
          try {
            return Promise.resolve(handler(state)).then(resolve, reject);
          } catch (error) {
            return Promise.reject(error).then(resolve, reject);
          }
        },
      };
      return api;
    },
  };
}

const USER = "11111111-1111-4111-8111-111111111111";
const TEST = "22222222-2222-4222-8222-222222222222";
const NO_LIMIT = { ok: true, timeLimitSec: null, deadlineAt: null, remainingSec: null };

test("гейт назначений: без назначений тест открыт", async () => {
  const db = fakeDb(({ table }) => {
    if (table === "group_memberships") return { data: [], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    throw new Error(`неожиданная таблица ${table}`);
  });
  assert.deepEqual(await assignmentGate(db, USER, TEST), NO_LIMIT);
});

test("гейт назначений: студент в группе, но тест ей не назначен — старт разрешён", async () => {
  const db = fakeDb(({ table }) => {
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    if (table === "test_assignments") return { data: [], error: null };
    throw new Error(`неожиданная таблица ${table}`);
  });
  assert.deepEqual(await assignmentGate(db, USER, TEST), NO_LIMIT);
});

test("гейт назначений: истёкший дедлайн закрывает старт", async () => {
  const past = new Date(Date.now() - 60_000).toISOString();
  const db = fakeDb(({ table }) => {
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    if (table === "test_assignments") {
      return { data: [{ id: "a1", due_at: past, max_attempts: 3, time_limit_sec: null }], error: null };
    }
    throw new Error(`неожиданная таблица ${table}`);
  });
  const result = await assignmentGate(db, USER, TEST);
  assert.equal(result.ok, false);
  assert.equal(result.code, "ASSIGNMENT_OVERDUE");
});

test("гейт назначений: действующий дедлайн старт не закрывает", async () => {
  const future = new Date(Date.now() + 3_600_000).toISOString();
  const db = fakeDb(({ table }) => {
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    if (table === "test_assignments") {
      return { data: [{ id: "a1", due_at: future, max_attempts: null, time_limit_sec: null }], error: null };
    }
    throw new Error(`неожиданная таблица ${table}`);
  });
  assert.deepEqual(await assignmentGate(db, USER, TEST), NO_LIMIT);
});

test("гейт назначений: лимит попыток исчерпан, незавершённая попытка не считается", async () => {
  const seen = [];
  const db = fakeDb(({ table, filters }) => {
    seen.push({ table, filters });
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    if (table === "test_assignments") {
      return { data: [{ id: "a1", due_at: null, max_attempts: 2, time_limit_sec: null }], error: null };
    }
    if (table === "test_attempts") {
      // Лимит считается только по завершённым попыткам.
      assert.equal(filters["finished_at.is"], null);
      return { data: null, error: null, count: 2 };
    }
    throw new Error(`неожиданная таблица ${table}`);
  });
  const result = await assignmentGate(db, USER, TEST);
  assert.equal(result.ok, false);
  assert.equal(result.code, "ASSIGNMENT_EXHAUSTED");
  assert.ok(seen.some((entry) => entry.table === "test_attempts"));
});

test("гейт назначений: персональное назначение учитывается наравне с групповым", async () => {
  const past = new Date(Date.now() - 60_000).toISOString();
  const db = fakeDb(({ table, filters }) => {
    if (table === "group_memberships") return { data: [], error: null };
    if (table === "test_assignment_students") return { data: [{ assignment_id: "p1" }], error: null };
    if (table === "test_assignments") {
      assert.deepEqual(filters.id, ["p1"]);
      return { data: [{ id: "p1", due_at: past, max_attempts: null, time_limit_sec: null }], error: null };
    }
    throw new Error(`неожиданная таблица ${table}`);
  });
  const result = await assignmentGate(db, USER, TEST);
  assert.equal(result.ok, false);
  assert.equal(result.code, "ASSIGNMENT_OVERDUE");
});

/* ------------------------- У-016: time_limit_sec ------------------------- */

test("У-016: гейт читает time_limit_sec назначения и отдаёт его старту", async () => {
  let assignmentSelect = "";
  const db = fakeDb(({ table, columns, filters }) => {
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    if (table === "test_assignments") {
      assignmentSelect = columns;
      return {
        data: [{ id: "a1", due_at: null, max_attempts: null, time_limit_sec: 1800 }],
        error: null,
      };
    }
    if (table === "test_attempts") {
      assert.match(columns, /started_at/);
      assert.equal(filters.status, "in_progress");
      return { data: [], error: null };
    }
    throw new Error(`неожиданная таблица ${table}`);
  });
  const result = await assignmentGate(db, USER, TEST);
  assert.ok(assignmentSelect.split(",").includes("time_limit_sec"), "select без time_limit_sec");
  assert.deepEqual(result, { ok: true, timeLimitSec: 1800, deadlineAt: null, remainingSec: null });
});

test("У-016: активная попытка в пределах лимита — гейт отдаёт дедлайн и остаток", async () => {
  const startedAt = new Date(Date.now() - 600_000); // 10 минут назад
  const db = fakeDb(({ table }) => {
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    if (table === "test_assignments") {
      return { data: [{ id: "a1", due_at: null, max_attempts: null, time_limit_sec: 1800 }], error: null };
    }
    if (table === "test_attempts") {
      return { data: [{ id: "t1", started_at: startedAt.toISOString() }], error: null };
    }
    throw new Error(`неожиданная таблица ${table}`);
  });
  const result = await assignmentGate(db, USER, TEST);
  assert.equal(result.ok, true);
  assert.equal(result.timeLimitSec, 1800);
  assert.equal(result.deadlineAt, new Date(startedAt.getTime() + 1_800_000).toISOString());
  // 30 минут лимита минус 10 прошедших = около 1200 секунд.
  assert.ok(result.remainingSec >= 1150 && result.remainingSec <= 1205, `remainingSec=${result.remainingSec}`);
});

test("У-016: активная попытка вышла за лимит времени назначения — 409 ASSIGNMENT_TIME_LIMIT", async () => {
  const startedAt = new Date(Date.now() - 2_400_000); // 40 минут назад при лимите 30 минут
  const db = fakeDb(({ table }) => {
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    if (table === "test_assignments") {
      return { data: [{ id: "a1", due_at: null, max_attempts: null, time_limit_sec: 1800 }], error: null };
    }
    if (table === "test_attempts") {
      return { data: [{ id: "t1", started_at: startedAt.toISOString() }], error: null };
    }
    throw new Error(`неожиданная таблица ${table}`);
  });
  const result = await assignmentGate(db, USER, TEST);
  assert.equal(result.ok, false);
  assert.equal(result.code, "ASSIGNMENT_TIME_LIMIT");
});

test("У-016: из двух назначений с лимитом действует самый длинный", async () => {
  const db = fakeDb(({ table }) => {
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: [{ assignment_id: "p1" }], error: null };
    if (table === "test_assignments") {
      return {
        data: [
          { id: "a1", due_at: null, max_attempts: null, time_limit_sec: 1800 },
          { id: "p1", due_at: null, max_attempts: null, time_limit_sec: 3600 },
        ],
        error: null,
      };
    }
    if (table === "test_attempts") return { data: [], error: null };
    throw new Error(`неожиданная таблица ${table}`);
  });
  const result = await assignmentGate(db, USER, TEST);
  assert.equal(result.ok, true);
  assert.equal(result.timeLimitSec, 3600);
});

test("У-016: assignmentTimeLimit для карточки теста — лимит назначения или null", async () => {
  const db = fakeDb(({ table }) => {
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    if (table === "test_assignments") {
      return { data: [{ id: "a1", due_at: null, max_attempts: null, time_limit_sec: 900 }], error: null };
    }
    throw new Error(`неожиданная таблица ${table}`);
  });
  assert.equal(await assignmentTimeLimit(db, USER, TEST), 900);

  const none = fakeDb(({ table }) => {
    if (table === "group_memberships") return { data: [], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    throw new Error(`неожиданная таблица ${table}`);
  });
  assert.equal(await assignmentTimeLimit(none, USER, TEST), null);
});
