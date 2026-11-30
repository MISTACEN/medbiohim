/**
 * Перенос разборов из репозитория в банк вопросов Supabase.
 *
 * В таблице public.questions у предмета «Физиология» 2078 mcq, а explanation
 * заполнен лишь у 185 — и текст там старой версии. В репозитории разбор есть
 * у всех 2273 тестов. Скрипт дословно сопоставляет вопросы по тексту и
 * записывает explanation из `public/content/physiology/*.json`.
 *
 * Сопоставление: нормализация (нижний регистр, ё→е, без пунктуации) плюс
 * вариант без пробелов — в БД часть текстов импортирована с разрывами слов
 * («пони жается», «кон вергенции»).
 *
 * Только UPDATE одной колонки; строки не создаёт и не удаляет.
 *
 *   node tools/physiology/sync_question_explanations.mjs           # сухой прогон
 *   node tools/physiology/sync_question_explanations.mjs --apply   # запись
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const CONTENT = path.join(REPO, "public", "content", "physiology");
const APPLY = process.argv.includes("--apply");
const LIMIT = Number((process.argv.find((a) => a.startsWith("--limit=")) || "").slice(8)) || 0;

const TOPICS = [
  "vozbudimye-sistemy",
  "cns",
  "krov-endokrin",
  "serdce-sosudistaya",
  "dyhanie-vydelenie",
  "pishchevarenie-obmen",
  "sensornye-vnd",
];

const LATIN = "aecopxykmtHBKOPCTAMXE";
const CYRIL = "аесорхукмтНВКОРСТАМХЕ";
const toCyril = (s) => s.replace(/[a-zA-Z]/g, (ch) => {
  const i = LATIN.indexOf(ch);
  return i >= 0 ? CYRIL[i] : ch;
});

/** Ключ для сопоставления: без регистра, ё, пунктуации и пробелов. */
const key = (text) =>
  toCyril(String(text || "").toLowerCase().replace(/ё/g, "е"))
    .replace(/[^0-9а-яa-z]/g, "")
    .slice(0, 400);

function repoExplanations() {
  const map = new Map();
  for (const topic of TOPICS) {
    const manual = JSON.parse(fs.readFileSync(path.join(CONTENT, `${topic}.json`), "utf8"));
    const groups = [
      ...manual.lessons.flatMap((lesson) => lesson.tests || []),
      ...(manual.banks || []),
    ];
    for (const group of groups) {
      for (const question of group.questions || []) {
        const explanation = String(question.explanation || "").trim();
        if (!explanation) continue;
        map.set(key(question.text), { explanation, topic, text: question.text });
      }
    }
  }
  return map;
}

function envValue(name) {
  const env = fs.readFileSync(path.join(REPO, ".env.local"), "utf8");
  const match = env.match(new RegExp(`^\\s*${name}\\s*=\\s*([^\\r\\n]+)`, "m"));
  return match ? match[1].trim().replace(/^["']|["']$/g, "") : "";
}

async function main() {
  const repo = repoExplanations();
  console.log(`разборов в репозитории: ${repo.size}`);

  let connection = envValue("DB_URL");
  try {
    const url = new URL(connection);
    url.searchParams.delete("sslmode");
    connection = url.toString();
  } catch {}

  const client = new pg.Client({ connectionString: connection, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const { rows } = await client.query(`
      select q.id::text, q.text, q.type, q.explanation
        from public.questions q
        join public.subjects s on s.id = q.subject_id
       where s.name = 'Физиология' and q.type = 'mcq'
    `);
    console.log(`mcq в базе: ${rows.length}`);

    const updates = [];
    let matched = 0;
    let noRepo = 0;
    for (const row of rows) {
      const hit = repo.get(key(row.text));
      if (!hit) { noRepo += 1; continue; }
      matched += 1;
      const current = String(row.explanation || "").trim();
      if (current !== hit.explanation) {
        updates.push({ id: row.id, explanation: hit.explanation, text: row.text, had: Boolean(current) });
      }
    }

    const empty = updates.filter((u) => !u.had).length;
    console.log(`сопоставлено с репозиторием: ${matched}`);
    console.log(`без пары в репозитории: ${noRepo}`);
    console.log(`к записи: ${updates.length} (пустых было ${empty}, заменяются ${updates.length - empty})`);

    const plan = LIMIT ? updates.slice(0, LIMIT) : updates;
    console.log("\nпримеры:");
    for (const u of plan.slice(0, 5)) {
      console.log(`  ${u.id.slice(0, 8)}  «${u.text.slice(0, 55)}»\n     → ${u.explanation.slice(0, 80)}`);
    }

    if (!APPLY) {
      console.log(`\nсухой прогон${LIMIT ? ` (лимит ${LIMIT})` : ""}: база не изменялась`);
      return;
    }

    await client.query("begin");
    let written = 0;
    for (const u of plan) {
      await client.query("update public.questions set explanation = $1 where id = $2", [u.explanation, u.id]);
      written += 1;
    }
    await client.query("commit");
    console.log(`\nзаписано: ${written}`);
  } finally {
    await client.end().catch(() => {});
  }
}

main().catch((error) => {
  console.error("FAILED:", String(error.message).slice(0, 200));
  process.exit(1);
});
