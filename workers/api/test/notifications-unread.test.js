import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * У-808: личный центр уведомлений. Счётчик непрочитанного — по всей таблице
 * пользователя (head count), есть лёгкая ручка /notifications/unread, отметка
 * прочтения — по id или всех сразу; всё только для своего user_id.
 */
test("уведомления: серверный счётчик и отметка прочтения", async () => {
  const route = await readFile(path.join(ROOT, "src/routes/notifications.ts"), "utf8");
  assert.match(route, /notifications\.get\("\/unread"/);
  assert.match(route, /\.select\("id", \{ count: "exact", head: true \}\)/);
  assert.match(route, /\.eq\("user_id", userId\)/);
  assert.match(route, /\.is\("read_at", null\)/);
  assert.match(route, /notifications\.post\("\/read"/);
  // README: /unread объявлен до /:id-подобных маршрутов тут нет — проверяем, что он не после catch-all
  assert.doesNotMatch(route, /notifications\.get\("\/:id"/);
});
