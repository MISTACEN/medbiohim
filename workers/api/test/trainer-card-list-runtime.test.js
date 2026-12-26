/**
 * pack-175 — рантайм-тест списка админских карточек тренажёра
 * (`GET /admin/trainer-cards` в `src/routes/admin/trainer-cards.ts`).
 *
 * Статический `trainer-card-v2.test.js` проверяет исходник регулярками, но не
 * исполняет ветки `count: "exact"`, `.range()`, `q`-поиска и зажима
 * limit/offset. Здесь мы монтируем настоящий `registerTrainerCards` на Hono и
 * подменяем только край `lib/supabase.ts` (bearer-проверка и клиент) — база
 * отвечает как PostgREST: `head + count: "exact"` отдаёт `{ data: null, count }`,
 * остальные цепочки — строки с учётом `.eq()`, `.order()`, `.limit()`,
 * `.range()`.
 *
 * Run: node --test test/trainer-card-list-runtime.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

import { Hono } from "hono";

const ADMIN = { id: "22222222-2222-4222-8222-222222222222", email: "admin@example.test" };
const MODERATOR = { id: "44444444-4444-4444-8444-444444444444", email: "moderator@example.test" };
const TEACHER = { id: "33333333-3333-4333-8333-333333333333", email: "teacher@example.test" };

const TOKENS = {
  "admin-token": { user: ADMIN, roles: ["admin"] },
  "moderator-token": { user: MODERATOR, roles: ["moderator"] },
  "teacher-token": { user: TEACHER, roles: ["teacher"] },
};
const ADMIN_TOKEN = "admin-token";

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_CARD_LIST__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const entry = state.tokens[token];
  if (!entry) return null;
  return { user: entry.user, accessToken: token };
}
export function createUserClient() {
  return globalThis.__MBH_CARD_LIST__.db;
}
export function createServiceClient() {
  return null;
}
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() {
  return null;
}
export function isConfigured() {
  return true;
}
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
    if (url.endsWith(".json")) {
      const text = readFileSync(fileURLToPath(url), "utf8");
      return { format: "module", source: `export default ${text};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/* — Фикстура строк trainer_feed_cards (как их отдаёт PostgREST с join) — */

const LIST_COLUMNS_FRAGMENTS = ["source_key", "is_archived", "subject_slug", "trainer_card_images(id)"];

function makeRows() {
  return [
    {
      id: "card-1",
      subject_slug: "histology",
      mode_set: "preparation",
      is_published: true,
      is_archived: false,
      source_key: "bank/liver-1.jpg",
      created_at: "2026-01-06T00:00:00Z",
      preparation: { name: "Печень", organ: "Печень" },
      trainer_card_images: [{ id: "img-1" }, { id: "img-2" }],
    },
    {
      id: "card-2",
      subject_slug: "histology",
      mode_set: "electronogram",
      is_published: false,
      is_archived: true,
      source_key: null,
      created_at: "2026-01-05T00:00:00Z",
      preparation: { name: "Почка", organ: "Почка" },
      trainer_card_images: [],
    },
    {
      id: "card-3",
      subject_slug: "histology",
      mode_set: "preparation",
      is_published: true,
      is_archived: false,
      source_key: "bank/liver-2.jpg",
      created_at: "2026-01-04T00:00:00Z",
      preparation: { name: "Печень — жировая дистрофия", organ: "Печень" },
      trainer_card_images: [{ id: "img-3" }],
    },
    {
      id: "card-4",
      subject_slug: "histology",
      mode_set: "preparation",
      is_published: true,
      is_archived: false,
      source_key: "bank/spleen.jpg",
      created_at: "2026-01-03T00:00:00Z",
      preparation: { name: "Селезёнка", organ: "Селезёнка" },
      trainer_card_images: [],
    },
    {
      id: "card-5",
      subject_slug: "histology",
      mode_set: "preparation",
      is_published: true,
      is_archived: false,
      source_key: "bank/liver-3.jpg",
      created_at: "2026-01-02T00:00:00Z",
      // Название без точного вхождения «печень», а орган — с ним: поиск
      // обязан находить карточку и по органу.
      preparation: { name: "Цирроз печени", organ: "Печень" },
      trainer_card_images: [],
    },
    {
      id: "card-6",
      subject_slug: "biology",
      mode_set: "preparation",
      is_published: true,
      is_archived: false,
      source_key: "bank/other.jpg",
      created_at: "2026-01-01T00:00:00Z",
      preparation: { name: "Печень (другой предмет)", organ: "Печень" },
      trainer_card_images: [],
    },
  ];
}

