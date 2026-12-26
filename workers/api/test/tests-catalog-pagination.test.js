/**
 * B-039 и B-040: каталог тестов и каталог заданий по химии.
 *
 * B-039: `GET /tests` молча обрезал каталог на 200 тестах и считал вопросы по
 * теме через `.limit(20000)`. Тест поднимает настоящий Hono-роут с фейковым
 * Supabase и проверяет: `total`/`has_more` в ответе, вторую страницу по
 * `limit`/`offset` и счётчик, который больше прежнего потолка 20 000.
 *
 * B-040: `chemistry-master`/`chemistry-random` читали только 20 последних
 * документов. Тест проверяет лимит документов, `documents.total/truncated` и
 * то, что фильтр по предмету ушёл в SQL, а не отбросил чужие документы уже
 * после выборки.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" };

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_TESTS_CATALOG__;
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

/* --------------------------- фейковый Supabase --------------------------- */

const at = (row, path) => path.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), row);

function parseOr(expr) {
  const groups = [];
  const re = /([a-z_]+)\.in\.\(([^)]*)\)/g;
  let match;
  while ((match = re.exec(expr))) {
    groups.push({ column: match[1], values: match[2].split(",").filter(Boolean) });
  }
  return groups;
}

function makeDb(tables = {}) {
  const state = { user: USER, queries: [], calls: [] };

  const table = (name) => {
    const equals = {};
    const nulls = {};
    const orders = [];
    let inFilter = null;
    let orGroups = [];
    let from = null;
    let to = null;
    let limit = null;
    let head = false;
    let countMode = false;

    const builder = {
      select(_columns, options = {}) {
        if (options.count) countMode = true;
        if (options.head) head = true;
        return builder;
      },
      eq(column, value) { equals[column] = value; return builder; },
      is(column, value) { nulls[column] = value; return builder; },
      in(column, values) { inFilter = { column, values }; return builder; },
      or(expr) { orGroups = parseOr(expr); return builder; },
      order(column, options = {}) { orders.push([column, options]); return builder; },
      limit(value) { limit = value; return builder; },
      range(start, end) { from = start; to = end; return builder; },
      maybeSingle() { return execute().then((result) => ({ ...result, data: result.data?.[0] ?? null })); },
      then(resolve, reject) {
        return execute().then(resolve, reject);
      },
      // thenable не должен считаться промисом при возврате из eq/order.
      get [Symbol.toStringTag]() { return "FakeQuery"; },
    };

    function rowsMatching() {
      const cfg = tables[name] || { rows: [] };
      const rows = (cfg.rows || []).filter((row) => {
        for (const [column, value] of Object.entries(equals)) {
          const actual = at(row, column);
          if (actual === undefined) return false;
          if (String(actual) !== String(value)) return false;
        }
        for (const column of Object.keys(nulls)) {
          const actual = at(row, column);
          if (actual !== null && actual !== undefined) return false;
        }
        if (inFilter && !inFilter.values.some((value) => String(at(row, inFilter.column)) === String(value))) return false;
        if (orGroups.length && !orGroups.some((group) => group.values.some((value) => String(at(row, group.column)) === String(value)))) return false;
        return true;
      });
      if (!orders.length) return rows;
      return [...rows].sort((left, right) => {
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

    async function execute() {
      state.queries.push(name);
      state.calls.push({ table: name, equals: { ...equals }, inFilter, range: [from, to], limit, head });
      const cfg = tables[name] || { rows: [] };
      if (cfg.error) return { data: null, count: null, error: cfg.error };
      const rows = rowsMatching();
      if (head) return { data: null, count: rows.length, error: null };
      const start = from ?? 0;
      const end = to ?? (limit != null ? start + limit - 1 : rows.length - 1);
      return { data: rows.slice(start, end + 1), count: countMode ? rows.length : null, error: null };
    }

    return builder;
  };

  state.db = { from: table };
  return state;
}

async function composeApp(state) {
  globalThis.__MBH_TESTS_CATALOG__ = state;
  const { default: tests } = await import("../src/routes/tests.ts");
  const app = new Hono();
  app.route("/api/v1/tests", tests);
  return app;
}

/* ------------------------------- фикстуры -------------------------------- */

const uuid = (prefix, index) => `${prefix}${String(index).padStart(7, "0")}-0000-4000-8000-000000000000`;

function testRow(index, extra = {}) {
  return {
    id: uuid("t", index),
    title: `Тест ${index}`,
    subject_id: null,
    module_id: null,
    topic_id: null,
    time_limit_sec: null,
    max_attempts: 1,
    is_published: true,
    created_at: new Date(Date.UTC(2026, 0, 1) + index * 60_000).toISOString(),
    source_key: `src:${index}`,
    order_index: index,
    subjects: { name: "Физиология", slug: "physiology", course_number: 2, semester: 3 },
    topics: null,
    archived_at: null,
    ...extra,
  };
}

function chemistryDoc(index, subjectSlug = "chemistry_organic_physical") {
  return {
    id: `chem-${index}`,
    subject_slug: subjectSlug,
    title: `Документ ${index}`,
    version: "v1",
    content: [{ item_id: `chem-${index}-1`, question: `Вопрос ${index}`, answer: `Ответ ${index}`, kind: "open" }],
    item_count: 1,
    updated_at: new Date(Date.UTC(2026, 0, 1) + index * 60_000).toISOString(),
  };
}

async function get(state, path) {
  // Каталог кэшируется на уровне модуля (в воркере — на уровень изолята):
  // новая фейковая БД должна начинаться с пустого кэша, иначе предыдущий
  // тест отдаёт свои строки следующему.
  const { resetTestsCatalogCache } = await import("../src/routes/tests/catalog-snapshot.ts");
  resetTestsCatalogCache();
  const app = await composeApp(state);
  const response = await app.request(`/api/v1/tests${path}`, {}, {});
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.ok, true, JSON.stringify(body));
  return body.data;
}

/* --------------------------------- тесты --------------------------------- */

test("B-039: каталог отдаёт total и has_more, вторая страница листается", async () => {
  const rows = Array.from({ length: 7 }, (_, index) => testRow(index + 1));
  const state = makeDb({ tests: { rows } });

  const first = await get(state, "");
  assert.equal(first.items.length, 7);
  assert.equal(first.total, 7);
  assert.equal(first.has_more, false);
  assert.deepEqual(first.pagination, { limit: 200, offset: 0, total: 7, has_more: false });
  assert.deepEqual(first.items.map((item) => item.id), rows.map((row) => row.id));

  const page1 = await get(state, "?limit=3");
  assert.equal(page1.items.length, 3);
  assert.equal(page1.total, 7);
  assert.equal(page1.has_more, true);
  assert.equal(page1.pagination.offset, 0);

  const page2 = await get(state, "?limit=3&offset=3");
  assert.equal(page2.items.length, 3);
  assert.equal(page2.has_more, true);
  const ids1 = page1.items.map((item) => item.id);
  const ids2 = page2.items.map((item) => item.id);
  assert.deepEqual(ids2, rows.slice(3, 6).map((row) => row.id));
  assert.equal(ids1.filter((id) => ids2.includes(id)).length, 0, "страницы не пересекаются");

  const page3 = await get(state, "?limit=3&offset=6");
  assert.equal(page3.items.length, 1);
  assert.equal(page3.has_more, false);

  const collected = [...ids1, ...ids2, ...page3.items.map((item) => item.id)].sort();
  assert.deepEqual(collected, rows.map((row) => row.id).sort(), "страницы вместе дают весь каталог");
});

test("B-039: каталог длиннее 200 тестов больше не обрезается", async () => {
  const rows = Array.from({ length: 250 }, (_, index) => testRow(index + 1));
  const state = makeDb({ tests: { rows } });

  const page = await get(state, "");
  assert.equal(page.total, 250);
  assert.equal(page.items.length, 200, "первая страница ограничена limit, а не молчаливым потолком");
  assert.equal(page.has_more, true);

  const all = await get(state, "?limit=500");
  assert.equal(all.items.length, 250);
  assert.equal(all.has_more, false);
  assert.ok(
    all.items.some((item) => item.id === uuid("t", 250)),
    "тест с 250-м order_index присутствует в выдаче",
  );
});

test("B-039: связи читаются пачками, `.in` не уносит тысячи id в URL", async () => {
  const rows = Array.from({ length: 300 }, (_, index) => testRow(index + 1));
  const links = rows.map((row, index) => ({
    test_id: row.id,
    question_id: `q${index}`,
    questions: {
      id: `q${index}`,
      text: `Вопрос ${index}`,
      answer: "A",
      options: [],
      is_published: true,
      archived_at: null,
    },
  }));
  const state = makeDb({ tests: { rows }, test_questions: { rows: links } });

  const data = await get(state, "?limit=500");
  assert.equal(data.total, 300);
  assert.equal(data.items.length, 300);
  assert.ok(data.items.every((item) => item.questions_count === 1), "у каждого теста посчитан его вопрос");

  const reads = state.calls.filter((call) => call.table === "test_questions");
  assert.ok(reads.length > 1, "одна пачка id — недостаточно для 300 тестов");
  assert.ok(
    reads.every((call) => call.inFilter.values.length <= 120),
    "в одном .in не больше 120 UUID: иначе PostgREST отвечает 414 на длинный URL",
  );
  assert.equal(
    [...new Set(reads.flatMap((call) => call.inFilter.values))].length,
    300,
    "все тесты попали в выборку связей",
  );
});

test("B-039: каталог читает связи одним проходом, без head-счёта и второго сканирования", async () => {
  // На боевом каталоге (14 тыс. связей) лишние запросы и последовательные
  // раунды давали 503 DB_UNAVAILABLE: шаг пагинации берёт число строк из
  // count первой страницы, а «есть ли связи вообще» спрашиваем только у
  // тестов без живых вопросов (здесь таких нет).
  const rows = Array.from({ length: 300 }, (_, index) => testRow(index + 1));
  const links = rows.map((row, index) => ({
    test_id: row.id,
    question_id: `q${index}`,
    questions: {
      id: `q${index}`,
      text: `Вопрос ${index}`,
      answer: "A",
      options: [],
      is_published: true,
      archived_at: null,
    },
  }));
  const state = makeDb({ tests: { rows }, test_questions: { rows: links } });

  const data = await get(state, "?limit=500");
  assert.equal(data.items.length, 300);
  assert.ok(data.items.every((item) => item.questions_count === 1));

  const reads = state.calls.filter((call) => call.table === "test_questions");
  assert.equal(reads.length, 3, "по одному запросу на пачку из 120 тестов (связи короткие — одна страница)");
  assert.ok(reads.every((call) => !call.head), "head-счёт на каждую пачку больше не нужен");
  assert.ok(reads.every((call) => call.inFilter.values.length <= 120), "пачки по-прежнему не больше 120 id");
  assert.ok(reads.every((call) => call.range[0] === 0), "короткая первая страница сразу закрывает пачку, лишних страниц нет");
});

test("B-039: счётчик вопросов по теме не режется на 20 000", async () => {
  const TOPIC = "b2000000-0000-4000-8000-000000000001";
  const rows = [testRow(1, { topic_id: TOPIC })];
  const questionRows = Array.from({ length: 20_500 }, (_, index) => ({
    id: `q${String(index).padStart(6, "0")}`,
    topic_id: TOPIC,
    module_id: null,
    is_published: true,
    archived_at: null,
  }));
  const state = makeDb({ tests: { rows }, questions: { rows: questionRows } });

  const data = await get(state, "");
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].questions_count, 20_500, "счётчик учитывает вопросы сверх прежнего limit(20000)");
  const reads = state.calls.filter((call) => call.table === "questions");
  assert.ok(reads.length > 1, "вопросы читаются страницами, а не одним запросом");
  assert.ok(reads.some((call) => call.range[0] >= 20_000), "последняя страница доходит до конца корпуса");
});

