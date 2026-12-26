/**
 * B-258: страница /journal обещала отправку отметки «материал открыт», но
 * никакого запроса не делала. Отметку принимает уже существующий маршрут
 * `POST /api/v1/materials/:id/open` (material_views, upsert по
 * (user_id, material_id), RLS owner-only), поэтому новый маршрут не заводится:
 * тест фиксирует его контракт и то, что страница действительно его вызывает.
 *
 * Проверки:
 *  - валидный запрос пишет одну строку в material_views идемпотентным upsert;
 *  - повторный вызов не создаёт вторую строку;
 *  - пустой/чужой формат id и неопубликованный материал отвергаются без записи;
 *  - аноним получает 401;
 *  - страница /journal читает материал из ссылки, отправляет отметку один раз,
 *    показывает состояние и не обещает того, чего не делает.
 *
 * Auth-хелпер и клиент Supabase подменяются на фейковые (как в остальных
 * контрактных тестах workers/api/test): реальная БД в тестах не участвует.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" };
const MATERIAL = "22222222-2222-4222-8222-222222222222";
const DRAFT = "33333333-3333-4333-8333-333333333333";
const TOKEN = "student-token";

const SUPABASE_STUB = `
const state = () => globalThis.__MBH_JOURNAL_TEST__;
export function createUserClient() { return state().db; }
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() { return null; }
export function createServiceClient() { return null; }
export async function verifyBearerUser(env, authorization) {
  const current = state();
  if (!current) return null;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  if (!token || !current.tokens.includes(token)) return null;
  return { user: current.user, accessToken: token };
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
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/** Мини-двойник Supabase: только цепочки, которые реально использует маршрут. */
function fakeDb({ published = [MATERIAL], readFails = false } = {}) {
  const state = {
    user: USER,
    tokens: [TOKEN],
    reads: [],
    writes: [],
    /** Эмуляция первичного ключа material_views (user_id, material_id). */
    views: new Map(),
  };
  state.db = {
    from(name) {
      const filters = {};
      const query = {
        select() { return query; },
        eq(column, value) { filters[column] = value; return query; },
        in() { return query; },
        order() { return query; },
        limit() { return query; },
        maybeSingle() {
          state.reads.push({ table: name, filters: { ...filters } });
          if (name !== "materials") return Promise.resolve({ data: null, error: null });
          if (readFails) return Promise.resolve({ data: null, error: { code: "42P01", message: "relation does not exist" } });
          const found = published.includes(String(filters.id)) && filters.is_published === true;
          return Promise.resolve({ data: found ? { id: String(filters.id) } : null, error: null });
        },
        upsert(payload, options) {
          state.writes.push({ table: name, payload, options });
          if (name === "material_views") {
            const key = `${payload.user_id}:${payload.material_id}`;
            state.views.set(key, { ...(state.views.get(key) || {}), ...payload });
          }
          return Promise.resolve({ error: null });
        },
      };
      return query;
    },
  };
  return state;
}

async function composeApp(state) {
  globalThis.__MBH_JOURNAL_TEST__ = state;
  const { registerOpenRoutes } = await import("../src/routes/materials/04-open.ts");
  const materials = new Hono();
  registerOpenRoutes(materials);
  const app = new Hono();
  app.route("/api/v1/materials", materials);
  return app;
}

function markRequest(materialId, { token = TOKEN, body = "{}" } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { method: "POST", headers, body };
}

test("валидный запрос: отметка пишется в material_views идемпотентным upsert", async () => {
  const state = fakeDb();
  const app = await composeApp(state);

  const response = await app.request(`/api/v1/materials/${MATERIAL}/open`, markRequest(MATERIAL));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.material_id, MATERIAL);
  assert.equal(body.data.opened, true);

  assert.equal(state.writes.length, 1, "ровно одна запись");
  const [write] = state.writes;
  assert.equal(write.table, "material_views");
  assert.deepEqual(write.options, { onConflict: "user_id,material_id" });
  assert.equal(write.payload.user_id, USER.id, "отметка принадлежит текущему пользователю");
  assert.equal(write.payload.material_id, MATERIAL);
  assert.match(String(write.payload.opened_at), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, "время отметки в ISO");
  assert.equal(state.views.size, 1);
});

test("повторный вызов идемпотентен: одна строка на (user_id, material_id)", async () => {
  const state = fakeDb();
  const app = await composeApp(state);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await app.request(`/api/v1/materials/${MATERIAL}/open`, markRequest(MATERIAL));
    assert.equal(response.status, 200, `попытка ${attempt + 1}`);
    const body = await response.json();
    assert.equal(body.ok, true);
  }

  assert.equal(state.views.size, 1, "дублей material_views нет");
  assert.equal(state.writes.length, 3, "каждый вызов — upsert по тому же ключу");
});

