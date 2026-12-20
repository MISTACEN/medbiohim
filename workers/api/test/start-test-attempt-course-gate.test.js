import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * У-032-BLOCKER: курс-гейт RPC public.medbiohim_start_test_attempt.
 *
 * Проверяем черновик миграции database/migrations/20261220draft_fix_start_test_attempt.sql
 * (он НЕ применён) и его read-only проверку *.verify.sql: та же функция, что в
 * 20261216070000, но условие курс-гейта направленное — `subject.course_number >
 * group.course_number` вместо `<>`; дисциплина своего/пройденного курса
 * проходит, будущего — 403 без активной пары в расписании.
 */

const WORKER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = path.resolve(WORKER_ROOT, "..", "..");
const read = (relative) => readFile(path.join(REPO_ROOT, relative), "utf8");

const DRAFT = "database/migrations/20261220draft_fix_start_test_attempt.sql";
const VERIFY = "database/migrations/20261220draft_fix_start_test_attempt.verify.sql";
const PREV = "database/migrations/20261216070000_question_snapshot_criteria.sql";

const GATE_COMMENT = /    -- У-032-BLOCKER:[\s\S]*?-- group\.course_number\), если у группы нет активной пары по этому предмету\.\n/;

/** Чистая копия нового предиката RPC (для сценариев без БД). */
function startAttemptGate({ subjectCourse, groupCourse, hasScheduledEntry = false }) {
  const blocked =
    subjectCourse !== null && subjectCourse !== undefined &&
    groupCourse !== null && groupCourse !== undefined &&
    Number(subjectCourse) > Number(groupCourse) &&
    !hasScheduledEntry;
  return blocked ? { allowed: false, code: "INVALID_SUBJECT_CONTEXT" } : { allowed: true };
}

