/**
 * QA54-CHANGELOG-HEAVY: GET /api/v1/content-changelog — тяжёлая сводка (24 запроса
 * в Supabase). Тест: второй запрос идёт из кэша Upstash (0 запросов в БД), а
 * устаревший кэш (>5 мин) отдаётся сразу и обновляется фоном (waitUntil).
 *
 * Поднят настоящий Hono-роутер `src/routes/content-changelog.ts`; подменены
 * края: `lib/supabase.ts` (фейковая БД) и `lib/redis.ts` (rateLimit + getRedis).
 *
 * Run: node --test test/content-changelog-cache.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_CHLOG__.db; }
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() { return globalThis.__MBH_CHLOG__.db; }
export function createUserClient() { return globalThis.__MBH_CHLOG__.db; }
export async function verifyBearerUser() { return null; }
export function isConfigured() { return true; }
`;

const REDIS_STUB = `
export async function rateLimit(_env, key) {
  const state = globalThis.__MBH_CHLOG__;
  state.rateCalls.push(key);
  return state.rateAllowed === false
    ? { allowed: false, remaining: 0 }
    : { allowed: true, remaining: 10 };
}
export function getRedis() { return globalThis.__MBH_CHLOG__.redis; }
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
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    if (url.endsWith("/lib/redis.ts")) return { format: "module", source: REDIS_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/** Фейковая БД: цепочка .select/.eq/.is/.gte/.lt/.order/.limit, затем then → {count|data}. */
function makeDb() {
  const log = { count: 0, list: 0 };
  return {
    log,
    from(table) {
      const b = { table, head: false };
      b.select = (_cols, opts) => {
        b.head = Boolean(opts && opts.head);
        return b;
      };
      for (const m of ["eq", "is", "gte", "lt", "order"]) b[m] = () => b;
      b.limit = () => b;
      b.then = (resolve) => {
        if (b.head) {
          log.count += 1;
          resolve({ count: table === "questions" ? 3 : 0, error: null });
        } else {
          log.list += 1;
          resolve({
            data: table === "questions" ? [{ id: "q1", text: "<p>Вопрос дня</p>", created_at: "2026-12-26T00:00:00Z" }] : [],
            error: null,
          });
        }
      };
      return b;
    },
  };
}

function makeRedis() {
  const store = new Map();
  return {
    store,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async set(key, value, options) {
      if (options?.nx && store.has(key)) return null;
      store.set(key, value);
      return "OK";
    },
    async del(key) {
      return store.delete(key) ? 1 : 0;
    },
  };
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: route } = await import("../src/routes/content-changelog.ts");
    const app = new Hono();
    app.route("/", route);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

function setup() {
  const state = { db: makeDb(), redis: makeRedis(), rateCalls: [], rateAllowed: true };
  globalThis.__MBH_CHLOG__ = state;
  return state;
}

const get = (app, path = "/?weeks=1", executionCtx) => app.request(path, { method: "GET" }, {}, executionCtx);

test("content-changelog: первый запрос считает БД, второй — из кэша (0 запросов)", async () => {
  const state = setup();
  const app = await compose();

  const first = await get(app);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("cache-control"), "public, max-age=60, s-maxage=300", "успешный ответ помечен Cache-Control");
  const firstBody = await first.json();
  assert.equal(firstBody.data.weeks.length, 1);
  assert.equal(firstBody.data.weeks[0].counts.questions, 3);
  assert.equal(firstBody.data.weeks[0].items.questions[0].label, "Вопрос дня");
  assert.equal(state.db.log.count, 3, "три count-запроса (questions/tests/materials)");
  assert.equal(state.db.log.list, 3, "три выборки заголовков");
  assert.equal(state.redis.store.size, 1, "сводка положена в кэш");
  assert.equal(state.rateCalls.length, 1, "холодный запрос прошёл rateLimit один раз");
  assert.match(state.rateCalls[0], /^changelog:/);

  const before = { ...state.db.log };
  const second = await get(app);
  assert.equal(second.status, 200);
  assert.equal(second.headers.get("cache-control"), "public, max-age=60, s-maxage=300");
  const secondBody = await second.json();
  assert.deepEqual(secondBody.data.weeks, firstBody.data.weeks, "второй ответ отдаёт ту же сводку");
  assert.deepEqual(state.db.log, before, "повторный запрос не ходил в БД");
  assert.equal(state.rateCalls.length, 1, "свежий кэш не звал rateLimit повторно");
});

