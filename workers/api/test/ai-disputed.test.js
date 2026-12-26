/**
 * Тест У-503 (очередь ручной проверки спорных вопросов) и проверок ИИ / бриджа.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const read = (relative) => readFile(path.join(ROOT, relative), "utf8");

test("У-503: маршрут спорных вопросов смонтирован и защищён", async () => {
  const disputedSource = await read("workers/api/src/routes/ai/disputed.ts");
  assert.ok(disputedSource.includes('disputed.post("/disputed"'));
  assert.ok(disputedSource.includes('disputed.get("/disputed"'));
  assert.ok(disputedSource.includes("disputed_question_queue"));
  assert.ok(disputedSource.includes("requireAuth"));
  assert.ok(disputedSource.includes("rateLimit("));
  assert.ok(disputedSource.includes("is_published"), "сервисный клиент проверяет опубликованность вопроса");

  const aiIndex = await read("workers/api/src/routes/ai.ts");
  assert.ok(aiIndex.includes('import disputed from "./ai/disputed"'));
  assert.ok(aiIndex.includes('ai.route("/", disputed)'));
});

test("У-503: очередь описана миграцией с RLS", async () => {
  const sql = await read("supabase/migrations/20261209130000_disputed_question_queue.sql");
  assert.match(sql, /create table if not exists public\.disputed_question_queue/);
  assert.match(sql, /enable row level security/);
  // SEC-007: в политиках используется InitPlan-форма (select auth.uid());
  // старый сырой вызов тоже допустим, но не предпочтителен.
  assert.match(sql, /user_id = \(?select auth\.uid\(\)\)?\)/, "студент видит только свои записи");
});


test("У-504 & У-506: rate limit и суточная квота для POST /ai/chat настроены", async () => {
  const chatSource = await read("workers/api/src/routes/ai/chat.ts");
  assert.ok(chatSource.includes("rateLimit"));
  assert.ok(chatSource.includes("aiDailyQuota"));

  const usageSource = await read("workers/api/src/lib/ai-usage.ts");
  assert.ok(usageSource.includes("tutor_chat: 150"));
});

test("У-603 & У-604: приём результатов Bridge идемпотентен, набор тестов на месте", async () => {
  const resultsSource = await read("workers/api/src/routes/mentor/results.ts");
  assert.ok(resultsSource.includes("bridge_document_results"));
  assert.ok(resultsSource.includes('onConflict: "file_id,user_id,version"'));

  // Не читаем чужой тест и не ищем в нём фразу (это была тавтология) — только
  // проверяем, что наборы тестов бриджа существуют.
  await access(path.join(ROOT, "workers/api/test/mentor-bridge.test.js"));
  await access(path.join(ROOT, "workers/api/test/mentor-results.test.js"));
});
