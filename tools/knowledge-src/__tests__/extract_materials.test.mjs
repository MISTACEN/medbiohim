/**
 * Проверки HTML-извлечения и сборки корпуса «Материалов».
 * Сеть и БД не нужны: buildCorpus работает на синтетических строках,
 * проверка артефакта читает public/content/knowledge-src/materials.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  MIN_CHARS,
  buildCorpus,
  checkCorpus,
  decodeEntities,
  htmlToText,
  isPlaceholder,
  normalizeRow,
  summarize,
} from "../extract_materials.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const OUT = path.join(REPO, "public", "content", "knowledge-src", "materials");

test("htmlToText снимает теги, сохраняет абзацы и ячейки таблиц", () => {
  const html =
    "<p>Первый <strong>абзац</strong></p><script>alert(1)</script><style>.x{}</style>" +
    "<p>Второй</p><table><tr><td>А</td><td>Б</td></tr></table>";
  const text = htmlToText(html);
  assert.equal(text.includes("<"), false, "теги не должны остаться");
  assert.equal(text.includes("alert"), false, "скрипт выброшен");
  assert.equal(text.includes(".x{}"), false, "стиль выброшен");
  assert.match(text, /Первый абзац\n\nВторой/);
  assert.match(text, /А\tБ/);
});

test("htmlToText разворачивает сущности и не ломается на пустом входе", () => {
  assert.equal(htmlToText("<p>&laquo;Гистология&raquo; &amp; 5&nbsp;мкм</p>"), "«Гистология» & 5 мкм");
  assert.equal(htmlToText(""), "");
  assert.equal(htmlToText(null), "");
  assert.equal(htmlToText("<p>   </p>"), "");
  assert.equal(decodeEntities("&#1055;&#x440;&amp;"), "Пр&");
});

test("htmlToText сохраняет переводы строк внутри абзаца и схлопывает лишние пустые", () => {
  const text = htmlToText("<p>раз<br>два</p>\n\n\n<p>три</p>");
  assert.equal(text, "раз\nдва\n\nтри");
});

test("короткий PDF без файла и без HTML помечается needs_ocr и missing", () => {
  const row = normalizeRow({ id: "1", kind: "pdf", title: "Атлас", content_html: null, file_id: null });
  assert.equal(row.text, "");
  assert.equal(row.chars, 0);
  assert.equal(row.needs_ocr, true);
  assert.equal(row.missing, "no_file_no_html");
  assert.equal(row.sha256, null);
});

test("короткая HTML-карточка не объявляется needs_ocr", () => {
  const row = normalizeRow({ id: "2", kind: "other", title: "Апоптоз", content_html: "<p>Апоптоз</p>" });
  assert.equal(row.needs_ocr, false);
  assert.equal(row.short, true);
  assert.equal(row.missing, null);
});

test("заглушка импорта не выдаётся за текст", () => {
  const html = "<p><strong>Файл:</strong> x.doc</p><p>Документ зарегистрирован как канонический источник.</p>";
  assert.equal(isPlaceholder(html), true);
  const row = normalizeRow({ id: "3", kind: "docx", title: "методичка", content_html: html });
  assert.equal(row.placeholder, true);
  assert.equal(row.text, "");
  assert.equal(row.chars, 0);
});

test("sha256 считается по исходному content_html, а не по очищенному тексту", () => {
  const a = normalizeRow({ id: "4", kind: "other", title: "A", content_html: "<p>текст</p>" });
  const b = normalizeRow({ id: "5", kind: "other", title: "B", content_html: "<p>текст</p>" });
  const c = normalizeRow({ id: "6", kind: "other", title: "C", content_html: "<p>текст!</p>" });
  assert.equal(a.sha256, b.sha256);
  assert.notEqual(a.sha256, c.sha256);
  assert.match(a.sha256, /^[0-9a-f]{64}$/);
});

test("buildCorpus раскладывает по предметам и детерминирован", () => {
  const rows = [
    { id: "b", kind: "other", title: "Второй", content_html: "<p>" + "я".repeat(120) + "</p>", subject_slug: "histology", subject_name: "Гистология" },
    { id: "a", kind: "other", title: "Первый", content_html: "<p>" + "я".repeat(120) + "</p>", subject_slug: "histology", subject_name: "Гистология" },
    { id: "c", kind: "pdf", title: "Скан", content_html: null, subject_slug: "physiology", subject_name: "Физиология" },
  ];
  const first = buildCorpus(rows);
  const second = buildCorpus([...rows].reverse());
  assert.equal(first.files.get("histology.json"), second.files.get("histology.json"));
  assert.deepEqual([...first.files.keys()], ["histology.json", "physiology.json"]);
  const hist = JSON.parse(first.files.get("histology.json"));
  // порядок детерминирован и не зависит от порядка строк в БД: сначала по названию
  assert.deepEqual(hist.files.map((f) => f.id), ["b", "a"]);
  assert.equal(hist.summary.rows, 2);
  assert.equal(hist.summary.with_text, 2);
  assert.equal(hist.min_chars, MIN_CHARS);
});

test("summarize не считает пересказ: пустые и заглушки отдельно", () => {
  const entries = [
    { text: "x", chars: 1, placeholder: false, needs_ocr: false, missing: null },
    { text: "", chars: 0, placeholder: true, needs_ocr: false, missing: null },
    { text: "", chars: 0, placeholder: false, needs_ocr: true, missing: "no_file_no_html" },
  ];
  assert.deepEqual(summarize(entries), { rows: 3, with_text: 1, short: 0, placeholders: 1, needs_ocr: 1, missing: 1, chars: 1 });
});

test("checkCorpus замечает устаревший и лишний файл", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ksrc-"));
  try {
    const files = new Map([["histology.json", "{\"a\":1}\n"]]);
    assert.deepEqual(checkCorpus(files, dir), [{ name: "histology.json", kind: "missing-file", detail: "файла нет — запусти без --check" }]);
    writeFileSync(path.join(dir, "histology.json"), "{\"a\":1}\n");
    assert.deepEqual(checkCorpus(files, dir), []);
    writeFileSync(path.join(dir, "histology.json"), "{\"a\":2}\n");
    assert.equal(checkCorpus(files, dir)[0].kind, "stale");
    writeFileSync(path.join(dir, "stale.json"), "{}\n");
    assert.ok(checkCorpus(files, dir).some((p) => p.kind === "orphan"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("артефакт на диске согласован: summary, sha256 и отсутствие HTML", (t) => {
  if (!existsSync(OUT)) {
    t.skip("корпус ещё не собран: node tools/knowledge-src/extract_materials.mjs");
    return;
  }
  for (const name of ["histology.json"]) {
    const abs = path.join(OUT, name);
    if (!existsSync(abs)) continue;
    const payload = JSON.parse(readFileSync(abs, "utf8"));
    assert.equal(payload.source, "public.materials.content_html");
    assert.deepEqual(payload.summary, summarize(payload.files));
    for (const file of payload.files) {
      assert.equal(file.chars, file.text.length, `${file.id}: chars != длина текста`);
      if (file.sha256 !== null) assert.match(file.sha256, /^[0-9a-f]{64}$/, `${file.id}: sha256`);
      else assert.equal(file.missing, "no_file_no_html", `${file.id}: пустой sha256 без причины`);
      assert.equal(/<\s*(p|div|span|strong|script|style)\b/.test(file.text), false, `${file.id}: остались теги`);
      if (file.placeholder) assert.equal(file.text, "", `${file.id}: заглушка с текстом`);
    }
  }
});
