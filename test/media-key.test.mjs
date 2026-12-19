import assert from "node:assert/strict";
import test from "node:test";

import {
  categoryOf,
  collectMediaKeys,
  extractEmbeddedKeys,
  isLibraryMediaItem,
  isMediaPath,
  normalizeMediaTree,
  toStorageKey,
} from "../tools/media/normalize_media_paths.mjs";

/**
 * MIGRATE-9: ключ объекта в бакете content-mirror.
 *
 * В бакете объекты лежат под префиксами content/, library/, study/ (листинг
 * content-mirror: content/chem/images 125, content/portals/figures 91,
 * library/physiology 8), а media-url.ts дописывает ключ к базе
 * `.../object/public/content-mirror`. Поэтому `/content/x` → `content/x`:
 * снимается только ведущий «/», а не слово content.
 */
test("toStorageKey снимает ведущий слэш и сохраняет префикс каталога", () => {
  assert.equal(toStorageKey("/content/chem/images/q-17.webp"), "content/chem/images/q-17.webp");
  assert.equal(toStorageKey("/content/chem/images/archive/II-61.jpg"), "content/chem/images/archive/II-61.jpg");
  assert.equal(toStorageKey("/library/physiology/cns.doc"), "library/physiology/cns.doc");
  assert.equal(toStorageKey("/study/img/01-eps.jpg"), "study/img/01-eps.jpg");
});

test("toStorageKey идемпотентна: ключ без слэша остаётся собой", () => {
  assert.equal(toStorageKey("study/img/01-eps.jpg"), "study/img/01-eps.jpg");
  assert.equal(toStorageKey("content/chem/images/q-17.webp"), "content/chem/images/q-17.webp");
  assert.equal(toStorageKey("library/lectures/gistologiya/elektronogrammy/01-eps.jpg"), "library/lectures/gistologiya/elektronogrammy/01-eps.jpg");
});

test("toStorageKey: внешние адреса не трогаем — null", () => {
  assert.equal(toStorageKey("https://cdn.example/a.jpg"), null);
  assert.equal(toStorageKey("http://cdn.example/a.jpg"), null);
  assert.equal(toStorageKey("HTTPS://cdn.example/a.jpg"), null);
  assert.equal(toStorageKey("data:image/png;base64,AAAA"), null);
  assert.equal(toStorageKey("blob:https://x/abc"), null);
});

test("toStorageKey: пустое, «/», хвостовой слэш и «..» — null", () => {
  assert.equal(toStorageKey(null), null);
  assert.equal(toStorageKey(undefined), null);
  assert.equal(toStorageKey(""), null);
  assert.equal(toStorageKey("   "), null);
  assert.equal(toStorageKey("/"), null);
  assert.equal(toStorageKey("content/chem/"), null);
  assert.equal(toStorageKey("/content/../secret.txt"), null);
});

test("toStorageKey: обратные слэши и двойные слэши нормализуются", () => {
  assert.equal(toStorageKey("/content\\chem\\images\\q-17.webp"), "content/chem/images/q-17.webp");
  assert.equal(toStorageKey("//content//chem/images/q-17.webp"), "content/chem/images/q-17.webp");
  assert.equal(toStorageKey(" /content/chem/images/q-17.webp "), "content/chem/images/q-17.webp");
});

test("isMediaPath: только пути статики, а не произвольный текст", () => {
  assert.equal(isMediaPath("/content/physiology/images/cns-eeg.png"), true);
  assert.equal(isMediaPath("study/img/01-eps.jpg"), true);
  assert.equal(isMediaPath("/library/lectures/lec/a.png"), true);
  assert.equal(isMediaPath("/tests?open=643c220a-0e6f-44ef-a1b9-010c9f597989"), false);
  assert.equal(isMediaPath("https://cdn.example/a.jpg"), false);
  assert.equal(isMediaPath("figures/m.png"), false);
});

test("extractEmbeddedKeys: HTML src, markdown-картинка, {\"url\": \"/…\"} в блоке лекции", () => {
  assert.deepEqual(extractEmbeddedKeys('<p><img src="/library/lectures/a.png" alt="a"></p>'), ["library/lectures/a.png"]);
  assert.deepEqual(extractEmbeddedKeys("<img src='/content/lectures-assets/b.png'>"), ["content/lectures-assets/b.png"]);
  assert.deepEqual(extractEmbeddedKeys("Текст\n\n![Схема](/content/physiology/images/cns-eeg.png)\n\nдалее"), ["content/physiology/images/cns-eeg.png"]);
  assert.deepEqual(
    extractEmbeddedKeys('```image\n{"url": "/library/lectures/gistologiya/atlas/kuzn_01.png", "caption": "Атлас"}\n```'),
    ["library/lectures/gistologiya/atlas/kuzn_01.png"],
  );
});

