import test from "node:test";
import assert from "node:assert/strict";

import { uniqueMedia } from "../src/lib/media-dedup.ts";

test("повтор по url схлопывается, порядок и подпись первого сохраняются", () => {
  const media = [
    { url: "/content/portals/figures/chem-p1/t1.1-p7-q25.webp", label: "Вопрос 25, вариант А", width: 1193, height: 150 },
    { url: "/content/portals/figures/chem-p1/t1.1-p7-q25.webp", label: "Вопрос 25, вариант Д", width: 1193, height: 1524 },
  ];
  const result = uniqueMedia(media);
  assert.equal(result.length, 1);
  assert.equal(result[0].label, "Вопрос 25, вариант А");
  assert.equal(result[0].height, 150);
});

test("разные картинки остаются, пустые и без url отбрасываются", () => {
  const result = uniqueMedia([
    { url: "/a.webp" },
    { url: "/b.webp" },
    { url: "/a.webp " },
    { url: "" },
    { label: "без url" },
  ]);
  assert.deepEqual(result.map((item) => item.url), ["/a.webp", "/b.webp"]);
});

test("пустой вход и мусор не ломают ответ", () => {
  assert.deepEqual(uniqueMedia(null), []);
  assert.deepEqual(uniqueMedia(undefined), []);
  assert.deepEqual(uniqueMedia([]), []);
});
