import test from "node:test";
import assert from "node:assert/strict";
import { attachSource, previewFromHtml, MATERIAL_PREVIEW_LIMIT } from "../src/routes/materials/attach.ts";

// Список материалов раньше отдавал полный распознанный текст (до 82 534
// символов) на каждую карточку и `download_url: null`, поэтому ссылки на
// оригинал не было вовсе (B-208, B-212). Проверяем контракт списка и детали.

const OCR = "<p>" + "Морфология клетки и тканей. ".repeat(3000) + "</p>"; // ≈ 80k символов

const fakeDb = {
  from: () => ({ select: () => ({ in: async () => ({ data: [], error: null }) }) }),
};

const withFile = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Эпителиальные ткани",
  type: "docx",
  source_key: "",
  file_id: "file-1",
  external_url: null,
  content_html: OCR,
  files: { id: "file-1", original_name: "05_Эпителии.docx", mime_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size_bytes: 20480, object_key: "10_Методички/05_Эпителии.docx" },
  subjects: null,
};

test("превью обрезается по границе слова и не содержит разметки", () => {
  const preview = previewFromHtml(OCR);
  assert.ok(preview.length <= MATERIAL_PREVIEW_LIMIT + 1, `длина ${preview.length}`);
  assert.ok(!preview.includes("<"), "html-теги не должны попадать в превью");
  assert.ok(preview.endsWith("…"));
});

test("короткий текст превью не обрезается", () => {
  assert.equal(previewFromHtml("<p>Короткий текст</p>"), "Короткий текст");
  assert.equal(previewFromHtml(""), null);
});

test("в списке полный текст не отдаётся, но превью и ссылка на оригинал есть", async () => {
  const [item] = await attachSource(fakeDb, [{ ...withFile }], { list: true });
  assert.equal(item.content_html, null, "полный OCR-текст остаётся только в детальном ответе");
  assert.ok(item.content_preview.length > 0);
  assert.ok(item.content_preview.length <= MATERIAL_PREVIEW_LIMIT + 1);
  assert.equal(item.source.download_url, `/api/v1/materials/${withFile.id}/file`);
  assert.equal(item.source.file_name, "05_Эпителии.docx");
  // Внутренний путь остаётся серверу, но интерфейсу он не нужен — читаем
  // только человеческое имя файла.
  assert.equal(item.source.mime_type, withFile.files.mime_type);
});

test("детальный ответ сохраняет полный текст", async () => {
  const [item] = await attachSource(fakeDb, [{ ...withFile }]);
  assert.equal(item.content_html, OCR);
  assert.equal(item.source.download_url, `/api/v1/materials/${withFile.id}/file`);
});

test("материал без файла: ссылки на оригинал нет, текст остаётся в списке", async () => {
  const plain = { ...withFile, file_id: null, files: null, content_html: "<p>Конспект занятия</p>" };
  const [item] = await attachSource(fakeDb, [plain], { list: true });
  assert.equal(item.source, null);
  assert.equal(item.content_html, "<p>Конспект занятия</p>");
});
