/**
 * Эталоны коллоквиума в DOCX -> чанки.
 *
 * Рядом с каждым DOCX лежит `.md` с тем же материалом. Поэтому DOCX не
 * индексируется «в лоб»: сначала считаем, какие абзацы документа дословно
 * (по нормализованному тексту, без markdown-разметки) уже есть в `.md`.
 * Совпавшие блоки не дублируются, уникальные идут отдельным источником с
 * id `docx:<файл>#<n>` — если `.md` когда-нибудь окажется беднее, знание не
 * потеряется.
 *
 * `-v2` в имени — версия выгрузки того же раздела: `cns-2026-11-28-v2.docx`
 * относится к разделу `cns`, как и `cns-2026-11-28.md`.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { docxStem, docxToText, isDocxNoise, uniqueDocxBlocks } from "./docx.mjs";
import { EXPLANATIONS_DIR, SECTION_BY_ID, colloquiumUrl, explanationSection } from "./sources.mjs";
import { MAX_CHUNK, splitLongBlock } from "./text.mjs";

export const DOCX_KIND = "docx";

/**
 * Минимум уникального текста, ради которого стоит заводить источник. Ниже —
 * это титульный лист и оглавление, которые `.md` отбросил: знанием они не
 * являются, а в поиске дают ложные хиты на «университет» и «оглавление».
 */
export const MIN_UNIQUE_CHARS = 600;

export function listDocxFiles(repo) {
  const dir = path.join(repo, EXPLANATIONS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(".docx"))
    .sort()
    .map((name) => `${EXPLANATIONS_DIR}/${name}`);
}

export function buildDocxCorpus({ repo, referenceBySection }) {
  const buckets = new Map();
  const sources = [];
  const counters = {
    files: 0,
    bytes: 0,
    chars: 0,
    chunks: 0,
    blocksSkipped: 0,
    blocksFiltered: 0,
    uniqueChars: 0,
    duplicatesSkipped: 0,
    duplicateFiles: [],
    coverOnly: [],
    unmapped: [],
    empty: [],
    errors: [],
  };
  const seen = new Set();
  const usedIds = new Set();

  for (const rel of listDocxFiles(repo)) {
    const fileName = path.basename(rel);
    const stem = docxStem(fileName);
    const sectionId = explanationSection(`${stem}.md`);
    if (!sectionId) {
      counters.unmapped.push(rel);
      continue;
    }
    const buffer = readFileSync(path.join(repo, rel));
    counters.files += 1;
    counters.bytes += buffer.length;

    let text;
    try {
      text = docxToText(buffer);
    } catch (error) {
      counters.errors.push(`${rel}: ${error.message}`);
      continue;
    }
    counters.chars += text.length;
    if (!text) {
      counters.empty.push(rel);
      continue;
    }

    const reference = referenceBySection.get(sectionId) ?? "";
    const { unique: rawUnique, duplicates } = uniqueDocxBlocks(text, reference, seen);
    const unique = rawUnique.filter((block) => !isDocxNoise(block));
    counters.blocksSkipped += duplicates;
    counters.blocksFiltered = (counters.blocksFiltered ?? 0) + (rawUnique.length - unique.length);
    if (!unique.length) {
      counters.duplicateFiles.push({ file: rel, chars: text.length, blocks: duplicates });
      continue;
    }

    const section = SECTION_BY_ID.get(sectionId);
    const source = {
      kind: DOCX_KIND,
      title: `Коллоквиум · ${section?.title ?? sectionId} (DOCX ${fileName})`,
      file: rel,
      url: colloquiumUrl(sectionId),
    };

    const uniqueText = unique.join("\n\n");
    counters.uniqueChars = (counters.uniqueChars ?? 0) + uniqueText.length;
    if (uniqueText.length < MIN_UNIQUE_CHARS) {
      counters.coverOnly.push({ file: rel, chars: uniqueText.length });
      continue;
    }
    const chunks = splitLongBlock(uniqueText, MAX_CHUNK);
    if (!chunks.length) {
      counters.empty.push(rel);
      continue;
    }

    const key = `physiology\u0000${sectionId}`;
    if (!buckets.has(key)) buckets.set(key, []);
    const target = buckets.get(key);

    chunks.forEach((piece, index) => {
      let id = `docx:${stem}#${index + 1}`;
      while (usedIds.has(id)) id += "-2";
      usedIds.add(id);
      target.push({ id, subject: "physiology", section: sectionId, source, text: piece });
      counters.chunks += 1;
    });

    sources.push({
      subject: "physiology",
      section: sectionId,
      kind: DOCX_KIND,
      file: rel,
      title: source.title,
      url: source.url,
      chunks: chunks.length,
      chars: uniqueText.length,
      duplicatesSkipped: duplicates,
      totalChars: text.length,
      // Для тестов «склейка чанков = уникальный текст»: на диск не пишется,
      // в манифест не попадает (там только счётчики).
      uniqueText,
    });
  }

  counters.duplicatesSkipped = counters.blocksSkipped;
  return { buckets, sources, counters };
}