test("B-039: пустой каталог отвечает нулями, а не отсутствием полей", async () => {
  const state = makeDb({ tests: { rows: [] } });
  const data = await get(state, "");
  assert.deepEqual(data.items, []);
  assert.equal(data.total, 0);
  assert.equal(data.has_more, false);
});

test("B-040: chemistry-master читает больше 20 документов и сообщает об остатке", async () => {
  const documents = Array.from({ length: 130 }, (_, index) => chemistryDoc(index + 1));
  const state = makeDb({ chemistry_master_documents: { rows: documents } });

  const page = await get(state, "/chemistry-master?page=1&limit=12");
  assert.equal(page.items.length, 12);
  const read = state.calls.find((call) => call.table === "chemistry_master_documents");
  assert.equal(read.limit, 100, "лимит документов осмысленный, а не 20");
  assert.equal(page.documents.loaded, 100, "запрос читает осмысленный лимит документов, а не 20");
  assert.equal(page.documents.total, 130);
  assert.equal(page.documents.truncated, true);
  assert.equal(page.pagination.total, 100, "total считает задания загруженных документов");
  assert.equal(page.pagination.pages, 9);
  assert.equal(page.pagination.has_more, true);

  const last = await get(state, "/chemistry-master?page=9&limit=12");
  assert.equal(last.pagination.has_more, false);
  assert.equal(last.items.length, 4);
});

