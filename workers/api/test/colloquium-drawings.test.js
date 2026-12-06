/**
 * Ф5-05: схема коллоквиума хранится на сервере и видна на втором устройстве.
 *
 * Хранилище подменяется фикстурой: проверяются контракт маршрута, upsert,
 * владение строкой и лимит размера изображения. Реальный Supabase не нужен.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createColloquiumRouter, indexDataset, MAX_IMAGE_BYTES } from "../src/routes/colloquium.ts";
import { fail } from "../src/lib/response.ts";

const DATA = indexDataset({ questions: [{ id: 1, title: "q", answer: "a" }], tasks: [] });
const IMAGE = `data:image/png;base64,${Buffer.alloc(400, 7).toString("base64")}`;

const authAs = (id = "u-1") => async (c, next) => {
  c.set("user", { id });
  await next();
};

function memoryStore() {
  const rows = new Map();
  const key = (userId, questionId, kind) => `${userId}:${questionId}:${kind}`;
  return {
    rows,
    async put(input) {
      const record = {
        questionId: input.questionId,
        kind: input.kind,
        image: input.image,
        updatedAt: new Date().toISOString(),
      };
      rows.set(key(input.userId, input.questionId, input.kind), record);
      return record;
    },
    async get(userId, questionId, kind) {
      return rows.get(key(userId, questionId, kind)) ?? null;
    },
    async remove(userId, questionId, kind) {
      rows.delete(key(userId, questionId, kind));
    },
  };
}

const request = (app, path, method, body) =>
  app.request(
    path,
    {
      method,
      ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    },
    {},
  );
const json = async (response) => JSON.parse(await response.text());

const router = (options = {}) => createColloquiumRouter({ data: DATA, auth: authAs(), ...options });

test("PUT /drawings: сохранение и повторный upsert без второй строки", async () => {
  const store = memoryStore();
  const app = router({ drawings: store });

  const first = await request(app, "/drawings", "PUT", { questionId: 1, kind: "question", image: IMAGE });
  assert.equal(first.status, 200);
  assert.equal((await json(first)).data.drawing.image, IMAGE);
  assert.equal(store.rows.size, 1);

  const replacement = `data:image/png;base64,${Buffer.alloc(500, 9).toString("base64")}`;
  await request(app, "/drawings", "PUT", { questionId: 1, kind: "question", image: replacement });
  assert.equal(store.rows.size, 1, "черновик обновляется, а не дублируется");
  const loaded = await json(await request(app, "/drawings/1?kind=question", "GET"));
  assert.equal(loaded.data.drawing.image, replacement);
});

test("GET /drawings: своя схема видна, чужая — null", async () => {
  const store = memoryStore();
  const app = router({ drawings: store });
  await request(app, "/drawings", "PUT", { questionId: 4, kind: "task", image: IMAGE });

  const mine = await json(await request(app, "/drawings/4?kind=task", "GET"));
  assert.equal(mine.data.drawing.kind, "task");
  assert.equal(mine.data.drawing.questionId, 4);

  const stranger = createColloquiumRouter({ data: DATA, auth: authAs("u-2"), drawings: store });
  const foreign = await json(await request(stranger, "/drawings/4?kind=task", "GET"));
  assert.equal(foreign.data.drawing, null, "чужой рисунок не отдаётся");
});

test("DELETE /drawings: очистка холста", async () => {
  const store = memoryStore();
  const app = router({ drawings: store });
  await request(app, "/drawings", "PUT", { questionId: 2, image: IMAGE });
  const removed = await request(app, "/drawings/2", "DELETE");
  assert.equal(removed.status, 200);
  assert.equal(store.rows.size, 0);
});

test("валидация: битый номер, kind и слишком большая картинка — 422", async () => {
  const app = router({ drawings: memoryStore() });
  assert.equal((await request(app, "/drawings", "PUT", { questionId: 0, image: IMAGE })).status, 422);
  assert.equal((await request(app, "/drawings", "PUT", { questionId: 1, kind: "exam", image: IMAGE })).status, 422);
  assert.equal((await request(app, "/drawings", "PUT", { questionId: 1, image: "" })).status, 422);
  const huge = `data:image/png;base64,${Buffer.alloc(MAX_IMAGE_BYTES + 4096, 1).toString("base64")}`;
  const response = await request(app, "/drawings", "PUT", { questionId: 1, image: huge });
  assert.equal(response.status, 422);
  assert.match((await json(response)).error.message, /слишком большой/i);
  assert.equal((await request(app, "/drawings/abc", "GET")).status, 422);
});

test("guard: без пользователя — 401 на всех методах", async () => {
  const unauthorized = async (c) => {
    const { body, status } = fail("UNAUTHORIZED", "Требуется авторизация", 401, "test");
    return c.json(body, status);
  };
  const app = createColloquiumRouter({ data: DATA, auth: unauthorized, drawings: memoryStore() });
  assert.equal((await request(app, "/drawings", "PUT", { questionId: 1, image: IMAGE })).status, 401);
  assert.equal((await request(app, "/drawings/1", "GET")).status, 401);
  assert.equal((await request(app, "/drawings/1", "DELETE")).status, 401);
});

test("миграция: одна схема на пользователя и вопрос, RLS на чтение", async () => {
  const sql = await readFile(
    new URL("../../../database/migrations/20261206200000_colloquium_drawings.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /create table if not exists public\.colloquium_drawings/);
  assert.match(sql, /unique \(user_id, question_id, kind\)/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /using \(user_id = auth\.uid\(\)\)/);
  assert.match(sql, /revoke insert, update, delete on public\.colloquium_drawings from authenticated/);
  assert.match(sql, /check \(length\(data_url\) between 32 and 2000000\)/);
});
