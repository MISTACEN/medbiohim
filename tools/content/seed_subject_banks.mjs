#!/usr/bin/env node
// Посев «полных тестов» по предметам, у которых есть опубликованные вопросы,
// но нет ни одного теста. Группировка — по префиксу source_key: один префикс =
// один смысловой банк (модуль + тема + тест).
//
// Скрипт идемпотентен по стабильному ключу `<slug>#<номер занятия>`:
//   * тест — upsert по частичному уникальному индексу tests_subject_source_key_uq
//     (subject_id, source_key = 'full:<bank>'); ключ не зависит от заголовка;
//   * модуль и тема — сначала через module_id/topic_id уже существующего теста
//     (переименование в админке не создаёт второй модуль), затем по
//     (subject_id,title) / (module_id,title) под advisory-lock;
//   * если дубли модуля/темы уже наплодились, берётся канонический (меньший
//     order_index, затем меньший id), в лог идёт «!» — новые не создаются;
//   * связи вставляются только недостающие (ON CONFLICT test_questions).
// Повторный запуск не создаёт дублей и доливает новые вопросы в конец банка.
//
//   node tools/content/seed_subject_banks.mjs                 # dry: план + preflight
//   node tools/content/seed_subject_banks.mjs --apply         # записать одной транзакцией
//   node tools/content/seed_subject_banks.mjs --verify        # сверить БД с ожиданием
//   node tools/content/seed_subject_banks.mjs --banks=legacy_qbs:physics,legacy_qbs:math
//
// Флаги:
//   --apply                    выполнить запись (иначе только план)
//   --verify                   проверить, что банки в БД ровно те, что ожидаются
//   --banks=a,b                ограничить список банков (по префиксу source_key)
//   --unready=abort|quarantine|include
//                              что делать с mcq без options[].correct:
//                              abort (по умолчанию) — не писать ничего;
//                              quarantine — не привязывать их к тесту;
//                              include — привязать как есть (студент не ответит верно)
//   --require-open-answers     считать открытые вопросы без эталона блокером
//   --allow-duplicate-slug     разрешить посев, даже если каталог по slug выберет другую строку предмета
//   --subject-override slug=uuid
//                              жёстко указать строку предмета (повторяемый флаг)
//   --time-per-question=SEC    выставить time_limit_sec = SEC * кол-во вопросов
//   --publish-min-ready=N      публиковать тест, только если детерминированно
//                              оцениваемых вопросов >= N% (иначе черновик)
//   --audience=warn|draft|block|off
//                              что делать с банком, который не сможет начать ни одна
//                              активная группа (курс предмета ≠ курс группы, занятия нет):
//                              warn — показать; draft — создать черновиком; block — блокер
//   --help
//
// Выход: 0 — успех; 1 — ошибка выполнения; 2 — preflight-блокер (ничего не записано).
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { parseOptions, resolveCorrectIndexes } from "../../workers/api/src/lib/legacy-ports/question-format.js";
import { BANKS, bankKey, testSourceKey, topicTitle, testTitle, classifyQuestions, readiness, publishDecision, canonicalOf } from "../subject-tests/lib/banks.mjs";
import { audienceMatrix, audienceSummary } from "../subject-tests/lib/audience.mjs";

const EXIT_OK = 0, EXIT_ERROR = 1, EXIT_BLOCKED = 2;

const argv = process.argv.slice(2);
const has = (flag) => argv.includes(flag);
const valueOf = (name, fallback = null) => {
  const hit = argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
};

if (has("--help") || has("-h")) {
  const header = fs.readFileSync(new URL(import.meta.url), "utf8").split("\n");
  console.log(header.slice(0, header.findIndex((line) => line.startsWith("import "))).join("\n"));
  process.exit(EXIT_OK);
}

