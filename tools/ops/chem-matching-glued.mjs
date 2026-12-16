/**
 * У-071 — найти склеенные карточки соответствий в part1-collection.
 * Скрипт-отчёт: читает data/chemistry/part1-collection-2026-11.json, ничего не пишет.
 *
 * Классы дефекта (см. docs/CHEM-PAIRS-REPAIR-2026-12-02.md):
 *   A. «склеенная левая часть» — в текст последней левой метки попал список
 *      вариантов («А. …; Б. …») или хвост условия («Формулы А–Д — на рисунке»);
 *   B. «без левой колонки» — pairs есть, left пуст (варианты только в options).
 *
 * Запуск из корня репо:
 *   node tools/ops/chem-matching-glued.mjs
 *   node tools/ops/chem-matching-glued.mjs --json tools/ops/out/chem-matching-glued.json
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs, ROOT } from "./lib/db.mjs";

const args = parseArgs();
const SITE = "data/chemistry/part1-collection-2026-11.json";

const REGISTRY_GLUED = ["3.4:77", "3.7:9", "3.7:12", "3.11:27", "3.11:29", "3.12:9", "3.13:13", "3.13:15", "3.13:17"];
const REGISTRY_NO_LEFT = ["3.7:22", "3.7:24", "3.7:26", "3.7:28", "3.7:30", "3.7:32", "3.7:34", "3.7:36"];

const OPTION_MARKER = /(^|[\s;:(])[А-Я]\.\s/g;
const FIGURE_TAIL = /А\s*[–-]\s*[ДЕЖ]|Формулы|Структурные формулы|на рисунке/i;

function stripOptionPrefix(option) {
  return String(option).replace(/^[А-ЯA-Z]\.\s*/, "").trim();
}

function classify(card) {
  const left = Array.isArray(card.left) ? card.left : [];
  const options = Array.isArray(card.options) ? card.options : [];
  const pairs = Array.isArray(card.pairs) ? card.pairs : [];
  if (!left.length) {
    if (pairs.length && (options.length || card.numberTo)) return { kind: "no-left", detail: `pairs=${pairs.length}, options=${options.length}` };
    return null;
  }
  const last = String(left[left.length - 1]?.text ?? "");
  const labels = options.map(stripOptionPrefix).filter((label) => label.length > 2);
  const hits = labels.filter((label) => last.includes(label));
  const markers = (last.match(OPTION_MARKER) || []).length;
  const figure = FIGURE_TAIL.test(last) || /А\s*[–-]\s*[А-Я]/.test(last);
  if (hits.length >= 2 || markers >= 2 || figure) {
    return {
      kind: "glued-left",
      detail: `labels=${hits.length}, markers=${markers}, figure=${figure}, left=${left.length}, pairs=${pairs.length}`,
      glued: last.slice(-160),
    };
  }
  return null;
}

async function main() {
  const site = JSON.parse(await readFile(path.join(ROOT, SITE), "utf8"));
  const all = (site.themes ?? []).flatMap((theme) => (theme.questions ?? []).map((q) => ({ ...q, themeId: theme.id })));
  const matchCards = all.filter((q) => (q.kind || "") === "match");
  const glued = [];
  const noLeft = [];
  for (const card of matchCards) {
    const found = classify(card);
    if (!found) continue;
    const id = `${card.themeId}:${card.number}`;
    const row = {
      id,
      kind: found.kind,
      detail: found.detail,
      stem: String(card.stem ?? "").slice(0, 180),
      options: card.options ?? [],
      pairs: card.pairs ?? [],
      issues: card.issues ?? [],
      inRegistry: (found.kind === "glued-left" ? REGISTRY_GLUED : REGISTRY_NO_LEFT).includes(id),
      gluedTail: found.glued ?? "",
    };
    (found.kind === "glued-left" ? glued : noLeft).push(row);
  }
  const foundIds = new Set([...glued, ...noLeft].map((row) => row.id));
  const registryMissing = [...REGISTRY_GLUED, ...REGISTRY_NO_LEFT].filter((id) => !foundIds.has(id));
  const gluedExtra = glued.filter((row) => !row.inRegistry).map((row) => row.id);
  const report = {
    generatedAt: new Date().toISOString(),
    file: SITE,
    matchCards: matchCards.length,
    gluedLeft: glued.length,
    gluedWithOptions: glued.filter((row) => /labels=[1-9]|markers=[2-9]/.test(row.detail)).length,
    gluedFigureTail: glued.filter((row) => !/labels=[1-9]|markers=[2-9]/.test(row.detail)).length,
    noLeft: noLeft.length,
    registry: { glued: REGISTRY_GLUED.length, noLeft: REGISTRY_NO_LEFT.length, foundInScript: REGISTRY_GLUED.filter((id) => glued.some((r) => r.id === id)).length + REGISTRY_NO_LEFT.filter((id) => noLeft.some((r) => r.id === id)).length, notFound: registryMissing },
    gluedExtra,
    rows: [...glued, ...noLeft],
  };
  const lines = [];
  lines.push(`ХИМИЯ — склеенные карточки соответствий (${SITE})`);
  lines.push(`match-карточек всего: ${matchCards.length}; класс A (склеена левая часть): ${glued.length}; класс B (нет левой колонки): ${noLeft.length}`);
  lines.push(`Реестр: 9 + 10; найдено из реестра: ${report.registry.foundInScript}; не найдено: ${registryMissing.join(", ") || "—"}`);
  lines.push("");
  lines.push("A. Склеенная левая часть:");
  for (const row of glued) lines.push(`  ${row.id.padEnd(10)} ${row.inRegistry ? "[реестр]" : "[вне реестра]"} ${row.detail} | хвост: ${row.gluedTail.slice(-80)}`);
  lines.push("");
  lines.push("B. Без левой колонки:");
  for (const row of noLeft) lines.push(`  ${row.id.padEnd(10)} ${row.inRegistry ? "[реестр]" : "[вне реестра]"} ${row.detail}`);
  lines.push("");
  lines.push(`Вне списка реестра: ${gluedExtra.length} (${gluedExtra.slice(0, 30).join(", ")}${gluedExtra.length > 30 ? ", …" : ""})`);
  console.log(lines.join("\n"));
  if (args.json) {
    await mkdir(path.dirname(path.join(ROOT, args.json)), { recursive: true });
    await writeFile(path.join(ROOT, args.json), JSON.stringify(report, null, 2), "utf8");
    console.log(`\nJSON: ${args.json}`);
  }
  if (args.strict && registryMissing.length) process.exitCode = 1;
}

await main();