test("content-changelog: свежий кэш НЕ вызывает rateLimit и не ходит в БД", async () => {
  const state = setup();
  const app = await compose();

  const first = await get(app);
  assert.equal(first.status, 200);
  await first.json();
  assert.equal(state.rateCalls.length, 1, "холодный запрос прошёл rateLimit");
  const dbBefore = { ...state.db.log };

  // Лимит «исчерпан»: свежий кэш всё равно отвечает 200 — rateLimit не зовётся.
  state.rateAllowed = false;
  const second = await get(app);
  assert.equal(second.status, 200);
  const body = await second.json();
  assert.equal(body.data.weeks[0].counts.questions, 3);
  assert.equal(second.headers.get("cache-control"), "public, max-age=60, s-maxage=300");
  assert.equal(state.rateCalls.length, 1, "счётчик rateLimit не вырос на свежем кэше");
  assert.deepEqual(state.db.log, dbBefore, "свежий кэш не ходил в БД");
});

test("content-changelog: устаревший кэш отдаётся сразу, обновление — фоном (waitUntil)", async () => {
  const state = setup();
  const app = await compose();

  await (await get(app)).json();
  // Состарим кэш: старше 5 минут.
  const [key, raw] = [...state.redis.store.entries()][0];
  const cached = JSON.parse(raw);
  cached.at = Date.now() - 10 * 60 * 1000;
  cached.weeks[0].counts.questions = 999; // маркер «старой» версии
  state.redis.store.set(key, JSON.stringify(cached));
  const before = { ...state.db.log };

  // REVIEW54: передаём настоящий executionCtx — проверяем именно waitUntil,
  // а не fallback «void refresh» (раньше тест этого не различал).
  const waits = [];
  const stale = await get(app, "/?weeks=1", { waitUntil(promise) { waits.push(promise); } });
  assert.equal(stale.status, 200);
  assert.equal(stale.headers.get("cache-control"), "public, max-age=60, s-maxage=300");
  assert.equal(state.rateCalls.length, 2, "устаревший кэш проходит rateLimit как раньше");
  const body = await stale.json();
  assert.equal(body.data.weeks[0].counts.questions, 999, "сразу отдана старая версия, без ожидания БД");
  assert.equal(body.data.generated_at, new Date(cached.at).toISOString(), "generated_at — время снимка кэша, а не now");
  assert.equal(waits.length, 1, "пересчёт передан в executionCtx.waitUntil");

  await waits[0];
  assert.equal(state.db.log.count, before.count + 3, "фон пересчитал сводку");
  const refreshed = JSON.parse(state.redis.store.get(key));
  assert.equal(refreshed.weeks[0].counts.questions, 3, "кэш обновлён свежей версией");
  assert.equal(state.redis.store.has(`${key}:lock`), false, "lock снят после пересчёта");
});

test("content-changelog: без Redis (getRedis → null) работает как раньше", async () => {
  const state = setup();
  state.redis = null;
  const app = await compose();
  const response = await get(app);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.weeks[0].counts.questions, 3);
  assert.ok(state.db.log.count >= 3);
  assert.equal(state.rateCalls.length, 1, "без Redis запрос по-прежнему проходит rateLimit");
});

test("REVIEW54: lock (SET NX) не даёт двум запросам запустить два пересчёта", async () => {
  const state = setup();
  const app = await compose();
  await (await get(app)).json();
  const [key, raw] = [...state.redis.store.entries()][0];
  const cached = JSON.parse(raw);
  cached.at = Date.now() - 10 * 60 * 1000;
  state.redis.store.set(key, JSON.stringify(cached));
  // Кто-то уже держит lock — фоновый пересчёт не запускается.
  state.redis.store.set(`${key}:lock`, "1");
  const before = { ...state.db.log };
  const waits = [];
  const response = await get(app, "/?weeks=1", { waitUntil(promise) { waits.push(promise); } });
  assert.equal(response.status, 200);
  assert.equal(waits.length, 0, "при занятом lock waitUntil не вызывается");
  assert.deepEqual(state.db.log, before, "лишних запросов в БД нет");
});

test("content-changelog: устаревший кэш без лимита — 429 без Cache-Control, БД не трогаем", async () => {
  const state = setup();
  const app = await compose();
  await (await get(app)).json();
  const [key, raw] = [...state.redis.store.entries()][0];
  const cached = JSON.parse(raw);
  cached.at = Date.now() - 10 * 60 * 1000;
  state.redis.store.set(key, JSON.stringify(cached));
  state.rateAllowed = false;
  const before = { ...state.db.log };
  const waits = [];
  const response = await get(app, "/?weeks=1", { waitUntil(promise) { waits.push(promise); } });
  assert.equal(response.status, 429);
  const body = await response.json();
  assert.equal(body.error.code, "RATE_LIMITED");
  assert.equal(response.headers.get("cache-control"), null, "429 не кэшируется");
  assert.equal(waits.length, 0, "фоновый пересчёт не запущен");
  assert.deepEqual(state.db.log, before, "в БД не ходили");
});