test("B-040: chemistry-master без обрезки сообщает truncated=false", async () => {
  const documents = Array.from({ length: 3 }, (_, index) => chemistryDoc(index + 1));
  const state = makeDb({ chemistry_master_documents: { rows: documents } });

  const page = await get(state, "/chemistry-master");
  assert.deepEqual(page.documents, { loaded: 3, total: 3, truncated: false });
  assert.equal(page.pagination.has_more, false);
  assert.equal(page.pagination.total, 3);
});

test("B-040: chemistry-random фильтрует предмет в SQL и видит все его документы", async () => {
  const chemistry = Array.from({ length: 30 }, (_, index) => chemistryDoc(index + 1));
  const physiology = Array.from({ length: 5 }, (_, index) => chemistryDoc(500 + index + 1, "physiology"));
  const state = makeDb({ chemistry_master_documents: { rows: [...physiology, ...chemistry] } });

  const data = await get(state, "/chemistry-random?subject_slug=chemistry_organic_physical");
  assert.equal(data.item.subject_slug, "chemistry_organic_physical");
  assert.equal(data.documents.total, 30);
  assert.equal(data.documents.loaded, 30);
  assert.equal(data.has_more, false);

  const read = state.calls.find((call) => call.table === "chemistry_master_documents");
  assert.equal(
    String(read.equals.subject_slug),
    "chemistry_organic_physical",
    "предмет фильтруется в запросе, а не после выгрузки 20 документов",
  );
});

