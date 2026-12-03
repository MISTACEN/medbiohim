#!/usr/bin/env node
// Заливка эталонов физиологии из сопоставления с методичкой.
//
// Источник патча: `.tmp/phys-answers.json` — сопоставление 1063 вопросов
// физиологии без эталона с разборами `docs/physiology-explanations/*.md`
// (тот же парсер, что у import_explanation_answers.py). Берутся только
// confidence=high и только целые вопросы: `match_kind=fragment` — это обрывки
// текста в БД, им эталон от родителя не поможет, их надо склеивать отдельно.
//
// UPDATE идемпотентен: пишет только туда, где answer пуст. Перед записью
// снимает старые значения в `.tmp/phys-answers-before.json`.
//
//   node tools/physiology/apply_physiology_answers.mjs            # dry
//   node tools/physiology/apply_physiology_answers.mjs --apply
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const APPLY = process.argv.includes("--apply");
const env = {};
for (const line of fs.readFileSync(path.resolve(process.cwd(), ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (!m) continue;
  let v = m[2];
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  env[m[1]] = v;
}
const cs = env.DB_URL.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
const client = new pg.Client({ connectionString: cs + (cs.includes("?") ? "&" : "?") + "sslmode=no-verify" });
await client.connect();

const all = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), ".tmp/phys-answers.json"), "utf8"));
// Правило владельца: эталон ставится только из методички/учебника. Поэтому
// каждая запись обязана нести доказательство — файл и раздел, откуда взят
// ответ. Запись без evidence не заливается, даже если confidence=high.
const withoutEvidence = all.filter((x) => !String(x.topic_file || "").trim() || !String(x.section || "").trim());
if (withoutEvidence.length) {
  console.log("!! записей без evidence:", withoutEvidence.length, "— они не будут залиты");
}
const picked = all.filter((x) =>
  x.confidence === "high"
  && x.match_kind !== "fragment"
  && String(x.answer || "").trim()
  && String(x.topic_file || "").trim()
  && String(x.section || "").trim()
);
console.log("в патче:", all.length, "| к заливке (high, целые, с источником):", picked.length);

const ids = picked.map((x) => x.question_id);
const existing = (await client.query(
  `select id, coalesce(answer,'') answer, coalesce(explanation,'') explanation from questions where id = any($1::uuid[])`,
  [ids],
)).rows;
const byId = new Map(existing.map((r) => [r.id, r]));
const empty = picked.filter((x) => byId.has(x.question_id) && !byId.get(x.question_id).answer);
console.log("строк найдено в БД:", existing.length, "| с пустым эталоном:", empty.length);

const sample = empty.slice(0, 3).map((x) => ({ key: x.source_key, head: x.question_head?.slice(0, 60), answer: x.answer.slice(0, 90), source: x.topic_file + " / " + x.section }));
console.log(sample);
if (!APPLY) {
  console.log("\ndry-run: ничего не записано. Добавь --apply.");
  await client.end();
  process.exit(0);
}

fs.writeFileSync(path.resolve(process.cwd(), ".tmp/phys-answers-before.json"),
  JSON.stringify(empty.map((x) => ({ id: x.question_id, before: byId.get(x.question_id) })), null, 1), "utf8");

let updated = 0;
await client.query("begin");
try {
  for (const x of empty) {
    const r = await client.query(
      `update questions set answer = $2, explanation = coalesce(nullif($3,''), explanation)
        where id = $1 and coalesce(answer,'') = ''`,
      [x.question_id, x.answer, x.explanation || ""],
    );
    updated += r.rowCount;
  }
  await client.query("commit");
  console.log("обновлено строк:", updated);
} catch (e) {
  await client.query("rollback");
  console.error("откат:", e.message);
  process.exitCode = 1;
}
await client.end();