test("черновик миграции: та же функция, условие <> заменено на >, rollback в конце", async () => {
  const draft = await read(DRAFT);
  const prev = await read(PREV);

  assert.match(draft, /^-- =+[\s\S]*DRAFT — НЕ ПРИМЕНЯТЬ/, "шапка черновика");
  assert.match(draft, /^\s*begin;\s*$/m);
  assert.match(draft, /rollback;\s*$/, "черновик обязан заканчиваться rollback");

  assert.match(draft, /CREATE OR REPLACE FUNCTION public\.medbiohim_start_test_attempt\(\s*p_test_id uuid,\s*p_group_id uuid DEFAULT NULL\s*\)/);
  assert.match(draft, /RETURNS jsonb\s+LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path = pg_catalog, public, pg_temp/);

  // В теле функции — новая версия снимка вопроса и прежние коды ответов.
  const body = draft.slice(draft.indexOf("AS $function$"), draft.indexOf("$function$;") + "$function$;".length);

  // Предикат: новое направленное сравнение; старого равенства-неравенства в теле нет.
  assert.match(body, /v_subject\.course_number > v_group\.course_number/);
  assert.doesNotMatch(body, /v_subject\.course_number <> v_group\.course_number/);
  assert.match(prev, /v_subject\.course_number <> v_group\.course_number/, "в прод-версии было <>");
  // Старое условие осталось только в guard-проверках черновика (не в теле функции).
  assert.match(draft, /position\('v_subject\.course_number <> v_group\.course_number' in v_src\)/);
  assert.match(body, /'status', 403, 'code', 'INVALID_SUBJECT_CONTEXT'/);
  assert.match(body, /'answer_pattern', q\.answer_pattern,/);
  assert.match(body, /'solution_steps', q\.solution_steps,/);
  assert.match(body, /'difficulty', q\.difficulty/);
  assert.match(body, /'status', 409, 'code', 'GROUP_REQUIRED'/);
  assert.match(body, /'status', 422, 'code', 'NO_QUESTIONS'/);
  assert.match(body, /'status', 403, 'code', 'FORBIDDEN'/);

  // Guard до и после: не перезаписать изменившуюся функцию и проверить результат.
  assert.match(draft, /do \$guard\$[\s\S]*position\('v_subject\.course_number <> v_group\.course_number' in v_src\) = 0[\s\S]*raise exception 'GUARD/);
  assert.match(draft, /do \$post\$[\s\S]*position\('v_subject\.course_number > v_group\.course_number' in v_src\) = 0[\s\S]*raise exception 'POSTFLIGHT/);
  assert.match(draft, /has_function_privilege\('authenticated', p\.oid, 'execute'\)/);
  assert.match(draft, /not has_function_privilege\('anon', p\.oid, 'execute'\)/);
});

test("тело черновика отличается от 20261216070000 только курс-гейтом", async () => {
  const draft = await read(DRAFT);
  const prev = await read(PREV);
  const extract = (sql) => sql.slice(sql.indexOf("AS $function$"), sql.indexOf("$function$;") + "$function$;".length);
  const bodyDraft = extract(draft);
  const bodyPrev = extract(prev);

  assert.match(bodyDraft, GATE_COMMENT, "комментарий фикса в теле");
  const normalized = bodyDraft
    .replace(GATE_COMMENT, "")
    .replace("v_subject.course_number > v_group.course_number", "v_subject.course_number <> v_group.course_number");
  assert.equal(
    normalized.replace(/\n+$/, ""),
    bodyPrev.replace(/\n+$/, ""),
    "различий вне курс-гейта быть не должно",
  );

  // Изменена ровно одна строка-условие (плюс добавленный комментарий).
  const prevLines = new Set(bodyPrev.split("\n"));
  const added = bodyDraft.split("\n").filter((line) => !prevLines.has(line));
  assert.ok(added.includes("       AND v_subject.course_number > v_group.course_number"));
  assert.ok(added.every((line) => line.trimStart().startsWith("--")
    || line.includes("v_subject.course_number > v_group.course_number")));
});

test("сценарии курс-гейта: свой курс, пройденный, будущий, расписание, NULL", () => {
  // right course
  assert.deepEqual(startAttemptGate({ subjectCourse: 2, groupCourse: 2 }), { allowed: true });
  // past course (5 банков курса 1 у МБХ-201, курс 2) — раньше был 403
  assert.deepEqual(startAttemptGate({ subjectCourse: 1, groupCourse: 2 }), { allowed: true });
  assert.deepEqual(startAttemptGate({ subjectCourse: 1, groupCourse: 4 }), { allowed: true });
  // wrong course: будущий без пары в расписании — 403 остаётся
  assert.deepEqual(startAttemptGate({ subjectCourse: 3, groupCourse: 2 }),
    { allowed: false, code: "INVALID_SUBJECT_CONTEXT" });
  assert.deepEqual(startAttemptGate({ subjectCourse: 5, groupCourse: 4 }),
    { allowed: false, code: "INVALID_SUBJECT_CONTEXT" });
  // будущий курс с активной записью расписания — можно
  assert.deepEqual(startAttemptGate({ subjectCourse: 3, groupCourse: 2, hasScheduledEntry: true }), { allowed: true });
  // NULL с любой стороны пропускает
  assert.deepEqual(startAttemptGate({ subjectCourse: null, groupCourse: 2 }), { allowed: true });
  assert.deepEqual(startAttemptGate({ subjectCourse: 1, groupCourse: null }), { allowed: true });
});

test("read-only проверка содержит те же сценарии и матрицу прод-данных", async () => {
  const verify = await read(VERIFY);
  assert.match(verify, /^\s*begin;\s*$/m);
  assert.match(verify, /rollback;\s*$/);
  assert.doesNotMatch(verify, /\b(insert|update|delete|alter|create)\b/i, "проверка только читает");
  for (const scenario of [
    "right course",
    "past course: 1 < 2, no entry",
    "wrong course: 3 > 2, no entry",
    "wrong course: 3 > 2, with schedule entry",
    "subject course unknown (NULL)",
    "group course unknown (NULL)",
  ]) {
    assert.ok(verify.includes(scenario), `нет сценария: ${scenario}`);
  }
  assert.match(verify, /has_active_entry/);
  assert.match(verify, /from public\.tests t[\s\S]*cross join public\.groups g/);
});