const APPLY = has("--apply");
const VERIFY = has("--verify");
const UNREADY_MODE = String(valueOf("unready", "abort"));
if (!["abort", "quarantine", "include"].includes(UNREADY_MODE)) {
  console.error(`--unready: неизвестный режим «${UNREADY_MODE}» (abort|quarantine|include)`);
  process.exit(EXIT_ERROR);
}
const REQUIRE_OPEN_ANSWERS = has("--require-open-answers");
const ALLOW_DUPLICATE_SLUG = has("--allow-duplicate-slug");
const TIME_PER_QUESTION = Number(valueOf("time-per-question", 0)) || 0;
const PUBLISH_MIN_READY = Number(valueOf("publish-min-ready", 0)) || 0;
// Кто вообще сможет начать тест: RPC отдаёт 403 INVALID_SUBJECT_CONTEXT, если
// курс предмета не совпадает с курсом группы и у группы нет занятия по предмету.
// warn (по умолчанию) — показать матрицу; draft — такие банки не публиковать;
// block — считать блокером; off — не проверять.
const AUDIENCE_MODE = String(valueOf("audience", "warn"));
if (!["warn", "draft", "block", "off"].includes(AUDIENCE_MODE)) {
  console.error(`--audience: неизвестный режим «${AUDIENCE_MODE}» (warn|draft|block|off)`);
  process.exit(EXIT_ERROR);
}
const ONLY_BANKS = String(valueOf("banks", "") || "").split(",").map((s) => s.trim()).filter(Boolean);
const SUBJECT_OVERRIDES = new Map();
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === "--subject-override" && argv[i + 1]) {
    const [slug, id] = argv[i + 1].split("=");
    if (slug && id) SUBJECT_OVERRIDES.set(slug, id);
  } else if (argv[i].startsWith("--subject-override=")) {
    const [slug, id] = argv[i].slice("--subject-override=".length).split("=");
    if (slug && id) SUBJECT_OVERRIDES.set(slug, id);
  }
}

// Префикс source_key -> как назвать модуль/тему/тест. Предмет берётся по slug.
// Метаданные и стабильные ключи живут в tools/subject-tests/lib/banks.mjs:
// ключ банка = `<slug>#<номер занятия>`, ключ теста = `full:<bank>`.

const selectedBanks = ONLY_BANKS.length ? ONLY_BANKS : Object.keys(BANKS);
for (const bank of selectedBanks) {
  if (!BANKS[bank]) {
    console.error(`--banks: неизвестный банк «${bank}». Доступны: ${Object.keys(BANKS).join(", ")}`);
    process.exit(EXIT_ERROR);
  }
}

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
  process.exit(EXIT_ERROR);
}
// Для Supabase всегда no-verify (как в прежней версии скрипта: пул отдаёт
// самоподписанный сертификат). Явный sslmode=disable уважаем — это локальный
// тестовый кластер без TLS.
const cs = env.DB_URL.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
const connectionString = /[?&]sslmode=disable/.test(env.DB_URL)
  ? env.DB_URL
  : cs + (cs.includes("?") ? "&" : "?") + "sslmode=no-verify";
const client = new pg.Client({ connectionString, statement_timeout: 120000 });
await client.connect();

const q = (sql, params = []) => client.query(sql, params);
const log = (...args) => console.log(...args);

// ---------------------------------------------------------------- preflight
const slugs = Array.from(new Set(selectedBanks.map((b) => BANKS[b].subject)));

const subjectRows = (await q(
  `select s.id, s.slug, s.name, s.course_number, s.semester, s.is_active
     from subjects s where s.slug = any($1::text[])
    order by s.slug, s.course_number asc nulls last, s.semester asc nulls last, s.id`,
  [slugs],
)).rows;

const bankCount = new Map();
for (const row of (await q(
  `select q.subject_id, count(*)::int n
     from questions q
    where q.is_published and q.archived_at is null and q.source_key is not null
      and q.subject_id = any($1::uuid[]) and q.source_key like any($2::text[])
    group by 1`,
  [subjectRows.map((r) => r.id), selectedBanks.map((b) => `${b}%`)],
)).rows) bankCount.set(row.subject_id, row.n);