test("пустой и чужой формат id отвергаются до записи", async () => {
  const state = fakeDb();
  const app = await composeApp(state);

  // Пустой сегмент пути маршруту не соответствует вовсе — запись не начинается.
  const empty = await app.request("/api/v1/materials//open", markRequest(""));
  assert.equal(empty.status, 404, "пустой id не попадает в маршрут");

  for (const bad of ["journal", "12345", "%20", "00000000-0000-0000-0000-000000000000"]) {
    const response = await app.request(`/api/v1/materials/${bad}/open`, markRequest(bad));
    assert.equal(response.status, 400, `id «${bad}» должен быть отвергнут`);
    const body = await response.json();
    assert.equal(body.error.code, "VALIDATION_ERROR", `id «${bad}»`);
  }
  assert.equal(state.writes.length, 0, "невалидный id не доходит до БД");
});

test("пустое тело про запись не решает: валидация идёт по id из пути", async () => {
  const state = fakeDb();
  const app = await composeApp(state);

  const withEmptyBody = await app.request(`/api/v1/materials/${MATERIAL}/open`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
  });
  assert.equal(withEmptyBody.status, 200);
  assert.equal(state.views.size, 1);

  const withBodyValue = await app.request(
    `/api/v1/materials/${MATERIAL}/open`,
    markRequest(MATERIAL, { body: JSON.stringify({ material_id: "", date: "not-a-date" }) }),
  );
  assert.equal(withBodyValue.status, 200, "тело не влияет на отметку: id берётся из пути");
  assert.equal(state.views.size, 1, "по-прежнему одна строка");
});

test("неопубликованный или несуществующий материал: 404 и без записи", async () => {
  const state = fakeDb({ published: [MATERIAL] });
  const app = await composeApp(state);

  const response = await app.request(`/api/v1/materials/${DRAFT}/open`, markRequest(DRAFT));
  assert.equal(response.status, 404);
  const body = await response.json();
  assert.equal(body.error.code, "NOT_FOUND");
  assert.equal(state.writes.length, 0);
});

test("сбой чтения БД: 503 и без записи", async () => {
  const state = fakeDb({ readFails: true });
  const app = await composeApp(state);

  const response = await app.request(`/api/v1/materials/${MATERIAL}/open`, markRequest(MATERIAL));
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error.code, "DB_UNAVAILABLE");
  assert.equal(state.writes.length, 0);
});

test("аноним получает 401 и ничего не пишет", async () => {
  const state = fakeDb();
  const app = await composeApp(state);

  const anonymous = await app.request(`/api/v1/materials/${MATERIAL}/open`, markRequest(MATERIAL, { token: null }));
  assert.equal(anonymous.status, 401);
  assert.equal((await anonymous.json()).error.code, "UNAUTHORIZED");

  const foreign = await app.request(`/api/v1/materials/${MATERIAL}/open`, markRequest(MATERIAL, { token: "unknown-token" }));
  assert.equal(foreign.status, 401);

  assert.equal(state.writes.length, 0, "анонимный запрос не пишет отметку");
});

test("маршрут уже смонтирован в воркере и защищён auth", async () => {
  const route = await readFile(new URL("../src/routes/materials/04-open.ts", import.meta.url), "utf8");
  assert.match(route, /\.post\("\/:id\/open", requireAuth/);
  assert.match(route, /\.from\("material_views"\)\.upsert\(/);
  assert.match(route, /onConflict: "user_id,material_id"/);
  assert.match(route, /\.eq\("is_published", true\)/, "отметить можно только опубликованный материал");

  const index = await readFile(new URL("../src/index.ts", import.meta.url), "utf8");
  assert.match(index, /v1\.route\("\/materials", gatedModule\("library", materials\)\)/);
});

test("B-258: страница /journal действительно отправляет отметку", async () => {
  const page = await readFile(new URL("../../../src/app/journal/page.tsx", import.meta.url), "utf8");

  // Материал приходит ссылкой из плана темы, а не выдумывается на клиенте.
  assert.match(page, /new URLSearchParams\(window\.location\.search\)\.get\("material"\)/);
  assert.match(page, /MATERIAL_ID_RE\.test\(fromUrl\)/);
  // Отправка — существующим клиентом, ровно один раз на материал.
  assert.match(page, /import \{[^}]*markMaterialOpened[^}]*\} from "@\/lib\/api"/);
  assert.match(page, /await markMaterialOpened\(materialId\)/);
  assert.match(page, /markAttempts\.current\.has\(materialId\)/);
  // Состояния «отмечено / не отмечено / повторить» и отсутствие вечного спиннера.
  assert.match(page, /status: "marked"/);
  assert.match(page, /status: "skipped"/);
  assert.match(page, /status: "failed"/);
  assert.match(page, /Повторить/);
  assert.match(page, /sendMark\(mark\.materialId, true\)/);
  // Старое обещание, которое ничего не отправляло, убрано.
  assert.doesNotMatch(page, /На сервер можно отправить только отметку/);
  // Ошибка отметки не блокирует OCR: отправка живёт в своём try/catch.
  assert.match(page, /catch \{\s*setMark\(\{ status: "failed"/);
});
