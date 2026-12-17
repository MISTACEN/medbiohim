/**
 * Пак 2, стр.12 — проверка схемы и грантов диагностикума без записи в БД.
 *
 * Запуск (только SELECT, прод-БД не изменяется):
 *   node tools/ops/pack02-diagnosticum-migrations-check.mjs
 *   node tools/ops/pack02-diagnosticum-migrations-check.mjs --strict   # exit 1 при FAIL
 *
 * Что проверяет:
 *   1) схема серверных серий (таблица, колонки, индексы, CHECK-ограничения);
 *   2) RLS и политика «только свои серии»;
 *   3) гранты anon/authenticated на diagnosticum_sessions и diagnosticum_attempts
 *      (должны соответствовать черновику 20261216140000_diagnosticum_answer_leak_guard.sql);
 *   4) закрытость резервной таблицы diagnosticum_feedback_backup_20261205;
 *   5) отметки применённых миграций в supabase_migrations.schema_migrations.
 *
 * ВАЖНО: скрипт ничего не применяет. Незакрытые пункты — это ожидающие
 * применения черновики миграций (правило кампании: БД не трогаем).
 */
import { connectDb } from "./lib/db.mjs";

const strict = process.argv.includes("--strict");

const SAFE_ATTEMPT_SELECT = [
  "id",
  "user_id",
  "mode",
  "section",
  "hints",
  "hints_used",
  "correct",
  "score",
  "created_at",
  "answered_at",
  "session_id",
];
const SAFE_ATTEMPT_INSERT = [
  "user_id",
  "mode",
  "section",
  "guide_key",
  "card_id",
  "question",
  "answers",
  "session_id",
];
const SECRET_QUESTION_COLUMNS = [
  "answer",
  "options",
  "explanation",
  "answer_pattern",
  "solution_steps",
];
const PENDING_MIGRATIONS = [
  "20261216140000", // diagnosticum_answer_leak_guard.sql
  "20261216140200", // questions_open_answer_grants.sql
];

const db = await connectDb();
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;

const checks = [];
function check(name, ok, detail = "") {
  checks.push({ name, ok: Boolean(ok), detail });
}

