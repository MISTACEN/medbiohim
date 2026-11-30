/**
 * Аудит банка public.questions против репозитория. Только SELECT, ничего не меняет.
 *
 *   node tools/physiology/audit_question_bank.mjs
 *
 * Классифицирует строки предмета «Физиология»: matched (есть в репозитории),
 * fragment (обрывок другого вопроса), short (<50 символов), lowercase (начинается
 * со строчной — подпись подпункта), unique (настоящий вопрос, которого нет в репозитории).
 * CSV с «только в БД» кладётся в $AUDIT_OUT.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = process.env.AUDIT_OUT || "C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch";
const TOPICS = ["vozbudimye-sistemy","cns","krov-endokrin","serdce-sosudistaya","dyhanie-vydelenie","pishchevarenie-obmen","sensornye-vnd"];

const LATIN = "aecopxykmtHBKOPCTAMXE", CYRIL = "аесорхукмтНВКОРСТАМХЕ";
const toCyril = (s) => s.replace(/[a-zA-Z]/g, (ch) => { const i = LATIN.indexOf(ch); return i >= 0 ? CYRIL[i] : ch; });
const key = (t) => toCyril(String(t || "").toLowerCase().replace(/ё/g, "е")).replace(/[^0-9а-яa-z]/g, "").slice(0, 400);
const norm = (t) => String(t || "").toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();

// --- репозиторий ---
const repoItems = { mcq: new Map(), open: new Map() };
const perTopic = {};
for (const topic of TOPICS) {
  const m = JSON.parse(fs.readFileSync(path.join(REPO, "public/content/physiology", `${topic}.json`), "utf8"));
  const counts = { mcq: 0, open: 0 };
  for (const lesson of m.lessons) {
    for (const group of lesson.tests || []) {
      for (const q of group.questions || []) {
        if (repoItems.mcq.has(key(q.text))) continue;
        repoItems.mcq.set(key(q.text), { text: q.text, topic, hasExplanation: Boolean(String(q.explanation || "").trim()) });
        counts.mcq++;
      }
    }
    for (const field of ["questions", "situational"]) {
      for (const it of lesson[field] || []) {
        const text = typeof it === "string" ? it : it.text;
        if (repoItems.open.has(key(text))) continue;
        repoItems.open.set(key(text), { text, topic, answered: Boolean(it.answer) });
        counts.open++;
      }
    }
  }
  for (const bank of m.banks || []) {
    for (const q of bank.questions || []) {
      if (repoItems.mcq.has(key(q.text))) continue;
      repoItems.mcq.set(key(q.text), { text: q.text, topic, hasExplanation: Boolean(String(q.explanation || "").trim()) });
      counts.mcq++;
    }
  }
  perTopic[topic] = counts;
}

// --- база ---
const env = fs.readFileSync(path.join(REPO, ".env.local"), "utf8");
const raw = env.match(/^\s*DB_URL\s*=\s*([^\r\n]+)/m)[1].trim().replace(/^["']|["']$/g, "");
let conn = raw;
try { const u = new URL(raw); u.searchParams.delete("sslmode"); conn = u.toString(); } catch {}
const client = new pg.Client({ connectionString: conn, ssl: { rejectUnauthorized: false } });
await client.connect();
const { rows } = await client.query(`
  select q.id::text, q.text, q.type, q.options, q.answer, coalesce(q.explanation,'') as explanation
    from public.questions q join public.subjects s on s.id=q.subject_id
   where s.name='Физиология' order by q.type, q.id`);
await client.end();

const mcqTexts = [...repoItems.mcq.values()].map((x) => norm(x.text));
const openTexts = [...repoItems.open.values()].map((x) => norm(x.text));

function classify(row) {
  const pool = row.type === "mcq" ? repoItems.mcq : repoItems.open;
  const hit = pool.get(key(row.text));
  if (hit) return { status: "matched", hit };
  const n = norm(row.text);
  // подстрока другого вопроса = обрывок
  const fragmentOf = [...mcqTexts, ...openTexts].find((t) => t.length > n.length + 15 && t.includes(n.slice(0, 40)));
  if (fragmentOf) return { status: "fragment" };
  if (n.length < 50) return { status: "short" };
  if (/^[а-яa-z]/.test(n)) return { status: "lowercase" };
  return { status: "unique" };
}

const stats = {};
const dbOnly = [];
const matchedNoExplanation = [];
for (const row of rows) {
  const c = classify(row);
  const k = `${row.type}:${c.status}`;
  stats[k] = (stats[k] || 0) + 1;
  if (c.status !== "matched") dbOnly.push({ ...row, status: c.status });
  else if (row.type === "mcq" && !row.explanation.trim() && c.hit.hasExplanation) matchedNoExplanation.push(row);
}

const duplicated = {};
for (const row of rows) { const k = norm(row.text); duplicated[k] = (duplicated[k] || 0) + 1; }
const dupRows = Object.values(duplicated).filter((n) => n > 1);

const repoTotals = { mcq: repoItems.mcq.size, open: repoItems.open.size };

console.log("=== репозиторий (уникальных текстов) ===");
for (const [t, c] of Object.entries(perTopic)) console.log(`  ${t.padEnd(22)} mcq ${String(c.mcq).padStart(4)}  открытых ${String(c.open).padStart(3)}`);
console.log(`  ИТОГО mcq ${repoTotals.mcq}, открытых ${repoTotals.open}`);

console.log("\n=== база 3127 → классификация ===");
for (const [k, v] of Object.entries(stats).sort()) console.log(`  ${k.padEnd(18)} ${v}`);

console.log(`\nстрок-дублей по тексту: ${dupRows.reduce((a, n) => a + n - 1, 0)} (текстов с повторами: ${dupRows.length})`);
console.log(`сопоставлено mcq без разбора в БД: ${matchedNoExplanation.length}`);

const byStatus = {};
for (const r of dbOnly) { const k = `${r.type}/${r.status}`; (byStatus[k] = byStatus[k] || []).push(r); }
console.log("\n=== только в БД, по типам ===");
for (const [k, list] of Object.entries(byStatus).sort()) console.log(`  ${k.padEnd(20)} ${list.length}`);

const csv = ["type,status,id,text"].concat(dbOnly.map((r) => `${r.type},${r.status},${r.id},"${String(r.text).replace(/"/g, '""').slice(0, 300)}"`)).join("\n");
fs.writeFileSync(path.join(OUT, "db-only-questions.csv"), "\ufeff" + csv, "utf8");
console.log(`\nCSV: ${path.join(OUT, "db-only-questions.csv")} (${dbOnly.length} строк)`);

console.log("\nпримеры обрывков:");
for (const r of (byStatus["open/fragment"] || []).slice(0, 8)) console.log(`  «${r.text.slice(0, 70)}»`);
console.log("\nпримеры коротких:");
for (const r of (byStatus["open/short"] || []).slice(0, 8)) console.log(`  «${r.text.slice(0, 70)}»`);