const problems = [];
const warn = [];
const resolution = new Map();

for (const slug of slugs) {
  const rows = subjectRows.filter((r) => r.slug === slug);
  if (!rows.length) { problems.push(`предмет «${slug}» не найден в subjects`); continue; }
  const active = rows.filter((r) => r.is_active);
  if (!active.length) { problems.push(`у «${slug}» нет активной строки предмета`); continue; }
  if (active.length > 1) {
    warn.push(`«${slug}»: ${active.length} активные строки предмета (${active.map((r) => `${r.id.slice(0, 8)} sem=${r.semester}`).join(", ")})`);
  }
  const withContent = active.filter((r) => (bankCount.get(r.id) || 0) > 0);
  const override = SUBJECT_OVERRIDES.get(slug);
  let chosen;
  if (override) {
    chosen = rows.find((r) => r.id === override);
    if (!chosen) { problems.push(`--subject-override ${slug}=${override}: строки нет`); continue; }
  } else if (withContent.length === 1) {
    chosen = withContent[0];
  } else if (withContent.length === 0) {
    problems.push(`у «${slug}» нет активной строки с вопросами этих банков`);
    continue;
  } else {
    problems.push(`«${slug}»: вопросы разложены по ${withContent.length} строкам предмета — сначала схлопнуть дубли`);
    continue;
  }
  // Каталог GET /tests?subject_slug=... выбирает order by course_number, semester limit 1.
  const catalogPick = active[0];
  if (!override && catalogPick.id !== chosen.id && !ALLOW_DUPLICATE_SLUG) {
    problems.push(
      `«${slug}»: банк лежит на строке ${chosen.id.slice(0, 8)} (sem=${chosen.semester}), ` +
      `а каталог по slug выберет ${catalogPick.id.slice(0, 8)} (sem=${catalogPick.semester}) без вопросов — ` +
      `карточка теста будет видна, а список по slug пуст. Нужен UPDATE-план по дублю (см. .tmp/subject-tests/history-dup.sql) ` +
      `или флаг --subject-override ${slug}=${chosen.id}`,
    );
    continue;
  }
  resolution.set(slug, { chosen, catalogPick, active });
}

// ---------------------------------------------------------------- план по банкам
const plan = [];
for (const bank of selectedBanks) {
  const meta = BANKS[bank];
  const target = resolution.get(meta.subject);
  if (!target) continue;
  const subjectId = target.chosen.id;
  // Срез по всему банку (а не только по новым вопросам): потолок оценки и
  // количество негодных вопросов не должны зависеть от того, первый это запуск
  // или повторный.
  const bankRow = (await q(
    `select count(*)::int total,
            count(*) filter (where q.type::text <> 'mcq' and btrim(coalesce(q.answer, '')) = '')::int open_no_answer,
            count(*) filter (where q.type::text = 'mcq' and not exists (
              select 1 from jsonb_array_elements(coalesce(q.options, '[]'::jsonb)) o
               where coalesce((o.value ->> 'correct')::boolean, false)))::int mcq_broken
       from questions q
      where q.subject_id = $1 and q.is_published and q.archived_at is null and q.source_key like $2`,
    [subjectId, `${bank}%`],
  )).rows[0];
  const bankTotal = bankRow.total;

  const rows = (await q(
    `select q.id, q.source_key, q.type::text as type, q.answer, q.options
       from questions q
      where q.subject_id = $1 and q.is_published and q.archived_at is null
        and q.source_key like $2
        and not exists (select 1 from test_questions tq where tq.question_id = q.id)
      order by q.source_key`,
    [subjectId, `${bank}%`],
  )).rows;

  const { ready, quarantined } = classifyQuestions(rows, {
    mode: UNREADY_MODE, parseOptions, resolveCorrectIndexes,
  });

  // Потолок оценки: сколько вопросов банка вообще можно засчитать детерминированно.
  const mcqBroken = bankRow.mcq_broken;
  const openNoAnswer = bankRow.open_no_answer;
  const { deterministic, percent: readyPercent } = readiness({ bankTotal, mcqBroken, openNoAnswer });

  const existing = canonicalOf((await q(
    `select id, title, is_published, archived_at, module_id, topic_id, order_index
       from tests where subject_id = $1 and source_key = $2 order by order_index, id`,
    [subjectId, testSourceKey(bank)],
  )).rows);

  plan.push({
    bank, meta, subjectId, subjectRow: target.chosen, key: bankKey(bank), sourceKey: testSourceKey(bank),
    rows, ready, quarantined, mcqBroken, openNoAnswer, existing, bankTotal, deterministic, readyPercent,
    linkable: ready.length,
  });
}

