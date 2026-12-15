import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * У-793 «Вопрос дня»: маршрут смонтирован, выбор детерминирован на дату
 * (UTC+10) и пользователя, читает сервисным клиентом только опубликованные
 * вопросы с эталоном и отдаёт href в банк.
 */
test("вопрос дня: маршрут, дата по Владивостоку, детерминированный выбор", async () => {
  const route = await readFile(path.join(ROOT, "src/routes/question-of-day.ts"), "utf8");
  const index = await readFile(path.join(ROOT, "src/index.ts"), "utf8");
  assert.match(route, /router\.get\("\/question-of-day"/);
  assert.match(route, /10 \* 60 \* 60 \* 1000/);
  assert.match(route, /stableHash\(`\$\{day\}:\$\{userId\}`\) % total/);
  assert.match(route, /\.eq\("is_published", true\)/);
  assert.match(route, /\.is\("archived_at", null\)/);
  assert.match(route, /createServiceClient\(c\.env\)/);
  assert.match(route, /href: `\/tests\?view=questions&id=/);
  assert.match(index, /v1\.route\("\/questions", gatedModule\("subjects", questionOfDay\)\)/);
  // Регистрация раньше questions.ts с его /:id — иначе «question-of-day» уедет в /:id.
  const ours = index.indexOf('gatedModule("subjects", questionOfDay)');
  const byId = index.indexOf('gatedModule("subjects", questions))');
  assert.ok(ours > 0 && byId > ours, "маршрут должен быть смонтирован раньше /:id");
});
