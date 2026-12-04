#!/usr/bin/env node
// Read-only: кто из активных групп сможет начать «полные тесты» шести предметов.
//
// Повторяет предикат RPC medbiohim_start_test_attempt (403 INVALID_SUBJECT_CONTEXT)
// на живых данных и печатает матрицу «банк × группа». Ничего не пишет:
// транзакция read-only, коммита нет.
//
//   node tools/subject-tests/audience.mjs            # таблица + json в .tmp/subject-tests/audience.json
//   node tools/subject-tests/audience.mjs --json     # только json в stdout
//
// Код выхода: 0 — посчитано; 1 — нет DB_URL/ошибка.
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { BANKS, bankKey } from "./lib/banks.mjs";
import { audienceMatrix, audienceSummary } from "./lib/audience.mjs";

const JSON_ONLY = process.argv.includes("--json");

function readEnv() {
  const env = {};
  const file = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let v = m[2];
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      env[m[1]] = v;
    }
  }
  return { ...env, ...process.env };
}

const env = readEnv();
if (!env.DB_URL) {
  console.error("Нет DB_URL: положи его в .env.local или переменную окружения. Строка не печатается.");
  process.exit(1);
}
const cs = env.DB_URL.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
const connectionString = /[?&]sslmode=disable/.test(env.DB_URL)
  ? env.DB_URL
  : cs + (cs.includes("?") ? "&" : "?") + "sslmode=no-verify";

const client = new pg.Client({ connectionString, statement_timeout: 60000 });
await client.connect();
await client.query("set default_transaction_read_only = on");
await client.query("begin read only");

const slugs = [...new Set(Object.values(BANKS).map((b) => b.subject))];

const subjectRows = (await client.query(
  `select s.id, s.slug, s.course_number, s.semester, s.is_active
     from subjects s where s.slug = any($1::text[]) and s.is_active
    order by s.slug, s.semester nulls last`,
  [slugs],
)).rows;

const groups = (await client.query(
  `select g.id, g.name, g.code, g.course_number,
          (select count(*)::int from group_memberships gm where gm.group_id = g.id and gm.is_active) as members
     from groups g where g.is_active order by g.course_number nulls last, g.code`,
)).rows.map((g) => ({
  id: g.id,
  name: g.name,
  code: g.code,
  courseNumber: g.course_number,
  members: g.members,
}));

const scheduled = new Set(
  (await client.query(
    `select sch.group_id, s.slug
       from schedules sch
       join schedule_entries se on se.schedule_id = sch.id
       join subjects s on s.id = se.subject_id
      where sch.is_active and coalesce(se.is_cancelled, false) = false
        and s.slug = any($1::text[])`,
    [slugs],
  )).rows.map((r) => `${r.group_id}:${r.slug}`),
);

// Банк живёт на активной строке предмета, где есть его вопросы.
const bankSubjects = [];
for (const [bank, meta] of Object.entries(BANKS)) {
  const rows = subjectRows.filter((r) => r.slug === meta.subject);
  if (!rows.length) continue;
  const counts = (await client.query(
    `select q.subject_id, count(*)::int n
       from questions q
      where q.subject_id = any($1::uuid[]) and q.is_published and q.archived_at is null
        and q.source_key like $2
      group by 1`,
    [rows.map((r) => r.id), `${bank}%`],
  )).rows;
  const withContent = rows.filter((r) => (counts.find((c) => c.subject_id === r.id)?.n || 0) > 0);
  const chosen = withContent.length === 1 ? withContent[0] : rows[0];
  bankSubjects.push({ bank, key: bankKey(bank), slug: meta.subject, courseNumber: chosen.course_number });
}

const matrix = audienceMatrix({ subjects: bankSubjects, groups, scheduled });
const summary = audienceSummary(matrix);

await client.query("rollback");
await client.end();

const payload = {
  generatedAt: new Date().toISOString(),
  groups: groups.map((g) => ({ code: g.code, course: g.courseNumber, members: g.members })),
  banks: bankSubjects,
  matrix,
  summary,
};

const outFile = path.resolve(process.cwd(), ".tmp/subject-tests/audience.json");
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(payload, null, 1) + "\n", "utf8");

if (JSON_ONLY) {
  console.log(JSON.stringify(payload, null, 1));
  process.exit(0);
}

console.log(`\nактивные группы: ${groups.map((g) => `${g.code} (курс ${g.courseNumber ?? "—"}, ${g.members} чел.)`).join(", ")}`);
console.log("\nбанк".padEnd(36), "ключ".padEnd(30), "курс", "групп", "стартует", "студентов", "блокируют");
for (const row of summary) {
  const subject = bankSubjects.find((b) => b.bank === row.bank);
  console.log(
    row.bank.padEnd(36),
    String(subject?.key || "—").padEnd(30),
    String(subject?.courseNumber ?? "—").padStart(4),
    String(row.groups).padStart(5),
    String(row.allowedGroups).padStart(7),
    String(row.allowedStudents).padStart(9),
    row.allowedGroups === row.groups ? "—" : row.blocking.join(" "),
  );
}
const dead = summary.filter((r) => r.allowedGroups === 0);
console.log(
  dead.length
    ? `\nбез аудитории: ${dead.length} из ${summary.length} банков — публиковать нельзя, старт даст 403 INVALID_SUBJECT_CONTEXT.`
    : `\nвсе ${summary.length} банков стартуют хотя бы у одной активной группы.`,
);
console.log(`json: ${path.relative(process.cwd(), outFile)}`);
