/**
 * Ф5-01: попытка коллоквиума сохраняется на сервере, повтор не создаёт дубль.
 *
 * Сеть и Supabase не нужны: `createColloquiumRouter` получает подменённое
 * хранилище, поэтому проверяются контракт маршрута, идемпотентность и
 * изоляция истории по пользователю.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createColloquiumRouter, indexDataset } from "../src/routes/colloquium.ts";
import { fail } from "../src/lib/response.ts";

const DATA = indexDataset({
  questions: [
    { id: 1, topic: "membrane", title: "Мембрана", answer: "Мембрана из фосфолипидов и белков.", simple: "", keyPoints: [], traps: [] },
  ],
  tasks: [],
});

const authAs = (id = "u-1") => async (c, next) => {
  c.set("user", { id });
  await next();
};

function memoryStore() {
  const rows = [];
  let counter = 0;
  return {
    rows,
    async save(input) {
      const existing = rows.find(
        (row) => row.userId === input.userId && row.idempotencyKey === input.idempotencyKey,
      );
      if (existing) return { attempt: existing.attempt, deduplicated: true };
      counter += 1;
      const attempt = {
        id: `attempt-${counter}`,
        questionId: input.questionId,
        kind: input.kind,
        transcript: input.transcript,
        verdict: input.verdict,
        score: input.score,
        provider: input.provider,
        idempotencyKey: input.idempotencyKey,
        createdAt: new Date(2026, 11, 6, 12, counter).toISOString(),
      };
      rows.push({ userId: input.userId, idempotencyKey: input.idempotencyKey, attempt });
      return { attempt, deduplicated: false };
    },
    async list(userId, query) {
      return rows
        .filter((row) => row.userId === userId)
        .map((row) => row.attempt)
        .filter((attempt) => (query.kind ? attempt.kind === query.kind : true))
        .filter((attempt) => (query.questionId ? attempt.questionId === query.questionId : true))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, query.limit);
    },
  };
}

const post = (app, path, body) =>
  app.request(
    path,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    {},
  );
const get = (app, path) => app.request(path, { method: "GET" }, {});
const json = async (response) => JSON.parse(await response.text());

const router = (options = {}) =>
  createColloquiumRouter({ data: DATA, auth: authAs(), ...options });

const attempt = (overrides = {}) => ({
  questionId: 1,
  kind: "question",
  transcript: "Мембрана состоит из фосфолипидов и белков",
  verdict: "pass",
  score: 88,
  provider: "rules",
  idempotencyKey: "key-1",
  ...overrides,
});

test("POST /attempts: попытка сохраняется, score приводится к 0..1", async () => {
  const store = memoryStore();
  const app = router({ attempts: store });
  const response = await post(app, "/attempts", attempt());
  assert.equal(response.status, 200);
  const body = await json(response);
  assert.equal(body.ok, true);
  assert.equal(body.data.deduplicated, false);
  assert.equal(body.data.attempt.questionId, 1);
  assert.equal(body.data.attempt.verdict, "pass");
  assert.equal(body.data.attempt.score, 0.88);
  assert.equal(store.rows.length, 1);
});

test("повторный запрос с тем же ключом не создаёт вторую попытку", async () => {
  const store = memoryStore();
  const app = router({ attempts: store });
  const first = await json(await post(app, "/attempts", attempt()));
  const second = await json(await post(app, "/attempts", attempt()));

  assert.equal(second.data.deduplicated, true);
  assert.equal(second.data.attempt.id, first.data.attempt.id);
  assert.equal(store.rows.length, 1, "в хранилище ровно одна попытка");
});

test("без ключа одинаковый ответ получает детерминированный ключ", async () => {
  const store = memoryStore();
  const app = router({ attempts: store });
  await post(app, "/attempts", attempt({ idempotencyKey: undefined }));
  await post(app, "/attempts", attempt({ idempotencyKey: undefined }));
  assert.equal(store.rows.length, 1);
  assert.match(store.rows[0].attempt.idempotencyKey, /^auto:[0-9a-f]+$/);
});

test("GET /attempts: своя история, чужая не видна, фильтры и limit", async () => {
  const store = memoryStore();
  const app = router({ attempts: store });
  await post(app, "/attempts", attempt({ idempotencyKey: "a" }));
  await post(app, "/attempts", attempt({ idempotencyKey: "b", verdict: "partial", score: 40 }));
  await post(app, "/attempts", attempt({ idempotencyKey: "c", questionId: 2, kind: "task" }));

  const mine = await json(await get(app, "/attempts?limit=10"));
  assert.equal(mine.data.attempts.length, 3);
  assert.ok(mine.data.attempts[0].createdAt >= mine.data.attempts[1].createdAt, "новые сверху");

  const filtered = await json(await get(app, "/attempts?kind=task&questionId=2"));
  assert.equal(filtered.data.attempts.length, 1);
  assert.equal(filtered.data.attempts[0].kind, "task");

  const stranger = createColloquiumRouter({ data: DATA, auth: authAs("u-2"), attempts: store });
  const foreign = await json(await get(stranger, "/attempts"));
  assert.equal(foreign.data.attempts.length, 0, "чужая история не отдаётся");
});

test("валидация: пустой ответ, чужой verdict, битый ключ — 422", async () => {
  const app = router({ attempts: memoryStore() });
  assert.equal((await post(app, "/attempts", attempt({ transcript: "  " }))).status, 422);
  assert.equal((await post(app, "/attempts", attempt({ verdict: "отлично" }))).status, 422);
  assert.equal((await post(app, "/attempts", attempt({ kind: "exam" }))).status, 422);
  assert.equal((await post(app, "/attempts", attempt({ questionId: 0 }))).status, 422);
  assert.equal((await post(app, "/attempts", attempt({ idempotencyKey: "ключ с пробелом" }))).status, 422);
  assert.equal((await get(app, "/attempts?kind=exam")).status, 422);
});

test("guard: без пользователя — 401 на запись и чтение", async () => {
  const unauthorized = async (c) => {
    const { body, status } = fail("UNAUTHORIZED", "Требуется авторизация", 401, "test");
    return c.json(body, status);
  };
  const app = createColloquiumRouter({ data: DATA, auth: unauthorized, attempts: memoryStore() });
  assert.equal((await post(app, "/attempts", attempt())).status, 401);
  assert.equal((await get(app, "/attempts")).status, 401);
});

test("миграция: уникальный ключ идемпотентности и RLS на чтение", async () => {
  const sql = await readFile(
    new URL("../../../database/migrations/20261206180000_colloquium_attempts.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /create table if not exists public\.colloquium_attempts/);
  assert.match(sql, /create unique index if not exists colloquium_attempts_idempotency_idx/);
  assert.match(sql, /\(user_id, idempotency_key\)/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /using \(user_id = auth\.uid\(\)\)/);
  assert.match(sql, /revoke insert, update, delete on public\.colloquium_attempts from authenticated/);
  assert.match(sql, /kind in \('question','task'\)/);
});