try {
  // 1. Схема серверных серий.
  const tables = await rows(
    `select table_name from information_schema.tables
      where table_schema = 'public'
        and table_name in ('diagnosticum_sessions', 'diagnosticum_attempts')`,
  );
  const tableSet = new Set(tables.map((row) => row.table_name));
  check("Таблица diagnosticum_sessions существует", tableSet.has("diagnosticum_sessions"));
  check("Таблица diagnosticum_attempts существует", tableSet.has("diagnosticum_attempts"));

  const attemptCols = await rows(
    `select column_name, data_type from information_schema.columns
      where table_name = 'diagnosticum_attempts'
        and column_name in ('session_id', 'session_index')`,
  );
  const colTypes = new Map(attemptCols.map((row) => [row.column_name, row.data_type]));
  check("diagnosticum_attempts.session_id uuid", colTypes.get("session_id") === "uuid", String(colTypes.get("session_id") || "нет"));
  check("diagnosticum_attempts.session_index integer", colTypes.get("session_index") === "integer", String(colTypes.get("session_index") || "нет"));

  const fk = await rows(
    `select 1 as ok from pg_constraint
      where conrelid = 'public.diagnosticum_attempts'::regclass
        and contype = 'f'
        and pg_get_constraintdef(oid) ilike '%references diagnosticum_sessions%'`,
  );
  check("FK попытки → серия (on delete set null)", fk.length > 0);

  const indexes = await rows(
    `select indexname from pg_indexes
      where tablename in ('diagnosticum_sessions', 'diagnosticum_attempts')`,
  );
  const indexSet = new Set(indexes.map((row) => row.indexname));
  check("Индекс diagnosticum_sessions_user_idx", indexSet.has("diagnosticum_sessions_user_idx"));
  check("Индекс diagnosticum_attempts_session_idx", indexSet.has("diagnosticum_attempts_session_idx"));

  const constraints = await rows(
    `select conname, pg_get_constraintdef(oid) as def from pg_constraint
      where conrelid in ('public.diagnosticum_sessions'::regclass, 'public.diagnosticum_attempts'::regclass)`,
  );
  const defs = new Map(constraints.map((row) => [row.conname, row.def]));
  const attemptMode = defs.get("diagnosticum_attempts_mode_check") || "";
  const sessionMode = defs.get("diagnosticum_sessions_mode_check") || "";
  const statusDef = defs.get("diagnosticum_sessions_status_check") || "";
  const timerDef = defs.get("diagnosticum_sessions_timer_sec_check") || "";
  check("CHECK режимов попытки включает exam/electronogram/labels", ["exam", "electronogram", "labels"].every((m) => attemptMode.includes(`'${m}'`)));
  check("CHECK режимов серии включает exam/electronogram/labels", ["exam", "electronogram", "labels"].every((m) => sessionMode.includes(`'${m}'`)));
  check("CHECK статуса серии in_progress/finished/abandoned", ["in_progress", "finished", "abandoned"].every((s) => statusDef.includes(`'${s}'`)));
  check("CHECK таймера серии 10…3600", timerDef.includes("10") && timerDef.includes("3600"));

  // 2. RLS и политика.
  const rls = await rows(
    `select relname, relrowsecurity from pg_class
      where relname in ('diagnosticum_sessions', 'diagnosticum_attempts')`,
  );
  const rlsMap = new Map(rls.map((row) => [row.relname, row.relrowsecurity]));
  check("RLS включён на diagnosticum_sessions", rlsMap.get("diagnosticum_sessions") === true);
  check("RLS включён на diagnosticum_attempts", rlsMap.get("diagnosticum_attempts") === true);

  const policies = await rows(
    `select policyname, cmd, qual, roles::text as roles from pg_policies
      where tablename = 'diagnosticum_sessions'`,
  );
  const ownPolicy = policies.find((row) => row.policyname === "diagnosticum_sessions_own_select");
  check(
    "Политика «свои серии» на SELECT",
    Boolean(ownPolicy) &&
      String(ownPolicy.cmd).toUpperCase() === "SELECT" &&
      String(ownPolicy.qual || "").includes("user_id = auth.uid()") &&
      String(ownPolicy.roles || "").includes("authenticated"),
    ownPolicy ? `${ownPolicy.cmd} ${ownPolicy.qual}` : "политики нет",
  );

  // 3. Гранты сессий: пользователю — только SELECT, сервисные гранты не в счёт.
  const sessionGrants = await rows(
    `select grantee, privilege_type from information_schema.table_privileges
      where table_name = 'diagnosticum_sessions'
        and grantee in ('anon', 'authenticated', 'PUBLIC')`,
  );
  const sessionBy = (grantee) =>
    sessionGrants.filter((row) => row.grantee === grantee).map((row) => row.privilege_type);
  check("Сессии: anon без грантов", sessionBy("anon").length === 0, sessionBy("anon").join(", ") || "нет");
  const extraSessionPrivs = sessionBy("authenticated").filter((p) => p !== "SELECT");
  check(
    "Сессии: authenticated только SELECT (без INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER)",
    extraSessionPrivs.length === 0,
    extraSessionPrivs.join(", ") || "нет лишних",
  );

  // 4. Гранты попыток: anon — ничего; authenticated — безопасные колонки.
  const attemptGrants = await rows(
    `select grantee, privilege_type, column_name from information_schema.column_privileges
      where table_name = 'diagnosticum_attempts'
        and grantee in ('anon', 'authenticated')
      order by grantee, privilege_type, column_name`,
  );
  const anonAttempt = attemptGrants.filter((row) => row.grantee === "anon");
  check(
    "Попытки: anon без колоночных грантов",
    anonAttempt.length === 0,
    anonAttempt.length ? `${anonAttempt.length} грантов: ${[...new Set(anonAttempt.map((r) => r.privilege_type))].join(", ")}` : "нет",
  );

  const authSelect = new Set(
    attemptGrants.filter((row) => row.grantee === "authenticated" && row.privilege_type === "SELECT").map((row) => row.column_name),
  );
  const selectLeak = [...authSelect].filter((col) => !SAFE_ATTEMPT_SELECT.includes(col));
  const selectMissing = SAFE_ATTEMPT_SELECT.filter((col) => !authSelect.has(col));
  check(
    "Попытки: SELECT authenticated только безопасные колонки",
    selectLeak.length === 0 && selectMissing.length === 0,
    `лишние: ${selectLeak.join(", ") || "нет"}; не хватает: ${selectMissing.join(", ") || "нет"}`,
  );

  const authInsert = new Set(
    attemptGrants.filter((row) => row.grantee === "authenticated" && row.privilege_type === "INSERT").map((row) => row.column_name),
  );
  const insertLeak = [...authInsert].filter((col) => !SAFE_ATTEMPT_INSERT.includes(col));
  check(
    "Попытки: INSERT authenticated без полей результата (correct/score/feedback/hints/answered_at)",
    insertLeak.length === 0,
    insertLeak.length ? `лишние: ${insertLeak.join(", ")}` : "нет лишних",
  );

  const otherAttemptPrivs = attemptGrants.filter(
    (row) => row.grantee === "authenticated" && !["SELECT", "INSERT"].includes(row.privilege_type),
  );
  check(
    "Попытки: у authenticated нет UPDATE/DELETE/TRUNCATE",
    otherAttemptPrivs.length === 0,
    otherAttemptPrivs.length ? [...new Set(otherAttemptPrivs.map((r) => r.privilege_type))].join(", ") : "нет",
  );

  // 5. Резервная таблица P-132.
  const backup = await rows(
    `select relrowsecurity from pg_class where relname = 'diagnosticum_feedback_backup_20261205'`,
  );
  if (backup.length) {
    check("Резервная таблица P-132 под RLS", backup[0].relrowsecurity === true, `rls=${backup[0].relrowsecurity}`);
    const backupGrants = await rows(
      `select grantee, privilege_type from information_schema.table_privileges
        where table_name = 'diagnosticum_feedback_backup_20261205'
          and grantee in ('anon', 'authenticated')`,
    );
    check(
      "Резервная таблица P-132: у anon/authenticated нет грантов",
      backupGrants.length === 0,
      backupGrants.length ? `${backupGrants.length} грантов (${backupGrants[0].grantee}: ${backupGrants[0].privilege_type})` : "нет",
    );
  } else {
    check("Резервная таблица P-132 существует (проверка грантов)", false, "таблицы нет — проверить вручную");
  }

  // 6. Гранты questions (черновик 20261216140200 — вне пакета 2, но нужен для стр.11).
  const questionGrants = await rows(
    `select grantee, privilege_type, column_name from information_schema.column_privileges
      where table_name = 'questions' and grantee in ('anon', 'authenticated')`,
  );
  const anonQ = questionGrants.filter((row) => row.grantee === "anon");
  check("questions: anon без грантов (черновик 20261216140200)", anonQ.length === 0, anonQ.length ? `${anonQ.length} грантов` : "нет");
  const authQSelect = questionGrants
    .filter((row) => row.grantee === "authenticated" && row.privilege_type === "SELECT")
    .map((row) => row.column_name);
  const leakedQ = authQSelect.filter((col) => SECRET_QUESTION_COLUMNS.includes(col));
  check(
    "questions: SELECT authenticated без эталонов (answer/options/explanation/...)",
    leakedQ.length === 0,
    leakedQ.length ? `открыты: ${[...new Set(leakedQ)].join(", ")}` : "нет",
  );

  // 7. История миграций: есть ли отметки о черновиках.
  const hasHistory = await rows(
    `select to_regclass('supabase_migrations.schema_migrations') is not null as ok`,
  );
  if (hasHistory[0]?.ok) {
    const history = await rows(
      `select version from supabase_migrations.schema_migrations where version = any($1::text[])`,
      [PENDING_MIGRATIONS],
    );
    const marked = new Set(history.map((row) => row.version));
    for (const version of PENDING_MIGRATIONS) {
      check(`Миграция ${version} отмечена применённой`, marked.has(version), marked.has(version) ? "да" : "черновик не применён");
    }
    const latest = await rows(`select count(*)::int as n, max(version) as max from supabase_migrations.schema_migrations`);
    console.log(`История миграций: ${latest[0].n} записей, последняя ${latest[0].max}`);
  } else {
    check("Таблица supabase_migrations.schema_migrations доступна", false, "нет доступа/таблицы");
  }

  console.log("\nПак 2 · проверка миграций диагностикума (SELECT-only)\n");
  for (const item of checks) {
    const mark = item.ok ? "PASS" : "FAIL";
    console.log(`${mark}  ${item.name}${item.detail ? ` — ${item.detail}` : ""}`);
  }
  const passed = checks.filter((item) => item.ok).length;
  const failed = checks.length - passed;
  console.log(`\nИтого: ${passed}/${checks.length} PASS, ${failed} FAIL`);
  if (failed) {
    console.log("Ожидаемые FAIL закрываются черновиками database/migrations/20261216140000_diagnosticum_answer_leak_guard.sql и 20261216140200_questions_open_answer_grants.sql (не применять до деплоя кода; прод-БД не трогать без разрешения).");
  }
} finally {
  await db.end();
}

if (strict && checks.some((item) => !item.ok)) process.exitCode = 1;
