#!/usr/bin/env node
/**
 * Перенос тестовых заданий методички 2 («Задачи и упражнения», стр. 59–112).
 *
 * В книге у этих тестов НЕТ таблицы ответов. Поэтому сначала ищем тот же вопрос
 * в базе (банк задачника `chem-archive`, сборник методички 1 и т. п.): если текст
 * совпал, эталон уже известен. Остальные переносим как открытые вопросы с
 * пометкой `answer_status = 'missing'` — они не попадают в контроль и экзамен
 * и требуют разбора.
 *
 * Запуск:
 *   node tools/chem/import_part2_tests.mjs             # разбор и сверка, без записи
 *   node tools/chem/import_part2_tests.mjs --apply     # создать тесты и вопросы
 *   node tools/chem/import_part2_tests.mjs --json out.json
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const BOOK = path.join(REPO, "docs", "methodichki", "metodichka-2-uprazhneniya", "testovye-zadaniya.md");
const SUBJECT = "67f64120-ceac-45bf-a0cf-55d07b5379cc"; // chemistry_organic_physical
const APPLY = process.argv.includes("--apply");
const jsonAt = process.argv.includes("--json") ? process.argv[process.argv.indexOf("--json") + 1] : null;

/**
 * Тесты по сотне заданий: один тест на 1–512 — неподъёмный, а сотня — ровно
 * один экран выбора количества в подготовке.
 */
const SECTIONS = [
  { key: "local:t-m2-1", title: "Упражнения 2: тесты 1–100", from: 1, to: 100 },
  { key: "local:t-m2-2", title: "Упражнения 2: тесты 101–200", from: 101, to: 200 },
  { key: "local:t-m2-3", title: "Упражнения 2: тесты 201–300", from: 201, to: 300 },
  { key: "local:t-m2-4", title: "Упражнения 2: тесты 301–400", from: 301, to: 400 },
  { key: "local:t-m2-5", title: "Упражнения 2: тесты 401–512", from: 401, to: 512 },
];

function normalize(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (c) => String("₀₁₂₃₄₅₆₇₈₉".indexOf(c)))
    .replace(/<sub>|<\/sub>/g, "")
    .replace(/[^a-zа-я0-9]+/g, "");
}

/**
 * Задания методички: номер(а), текст, страница.
 *
 * Заголовок задания — начало строки «**31.**», а необязательные знаки
 * закрывают его где угодно в строке: часть заданий перенесена на следующую
 * страницу, и маркер страницы стоит посреди предложения. Поэтому маркер
 * страницы НЕ завершает задание, а только запоминает номер страницы.
 */