// ---------------------------------------------------------------- аудитория
// Кто вообще сможет начать тест. Правило 1:1 с RPC: курс предмета ≠ курс
// группы и нет активного занятия по предмету → 403 INVALID_SUBJECT_CONTEXT.
// В PGlite-фикстуре таблиц групп нет — проверка там просто пропускается.
let audienceKnown = false;
if (AUDIENCE_MODE !== "off") {
  const tables = (await q(
    `select to_regclass('public.groups') is not null as groups,
            to_regclass('public.group_memberships') is not null as memberships,
            to_regclass('public.schedules') is not null as schedules,
            to_regclass('public.schedule_entries') is not null as entries`,
  )).rows[0];
  if (tables.groups && tables.memberships && tables.schedules && tables.entries) {
    const groups = (await q(
      `select g.id, g.code, g.course_number,
              (select count(*)::int from group_memberships gm where gm.group_id = g.id and gm.is_active) as members
         from groups g where g.is_active order by g.course_number nulls last, g.code`,
    )).rows.map((g) => ({ id: g.id, code: g.code, courseNumber: g.course_number, members: g.members }));
    const scheduled = new Set((await q(
      `select sch.group_id, s.slug
         from schedules sch
         join schedule_entries se on se.schedule_id = sch.id
         join subjects s on s.id = se.subject_id
        where sch.is_active and coalesce(se.is_cancelled, false) = false
          and s.slug = any($1::text[])`,
      [slugs],
    )).rows.map((r) => `${r.group_id}:${r.slug}`));
    const matrix = audienceMatrix({
      subjects: plan.map((p) => ({ bank: p.bank, slug: p.meta.subject, courseNumber: p.subjectRow.course_number })),
      groups,
      scheduled,
    });
    const summary = new Map(audienceSummary(matrix).map((row) => [row.bank, row]));
    for (const p of plan) p.audience = summary.get(p.bank) || null;
    audienceKnown = true;
  }
}

for (const p of plan) {
  const noAudience = Boolean(p.audience && p.audience.allowedGroups === 0);
  p.noAudience = noAudience;
  p.publish = publishDecision(p.readyPercent, PUBLISH_MIN_READY) && !(AUDIENCE_MODE === "draft" && noAudience);
}

if (!plan.length) {
  console.error("Нечего планировать: все банки отфильтрованы preflight-проверкой.");
  for (const p of problems) console.error("  ✗", p);
  await client.end();
  process.exit(EXIT_BLOCKED);
}

