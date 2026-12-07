#!/usr/bin/env node
/**
 * Ф4-04: валидатор файла пробелов канона химии.
 *
 * Файл `data/chemistry/canon-gaps-2026-12-07.json` — рабочий лист для кафедры:
 * вопросы без эталона и задания-соответствия без полной пары. Каждая запись
 * обязана иметь `question_key` и непустой `text`, иначе куратор не сможет
 * сопоставить её с вопросом и файл бесполезен.
 *
 * Правила (код 1 при нарушении):
 *   - запись без `question_key` или с пустым `question_key`;
 *   - запись с пустым `text` (или без него);
 *   - повтор `question_key`;
 *   - `options` не массив, `needs_curator` не true — тоже ошибка: файл
 *     создаётся только для того, что кафедра должна подтвердить.
 *
 * Запуск:
 *   node tools/chem/validate_canon_gaps.mjs
 *   node tools/chem/validate_canon_gaps.mjs data/chemistry/canon-gaps-2026-12-07.json
 *   node tools/chem/validate_canon_gaps.mjs --json
 *
 * Код возврата: 0 — файл валиден, 1 — есть ошибки, 2 — файл не читается.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const DEFAULT_FILE = "data/chemistry/canon-gaps-2026-12-07.json";
export const SCHEMA = "chem-canon-gaps/v1";

function present(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Проверка документа целиком. Возвращает { ok, total, errors, warnings }.
 * `errors` запрещают использовать файл (код 1), `warnings` стоит посмотреть
 * глазами, но рабочий лист они не ломают.
 */
export function validateGaps(document) {
  const errors = [];
  const warnings = [];
  const report = { ok: false, schema: document?.schema ?? null, total: 0, errors, warnings };

  if (!document || typeof document !== "object" || Array.isArray(document)) {
    errors.push("Файл должен быть объектом с полем gaps[].");
    return report;
  }
  if (document.schema !== SCHEMA) {
    errors.push(`Ожидается schema "${SCHEMA}", получено ${JSON.stringify(document?.schema ?? null)}.`);
  }
  if (!Array.isArray(document.gaps)) {
    errors.push("Поле gaps[] отсутствует или не массив.");
    return report;
  }

  const seen = new Map();
  document.gaps.forEach((gap, index) => {
    const where = `gaps[${index}]`;
    if (!gap || typeof gap !== "object") {
      errors.push(`${where}: запись не объект.`);
      return;
    }
    const key = gap.question_key;
    if (!present(key)) {
      errors.push(`${where}: нет question_key.`);
    } else {
      const normalized = key.trim();
      if (seen.has(normalized)) {
        errors.push(`${where}: question_key «${normalized}» уже встречался в gaps[${seen.get(normalized)}].`);
      } else {
        seen.set(normalized, index);
      }
    }
    const label = present(key) ? ` (${key})` : "";
    if (!present(gap.text)) errors.push(`${where}${label}: пустой text.`);
    if (!Array.isArray(gap.options)) errors.push(`${where}${label}: options должен быть массивом.`);
    if (gap.needs_curator !== true) errors.push(`${where}${label}: needs_curator должен быть true.`);
    if (typeof gap.proposed_answer !== "string" && gap.proposed_answer !== null) {
      errors.push(`${where}${label}: proposed_answer должен быть строкой или null.`);
    }
    if (present(gap.text) && gap.text.length > 160) {
      warnings.push(`${where}: text длиннее 160 символов — сократите до 120.`);
    }
  });

  report.total = document.gaps.length;
  if (document.counts && document.counts.total !== report.total) {
    warnings.push(`counts.total=${document.counts.total} не совпадает с gaps.length=${report.total}.`);
  }
  report.ok = errors.length === 0;
  return report;
}

export async function loadGaps(file, root = ROOT) {
  const resolved = path.isAbsolute(file) ? file : path.resolve(root, file);
  const document = JSON.parse(await readFile(resolved, "utf8"));
  return { document, file: resolved };
}

export function formatReport(report) {
  const lines = ["Пробелы канона химии", ""];
  lines.push(`Записей: ${report.total}${report.schema ? ` · schema ${report.schema}` : ""}`);
  for (const error of report.errors) lines.push(`  ✗ ${error}`);
  for (const warning of report.warnings) lines.push(`  ! ${warning}`);
  lines.push(
    "",
    report.ok
      ? "Файл валиден: у каждой записи есть question_key и текст."
      : `Файл невалиден: ошибок ${report.errors.length}.`,
  );
  return lines.join("\n");
}

function parseArgs(argv) {
  const options = { json: false, file: DEFAULT_FILE };
  for (const arg of argv) {
    if (arg === "--json") options.json = true;
    else if (arg.startsWith("--")) throw new Error(`Неизвестный флаг: ${arg}`);
    else options.file = arg;
  }
  return options;
}

export async function main(argv = process.argv.slice(2), options = {}) {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (error) {
    console.error(String(error?.message ?? error));
    return 2;
  }
  let report;
  try {
    const { document, file } = await loadGaps(parsed.file, options.root ?? ROOT);
    report = validateGaps(document);
    report.file = path.relative(options.root ?? ROOT, file).split(path.sep).join("/");
  } catch (error) {
    console.error(`Не читается ${parsed.file}: ${String(error?.message ?? error)}`);
    return 2;
  }
  if (parsed.json) console.log(JSON.stringify(report, null, 2));
  else console.log(formatReport(report));
  return report.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main());
}