test("B-040: chemistry-random без документов отвечает EMPTY и нулевым каталогом", async () => {
  const state = makeDb({ chemistry_master_documents: { rows: [] } });
  const data = await get(state, "/chemistry-random");
  assert.equal(data.item, null);
  assert.equal(data.reason, "EMPTY");
  assert.deepEqual(data.documents, { loaded: 0, total: 0, truncated: false });
});

test("B-207: каталог берёт готовый снимок из RPC одним запросом", async () => {
  const state = makeDb({});
  const t1 = testRow(1);
  const t2 = testRow(2);
  const rpcCalls = [];
  state.db.rpc = async (name, args) => {
    rpcCalls.push({ name, args });
    return {
      data: {
        tests: [t1, t2],
        counts: { [t1.id]: 2, [t2.id]: 2 },
        // одинаковый состав — второй тест дубль первого (как в findDuplicateTests)
        sets: { [t1.id]: ["fp-a", "fp-b"], [t2.id]: ["fp-a", "fp-b"] },
        truncated: false,
      },
      error: null,
    };
  };

  const data = await get(state, "?limit=500");
  assert.equal(data.items.length, 2);
  assert.ok(data.items.every((item) => item.questions_count === 2));
  const byId = new Map(data.items.map((item) => [item.id, item]));
  assert.equal(byId.get(t2.id).duplicate_of, t1.id, "дубль банка вычислен из sets RPC");
  assert.equal(byId.get(t1.id).duplicate_of, null);
  assert.equal(rpcCalls.length, 1, "один RPC-вызов на снимок");
  assert.equal(rpcCalls[0].name, "medbiohim_tests_catalog_snapshot");
  assert.equal(rpcCalls[0].args.p_subject_id, null);
  assert.equal(
    state.calls.filter((call) => ["tests", "test_questions", "questions"].includes(call.table)).length,
    0,
    "при живом RPC таблицы каталога не читаются",
  );
});

