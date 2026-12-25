import test from "node:test";
import assert from "node:assert/strict";

import { visibleTestIds } from "../src/routes/tests/assignment-gate.ts";

/**
 * Дефект QA-WAVE48B-LIVE (25.12.2026): `visibleTestIds` глотала ошибки чтений
 * `group_memberships` и `test_assignment_students`. На холодном изоляте запрос
 * падал/не успевал, `myGroups` оставался пустым — и единственный назначенный
 * тест молча исчезал из каталога (247/218 вместо 248/219, без 503 и без лога).
 * Теперь ошибка уходит наверх — маршрут отвечает 503 DB_UNAVAILABLE.
 */
function fakeDb(handler) {
  return {
    from(table) {
      const state = { table, filters: {} };
      const api = {
        select() { return api; },
        eq(column, value) { state.filters[column] = value; return api; },
        in(column, values) { state.filters[column] = values; return api; },
        limit() { return api; },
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
const ASSIGNED = "22222222-2222-4222-8222-222222222222";
const OPEN = "33333333-3333-4333-8333-333333333333";

test("visibleTestIds: ошибка чтения group_memberships не глотается (иначе назначенный тест исчезает)", async () => {
  const db = fakeDb(({ table }) => {
    if (table === "test_assignments") {
      return { data: [{ id: "a1", test_id: ASSIGNED, group_id: "g1" }], error: null };
    }
    if (table === "group_memberships") return { data: null, error: { message: "timeout", code: "57014" } };
    if (table === "test_assignment_students") return { data: [], error: null };
    throw new Error(`неожиданная таблица ${table}`);
  });
  await assert.rejects(() => visibleTestIds(db, USER, [ASSIGNED, OPEN]), (error) => error && error.message === "timeout");
});

test("visibleTestIds: ошибка чтения test_assignment_students не глотается", async () => {
  const db = fakeDb(({ table }) => {
    if (table === "test_assignments") {
      return { data: [{ id: "a1", test_id: ASSIGNED, group_id: "g1" }], error: null };
    }
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: null, error: { message: "boom" } };
    throw new Error(`неожиданная таблица ${table}`);
  });
  await assert.rejects(() => visibleTestIds(db, USER, [ASSIGNED, OPEN]), (error) => error && error.message === "boom");
});

test("visibleTestIds: назначенный своей группе виден, чужой группе — скрыт, без назначений — открыт", async () => {
  const OTHER = "44444444-4444-4444-8444-444444444444";
  const db = fakeDb(({ table }) => {
    if (table === "test_assignments") {
      return {
        data: [
          { id: "a1", test_id: ASSIGNED, group_id: "g1" },
          { id: "a2", test_id: OTHER, group_id: "g2" },
        ],
        error: null,
      };
    }
    if (table === "group_memberships") return { data: [{ group_id: "g1" }], error: null };
    if (table === "test_assignment_students") return { data: [], error: null };
    throw new Error(`неожиданная таблица ${table}`);
  });
  const visible = await visibleTestIds(db, USER, [ASSIGNED, OTHER, OPEN]);
  assert.ok(visible.has(ASSIGNED), "назначенный своей группе должен быть виден");
  assert.ok(!visible.has(OTHER), "назначенный чужой группе должен быть скрыт");
  assert.ok(visible.has(OPEN), "тест без назначений открыт всем");
});

test("visibleTestIds: персональная выдача открывает тест вне группы", async () => {
  const db = fakeDb(({ table }) => {
    if (table === "test_assignments") {
      return { data: [{ id: "p1", test_id: ASSIGNED, group_id: "g2" }], error: null };
    }
    if (table === "group_memberships") return { data: [], error: null };
    if (table === "test_assignment_students") return { data: [{ assignment_id: "p1" }], error: null };
    throw new Error(`неожиданная таблица ${table}`);
  });
  const visible = await visibleTestIds(db, USER, [ASSIGNED]);
  assert.ok(visible.has(ASSIGNED));
});