log("");
log("банк".padEnd(34), "ключ".padEnd(30), "в банке", "новых", "mcq без ответа", "открытых без эталона", "потолок %", "тест", "публикация");
for (const p of plan) {
  log(
    p.bank.padEnd(34),
    String(p.key).padEnd(30),
    String(p.bankTotal).padStart(6),
    String(p.linkable).padStart(10),
    String(p.mcqBroken).padStart(14),
    String(p.openNoAnswer).padStart(20),
    String(p.readyPercent).padStart(9),
    (p.existing ? `есть ${p.existing.id.slice(0, 8)}` : "—").padEnd(13),
    p.publish ? "опубликован" : (p.noAudience && AUDIENCE_MODE === "draft" ? "черновик (нет аудитории)" : "черновик"),
  );
}
if (audienceKnown) {
  log("\nаудитория по правилу RPC (курс предмета = курс группы или занятие группы):");
  log("банк".padEnd(34), "групп", "стартует", "студентов");
  for (const p of plan) {
    if (!p.audience) continue;
    const a = p.audience;
    log(
      p.bank.padEnd(34),
      String(a.groups).padStart(5),
      String(a.allowedGroups).padStart(7),
      String(a.allowedStudents).padStart(9),
      a.allowedGroups ? "" : "← ни одна активная группа не начнёт тест",
    );
  }
}

const totalLinks = plan.reduce((n, p) => n + p.linkable, 0);
const totalQuarantine = plan.reduce((n, p) => n + p.quarantined.length, 0);
log(`\nитого к привязке: ${totalLinks}, в карантине: ${totalQuarantine}`);
for (const w of warn) log("  !", w);

// ---------------------------------------------------------------- блокеры
const blockers = [...problems];
for (const p of plan) {
  if (p.mcqBroken && UNREADY_MODE === "abort") {
    blockers.push(
      `${p.bank}: ${p.mcqBroken} mcq без options[].correct — верный вариант не засчитается ` +
      `(RPC medbiohim_save_test_answer берёт эталон только из options[].correct). ` +
      `Сначала backfill (см. .tmp/subject-tests/mcq-backfill.sql), либо --unready=quarantine`,
    );
  }
  if (p.audience && p.audience.allowedGroups === 0 && AUDIENCE_MODE === "block") {
    blockers.push(
      `${p.bank}: ни одна активная группа не сможет начать тест (курс ${p.subjectRow.course_number} ` +
      `≠ курс групп) — старт даст 403 INVALID_SUBJECT_CONTEXT. Нужна группа нужного курса, ` +
      `занятие в расписании или --audience=draft`,
    );
  }
  if (REQUIRE_OPEN_ANSWERS && p.openNoAnswer) {
    blockers.push(`${p.bank}: ${p.openNoAnswer} открытых вопросов без эталона (--require-open-answers)`);
  }
}
if (blockers.length) {
  log("\npreflight-блокеры:");
  for (const b of blockers) log("  ✗", b);
  log("\nничего не записано.");
  await client.end();
  process.exit(EXIT_BLOCKED);
}

