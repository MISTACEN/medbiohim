/**
 * Пак 22 / У-072 — план импорта 12 отсутствующих пар темы 1.3.
 *
 * Только чтение: скрипт сверяет подготовленный JSON
 * `data/chemistry/drafts/chem-1.3-missing-pairs.json` с текущими строками
 * `dvgmu-2016-p1-1.3:*` в прод-БД (SELECT) и печатает план изменений.
 * НИЧЕГО не пишет и не применяет; для применения нужен отдельный
 * идемпотентный импортёр и решение родителя.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { connectDb, ROOT } from "./lib/db.mjs";

function normAnswer(value) {
  return String(value ?? "").trim().toUpperCase().replace(/Ё/g, "Е");
}

function rowKey(row) {
  return `${row.source_key} [${row.type}]`;
}

const draftPath = path.join(ROOT, "data", "chemistry", "drafts", "chem-1.3-missing-pairs.json");
const draft = JSON.parse(await readFile(draftPath, "utf8"));

const rows = draft.cards.flatMap((card) => card.rows.map((row) => ({ ...row, card: card.card })));
const problems = [];
const expectedKeys = new Set(
  ["18", "19", "20", "21", "22", "23", "26", "27", "28", "29", "30", "31"].map(
    (n) => `dvgmu-2016-p1-1.3:${n}`,
  ),
);
const seen = new Set();
for (const row of rows) {
  if (seen.has(row.source_key)) problems.push(`дубль source_key в JSON: ${row.source_key}`);
  seen.add(row.source_key);
  if (!expectedKeys.has(row.source_key)) problems.push(`лишний source_key в JSON: ${row.source_key}`);
  if (row.type === "matching") {
    const lefts = (row.options ?? []).filter((o) => o.side === "left");
    const rights = (row.options ?? []).filter((o) => o.side === "right");
    if (lefts.length !== 2) problems.push(`${row.source_key}: слева ${lefts.length} пунктов вместо 2`);
    if (rights.length !== 5) problems.push(`${row.source_key}: справа ${rights.length} вариантов вместо 5 (А–Д)`);
    const answerParts = row.answer == null ? [] : String(row.answer).split("|").map((p) => p.trim());
    if (row.answer == null && row.answer_status !== "missing_in_key") {
      problems.push(`${row.source_key}: пустой эталон без пометки missing_in_key`);
    }
    if (row.answer != null && answerParts.length !== lefts.length) {
      problems.push(`${row.source_key}: в эталоне ${answerParts.length} пар вместо ${lefts.length}`);
    }
    for (const part of answerParts) {
      if (!rights.some((o) => o.label === part)) {
        problems.push(`${row.source_key}: буква «${part}» не найдена среди правых вариантов`);
      }
    }
  } else if (row.type === "mcq") {
    const correct = (row.options ?? []).filter((o) => o.correct);
    if (correct.length !== 1) problems.push(`${row.source_key}: верных вариантов ${correct.length}, нужен 1`);
    if (correct[0] && normAnswer(correct[0].label) !== normAnswer(row.answer)) {
      problems.push(`${row.source_key}: answer «${row.answer}» не совпадает с отмеченным «${correct[0].label}»`);
    }
  } else {
    problems.push(`${row.source_key}: неизвестный type «${row.type}»`);
  }
}
for (const key of expectedKeys) {
  if (!seen.has(key)) problems.push(`в JSON нет строки ${key}`);
}

const client = await connectDb();
let dbRows;
try {
  const result = await client.query(
    "select source_key, type, options, answer, is_published, media from questions where source_key like 'dvgmu-2016-p1-1.3:%' order by source_key",
  );
  dbRows = new Map(result.rows.map((row) => [row.source_key, row]));
} finally {
  await client.end();
}

const plan = [];
let present = 0;
let matchingWithRights = 0;
for (const row of rows) {
  const db = dbRows.get(row.source_key);
  if (!db) {
    plan.push({ action: "insert", key: row.source_key, type: row.type, detail: `${row.card}: строки нет в БД` });
    continue;
  }
  present += 1;
  const diffs = [];
  if (String(db.type) !== row.type) diffs.push(`type: в БД ${db.type}, в JSON ${row.type}`);
  if (row.type === "matching") {
    const rights = Array.isArray(db.options) ? db.options.filter((o) => o && o.side === "right") : [];
    if (rights.length) matchingWithRights += 1;
    else diffs.push("нет правой колонки options side=right (нечем отвечать, кроме эталона)");
    if (normAnswer(db.answer) !== normAnswer(row.answer)) {
      diffs.push(`answer: в БД «${db.answer}», в JSON «${row.answer}»`);
    }
  } else if (normAnswer(db.answer) !== normAnswer(row.answer)) {
    diffs.push(`answer: в БД «${db.answer}», в JSON «${row.answer}»`);
  }
  if (diffs.length) {
    plan.push({ action: "update", key: row.source_key, type: row.type, detail: diffs.join("; ") });
  }
}
let extras = 0;
for (const key of dbRows.keys()) {
  if (!expectedKeys.has(key)) extras += 1;
}
if (extras) console.log(`прочих строк 1.3 вне 12 целевых: ${extras} (не трогаем)`);

console.log("Пак 22 / У-072 — сверка JSON с прод-БД (только SELECT, запись не выполнялась)");
console.log(`JSON: ${draftPath}`);
console.log(`карточек: ${draft.cards.length}, строк: ${rows.length}; в БД уже есть: ${present}, matching с правой колонкой: ${matchingWithRights}`);
console.log(`проверка JSON: ${problems.length ? "ошибки" : "ок"}`);
for (const problem of problems) console.log(`  ! ${problem}`);
console.log(`план изменений: ${plan.length}`);
for (const item of plan) {
  console.log(`  ${item.action.toUpperCase()} ${item.key} — ${item.detail}`);
}
console.log("\nИТОГ: ничего не применено. Для импорта нужен отдельный --apply-скрипт по этому JSON и решение родителя.");
