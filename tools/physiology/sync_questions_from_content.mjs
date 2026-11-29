// Сверка вопросов банка физиологии с содержимым public/content/physiology.
//
// Зачем: импорт (tools/portals/import_physiology_questions.mjs) пишет
// `on conflict … do nothing`, поэтому правки вариантов и эталонов в JSON на
// сайт не попадают. Живая база отстала: у части заданий варианты склеены с
// текстом соседних вопросов, у части — старый набор вариантов.
//
// Что делает:
//   1. Собирает MCQ из lessons[].tests[].questions и banks[].questions —
//      ровно так же, как импортёр, и считает тот же source_key
//      (phys_mcq:<sha1(kind:text)[:12]>).
//   2. Читает из questions строки предмета физиологии с таким source_key.
//   3. Сравнивает варианты (по подписям) и эталон («Верный ответ: N) …»).
//   4. Печатает расхождения и пишет план в data/physiology/manuals-2026-11-28/
//      question-sync-plan.json.
//
// Запуск:
//   node tools/physiology/sync_questions_from_content.mjs            # только чтение
//   node tools/physiology/sync_questions_from_content.mjs --apply    # запись в БД
//
// Запись трогает только строки с source_key phys_mcq:* предмета физиологии.
// Начатые попытки хранят копию вопроса в снимке сессии и остаются как были.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DIR = path.join(REPO, "public", "content", "physiology");
const OUT = path.join(REPO, "data", "physiology", "manuals-2026-11-28", "question-sync-plan.json");
const APPLY = process.argv.includes("--apply");
const PHYSIOLOGY_SUBJECT = "6957e370-029e-4a9d-a6d2-fedf645328a9";

function readableAnswer(answer, options) {
  // В JSON ответ — номера вариантов через запятую (1-базные), либо пусто.
  const idx = String(answer || "")
    .split(",")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= options.length);
  if (!idx.length) return null;
  const parts = idx.map((n) => `${n}) ${String(options[n - 1] || "").trim()}`);
  return `Верный ответ: ${parts.join("; ")}`;
}

function collect() {
  const rows = [];
  for (const fname of fs.readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "index.json")) {
    const manual = JSON.parse(fs.readFileSync(path.join(DIR, fname), "utf8"));
    if (!Array.isArray(manual.lessons)) continue;
    const push = (q, where) => {
      const text = String(q.text || "").trim();
      const options = (q.options || []).map((o) => String(o).trim());
      if (text.length < 8 || options.length < 2) return;
      const key = crypto.createHash("sha1").update(`mcq:${text}`).digest("hex").slice(0, 12);
      rows.push({
        source_key: `phys_mcq:${key}`,
        file: fname,
        where,
        text,
        options,
        answer: readableAnswer(q.answer, options),
      });
    };
    for (const lesson of manual.lessons) {
      for (const group of lesson.tests || []) {
        for (const q of group.questions || []) push(q, `${manual.title} · занятие ${lesson.number}`);
      }
    }
    for (const bank of manual.banks || []) {
      for (const q of bank.questions || []) push(q, `${bank.title} (${fname})`);
    }
  }
  return rows;
}