/* — Фейковый клиент Supabase: цепочки PostgREST без сети — */

class FakeQuery {
  constructor(table, state) {
    this.table = table;
    this.state = state;
    this.columns = null;
    this.options = null;
    this.filters = [];
    this.orders = [];
    this.limitValue = null;
    this.rangeArgs = null;
    this.mode = null;
  }
  select(columns, options) {
    this.columns = columns;
    this.options = options ?? null;
    return this;
  }
  eq(column, value) {
    this.filters.push([column, value]);
    return this;
  }
  order(column, options) {
    this.orders.push([column, options ?? null]);
    return this;
  }
  limit(value) {
    this.limitValue = value;
    return this;
  }
  range(from, to) {
    this.rangeArgs = [from, to];
    return this;
  }
  maybeSingle() {
    this.mode = "maybeSingle";
    return this;
  }
  single() {
    this.mode = "single";
    return this;
  }
  execute() {
    const { state } = this;
    const record = {
      table: this.table,
      columns: this.columns,
      options: this.options,
      filters: this.filters,
      orders: this.orders,
      limit: this.limitValue,
      range: this.rangeArgs,
    };
    state.queries.push(record);

    if (this.table === "user_roles") {
      return {
        data: state.roles.map((code) => ({ roles: { code } })),
        error: null,
      };
    }
    if (this.table !== "trainer_feed_cards") {
      return { data: [], error: null };
    }

    const isCountHead = Boolean(this.options && this.options.head === true && this.options.count === "exact");
    const failure = isCountHead ? state.countError : state.listError;
    if (failure) return { data: null, error: failure };

    let rows = state.rows.filter((row) =>
      this.filters.every(([column, value]) => row[column] === value),
    );
    for (const [column, options] of this.orders) {
      const ascending = Boolean(options && options.ascending);
      rows = rows.slice().sort((a, b) => {
        const left = String(a[column] ?? "");
        const right = String(b[column] ?? "");
        if (left === right) return 0;
        return (left < right ? -1 : 1) * (ascending ? 1 : -1);
      });
    }

    if (isCountHead) {
      if (this.mode === "maybeSingle" || this.mode === "single") {
        return { data: null, count: null, error: null };
      }
      const count = state.countOverride !== undefined ? state.countOverride : rows.length;
      return { data: null, count, error: null };
    }

    if (this.limitValue !== null) rows = rows.slice(0, this.limitValue);
    if (this.rangeArgs !== null) {
      const [from, to] = this.rangeArgs;
      rows = rows.slice(from, to + 1);
    }
    if (this.mode === "maybeSingle" || this.mode === "single") {
      return { data: rows[0] ?? null, count: null, error: null };
    }
    return {
      data: rows.map((row) => ({ ...row, trainer_card_images: row.trainer_card_images.slice() })),
      count: null,
      error: null,
    };
  }
  then(onFulfilled, onRejected) {
    return Promise.resolve(this.execute()).then(onFulfilled, onRejected);
  }
}

let routeModulePromise = null;
async function trainerCardsModule() {
  if (!routeModulePromise) routeModulePromise = import("../src/routes/admin/trainer-cards.ts");
  return routeModulePromise;
}

