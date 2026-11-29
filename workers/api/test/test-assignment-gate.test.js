import test from "node:test";
import assert from "node:assert/strict";

import { assignmentGate } from "../src/routes/tests/assignment-gate.ts";

/**
 * Стаб Supabase-клиента: цепочка `from().select().eq().in().not().limit()`
 * резолвится в то, что вернул handler по имени таблицы и фильтрам.
 */
function fakeDb(handler) {
  return {
    from(table) {
      const state = { table, filters: {}, count: null };
      const api = {
        select(_columns, options) {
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

test("гейт назначений: без назначений тест открыт", async () => {
  const db = fakeDb(({ table }) => {
    if (table === "group_memberships") return { data: [], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    throw new Error(`неожиданная таблица ${table}`);
  });
  assert.deepEqual(await assignmentGate(db, USER, TEST), { ok: true });
});

test("гейт назначений: студент в группе, но тест ей не назначен — старт разрешён", async () => {
  const db = fakeDb(({ table }) => {
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    if (table === "test_assignments") return { data: [], error: null };
    throw new Error(`неожиданная таблица ${table}`);
  });
  assert.deepEqual(await assignmentGate(db, USER, TEST), { ok: true });
});

test("гейт назначений: истёкший дедлайн закрывает старт", async () => {
  const past = new Date(Date.now() - 60_000).toISOString();
  const db = fakeDb(({ table }) => {
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    if (table === "test_assignments") {
      return { data: [{ id: "a1", due_at: past, max_attempts: 3 }], error: null };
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
      return { data: [{ id: "a1", due_at: future, max_attempts: null }], error: null };
    }
    throw new Error(`неожиданная таблица ${table}`);
  });
  assert.deepEqual(await assignmentGate(db, USER, TEST), { ok: true });
});

test("гейт назначений: лимит попыток исчерпан, незавершённая попытка не считается", async () => {
  const seen = [];
  const db = fakeDb(({ table, filters }) => {
    seen.push({ table, filters });
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    if (table === "test_assignments") {
      return { data: [{ id: "a1", due_at: null, max_attempts: 2 }], error: null };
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
      return { data: [{ id: "p1", due_at: past, max_attempts: null }], error: null };
    }
    throw new Error(`неожиданная таблица ${table}`);
  });
  const result = await assignmentGate(db, USER, TEST);
  assert.equal(result.ok, false);
  assert.equal(result.code, "ASSIGNMENT_OVERDUE");
});