test("B-207: без RPC-функции каталог откатывается на постраничный путь", async () => {
  const rows = [testRow(1), testRow(2)];
  const state = makeDb({ tests: { rows }, test_questions: { rows: [] } });
  state.db.rpc = async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });

  const data = await get(state, "");
  assert.equal(data.items.length, 2);
  assert.ok(state.calls.some((call) => call.table === "tests"), "сработал запасной путь чтения таблиц");
});

test("B-203: повторный каталог в пределах TTL не перечитывает tests", async () => {
  const rows = [testRow(1), testRow(2)];
  const state = makeDb({ tests: { rows } });
  const { resetTestsCatalogCache } = await import("../src/routes/tests/catalog-snapshot.ts");
  resetTestsCatalogCache();
  const app = await composeApp(state);
  const reads = () => state.queries.filter((name) => name === "tests").length;

  const first = await (await app.request("/api/v1/tests", {}, {})).json();
  const afterFirst = reads();
  const second = await (await app.request("/api/v1/tests", {}, {})).json();

  assert.equal(first.data.items.length, 2);
  assert.deepEqual(second.data.items.map((item) => item.id), first.data.items.map((item) => item.id));
  assert.ok(afterFirst > 0, "первый запрос читает таблицу tests");
  assert.equal(reads(), afterFirst, "второй запрос той же страницы берёт каталог из кэша");
});

test("wave57-F: при готовом subject_id slug не резолвится запросом subjects", async () => {
  const SUBJECT = "55555555-5555-4555-8555-555555555555";
  const OTHER = "66666666-6666-4666-8666-666666666666";
  const rows = [
    testRow(1, { subject_id: SUBJECT }),
    testRow(2, { subject_id: OTHER }),
  ];
  const state = makeDb({
    subjects: {
      rows: [{ id: SUBJECT, slug: "physiology", specialty_slug: "", is_active: true, course_number: 2, semester: 3 }],
    },
    tests: { rows },
  });

  const data = await get(state, `?subject_id=${SUBJECT}&subject_slug=physiology`);
  assert.equal(data.items.length, 1, "каталог ограничен subject_id из query");
  assert.equal(data.items[0].subject_id, SUBJECT);
  assert.ok(
    !state.calls.some((call) => call.table === "subjects" && call.equals.slug),
    "slug-запрос subjects не выполняется, когда subject_id уже UUID",
  );
  assert.ok(
    state.calls.some((call) => call.table === "subjects" && call.inFilter?.column === "id"),
    "гейт специальности по-прежнему читает subjects по id",
  );
});
