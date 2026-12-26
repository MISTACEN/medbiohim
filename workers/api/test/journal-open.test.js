/**
 * B-258 / Ф6-08: страница журнала обязана отмечать сам факт открытия, не
 * дожидаясь материала из плана темы.
 *
 * Маршрут — `POST /activity/open`: клиент присылает только имя поверхности
 * (`journal`), вид события выбирает сервер, поэтому подделать `kind` через API
 * нельзя. Повтор в тот же день новую строку не пишет: `ref_id` = дата.
 *
 * Здесь проверяется поведение `logActivity` (реальная функция, подменён только
 * клиент Supabase) и контракт маршрута/страницы по исходникам — ровно тот же
 * приём, что в соседних контрактных тестах.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";

const SUPABASE_STUB = `
const state = () => globalThis.__MBH_ACTIVITY_TEST__;
export function createServiceClient() { return state().service; }
export function createUserClient() { return state().service; }
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() { return null; }
export async function verifyBearerUser() { return null; }
`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* ниже — обычный резолвер */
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

const file = (name) => new URL(`../src/${name}`, import.meta.url);
/** Файлы вне workers/api: от `workers/api/test` два уровня вверх — корень репозитория. */
const repoFile = (path) => new URL(`../../../${path}`, import.meta.url);

/**
 * Цепочка запросов Supabase: пишет все фильтры и отдаёт prepared-результат.
 *
 * Фильтры копятся в двух местах: `filters` — то, чем реально фильтруются строки
 * (у каждого `from()` своя цепочка), и `calls.filters` — журнал всех фильтров
 * запроса, по которому тест проверяет, что `gte` у лекции есть, а у журнала нет.
 */
function fakeService(rowsForSelect = []) {
  const calls = { tables: [], filters: [], inserts: [], selects: 0 };
  function builder(table) {
    const filters = [];
    const record = (entry) => {
      filters.push(entry);
      calls.filters.push(entry);
      return api;
    };
    const api = {
      select() {
        calls.selects += 1;
        return api;
      },
      eq(column, value) {
        return record(["eq", column, value]);
      },
      gte(column, value) {
        return record(["gte", column, value]);
      },
      limit() {
        return api;
      },
      insert(payload) {
        calls.inserts.push(payload);
        return Promise.resolve({ error: null });
      },
      then(resolve, reject) {
        const data = table === "activity_events" ? rowsForSelect.filter((row) =>
          filters.every(([kind, column, value]) =>
            kind === "eq" ? row[column] === value : String(row[column]) >= String(value))) : [];
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      },
    };
    return api;
  }
  return {
    calls,
    service: {
      from(table) {
        calls.tables.push(table);
        return builder(table);
      },
    },
  };
}

test("journal_opened: первое открытие пишется, повтор в тот же день — нет", async () => {
  const { logActivity } = await import(file("lib/activity.ts"));
  const day = "2026-12-06";

  const empty = fakeService([]);
  globalThis.__MBH_ACTIVITY_TEST__ = empty;
  assert.equal(await logActivity({}, { userId: "u1", kind: "journal_opened", refId: day, payload: { surface: "journal" } }), true);
  assert.equal(empty.calls.inserts.length, 1);
  assert.equal(empty.calls.inserts[0].kind, "journal_opened");
  assert.equal(empty.calls.inserts[0].ref_id, day);
  assert.deepEqual(empty.calls.inserts[0].payload, { surface: "journal" });
  // Окно в минутах у журнала не применяется: уникальность держит ref_id = дата.
  const gte = empty.calls.filters.filter(([kind]) => kind === "gte");
  assert.equal(gte.length, 0);

  const already = fakeService([{ id: "e1", user_id: "u1", kind: "journal_opened", ref_id: day }]);
  globalThis.__MBH_ACTIVITY_TEST__ = already;
  assert.equal(await logActivity({}, { userId: "u1", kind: "journal_opened", refId: day }), false);
  assert.equal(already.calls.inserts.length, 0);

  // Другой день — снова пишем.
  const nextDay = fakeService([{ id: "e1", user_id: "u1", kind: "journal_opened", ref_id: day }]);
  globalThis.__MBH_ACTIVITY_TEST__ = nextDay;
  assert.equal(await logActivity({}, { userId: "u1", kind: "journal_opened", refId: "2026-12-07" }), true);
  assert.equal(nextDay.calls.inserts.length, 1);

  delete globalThis.__MBH_ACTIVITY_TEST__;
});

test("лекция сохраняет своё окно дебаунса (30 минут)", async () => {
  const { logActivity, LECTURE_OPEN_DEBOUNCE_MINUTES } = await import(file("lib/activity.ts"));
  const fake = fakeService([]);
  globalThis.__MBH_ACTIVITY_TEST__ = fake;
  await logActivity({}, { userId: "u1", kind: "lecture_opened", refId: "l1" });
  const gte = fake.calls.filters.find(([kind]) => kind === "gte");
  assert.ok(gte, "у лекции должен остаться фильтр по времени");
  assert.equal(gte[1], "created_at");
  assert.equal(LECTURE_OPEN_DEBOUNCE_MINUTES, 30);
  delete globalThis.__MBH_ACTIVITY_TEST__;
});

test("неизвестный вид события не пишется", async () => {
  const { logActivity } = await import(file("lib/activity.ts"));
  const fake = fakeService([]);
  globalThis.__MBH_ACTIVITY_TEST__ = fake;
  assert.equal(await logActivity({}, { userId: "u1", kind: "made_up", refId: "x" }), false);
  assert.equal(fake.calls.inserts.length, 0);
  delete globalThis.__MBH_ACTIVITY_TEST__;
});

test("маршрут: только известные поверхности, аноним отклоняется", async () => {
  const source = await readFile(file("routes/activity.ts"), "utf8");
  assert.match(source, /activity\.post\("\/open", requireAuth/, "маршрут требует авторизации");
  assert.match(source, /journal:\s*"journal_opened"/, "поверхность journal → journal_opened");
  assert.match(source, /VALIDATION_ERROR/, "неизвестная поверхность — 400");
  assert.match(source, /slice\(0, 10\)/, "ref_id — дата дня (YYYY-MM-DD)");
  assert.doesNotMatch(source, /body\.kind/, "вид события не берётся из тела запроса");
  assert.match(source, /logActivity\(c\.env/, "запись идёт через служебный лог");
});

test("страница журнала отмечает открытие один раз в день", async () => {
  const page = await readFile(repoFile("src/app/journal/page.tsx"), "utf8");
  assert.match(page, /openSurface\("journal"\)/, "страница отправляет отметку открытия");
  assert.match(page, /VISIT_KEY_PREFIX \+ day/, "повтор в тот же день не отправляется");
  assert.match(page, /«журнал открыт»/i, "текст называет отправляемую отметку");
  assert.match(page, /\(раз в день\)/i, "текст обещает один запрос в день, как и делает код");
});