async function setupApp({ rows = makeRows(), countError = null, listError = null, countOverride, roles, token = ADMIN_TOKEN } = {}) {
  const entry = TOKENS[token] || { user: ADMIN, roles: ["admin"] };
  const state = {
    tokens: TOKENS,
    roles: roles ?? entry.roles,
    rows,
    queries: [],
    countError,
    listError,
    ...(countOverride !== undefined ? { countOverride } : {}),
  };
  state.db = {
    from(table) {
      return new FakeQuery(table, state);
    },
  };
  globalThis.__MBH_CARD_LIST__ = state;
  const { registerTrainerCards } = await trainerCardsModule();
  const app = new Hono();
  registerTrainerCards(app);
  return { app, state };
}

async function request(app, path, { token = ADMIN_TOKEN } = {}) {
  const response = await app.request(
    path,
    { headers: { Authorization: `Bearer ${token}` } },
    { APP_ENV: "development" },
  );
  const body = await response.json();
  return { status: response.status, body };
}

const cardQueries = (state) => state.queries.filter((query) => query.table === "trainer_feed_cards");

/* — Тесты — */

test("список без q: total из count, range-срез, source_key и is_archived в элементах", async () => {
  const { app, state } = await setupApp();

  const res = await request(app, "/trainer-cards?subject=histology&limit=2&offset=1");
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);

  const data = res.body.data;
  assert.equal(data.subject, "histology");
  assert.equal(data.limit, 2);
  assert.equal(data.offset, 1);
  assert.equal(data.total, 5, "total — точный count по предмету, а не длина страницы");
  assert.equal(data.items.length, 2, "страница ограничена limit");

  // Страница — rows[1..2] после сортировки created_at desc: card-2, card-3.
  assert.deepEqual(data.items.map((item) => item.id), ["card-2", "card-3"]);

  const archived = data.items[0];
  assert.equal(archived.is_archived, true);
  assert.equal(archived.is_published, false);
  assert.equal(archived.source_key, null);
  assert.equal(archived.mode_set, "electronogram");
  assert.equal(archived.images, 0);

  const active = data.items[1];
  assert.equal(active.is_archived, false);
  assert.equal(active.source_key, "bank/liver-2.jpg");
  assert.equal(active.name, "Печень — жировая дистрофия");
  assert.equal(active.organ, "Печень");
  assert.equal(active.images, 1);

  for (const item of data.items) {
    assert.ok(Object.prototype.hasOwnProperty.call(item, "source_key"), "source_key обязан быть в элементе");
    assert.ok(Object.prototype.hasOwnProperty.call(item, "is_archived"), "is_archived обязан быть в элементе");
  }

  const queries = cardQueries(state);
  assert.equal(queries.length, 2, "без q: отдельный count-запрос и отдельный запрос страницы");

  const countQuery = queries[0];
  assert.equal(countQuery.columns, "id");
  assert.deepEqual(countQuery.options, { count: "exact", head: true });
  assert.deepEqual(countQuery.filters, [["subject_slug", "histology"]]);
  assert.equal(countQuery.range, null, "count-запрос не режется range-ом");

  const pageQuery = queries[1];
  assert.equal(typeof pageQuery.columns, "string");
  for (const fragment of LIST_COLUMNS_FRAGMENTS) {
    assert.ok(pageQuery.columns.includes(fragment), `select списка обязан включать ${fragment}`);
  }
  assert.deepEqual(pageQuery.filters, [["subject_slug", "histology"]]);
  assert.deepEqual(pageQuery.orders, [["created_at", { ascending: false }]]);
  assert.deepEqual(pageQuery.range, [1, 2], "range(offset, offset + limit - 1)");
  assert.equal(pageQuery.options, null, "запрос страницы не просит count/head");
});

