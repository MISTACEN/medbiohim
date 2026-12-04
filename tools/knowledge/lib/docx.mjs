/**
 * DOCX -> текст без сторонних библиотек.
 *
 * DOCX — ZIP с `word/document.xml`. Достаём один файл (lib/zip.mjs),
 * вытаскиваем абзацы: `</w:p>` -> перевод строки, `<w:tab/>` -> табуляция,
 * ячейка таблицы (`</w:tc>`) -> табуляция. `<w:instrText>` (коды полей Word,
 * например оглавления) и `<w:delText>` (удалённый при правках текст) знанием
 * не являются и выбрасываются вместе с содержимым.
 *
 * Текст не пересказывается: абзац документа остаётся абзацем.
 */

import { readZipEntry } from "./zip.mjs";
import { tidyText } from "./html.mjs";

const DOCUMENT_ENTRY = "word/document.xml";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeXmlEntities(text) {
  return String(text ?? "")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&([a-z][a-z0-9]*);/gi, (whole, name) => ENTITIES[name.toLowerCase()] ?? whole);
}

/** XML документа Word -> нормализованный текст. */
export function documentXmlToText(xml) {
  let text = String(xml ?? "");
  // Поля Word (оглавление, ссылки, номера страниц) и удалённый текст.
  text = text.replace(/<w:instrText\b[^>]*>[\s\S]*?<\/w:instrText>/g, "");
  text = text.replace(/<w:delText\b[^>]*>[\s\S]*?<\/w:delText>/g, "");
  text = text.replace(/<w:instrText\b[^>]*\/>/g, "");
  text = text.replace(/<w:delText\b[^>]*\/>/g, "");
  // Табуляция и мягкие переносы внутри абзаца.
  text = text.replace(/<w:tab\b[^>]*\/>/g, "\t");
  text = text.replace(/<w:(?:br|cr)\b[^>]*\/>/g, "\n");
  // Границы абзацев и ячеек.
  text = text.replace(/<\/w:p>/g, "\n");
  text = text.replace(/<\/w:tc>/g, "\t");
  text = text.replace(/<\/w:tr>/g, "\n");
  // Всё, что осталось от разметки.
  text = text.replace(/<[^>]+>/g, "");
  text = decodeXmlEntities(text);

  const lines = tidyText(text).split("\n");
  const cleaned = [];
  for (const line of lines) {
    const trimmed = line.replace(/^[\t ]+|[\t ]+$/g, "").replace(/\t{2,}/g, "\t");
    if (!trimmed) {
      if (cleaned.length && cleaned[cleaned.length - 1] !== "") cleaned.push("");
      continue;
    }
    cleaned.push(trimmed);
  }
  return cleaned.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Buffer .docx -> текст. */
export function docxToText(buffer) {
  const xml = readZipEntry(buffer, DOCUMENT_ENTRY);
  if (!xml) throw new Error("DOCX: в архиве нет word/document.xml");
  return documentXmlToText(xml.toString("utf8"));
}

/**
 * Имя файла эталона -> ключ раздела: `cns-2026-11-28-v2.docx` и
 * `cns-2026-11-28.docx` — один и тот же раздел `cns-2026-11-28`.
 * Суффикс `-v2` — версия выгрузки, а не отдельный материал.
 */
export function docxStem(fileName) {
  return String(fileName)
    .replace(/\.docx$/i, "")
    .replace(/-v\d+$/i, "");
}

/**
 * Ключ сравнения текстов: нижний регистр, ё=е, без markdown-маркеров и пробелов.
 * Нужен, чтобы понять, что DOCX и `.md` — один и тот же текст в разной разметке
 * (в `.md` есть `**жирный**`, в DOCX — только текст).
 */
export function compareKey(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[*_`#>|]+/g, "")
    .replace(/\s+/g, "");
}

/**
 * Блоки DOCX, которых нет в эталонном тексте `.md` (соседний файл того же
 * раздела). Возвращает и статистику: сколько блоков проверено и пропущено.
 */
export function uniqueDocxBlocks(docxText, referenceText, seen = new Set()) {
  const reference = compareKey(referenceText);
  const blocks = String(docxText ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
  const unique = [];
  let duplicates = 0;
  for (const block of blocks) {
    const key = compareKey(block);
    if (!key) continue;
    if (reference.includes(key) || seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    unique.push(block);
  }
  return { blocks, unique, duplicates };
}

/**
 * Строки, которые текстом знания не являются: колонцифра, запись оглавления
 * Word («Занятие 2. … 37»), пустая строка. Без этого фильтра в индекс попадали
 * бы номера страниц и список разделов — шум, по которому поиск даёт ложные хиты.
 */
// `\b` в JS не работает для кириллицы (там \w = ASCII), поэтому границу
// проверяем явно: после слова — конец строки, пробел или двоеточие.
const TOC_HEADS = /^(?:Занятие|Контрольные вопросы|Учебные задачи|Практические работы|Ситуационные задачи|Эссе|Тестовые задания|Тесты|Оглавление|Приложение)(?=$|[\s:.])/i;

export function isDocxNoise(block) {
  const value = String(block ?? "").trim();
  if (value.length < 12) return true;
  if (/^\d{1,4}$/.test(value)) return true;
  if (TOC_HEADS.test(value) && /\s\d{1,4}$/.test(value)) return true;
  return false;
}
