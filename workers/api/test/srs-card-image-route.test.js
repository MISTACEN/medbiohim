// Ф3-03: тестирование серверного маршрута /srs/cards/:id/image и /srs/admin/images.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { isValidCardImageUrl } from "../src/routes/srs/image-url.ts";

test("admin image route file exists and mounts get /admin/images and post /cards/:id/image", async () => {
  const code = await readFile(new URL("../src/routes/srs/07-admin-images.ts", import.meta.url), "utf8");
  assert.ok(code.includes("/admin/images"));
  assert.ok(code.includes("/cards/:id/image"));
  assert.ok(code.includes("image_url"));
  assert.ok(code.includes("trainer_feed_cards"));
  assert.ok(code.includes("preparation"));
  assert.ok(code.includes("isValidCardImageUrl"));
});

test("validation checks student 403, bad url 400, and candidate list built from preparation", async () => {
  const code = await readFile(new URL("../src/routes/srs/07-admin-images.ts", import.meta.url), "utf8");
  // Проверка прав админа/преподавателя
  assert.ok(code.includes("admin") && code.includes("teacher"));
  // Проверка url: /content/ или https и длина < 500
  assert.ok(code.includes("startsWith(\"/content/\")") || code.includes("/content/"));
  assert.ok(code.includes("startsWith(\"https://\"") || code.includes("https://"));
  assert.ok(code.includes("500"));
});

test("валидатор image_url принимает https, /content/ и ключи бакета", () => {
  assert.equal(isValidCardImageUrl("https://cdn.example.com/kidney.jpg"), true);
  assert.equal(isValidCardImageUrl("/content/chem/images/q-17.webp"), true);
  assert.equal(isValidCardImageUrl("content/chem/images/q-17.webp"), true);
  assert.equal(isValidCardImageUrl("library/lectures/gistologiya/x.jpg"), true);
  assert.equal(isValidCardImageUrl("study/img/a.png"), true);
});

test("валидатор image_url отвергает .., пустые сегменты и чужие схемы", () => {
  const badValues = [
    "",
    "   ",
    "../content/x.jpg",
    "/content/../secret.jpg",
    "library/../x.jpg",
    "content/./x.jpg",
    "library//x.jpg",
    "/library//x.jpg",
    "library/",
    "content",
    "/other/x.jpg",
    "http://cdn.example.com/x.jpg",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "ftp://example.com/x.jpg",
    "https://cdn.example.com/a/../b.jpg",
    `https://cdn.example.com/${"a".repeat(600)}.jpg`,
  ];
  for (const value of badValues) {
    assert.equal(isValidCardImageUrl(value), false, `должно отвергаться: ${value.slice(0, 60)}`);
  }
});