// ---------------------------------------------------------------- verify
if (VERIFY) {
  const failures = [];
  for (const p of plan) {
    const modules = (await q(
      `select id from modules where subject_id = $1 and title = $2 order by order_index, id`,
      [p.subjectId, p.meta.title],
    )).rows;
    if (modules.length !== 1) failures.push(`${p.bank}: модулей «${p.meta.title}» — ${modules.length}, ожидался 1`);
    const topics = modules.length
      ? (await q(`select id from topics where module_id = $1 and title = $2`, [modules[0].id, topicTitle(p.bank)])).rows
      : [];
    if (topics.length !== 1) failures.push(`${p.bank}: тем «${topicTitle(p.bank)}» — ${topics.length}, ожидалась 1`);
    const tests = (await q(
      `select id, is_published from tests where subject_id = $1 and source_key = $2 and archived_at is null`,
      [p.subjectId, p.sourceKey],
    )).rows;
    if (tests.length !== 1) failures.push(`${p.bank}: тестов ${p.sourceKey} — ${tests.length}, ожидался 1`);
    if (tests.length === 1 && !tests[0].is_published) log(`  ~ ${p.bank}: тест черновик (потолок ${p.readyPercent}%)`);
    if (tests.length === 1) {
      const linked = (await q(
        `select count(*)::int n from test_questions tq join questions q on q.id = tq.question_id
          where tq.test_id = $1 and q.is_published and q.archived_at is null`,
        [tests[0].id],
      )).rows[0].n;
      const expected = (await q(
        `select count(*)::int n from test_questions where test_id = $1`, [tests[0].id],
      )).rows[0].n;
      if (linked !== expected) failures.push(`${p.bank}: в тесте ${expected} связей, из них опубликованных ${linked}`);
      const expectedLinks = p.bankTotal - p.quarantined.length;
      if (linked !== expectedLinks) failures.push(`${p.bank}: связей ${linked}, ожидалось ${expectedLinks} (в банке ${p.bankTotal}, карантин ${p.quarantined.length})`);
      const dupLinks = (await q(
        `select count(*)::int n from (select question_id from test_questions where test_id = $1 group by 1 having count(*) > 1) d`,
        [tests[0].id],
      )).rows[0].n;
      if (dupLinks) failures.push(`${p.bank}: ${dupLinks} вопросов привязаны дважды`);
    }
  }
  if (failures.length) {
    log("\nverify: расхождения");
    for (const f of failures) log("  ✗", f);
    await client.end();
    process.exit(EXIT_ERROR);
  }
  log("\nverify: все банки на месте, дублей нет.");
  await client.end();
  process.exit(EXIT_OK);
}

if (!APPLY) {
  log("\ndry-run: ничего не записано. Добавь --apply.");
  await client.end();
  process.exit(EXIT_OK);
}

// ---------------------------------------------------------------- apply
async function upsertModule(subjectId, title, orderIndex) {
  await q(`select pg_advisory_xact_lock(hashtext($1)::bigint)`, [`seed:module:${subjectId}:${title}`]);
  const rows = (await q(
    `select id, order_index from modules where subject_id = $1 and title = $2`,
    [subjectId, title],
  )).rows;
  const found = canonicalOf(rows);
  if (found) return { id: found.id, created: false, duplicates: rows.length > 1 ? rows.length : null };
  const created = (await q(
    `insert into modules (subject_id, title, order_index, is_published) values ($1, $2, $3, true) returning id`,
    [subjectId, title, orderIndex],
  )).rows[0];
  return { id: created.id, created: true };
}

async function upsertTopic(moduleId, title, orderIndex) {
  await q(`select pg_advisory_xact_lock(hashtext($1)::bigint)`, [`seed:topic:${moduleId}:${title}`]);
  const rows = (await q(
    `select id, order_index from topics where module_id = $1 and title = $2`,
    [moduleId, title],
  )).rows;
  const found = canonicalOf(rows);
  if (found) return { id: found.id, created: false, duplicates: rows.length > 1 ? rows.length : null };
  const created = (await q(
    `insert into topics (module_id, title, order_index, is_published) values ($1, $2, $3, true) returning id`,
    [moduleId, title, orderIndex],
  )).rows[0];
  return { id: created.id, created: true };
}

const stats = { modulesCreated: 0, topicsCreated: 0, testsCreated: 0, testsUpdated: 0, linksAdded: 0, questionsMoved: 0 };