test("total берётся из count даже когда страница короче; без count — из длины страницы", async () => {
  {
    const { app } = await setupApp();
    const res = await request(app, "/trainer-cards?subject=histology&limit=100&offset=0");
    assert.equal(res.status, 200);
    assert.equal(res.body.data.total, 5);
    assert.equal(res.body.data.items.length, 5);
  }
  {
    // Если PostgREST не вернул числовой count — честный fallback на длину выборки.
    const { app } = await setupApp({ countOverride: null });
    const res = await request(app, "/trainer-cards?subject=histology&limit=2&offset=0");
    assert.equal(res.status, 200);
    assert.equal(res.body.data.total, 2, "без числового count total = items.length");
  }
  {
    // Чужой предмет не попадает в выборку histology (card-6 — biology).
    const { app } = await setupApp();
    const res = await request(app, "/trainer-cards?subject=biology&limit=20&offset=0");
    assert.equal(res.body.data.total, 1);
    assert.deepEqual(res.body.data.items.map((item) => item.id), ["card-6"]);
  }
});

test("limit зажат в 1..1000, offset — в 0..5000, и range получает уже зажатые значения", async () => {
  const cases = [
    { query: "limit=-5&offset=0", limit: 1, offset: 0, range: [0, 0] },
    { query: "limit=999999&offset=0", limit: 1000, offset: 0, range: [0, 999] },
    { query: "limit=abc&offset=abc", limit: 20, offset: 0, range: [0, 19] },
    { query: "limit=0&offset=0", limit: 20, offset: 0, range: [0, 19] },
    { query: "limit=3&offset=-10", limit: 3, offset: 0, range: [0, 2] },
    { query: "limit=3&offset=99999", limit: 3, offset: 5000, range: [5000, 5002] },
    { query: "limit=5&offset=2", limit: 5, offset: 2, range: [2, 6] },
  ];
  for (const item of cases) {
    const { app, state } = await setupApp();
    const res = await request(app, `/trainer-cards?subject=histology&${item.query}`);
    assert.equal(res.status, 200, item.query);
    assert.equal(res.body.data.limit, item.limit, `limit для ${item.query}`);
    assert.equal(res.body.data.offset, item.offset, `offset для ${item.query}`);
    const page = cardQueries(state)[1];
    assert.deepEqual(page.range, item.range, `range для ${item.query}`);
  }

  {
    // Зажатый offset=5000 уходит в БД как есть, страница пустая, total не врёт.
    const { app } = await setupApp();
    const res = await request(app, "/trainer-cards?subject=histology&limit=3&offset=99999");
    assert.equal(res.body.data.total, 5);
    assert.deepEqual(res.body.data.items, []);
  }
});

