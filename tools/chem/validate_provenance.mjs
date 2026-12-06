#!/usr/bin/env node
/**
 * Ф4-05: валидатор происхождения контента.
 *
 * Правило: вопрос без источника в банк не импортируется. Скрипт читает
 * реальные банки химии, наследует источник сборника из
 * `data/chemistry/provenance-2026-12-06.json`, считает единицы и падает с
 * кодом 1, если встретил вопрос без источника. Флаг `--allow-unknown`
 * разрешает такой импорт (тогда статус единицы остаётся `unknown`).
 *
 * Запуск:
 *   node tools/chem/validate_provenance.mjs                     # все банки, строгий режим
 *   node tools/chem/validate_provenance.mjs --allow-unknown     # разрешить неизвестные
 *   node tools/chem/validate_provenance.mjs --json              # машинный вывод
 *   node tools/chem/validate_provenance.mjs data/chemistry/part1-collection-2026-11.json
 *
 * Код возврата: 0 — все единицы с источником (или разрешено флагом),
 * 1 — есть вопросы без источника, 2 — файл банка не читается.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  normalizeProvenance,
  summarizeProvenance,
} from "../../src/lib/chemistry/provenance.ts";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const REGISTRY_FILE = "data/chemistry/provenance-2026-12-06.json";

/** Банки, которые проверяются без аргументов. */
export const DEFAULT_BANKS = [
  "tools/chem/part1-questions.json",
  "data/chemistry/part1-collection-2026-11.json",
  "data/chemistry/organic-scans-2026-11/catalog.json",
];

function text(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Единицы банка: вопросы тем (`themes[].questions`, объект или массив тем)
 * либо страницы каталога сканов (`pages[]`). Всё остальное — не банк вопросов.
 */
export function unitsFromBank(data, bankPath, registry = {}) {
  const inline = data?.provenance && typeof data.provenance === "object" ? data.provenance : null;
  const bankProvenance = inline ?? registry.banks?.[bankPath] ?? {};
  const units = [];

  const pushUnit = (id, raw) => {
    const provenance = normalizeProvenance(raw ?? {}, bankProvenance);
    units.push({ id, ...provenance });
  };

  const themes = data?.themes;
  if (Array.isArray(themes) || (themes && typeof themes === "object")) {
    const list = Array.isArray(themes)
      ? themes.map((theme, index) => [String(theme?.id ?? index + 1), theme])
      : Object.entries(themes);
    for (const [themeId, theme] of list) {
      const questions = Array.isArray(theme?.questions) ? theme.questions : [];
      questions.forEach((question, index) => {
        const number = question?.num ?? question?.number ?? index + 1;
        pushUnit(`${themeId}#${number}`, {
          source: question?.source ?? question?.provenance?.source,
          version: question?.version ?? question?.provenance?.version,
          status: question?.status ?? question?.provenance?.status,
          checkedAt: question?.checked_at ?? question?.provenance?.checkedAt,
        });
      });
    }
    // В каталоге сканов `themes` — только оглавление (id + title), сами
    // единицы лежат в `pages`: пустой список тем не должен скрывать страницы.
    if (units.length || !Array.isArray(data?.pages)) return units;
  }

  if (Array.isArray(data?.pages)) {
    data.pages.forEach((page, index) => {
      pushUnit(`page-${page?.page_pdf ?? index + 1}`, {
        source: page?.provenance?.source,
        version: page?.provenance?.version,
        status: page?.provenance?.status,
        checkedAt: page?.provenance?.checkedAt,
      });
    });
    return units;
  }

  if (Array.isArray(data)) {
    data.forEach((item, index) => pushUnit(`item-${index + 1}`, item?.provenance ?? item ?? {}));
  }
  return units;
}

async function readJson(file) {
  return JSON.parse(await readFile(file, "utf8"));
}

export async function loadRegistry(root = ROOT) {
  try {
    const registry = await readJson(path.join(root, REGISTRY_FILE));
    return registry && typeof registry === "object" ? registry : { banks: {} };
  } catch {
    return { banks: {} };
  }
}

/**
 * Проверка списка банков. Возвращает отчёт по каждому и общий итог; импорт
 * разрешён, если у всех единиц есть источник либо передан `allowUnknown`.
 */
export async function validateBanks(banks, options = {}) {
  const root = options.root ?? ROOT;
  const registry = options.registry ?? (await loadRegistry(root));
  const report = { banks: [], total: 0, withSource: 0, unknown: 0, draft: 0, checked: 0, missing: [], errors: [] };

  for (const bank of banks) {
    const relative = path.relative(root, path.resolve(root, bank)).split(path.sep).join("/");
    let data;
    try {
      data = await readJson(path.resolve(root, bank));
    } catch (error) {
      report.errors.push({ bank: relative, message: String(error?.message ?? error) });
      continue;
    }
    const units = unitsFromBank(data, relative, registry);
    const summary = summarizeProvenance(units);
    report.banks.push({ bank: relative, ...summary });
    report.total += summary.total;
    report.withSource += summary.withSource;
    report.unknown += summary.unknown;
    report.draft += summary.draft;
    report.checked += summary.checked;
    report.missing.push(...summary.missing.map((id) => `${relative}:${id}`));
  }

  report.allowed = Boolean(options.allowUnknown);
  report.ok = report.errors.length === 0 && (report.allowed || report.missing.length === 0);
  return report;
}

function parseArgs(argv) {
  const options = { allowUnknown: false, json: false, banks: [] };
  for (const arg of argv) {
    if (arg === "--allow-unknown") options.allowUnknown = true;
    else if (arg === "--json") options.json = true;
    else if (arg.startsWith("--")) throw new Error(`Неизвестный флаг: ${arg}`);
    else options.banks.push(arg);
  }
  return options;
}

export function formatReport(report) {
  const lines = ["Происхождение контента химии", ""];
  for (const bank of report.banks) {
    lines.push(
      `  ${bank.bank}`,
      `    всего ${bank.total} · с источником ${bank.withSource} · unknown ${bank.unknown} · draft ${bank.draft} · checked ${bank.checked}`,
    );
  }
  for (const error of report.errors) lines.push(`  ! ${error.bank}: ${error.message}`);
  lines.push(
    "",
    `Итого: ${report.total} единиц, с источником ${report.withSource}, unknown ${report.unknown}` +
      ` (draft ${report.draft}, checked ${report.checked}).`,
  );
  if (report.missing.length) {
    lines.push(`Без источника: ${report.missing.length}. Примеры: ${report.missing.slice(0, 5).join(", ")}`);
  }
  lines.push(
    report.ok
      ? report.allowed && report.missing.length
        ? "Импорт разрешён флагом --allow-unknown: неизвестные остаются со статусом unknown."
        : "Импорт разрешён: у каждой единицы есть источник."
      : "Импорт запрещён: добавьте source или запустите с --allow-unknown.",
  );
  return lines.join("\n");
}

export async function main(argv = process.argv.slice(2), options = {}) {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (error) {
    console.error(String(error?.message ?? error));
    return 2;
  }
  const banks = parsed.banks.length ? parsed.banks : DEFAULT_BANKS;
  const report = await validateBanks(banks, { root: options.root, allowUnknown: parsed.allowUnknown });
  if (parsed.json) console.log(JSON.stringify(report, null, 2));
  else console.log(formatReport(report));
  if (report.errors.length) return 2;
  return report.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main());
}