await q("begin");
try {
  for (const p of plan) {
    if (!p.ready.length && !p.existing) {
      log(`- ${p.bank}: все ${p.quarantined.length} вопросов в карантине — тест не создаётся`);
      continue;
    }
    // Стабильный якорь: у существующего теста module_id/topic_id важнее
    // заголовков — переименование модуля в админке не создаёт второй.
    let mod = null;
    let topic = null;
    if (p.existing?.module_id && p.existing?.topic_id) {
      const chain = (await q(
        `select m.id as module_id, t.id as topic_id
           from modules m join topics t on t.module_id = m.id
          where m.id = $1 and m.subject_id = $2 and t.id = $3`,
        [p.existing.module_id, p.subjectId, p.existing.topic_id],
      )).rows[0];
      if (chain) {
        mod = { id: chain.module_id, created: false, duplicates: null };
        topic = { id: chain.topic_id, created: false, duplicates: null };
      }
    }
    if (!mod) mod = await upsertModule(p.subjectId, p.meta.title, p.meta.order);
    if (mod.created) stats.modulesCreated += 1;
    if (mod.duplicates) log(`  ! ${p.bank}: модулей «${p.meta.title}» — ${mod.duplicates}, взят канонический ${mod.id.slice(0, 8)}`);
    if (!topic) topic = await upsertTopic(mod.id, topicTitle(p.bank), p.meta.order);
    if (topic.created) stats.topicsCreated += 1;
    if (topic.duplicates) log(`  ! ${p.bank}: тем «${topicTitle(p.bank)}» — ${topic.duplicates}, взята каноническая ${topic.id.slice(0, 8)}`);

    const timeLimit = TIME_PER_QUESTION > 0 ? TIME_PER_QUESTION * p.ready.length : null;
    const publish = p.publish;
    if (!publish && p.noAudience && AUDIENCE_MODE === "draft") {
      log(`  · ${p.bank}: ни одна активная группа не начнёт тест — черновик (--audience=draft)`);
    } else if (!publish) {
      log(`  · ${p.bank}: потолок ${p.readyPercent}% < ${PUBLISH_MIN_READY}% — тест уйдёт черновиком`);
    }
    const upserted = (await q(
      `insert into tests (subject_id, module_id, topic_id, title, is_published, source_key, order_index, teacher_visible, time_limit_sec)
       values ($1, $2, $3, $4, $8, $5, $6, true, $7)
       on conflict (subject_id, source_key) where source_key is not null
       do update set title = excluded.title,
                     module_id = excluded.module_id,
                     topic_id = excluded.topic_id,
                     is_published = excluded.is_published,
                     teacher_visible = true,
                     archived_at = null,
                     time_limit_sec = coalesce(excluded.time_limit_sec, tests.time_limit_sec)
       returning id, (xmax = 0) as inserted`,
      [p.subjectId, mod.id, topic.id, testTitle(p.bank), p.sourceKey, p.meta.order, timeLimit, publish],
    )).rows[0];
    if (upserted.inserted) stats.testsCreated += 1; else stats.testsUpdated += 1;
    const testId = upserted.id;

    if (p.ready.length) {
      // Вопрос переезжает в тему банка только если ещё ни к чему не привязан:
      // курированные module_id/topic_id не перетираем.
      const moved = await q(
        `update questions set module_id = $1, topic_id = $2
          where id = any($3::uuid[]) and module_id is null and topic_id is null`,
        [mod.id, topic.id, p.ready.map((r) => r.id)],
      );
      stats.questionsMoved += moved.rowCount;

      const nextOrder = (await q(
        `select coalesce(max(order_index), -1)::int m from test_questions where test_id = $1`, [testId],
      )).rows[0].m;
      const added = await q(
        `insert into test_questions (test_id, question_id, order_index)
         select $1, x.qid, $2::int + (row_number() over (order by x.ord))::int
           from unnest($3::uuid[]) with ordinality as x(qid, ord)
          where not exists (select 1 from test_questions tq where tq.test_id = $1 and tq.question_id = x.qid)
         on conflict (test_id, question_id) do nothing`,
        [testId, nextOrder + 1, p.ready.map((r) => r.id)],
      );
      stats.linksAdded += added.rowCount;
    }
    log(`+ ${p.bank}: тест ${testId.slice(0, 8)}, добавлено связей ${p.ready.length}`);
  }
  await q("commit");
  log("\nприменено:", JSON.stringify(stats));
} catch (e) {
  await q("rollback");
  console.error("откат, ничего не записано:", e.message);
  process.exitCode = EXIT_ERROR;
}
await client.end();