function loadEnv() {
  for (const line of fs.readFileSync(path.join(REPO, ".env.local"), "utf8").split("\n")) {
    const m = /^([A-Za-z_0-9]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

function labels(raw) {
  if (!raw) return [];
  let parsed = raw;
  if (typeof raw === "string") {
    try { parsed = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((o) => (typeof o === "string" ? o : String(o?.label ?? o?.text ?? o?.value ?? "")))
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function sameLabels(a, b) {
  if (a.length !== b.length) return false;
  return a.every((x, i) => x === b[i]);
}

// Ключ по тексту: source_key зависит от текста, а тексты вопросов чинились
// после импорта (дефисация, лишние пробелы). Сопоставление по нормализованному
// тексту находит такие строки и показывает, что их source_key устарел.
function textKey(text) {
  return String(text || "")
    .split("\n\n[")[0]
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

const content = collect();
const byKey = new Map();
const byText = new Map();
for (const row of content) {
  if (!byKey.has(row.source_key)) byKey.set(row.source_key, row);
  const tk = textKey(row.text);
  byText.set(tk, byText.has(tk) ? null : row);
}
console.log(`в содержимом MCQ: ${content.length} (уникальных source_key: ${byKey.size})`);

loadEnv();
const { Client } = await import("pg");
const client = new Client({
  connectionString: String(process.env.DB_URL || "").replace(/\?sslmode=\w+/, ""),
  ssl: { rejectUnauthorized: false },
});
await client.connect();

const rows = (
  await client.query(
    "select id, source_key, text, answer, options from questions where subject_id = $1 and source_key like 'phys_mcq:%'",
    [PHYSIOLOGY_SUBJECT],
  )
).rows;

const changed = [];
const unknown = [];
let rematched = 0;
for (const row of rows) {
  let fresh = byKey.get(String(row.source_key || ""));
  let viaText = false;
  if (!fresh) {
    const alt = byText.get(textKey(row.text));
    if (!alt) {
      unknown.push(row.id);
      continue;
    }
    fresh = alt;
    viaText = true;
    rematched += 1;
  }
  const before = labels(row.options);
  const answersDiffer = String(row.answer || "").trim() !== String(fresh.answer || "").trim();
  const optionsDiffer = !sameLabels(before, fresh.options);
  if (!optionsDiffer && !answersDiffer && !viaText) continue;
  changed.push({
    id: row.id,
    source_key: fresh.source_key,
    old_source_key: row.source_key,
    where: fresh.where,
    text: fresh.text.slice(0, 110),
    before,
    after: fresh.options,
    answer_before: row.answer,
    answer_after: fresh.answer,
    options_differ: optionsDiffer,
    answer_differ: answersDiffer,
    key_only: !optionsDiffer && !answersDiffer,
  });
}

const keyOnly = changed.filter((c) => c.key_only).length;

console.log(`в базе MCQ: ${rows.length}, без пары в содержимом: ${unknown.length}, сопоставлено по тексту: ${rematched}`);
console.log(`расхождений: ${changed.length - keyOnly} (варианты: ${changed.filter((c) => c.options_differ).length}, эталон: ${changed.filter((c) => c.answer_differ).length}), только устаревший source_key: ${keyOnly}`);

  for (const item of changed.slice(0, 40)) {
    if (item.key_only) continue;
  console.log("\n•", item.text);
  console.log("  откуда:", item.where);
  if (item.options_differ) {
    console.log("  было:", JSON.stringify(item.before.map((s) => s.slice(0, 60))));
    console.log("  стало:", JSON.stringify(item.after.map((s) => s.slice(0, 60))));
  }
  if (item.answer_differ) {
    console.log("  эталон было:", String(item.answer_before || "—").slice(0, 90));
    console.log("  эталон стало:", String(item.answer_after || "—").slice(0, 90));
  }
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(
  OUT,
  JSON.stringify(
    {
      generated_at: new Date().toISOString(),
      subject_id: PHYSIOLOGY_SUBJECT,
      content_questions: content.length,
      db_questions: rows.length,
      db_without_content: unknown.length,
      changed: changed.map((c) => ({
        id: c.id,
        source_key: c.source_key,
        text: c.text,
        where: c.where,
        before: c.before,
        after: c.after,
        answer_before: c.answer_before,
        answer_after: c.answer_after,
      })),
    },
    null,
    1,
  ) + "\n",
);
console.log(`\nплан: ${path.relative(REPO, OUT)}`);

if (!APPLY) {
  console.log("--dry: БД не изменена. Для записи запустите с --apply");
} else {
  // Ключ нового source_key может быть занят другой строкой: тогда update упадёт
  // по уникальному индексу. Такие строки пропускаем и считаем отдельно.
  const busyKeys = new Set(rows.map((r) => String(r.source_key || "")));
  for (const c of changed) busyKeys.delete(String(c.old_source_key || ""));
  const snapshot = changed.map((c) => ({
    id: c.id,
    source_key: c.old_source_key,
    text: c.text,
    options_before: c.before,
    answer_before: c.answer_before,
  }));
  const snapPath = path.join(path.dirname(OUT), `question-sync-before-${Date.now()}.json`);
  fs.writeFileSync(snapPath, JSON.stringify({ subject_id: PHYSIOLOGY_SUBJECT, rows: snapshot }, null, 1) + "\n");
  console.log(`снимок до записи: ${path.relative(REPO, snapPath)}`);

  let updated = 0;
  let keyUpdated = 0;
  const skipped = [];
  for (const item of changed) {
    if (item.key_only) {
      if (busyKeys.has(item.source_key)) {
        skipped.push({ id: item.id, source_key: item.source_key, reason: "source_key занят другой строкой" });
        continue;
      }
      await client.query("update questions set source_key = $1 where id = $2", [item.source_key, item.id]);
      keyUpdated += 1;
      continue;
    }
    if (!item.options_differ && !item.answer_differ) continue;
    if (busyKeys.has(item.source_key)) {
      skipped.push({ id: item.id, source_key: item.source_key, reason: "source_key занят другой строкой" });
      continue;
    }
    const correct = new Set(
      String(item.answer_after || "")
        .split(";")
        .map((part) => Number((/(\d{1,2})\)/.exec(part) || [])[1]))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= item.after.length),
    );
    const options = item.after.map((label, index) => ({ label, correct: correct.has(index + 1) }));
    await client.query(
      "update questions set options = $1::jsonb, answer = $2, source_key = $3 where id = $4",
      [JSON.stringify(options), item.answer_after, item.source_key, item.id],
    );
    updated += 1;
  }
  console.log(`обновлено в базе: ${updated}, пересчитан source_key без правки текста: ${keyUpdated}`);
  if (skipped.length) {
    console.log(`пропущено из-за занятого source_key: ${skipped.length}`);
    for (const s of skipped.slice(0, 10)) console.log("  ", s.id, s.source_key);
  }
}

await client.end();
