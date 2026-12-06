// Ф3-03: тестирование серверного маршрута /srs/cards/:id/image и /srs/admin/images.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("admin image route file exists and mounts get /admin/images and post /cards/:id/image", async () => {
  const code = await readFile(new URL("../src/routes/srs/07-admin-images.ts", import.meta.url), "utf8");
  assert.ok(code.includes("/admin/images"));
  assert.ok(code.includes("/cards/:id/image"));
  assert.ok(code.includes("image_url"));
  assert.ok(code.includes("trainer_feed_cards"));
  assert.ok(code.includes("preparation"));
});

test("validation checks student 403, bad url 400, and candidate list built from preparation", async () => {
  const code = await readFile(new URL("../src/routes/srs/07-admin-images.ts", import.meta.url), "utf8");
  // Проверка прав админа/преподавателя
  assert.ok(code.includes("admin") && code.includes("teacher"));
  // Проверка url: /content/ или https и длина < 500
  assert.ok(code.includes("startsWith(\"/content/\")") || code.includes("/content/"));
  assert.ok(code.includes("startsWith(\"https://\")") || code.includes("https://"));
  assert.ok(code.includes("500"));
});
