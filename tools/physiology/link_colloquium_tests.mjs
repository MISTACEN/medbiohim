/**
 * Составляет карту «тема коллоквиума физиологии → опубликованные тесты банка».
 *
 * Зачем: вкладка «Коллоквиум» показывает 38 вопросов по пяти темам, но не даёт
 * пройти тест. Банк уже наполнен тестами по темам, поэтому карта нужна, чтобы UI
 * собрал «Тест по коллоквиуму» = объединение тестов всех пяти тем.
 *
 * Источник данных — прод-база, ТОЛЬКО ЧТЕНИЕ (сессия read-only). Скрипт ничего не
 * пишет в БД и не печатает значения переменных окружения.
 *
 * Запуск: node tools/physiology/link_colloquium_tests.mjs [--dry-run]
 * Результат: src/data/physiology-colloquium-test-map.json (идемпотентно).
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const DRY_RUN = process.argv.includes("--dry-run");
const ROOT = process.cwd();
const OUT_FILE = path.join(ROOT, "src", "data", "physiology-colloquium-test-map.json");
const SUBJECT_SLUG = "physiology";

/**
 * Темы коллоквиума повторяют 38 вопросов из src/components/physiology/Colloquium.tsx.
 * Тест подбирается по названию темы занятия в банке (не по порядковому номеру:
 * номера в банке не совпадают с номерами вопросов коллоквиума).
 */
const TOPICS = [
  {
    topicId: "membrane",
    title: "Мембрана и потенциалы",
    colloquiumQuestions: "1–6",
    match: [/^Тема 1\s*:/i],
    keywords:
      /мембран|потенциал покоя|потенциал действия|деполяризац|реполяризац|рефрактер|натриев|калиев|ионн\w+ канал|насос|проницаемост/i,
    note: "Тема 1 банка покрывает мембрану, ПП, ПД, ионные каналы и рефрактерность.",
  },
  {
    topicId: "irritation",
    title: "Законы раздражения",
    colloquiumQuestions: "7–17",
    match: [/^Тема 2\s*:/i],
    keywords:
      /хронакси|аккомодац|порог|лабильн|Гоорвега|Вейса|закон силы|закон длительности|закон градиента|закон частоты|Пфлюгер|катэлектротон|анэлектротон|катодическ|оптимум|пессимум/i,
    note: "Тема 2 банка покрывает законы силы, длительности, градиента и частоты, хронаксию, лабильность, постоянный ток.",
  },
  {
    topicId: "nerve",
    title: "Нервные волокна и нейроны",
    colloquiumQuestions: "18–23",
    match: [/^Тема занятия 3\s*:/i],
    keywords:
      /нервн\w+ волокн|миелин|безмиелин|Эрлангер|Гассера|аксонн\w+ транспорт|нейрон|аксон|дендрит|проведени\w+ возбуждени|классификаци\w+ волокон/i,
    note: "Тема занятия 3 банка покрывает нейрон, проведение возбуждения по волокнам и классификацию волокон.",
  },
  {
    topicId: "synapse",
    title: "Синапсы",
    colloquiumQuestions: "24–28",
    match: [/^Тема 4\s*:/i, /^Тема занятия 3\s*:/i],
    keywords:
      /синапс|медиатор|ацетилхолин|ВПСП|ТПСП|постсинаптическ|пресинаптическ|суммаци|нервно-мышечн/i,
    note: "Синапсы дают «Тема 4» (нервно-мышечный синапс) и «Тема занятия 3» (межнейрональный синапс, ВПСП/ТПСП, суммация).",
  },
  {
    topicId: "muscle",
    title: "Мышцы",
    colloquiumQuestions: "29–38",
    match: [/^Тема 4\s*:/i],
    keywords:
      /мышц|мышечн|сокращ|саркомер|миозин|актин|утомл|тетанус|ЭМГ|гладк|миофибрилл|тропонин|кальци|двигательн\w+ единиц/i,
    note: "Отдельного опубликованного теста по теме «Мышцы» в банке нет: мышцы идёт блоком внутри «Темы 4» (саркомер, тетанус, утомление, гладкая мышца, ЭМГ). Для расширения есть «Полный тест · Физиология возбудимых систем».",
  },
];

function readEnv() {
  const envPath = path.join(ROOT, ".env.local");
  const env = {};
  if (!fs.existsSync(envPath)) return env;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = /^([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(line.trim());
    if (!m) continue;
    env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, "");
  }
  return env;
}

const env = { ...readEnv(), ...process.env };
const DB_URL = env.DB_URL || env.CLOUDFLARE_HYPERDRIVE || env.SUPABASE_DB_URL || env.POSTGRES_URL;
if (!DB_URL) {
  console.error("Нет строки подключения: ожидалась DB_URL/CLOUDFLARE_HYPERDRIVE/SUPABASE_DB_URL в .env.local");
  process.exit(1);
}

const connectionString = DB_URL.replace(/[?&]sslmode=[^&]*/g, "").replace(/[?&]ssl=[^&]*/g, "");
const client = new pg.Client({
  connectionString,
  ssl: { rejectUnauthorized: false },
  // Жёсткая гарантия: любая запись в этой сессии упадёт.
  options: "-c default_transaction_read_only=on",
});