test("extractEmbeddedKeys: обычные ссылки приложения и внешние адреса не считаются медиа", () => {
  assert.deepEqual(extractEmbeddedKeys("См. [тест](/tests?open=643c220a-0e6f-44ef-a1b9-010c9f597989) и [раздел](/subjects/histology?tab=tests)"), []);
  assert.deepEqual(extractEmbeddedKeys("![Внеш](https://cdn.example/e.png)"), []);
  assert.deepEqual(extractEmbeddedKeys("![Фото](figures/m.png)"), []);
  assert.deepEqual(extractEmbeddedKeys("короткая строка /content/x"), []);
});

test("collectMediaKeys: значения и встроенные ссылки считаются раздельно", () => {
  const tree = {
    media: [{ url: "/library/histology/prep-1.jpg", alt: "x" }, { url: "/library/histology/prep-2.jpg" }],
    body_md: "![Схема](/content/physiology/images/cns-eeg.png)",
    link: "https://cdn.example/keep.jpg",
  };
  const stats = collectMediaKeys(tree);
  assert.deepEqual([...stats.valueKeys], [["library/histology/prep-1.jpg", 1], ["library/histology/prep-2.jpg", 1]]);
  assert.deepEqual([...stats.embeddedKeys], [["content/physiology/images/cns-eeg.png", 1]]);
  assert.equal(stats.changedValues, 2);
  assert.equal(stats.alreadyKeys, 0);
  assert.equal(stats.b2Keys.size, 0);
});

test("collectMediaKeys: ключ study:library-media — B2, а не content-mirror", () => {
  const tree = {
    generated_at: "2026-11-17T07:59:50.613Z",
    items: [
      { key: "library/histology/atlas.pdf", title: "Атлас", mime: "application/pdf", size_bytes: 1, sha256: "abc" },
      { key: "library/physiology/cns.doc", title: "ЦНС", type: "Word" },
    ],
  };
  const stats = collectMediaKeys(tree);
  assert.deepEqual([...stats.b2Keys], ["library/histology/atlas.pdf"]);
  assert.deepEqual([...stats.valueKeys], [["library/physiology/cns.doc", 1]]);
  assert.equal(isLibraryMediaItem(tree.items[0]), true);
  assert.equal(isLibraryMediaItem(tree.items[1]), false);
});

test("normalizeMediaTree: значения-пути → ключи, встроенные ссылки и внешние адреса не тронуты", () => {
  const before = {
    media: [{ url: "/library/histology/prep-1.jpg", kind: "figure" }],
    image: "/content/chem/images/archive/II-1.jpg",
    body: "![Схема](/content/physiology/images/cns-eeg.png)",
    external: "https://cdn.example/a.jpg",
    title: "Не путь",
    images: ["/content/physiology/images/cns-eeg.png"],
  };
  const { value, changed } = normalizeMediaTree(before);
  assert.equal(changed, 3);
  assert.deepEqual(value.media, [{ url: "library/histology/prep-1.jpg", kind: "figure" }]);
  assert.equal(value.image, "content/chem/images/archive/II-1.jpg");
  assert.equal(value.body, before.body);
  assert.equal(value.external, before.external);
  assert.equal(value.title, before.title);
  assert.deepEqual(value.images, ["content/physiology/images/cns-eeg.png"]);
  assert.equal(before.media[0].url, "/library/histology/prep-1.jpg", "исходный объект не мутируется");
});

test("normalizeMediaTree: идемпотентна и не трогает элемент study:library-media", () => {
  const normalized = { url: "content/chem/images/q-17.webp" };
  const second = normalizeMediaTree(normalized);
  assert.equal(second.changed, 0);
  const item = { key: "library/misc/course.rar", title: "Курс", mime: "application/vnd.rar", sha256: "d", size_bytes: 2 };
  const { value, changed } = normalizeMediaTree(item);
  assert.equal(changed, 0);
  assert.deepEqual(value, item);
});

test("categoryOf: категория = первые два сегмента ключа", () => {
  assert.equal(categoryOf("content/chem/images/q-17.webp"), "content/chem");
  assert.equal(categoryOf("content/physiology/images/cns-eeg.png"), "content/physiology");
  assert.equal(categoryOf("library/lectures/gistologiya/a.png"), "library/lectures");
  assert.equal(categoryOf("library/physiology/cns.doc"), "library/physiology");
  assert.equal(categoryOf("study/img/01-eps.jpg"), "study/img");
});