test("q-ветка: фильтр по name/organ в JS, total = filtered.length, выборка .limit(1000) без count/range", async () => {
  {
    const { app, state } = await setupApp();
    const res = await request(app, "/trainer-cards?subject=histology&q=%20%D0%9F%D0%B5%D1%87%D0%B5%D0%BD%D1%8C%20&limit=2&offset=0");
    assert.equal(res.status, 200);

    const data = res.body.data;
    // Совпали card-1 (name/organ), card-3 (name/organ) и card-5 (organ);
    // card-6 с «Печень» — другой предмет и в выборку не входит.
    assert.equal(data.total, 3, "q: total — длина отфильтрованного набора");
    assert.equal(data.items.length, 2);
    assert.deepEqual(data.items.map((item) => item.id), ["card-1", "card-3"]);

    const queries = cardQueries(state);
    assert.equal(queries.length, 1, "q-ветка не делает count-запроса");
    const query = queries[0];
    assert.equal(typeof query.columns, "string");
    for (const fragment of LIST_COLUMNS_FRAGMENTS) {
      assert.ok(query.columns.includes(fragment), `select q-ветки обязан включать ${fragment}`);
    }
    assert.deepEqual(query.filters, [["subject_slug", "histology"]]);
    assert.deepEqual(query.orders, [["created_at", { ascending: false }]]);
    assert.equal(query.limit, 1000, "q-ветка читает не больше MAX_LIST_LIMIT строк предмета");
    assert.equal(query.range, null, "q-ветка режет страницу в JS, а не range-ом");
    assert.equal(query.options, null, "q-ветка не запрашивает count");
  }
  {
    // Страница после фильтра: offset=2 отдаёт третий совпавший элемент.
    const { app } = await setupApp();
    const res = await request(app, "/trainer-cards?subject=histology&q=%D0%BF%D0%B5%D1%87%D0%B5%D0%BD%D1%8C&limit=2&offset=2");
    assert.equal(res.body.data.total, 3);
    assert.deepEqual(res.body.data.items.map((item) => item.id), ["card-5"]);
    assert.equal(res.body.data.items[0].organ, "Печень");
    assert.equal(res.body.data.items[0].source_key, "bank/liver-3.jpg");
  }
  {
    // Поиск по органу, которого нет в названии, и по названию без органа.
    const { app } = await setupApp();
    const spleen = await request(app, "/trainer-cards?subject=histology&q=%D1%81%D0%B5%D0%BB%D0%B5%D0%B7%D1%91%D0%BD%D0%BA%D0%B0");
    assert.equal(spleen.body.data.total, 1);
    assert.deepEqual(spleen.body.data.items.map((item) => item.id), ["card-4"]);

    const miss = await request(app, "/trainer-cards?subject=histology&q=%D0%BD%D0%B5%D1%82%D1%83%D1%82%D0%B0%D0%BA%D0%BE%D0%B9");
    assert.equal(miss.body.data.total, 0);
    assert.deepEqual(miss.body.data.items, []);
  }
  {
    // limit/offset в q-ветке тоже зажаты.
    const { app } = await setupApp();
    const res = await request(app, "/trainer-cards?subject=histology&q=%D0%BF%D0%B5%D1%87%D0%B5%D0%BD%D1%8C&limit=999999&offset=-3");
    assert.equal(res.body.data.limit, 1000);
    assert.equal(res.body.data.offset, 0);
    assert.equal(res.body.data.total, 3);
    assert.equal(res.body.data.items.length, 3);
  }
});

test("сбой БД: count/list-ошибка даёт 503, отсутствие таблицы — NOT_MIGRATED", async () => {
  {
    const { app } = await setupApp({ countError: { code: "42P01", message: 'relation "trainer_feed_cards" does not exist' } });
    const res = await request(app, "/trainer-cards?subject=histology");
    assert.equal(res.status, 503);
    assert.equal(res.body.ok, false);
    assert.equal(res.body.error.code, "NOT_MIGRATED");
  }
  {
    const { app } = await setupApp({ countError: { code: "08006", message: "connection failure" } });
    const res = await request(app, "/trainer-cards?subject=histology");
    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, "DB_UNAVAILABLE");
  }
  {
    const { app } = await setupApp({ listError: { code: "08006", message: "connection failure" } });
    const res = await request(app, "/trainer-cards?subject=histology");
    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, "DB_UNAVAILABLE");
  }
  {
    const { app } = await setupApp({ listError: { code: "08006", message: "connection failure" } });
    const res = await request(app, "/trainer-cards?subject=histology&q=%D0%BF%D0%B5%D1%87%D0%B5%D0%BD%D1%8C");
    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, "DB_UNAVAILABLE");
  }
});

test("доступ к списку: admin и moderator — 200, teacher — 403", async () => {
  {
    const { app } = await setupApp({ token: "moderator-token" });
    const res = await request(app, "/trainer-cards?subject=histology", { token: "moderator-token" });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.total, 5);
  }
  {
    const { app } = await setupApp({ token: "teacher-token" });
    const res = await request(app, "/trainer-cards?subject=histology", { token: "teacher-token" });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "FORBIDDEN");
  }
});
