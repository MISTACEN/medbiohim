import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * У-780: в контрольном режиме и на экзамене таймер обязателен. Если у теста
 * нет time_limit_sec, дедлайн = started_at + число вопросов × 60 с (от 5 до 180 мин).
 */
test("дедлайн контрольного/экзамена: тестовый лимит или минута на вопрос", async () => {
  const route = await readFile(path.join(ROOT, "src/routes/preparation.ts"), "utf8");
  assert.match(route, /select\("test_id,status,started_at,experience,question_snapshot"\)/);
  assert.match(route, /const strict = session\.experience === "control" \|\| session\.experience === "exam";/);
  assert.match(route, /limit = Math\.max\(300, Math\.min\(180 \* 60, count \* 60\)\);/);
  assert.match(route, /Array\.isArray\(session\.question_snapshot\) \? session\.question_snapshot\.length : 0/);
});