export function parseTasks(md) {
  const lines = md.split(/\r?\n/);
  const tasks = [];
  let page = 0;
  let cur = null;
  const flush = () => {
    if (!cur) return;
    const body = cur.lines.join("\n").trim();
    tasks.push({
      numbers: cur.numbers,
      page: cur.page,
      heading: cur.heading,
      body,
      text: `${cur.heading}${body ? "\n" + body : ""}`.trim(),
    });
    cur = null;
  };
  for (const raw of lines) {
    const line = raw.replace(/\u00ad/g, "");
    const pageMark = line.match(/^##\s+Стр\.\s+(\d+)/);
    if (pageMark) {
      page = Number(pageMark[1]);
      continue;
    }
    if (/^#\s/.test(line)) continue;
    // Закрывающие «**» могут стоять ниже (жирный заголовок переносится на
    // несколько строк), поэтому требуем только открывающие и точку.
    const head = line.match(/^\*\*\s*([0-9][\d\s,\u2013-]*?)\.\s*(.*)$/);
    if (head) {
      flush();
      const numbers = head[1]
        .split(/[,\s]+/)
        .flatMap((part) => {
          const range = part.match(/^(\d+)[\u2013-](\d+)$/);
          if (range) {
            const from = Number(range[1]);
            let to = Number(range[2]);
            // В книге есть опечатка «251-152» (стр. 97): вторая цифра — та же
            // сотня. Читаем такой диапазон как два соседних номера.
            if (to < from) to = from + 1;
            // «1-2» — две задачи подряд, а не диапазон на весь раздел.
            return to - from <= 9 ? Array.from({ length: to - from + 1 }, (_, i) => from + i) : [from];
          }
          return /^\d+$/.test(part) ? [Number(part)] : [];
        })
        .filter((n) => Number.isFinite(n));
      const rest = head[2].replace(/\*\*/g, "").trim();
      cur = { numbers, page, heading: rest, lines: [] };
      continue;
    }
    if (cur) cur.lines.push(line);
  }
  flush();
  return tasks;
}

/**
 * Текст вопроса для сайта: таблицы книги превращаются в строки «слева — справа»,
 * иначе в карточке висяли сырые символы «|» и строка «| --- | --- |».
 */
export function formatTaskText(task) {
  const lines = task.text.split(/\r?\n/);
  const out = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (out.length && out[out.length - 1] !== "") out.push("");
      continue;
    }
    if (/^\|?\s*:?-{3,}/.test(line)) continue; // разделитель таблицы
    if (line.startsWith("|")) {
      const cells = line.split("|").map((cell) => cell.trim()).filter(Boolean);
      if (!cells.length) continue;
      out.push(cells.join(" — "));
      continue;
    }
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Тип вопроса по формулировке. */
function detectType(task) {
  const text = `${task.heading} ${task.body}`;
  if (/установите соответствие/i.test(text) && /^[А-Я]\)/m.test(task.body)) return "matching";
  if (/выберите (один|правильный)|один правильный ответ/i.test(text)) return "mcq";
  return "open";
}

function connectionString() {
  const file = path.join(REPO, ".env.local");
  if (!fs.existsSync(file)) return null;
  const env = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let value = m[2];
    if (/^["'].*["']/.test(value)) value = value.slice(1, -1);
    env[m[1]] = value;
  }
  if (!env.DB_URL) return null;
  const base = env.DB_URL.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
  return base + (base.includes("?") ? "&" : "?") + "sslmode=no-verify";
}

const cs = connectionString();
if (!cs) {
  console.error("нет .env.local с DB_URL");
  process.exit(2);
}

const tasks = parseTasks(fs.readFileSync(BOOK, "utf8"));
console.log(`разобрано заданий: ${tasks.length}`);
const byPage = tasks.reduce((acc, t) => ({ ...acc, [t.page]: (acc[t.page] ?? 0) + 1 }), {});
console.log("страницы:", Object.entries(byPage).map(([p, n]) => `${p}:${n}`).join(" "));

const client = new pg.Client({ connectionString: cs });
await client.connect();

// Все вопросы с эталоном — кандидаты на совпадение по тексту.
const rows = (await client.query(
  `select id::text, source_key, type, text, answer, options
     from public.questions
    where subject_id = $1 and answer is not null and btrim(answer) <> ''
    order by id`,
  [SUBJECT],
)).rows;

const exact = new Map();
const prefix = new Map();
for (const row of rows) {
  const key = normalize(row.text);
  if (!key) continue;
  if (!exact.has(key)) exact.set(key, row);
  const short = key.slice(0, 90);
  if (short.length >= 40 && !prefix.has(short)) prefix.set(short, row);
}

const matched = [];
const unmatched = [];
for (const task of tasks) {
  const key = normalize(task.text);
  const hit = exact.get(key) ?? (key.length >= 40 ? prefix.get(key.slice(0, 90)) : undefined);
  if (hit) matched.push({ task, hit });
  else unmatched.push(task);
}

const matchRate = ((matched.length / tasks.length) * 100).toFixed(1);
console.log(`нашёлся готовый эталон: ${matched.length} (${matchRate}%), без эталона: ${unmatched.length}`);
const types = tasks.reduce((acc, t) => ({ ...acc, [detectType(t)]: (acc[detectType(t)] ?? 0) + 1 }), {});
console.log("типы:", types);

if (jsonAt) {
  fs.writeFileSync(
    path.resolve(REPO, jsonAt),
    JSON.stringify({
      generated_at: new Date().toISOString(),
      tasks: tasks.length,
      matched: matched.map((m) => ({ numbers: m.task.numbers, source_key: m.hit.source_key, type: m.hit.type })),
      unmatched: unmatched.map((t) => ({ numbers: t.numbers, page: t.page, text: t.text.slice(0, 200) })),
    }, null, 1),
  );
  console.log("отчёт:", jsonAt);
}

if (!APPLY) {
  console.log("\nсухой прогон: ничего не записано (--apply чтобы создать тесты)");
  await client.end();
  process.exit(0);
}

// Готовим записи: совпавшие вопросы переиспользуем, остальные создаём заново.
const linked = new Map();   // task -> existing question id
const created = [];         // task -> new question
for (const item of matched) linked.set(item.task, item.hit.id);
for (const task of unmatched) created.push(task);

const createdQuestions = [];
await client.query("begin");
try {
  const tests = new Map();
  for (const section of SECTIONS) {
    const existing = (await client.query("select id::text from public.tests where source_key = $1", [section.key])).rows[0];
    if (existing) { tests.set(section.key, existing.id); continue; }
    const inserted = (await client.query(
      `insert into public.tests (subject_id, title, is_published, source_key, teacher_visible)
       values ($1, $2, true, $3, true) returning id::text`,
      [SUBJECT, section.title, section.key],
    )).rows[0];
    tests.set(section.key, inserted.id);
  }

  const usedKeys = new Set((await client.query(
    "select source_key from public.questions where source_key like 'dvgmu-2017-p2:%'",
  )).rows.map((row) => row.source_key));
  // Уже перенесённые задания узнаём по номеру в порядке теста: повторный
  // запуск ничего не добавляет и ничего не копирует.
  const done = new Set();
  for (const row of (await client.query(
    `select t.source_key, tq.order_index from public.test_questions tq join public.tests t on t.id = tq.test_id
      where t.source_key like 'local:t-m2-%'`,
  )).rows) done.add(`${row.source_key}:${row.order_index}`);

  for (const task of tasks) {
    const first = task.numbers[0];
    const section = SECTIONS.find((item) => first >= item.from && first <= item.to) ?? SECTIONS[SECTIONS.length - 1];
    const testId = tests.get(section.key);
    if (done.has(`${section.key}:${first}`)) continue;
    const hit = matched.find((item) => item.task === task);
    let questionId = hit?.hit.id ?? null;
    // Один и тот же вопрос из банка может подойти двум заданиям книги:
    // второй раз ссылку не поставить — делаем свою копию без эталона.
    if (questionId) {
      const taken = (await client.query(
        "select 1 from public.test_questions where test_id = $1 and question_id = $2",
        [testId, questionId],
      )).rowCount;
      if (taken) questionId = null;
    }

    if (!questionId) {
      let sourceKey = `dvgmu-2017-p2:${first}`;
      let suffix = 2;
      while (usedKeys.has(sourceKey)) sourceKey = `dvgmu-2017-p2:${first}-${suffix++}`;
      usedKeys.add(sourceKey);
      const text = `${task.numbers.join("–")}. ${formatTaskText(task).replace(/\*\*/g, "")}`.trim();
      const inserted = (await client.query(
        `insert into public.questions (subject_id, type, text, answer, options, is_published, answer_status, source_key)
         values ($1, 'open', $2, null, '[]'::jsonb, true, 'missing', $3) returning id::text`,
        [SUBJECT, text, sourceKey],
      )).rows[0];
      questionId = inserted.id;
      createdQuestions.push({ source_key: sourceKey, numbers: task.numbers, page: task.page });
    }

    // Повторный запуск не должен плодить повторы: связи проверяем заранее.
    await client.query(
      `insert into public.test_questions (test_id, question_id, order_index)
       select $1, $2, $3
        where not exists (
          select 1 from public.test_questions where test_id = $1 and question_id = $2)`,
      [testId, questionId, first],
    );
  }
  await client.query("commit");
} catch (error) {
  await client.query("rollback");
  console.error("откат:", error.message);
  await client.end();
  process.exit(1);
}

console.log(`\nсоздано вопросов без эталона: ${createdQuestions.length}`);
console.log(`переиспользовано готовых: ${matched.length}`);
for (const section of SECTIONS) {
  const n = (await client.query(
    `select count(*)::int n from public.test_questions tq join public.tests t on t.id = tq.test_id where t.source_key = $1`,
    [section.key],
  )).rows[0].n;
  console.log(`  ${section.key}: ${n} вопросов`);
}
await client.end();