await client.connect();

const subject = (
  await client.query("select id, slug from public.subjects where slug = $1 order by id limit 1", [SUBJECT_SLUG])
).rows[0];
if (!subject) {
  console.error(`Предмет «${SUBJECT_SLUG}» не найден в public.subjects`);
  process.exit(1);
}

const tests = (
  await client.query(
    `select t.id,
            t.title,
            t.source_key,
            m.title as module_title,
            coalesce(c.n, 0)::int as questions
       from public.tests t
       left join public.modules m on m.id = t.module_id
       left join lateral (
         select count(distinct tq.question_id) as n
           from public.test_questions tq
           join public.questions q on q.id = tq.question_id
          where tq.test_id = t.id
            and q.is_published
            and q.archived_at is null
       ) c on true
      where t.subject_id = $1
        and t.is_published
        and t.archived_at is null
      order by t.order_index nulls last, t.title`,
    [subject.id]
  )
).rows;

const questionTexts = (
  await client.query(
    `select t.id as test_id, q.id as question_id, q.text
       from public.tests t
       join public.test_questions tq on tq.test_id = t.id
       join public.questions q on q.id = tq.question_id
      where t.subject_id = $1
        and t.is_published
        and t.archived_at is null
        and q.is_published
        and q.archived_at is null`,
    [subject.id]
  )
).rows;

/** @type {Map<string, {id: string, text: string}[]>} */
const byTest = new Map();
for (const row of questionTexts) {
  const list = byTest.get(row.test_id) ?? [];
  list.push({ id: row.question_id, text: row.text || "" });
  byTest.set(row.test_id, list);
}

const picked = [];
const problems = [];

for (const topic of TOPICS) {
  const matched = tests.filter((t) => topic.match.some((re) => re.test(t.title || "")));
  if (!matched.length) {
    problems.push(`тема ${topic.topicId}: не найден опубликованный тест по шаблону ${topic.match.join(", ")}`);
    continue;
  }
  const entries = matched.map((t) => {
    const qs = byTest.get(t.id) ?? [];
    let relevant = 0;
    for (const q of qs) if (topic.keywords.test(q.text)) relevant += 1;
    return {
      id: t.id,
      title: t.title,
      questions: t.questions,
      sourceKey: t.source_key,
      relevant,
    };
  });
  const relevantTotal = entries.reduce((acc, e) => acc + e.relevant, 0);
  const questionsTotal = entries.reduce((acc, e) => acc + e.questions, 0);
  const stripped = entries.map(({ id, title, questions }) => ({ id, title, questions }));
  picked.push({
    topicId: topic.topicId,
    title: topic.title,
    colloquiumQuestions: topic.colloquiumQuestions,
    tests: stripped,
    coverageNote: `${topic.note} Релевантных вопросов в подобранных тестах: ${relevantTotal} из ${questionsTotal}.`,
  });
}

if (problems.length) {
  for (const p of problems) console.error(`ОШИБКА: ${p}`);
  await client.end();
  process.exit(1);
}

const megaTestIds = [];
for (const topic of picked) {
  for (const t of topic.tests) if (!megaTestIds.includes(t.id)) megaTestIds.push(t.id);
}

// Точное число уникальных вопросов микса — одним SQL.
const megaCount = (
  await client.query(
    `select count(distinct tq.question_id)::int as n
       from public.test_questions tq
       join public.questions q on q.id = tq.question_id
      where tq.test_id = any($1::uuid[])
        and q.is_published
        and q.archived_at is null`,
    [megaTestIds]
  )
).rows[0].n;

await client.end();

const payloadBase = {
  subject: SUBJECT_SLUG,
  topics: picked,
  megaMix: { tests: megaTestIds, questions: megaCount },
};

let generatedAt = new Date().toISOString();
if (fs.existsSync(OUT_FILE)) {
  try {
    const prev = JSON.parse(fs.readFileSync(OUT_FILE, "utf8"));
    const prevBase = { subject: prev.subject, topics: prev.topics, megaMix: prev.megaMix };
    if (JSON.stringify(prevBase) === JSON.stringify(payloadBase) && prev.generatedAt) {
      generatedAt = prev.generatedAt;
    }
  } catch {
    /* битый файл перезаписываем */
  }
}

const payload = { ...payloadBase, generatedAt };
const json = JSON.stringify(payload, null, 2) + "\n";

if (DRY_RUN) {
  console.log(json);
} else {
  fs.writeFileSync(OUT_FILE, json, "utf8");
}

const rows = picked.map((t) => ({
  тема: `${t.title} (${t.colloquiumQuestions})`,
  тесты: t.tests.map((x) => x.title).join(" | "),
  вопросов: t.tests.reduce((a, x) => a + x.questions, 0),
}));
console.log(`Предмет: ${SUBJECT_SLUG}`);
console.table(rows);
console.log(`Мега-микс: ${picked.reduce((a, t) => a + t.tests.length, 0)} тестов → ${megaCount} уникальных вопросов`);
console.log(`${DRY_RUN ? "DRY-RUN, файл не записан" : "Записано"}: ${path.relative(ROOT, OUT_FILE)}`);
console.log(`Сгенерировано: ${generatedAt}`);
