#!/usr/bin/env node
// Закрытие пустых эталонов физиологии по подготовленному сопоставлению.
//
// Источник: `.tmp/phys-fill/answers.json` (61 вопрос: 18 mcq, 35 open, 8 theory).
// Каждая запись несёт доказательство — `quote` + `sourceFile` + `sourceSection`
// из `docs/physiology-explanations/*.md`, архива `_источники` или конспектов.
// Записи с `matched: "none"` не заливаются: ответа в источниках нет.
//
// Что обновляется (и только это):
//   * questions.answer                        — эталон;
//   * questions.options[].correct (только mcq) — флаг по label из answers.json.
// Другие таблицы и поля не трогаются. Никаких INSERT/DELETE/TRUNCATE.
//
// Поведение:
//   * по умолчанию dry-run: подключается к БД, печатает план, ничего не пишет;
//   * `--apply` — пишет только в пустые эталоны (answer is null or '').
//     Непустой эталон, отличающийся от цели, не перезаписывается — попадает
//     в отчёт как «пропущено».
//
// Запуск:
//   node tools/physiology/fill_missing_answers.mjs            # dry-run
//   node tools/physiology/fill_missing_answers.mjs --apply    # запись
//
// ВАЖНО: не запускать с --apply без отдельного разрешения владельца.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ANSWERS = path.join(REPO, ".tmp", "phys-fill", "answers.json");
const APPLY = process.argv.includes("--apply");
const VALID_MATCH = new Set(["exact", "partial", "none"]);

function loadEnv() {
  const file = path.join(REPO, ".env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_0-9]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

function norm(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[*⚠]/g, "")
    .replace(/[^\p{L}\p{N}%.,;:\-–—]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function loadAnswers() {
  if (!fs.existsSync(ANSWERS)) {
    throw new Error("нет файла сопоставления: " + path.relative(REPO, ANSWERS));
  }
  const rows = JSON.parse(fs.readFileSync(ANSWERS, "utf8"));
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("answers.json пуст или не массив");
  }
  const seen = new Set();
  rows.forEach((r, i) => {
    const where = "answers[" + i + "]";
    if (!r || typeof r !== "object") throw new Error(where + ": не объект");
    if (!r.id || !/^[0-9a-f-]{36}$/i.test(String(r.id))) throw new Error(where + ": плохой id");
    if (seen.has(r.id)) throw new Error(where + ": дубль id " + r.id);
    seen.add(r.id);
    if (!VALID_MATCH.has(r.matched)) throw new Error(where + ": matched=" + r.matched);
    if (r.matched !== "none") {
      for (const field of ["answer", "quote", "sourceFile", "sourceSection"]) {
        if (!String(r[field] ?? "").trim()) throw new Error(where + ": пустое поле " + field);
      }
    }
  });
  return rows;
}

// Индексы вариантов, чьи label входят в answer. Сначала точное совпадение
// (одиночный ответ), затем вхождение (мультивыбор: в answer склеены 2+ label).
function pickCorrect(options, answer) {
  const answerNorm = norm(answer);
  if (!answerNorm) return [];
  const exact = [];
  options.forEach((o, i) => {
    if (norm(o.label) === answerNorm) exact.push(i);
  });
  if (exact.length) return exact;
  const contained = [];
  options.forEach((o, i) => {
    const label = norm(o.label);
    if (label && label.length >= 4 && answerNorm.includes(label)) contained.push(i);
  });
  return contained;
}

function normalizeOptions(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((o) =>
    typeof o === "string" ? { label: o, correct: false } : { ...o, correct: Boolean(o.correct) },
  );
}

function readableAnswer(options, indexes) {
  return (
    "Верный ответ: " +
    indexes
      .map((i) => (i + 1) + ") " + String(options[i].label ?? "").replace(/[;,\s]+$/, ""))
      .join("; ")
  );
}

async function main() {
  const rows = loadAnswers();
  const targets = rows.filter((r) => r.matched !== "none");
  const skippedNone = rows.length - targets.length;
  console.log("answers.json: " + rows.length + " записей, к заливке " + targets.length + ", none " + skippedNone);

  loadEnv();
  if (!process.env.DB_URL) throw new Error("в .env.local нет DB_URL");
  const client = new pg.Client({
    connectionString: String(process.env.DB_URL).replace(/\?sslmode=\w+/, ""),
    ssl: { rejectUnauthorized: false },
  });
  client.on("error", () => {});
  await client.connect();

  const ids = rows.map((r) => r.id);
  const dbRows = (
    await client.query(
      "select id, type, text, coalesce(answer,'') as answer, options from questions where id = any($1::uuid[])",
      [ids],
    )
  ).rows;
  const byId = new Map(dbRows.map((r) => [r.id, r]));

  const plan = [];
  const problems = [];
  for (const r of targets) {
    const q = byId.get(r.id);
    if (!q) {
      problems.push({ id: r.id, reason: "вопроса нет в БД" });
      continue;
    }
    let targetAnswer = r.answer;
    let nextOptions = null;
    if (q.type === "mcq") {
      const options = normalizeOptions(q.options);
      if (options.length < 2) {
        problems.push({ id: r.id, reason: "в БД < 2 вариантов" });
        continue;
      }
      const idxs = pickCorrect(options, r.answer);
      if (!idxs.length) {
        problems.push({ id: r.id, reason: "label из answer.json не найден среди вариантов" });
        continue;
      }
      nextOptions = options.map((o, i) => ({ label: o.label, correct: idxs.includes(i) }));
      targetAnswer = readableAnswer(options, idxs);
    }
    const current = String(q.answer ?? "").trim();
    if (current) {
      const same = current === targetAnswer;
      plan.push({ id: r.id, type: q.type, action: same ? "уже_заполнено" : "пропущено_непусто",
        text: q.text, current, target: targetAnswer, options: null });
      continue;
    }
    plan.push({ id: r.id, type: q.type, action: "заполнить", text: q.text,
      current, target: targetAnswer, options: nextOptions });
  }

  const counters = plan.reduce((acc, p) => ((acc[p.action] = (acc[p.action] || 0) + 1), acc), {});
  console.log("план: " + JSON.stringify(counters));
  if (problems.length) {
    console.log("проблемных записей: " + problems.length);
    for (const p of problems) console.log("  ! " + p.id + ": " + p.reason);
  }

  const toFill = plan.filter((p) => p.action === "заполнить");
  for (const p of toFill.slice(0, 12)) {
    console.log("\n• [" + p.type + "] " + String(p.text || "").slice(0, 78));
    console.log("  -> " + String(p.target).slice(0, 120));
  }
  if (toFill.length > 12) console.log("  … ещё " + (toFill.length - 12));

  if (!APPLY) {
    console.log("\n--dry-run: БД не изменена. Для записи: --apply");
    await client.end();
    return;
  }

  if (toFill.some((p) => p.type === "mcq" && !p.options)) {
    throw new Error("mcq без рассчитанных options — запись отменена");
  }

  await client.query("begin");
  try {
    let n = 0;
    for (const p of toFill) {
      if (p.type === "mcq") {
        await client.query(
          "update questions set answer = $2, options = $3::jsonb where id = $1 and (answer is null or answer = '')",
          [p.id, p.target, JSON.stringify(p.options)],
        );
      } else {
        await client.query(
          "update questions set answer = $2 where id = $1 and (answer is null or answer = '')",
          [p.id, p.target],
        );
      }
      n += 1;
    }
    await client.query("commit");
    console.log("\nобновлено в БД: " + n);
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
