#!/usr/bin/env node
/**
 * У-751: валидатор химических формул по банкам (отчёт, только чтение).
 *
 *   node tools/chem/validate_formulas.mjs --dry
 *
 * Проходит по JSON-банкам химии:
 *   - public/content/portals/mc-chem*.json (включая mc-chem-book-*.json)
 *   - data/chemistry/*.json
 * Ничего не пишет и не меняет: только считает формулы и печатает сводку.
 * Логика проверки — в src/lib/chemistry/formula-check.ts.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { checkFormula, extractFormulaCandidates } from "../../src/lib/chemistry/formula-check.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const MAX_EXAMPLES = 20;

const args = process.argv.slice(2);
if (args.includes("--apply")) {
  console.error("validate_formulas.mjs работает только в режиме отчёта (--dry); --apply не поддерживается.");
  process.exit(2);
}

function listJson(dir, prefix) {
  try {
    return readdirSync(dir)
      .filter((name) => name.endsWith(".json") && name.startsWith(prefix))
      .sort()
      .map((name) => path.join(dir, name));
  } catch {
    return [];
  }
}

export function collectBankFiles(root = ROOT) {
  const portals = path.join(root, "public/content/portals");
  const chem = path.join(root, "data/chemistry");
  const files = new Set();
  for (const file of listJson(portals, "mc-chem")) files.add(file);
  for (const file of listJson(chem, "")) files.add(file);
  return [...files].sort();
}

function walkStrings(node, ctx, visit) {
  if (typeof node === "string") {
    visit(node, ctx);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) walkStrings(item, ctx, visit);
    return;
  }
  if (node && typeof node === "object") {
    const ownId = node.id ?? node.number;
    const nextCtx = ownId !== undefined && ownId !== null ? { ...ctx, id: String(ownId) } : ctx;
    for (const value of Object.values(node)) walkStrings(value, nextCtx, visit);
  }
}

function run() {
  const files = collectBankFiles();
  const stats = {
    files: files.length,
    skipped: [],
    occurrences: 0,
    uniqueFormulas: new Set(),
    errorOccurrences: 0,
    warningOccurrences: 0,
    errorByType: new Map(),
    warningByType: new Map(),
    errorFormulas: new Set(),
    warningFormulas: new Set(),
    examples: [],
  };

  const bump = (map, type, formula) => {
    const entry = map.get(type) ?? { occurrences: 0, unique: new Set() };
    entry.occurrences += 1;
    entry.unique.add(formula);
    map.set(type, entry);
  };

  for (const file of files) {
    const bank = path.basename(file);
    let data;
    try {
      data = JSON.parse(readFileSync(file, "utf8"));
    } catch (error) {
      stats.skipped.push(`${bank}: ${error.message}`);
      continue;
    }
    walkStrings(data, { bank, id: null }, (text, ctx) => {
      for (const token of extractFormulaCandidates(text)) {
        const result = checkFormula(token);
        stats.occurrences += 1;
        stats.uniqueFormulas.add(result.input);
        for (const issue of result.issues) {
          const id = ctx.id != null ? `${bank}#${ctx.id}` : bank;
          if (issue.severity === "warning") {
            stats.warningOccurrences += 1;
            bump(stats.warningByType, issue.type, result.input);
            stats.warningFormulas.add(result.input);
          } else {
            stats.errorOccurrences += 1;
            bump(stats.errorByType, issue.type, result.input);
            stats.errorFormulas.add(result.input);
          }
          if (stats.examples.length < 400) {
            stats.examples.push({
              id,
              formula: result.input,
              type: issue.type,
              severity: issue.severity,
              message: issue.message,
            });
          }
        }
      }
    });
  }

  const lines = [];
  lines.push("У-751 · валидатор химических формул (dry-run, банки не изменяются)");
  lines.push(`файлов: ${stats.files}, пропущено битых JSON: ${stats.skipped.length}`);
  for (const skip of stats.skipped) lines.push(`  пропущен ${skip}`);
  lines.push(`формул проверено: ${stats.occurrences} вхождений, ${stats.uniqueFormulas.size} уникальных`);
  lines.push(`ошибок: ${stats.errorOccurrences} (уникальных формул: ${stats.errorFormulas.size})`);
  for (const type of ["homoglyph", "bracket", "unparsed", "zero-mass"]) {
    const entry = stats.errorByType.get(type) ?? { occurrences: 0, unique: new Set() };
    lines.push(`  ${type}: ${entry.occurrences} (уникальных: ${entry.unique.size})`);
  }
  lines.push(`предупреждений: ${stats.warningOccurrences} (уникальных формул: ${stats.warningFormulas.size})`);
  for (const [type, entry] of stats.warningByType) {
    lines.push(`  ${type}: ${entry.occurrences} (уникальных: ${entry.unique.size})`);
  }

  // Ошибки в примеры идут первыми, затем предупреждения; всего до 20.
  const ordered = [...stats.examples].sort((a, b) => {
    if (a.severity === b.severity) return 0;
    return a.severity === "error" ? -1 : 1;
  });
  const examples = ordered.slice(0, MAX_EXAMPLES);
  lines.push(`примеры (${examples.length} из ${stats.examples.length}):`);
  for (const example of examples) {
    lines.push(`  [${example.severity}] ${example.type} | ${example.id} | ${example.formula} | ${example.message}`);
  }
  if (examples.length === 0) lines.push("  (ничего не найдено)");

  console.log(lines.join("\n"));
  return stats;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  run();
}
