/**
 * Серверный гейт назначения перед стартом попытки теста.
 *
 * RPC `medbiohim_start_test_attempt` проверяет доступ к тесту, но ничего не знает
 * про `test_assignments`: дедлайн и лимит попыток жили только в интерфейсе, и
 * старт в обход UI их не замечал (P-118). Проверки выполняются здесь, до RPC.
 *
 * Правила:
 * - назначения на этот тест нет — тест открыт для самостоятельной подготовки;
 * - `due_at` истёк у всех выданных назначений — 409 `ASSIGNMENT_OVERDUE`;
 * - завершённых попыток не меньше `max_attempts` — 409 `ASSIGNMENT_EXHAUSTED`;
 * - `time_limit_sec` назначения задан и активная попытка вышла за
 *   `started_at + лимит` — 409 `ASSIGNMENT_TIME_LIMIT` (У-016).
 *
 * У-016: `time_limit_sec` назначения раньше не читался гейтом вовсе — лимит
 * времени жил только на тесте и только в интерфейсе. Теперь гейт берёт самый
 * длинный лимит среди действующих назначений (аналог `max_attempts`: более
 * щедрая выдача не срезает время), считает дедлайн от `started_at` активной
 * попытки и возвращает `timeLimitSec` / `deadlineAt` / `remainingSec` — их
 * доносит до клиента старт попытки.
 *
 * Незавершённая попытка в лимит попыток не считается: RPC продолжает её, а не
 * создаёт новую.
 *
 * `hasActiveAssignment` — тот же разбор назначений, но без вердикта: нужен
 * выдаче карточки теста, чтобы не показывать эталон по контрольной работе,
 * которая ещё открыта студенту (ANSWER-FLAGS-LEAK-2026-12-05).
 */

export type AssignmentGateResult =
  | {
      ok: true;
      /** Самый длинный лимит времени среди назначений; null — лимит не задан. */
      timeLimitSec: number | null;
      /** Дедлайн активной попытки (started_at + лимит); null — активной попытки нет. */
      deadlineAt: string | null;
      /** Осталось секунд у активной попытки; null — активной попытки/лимита нет. */
      remainingSec: number | null;
    }
  | {
      ok: false;
      code: "ASSIGNMENT_OVERDUE" | "ASSIGNMENT_EXHAUSTED" | "ASSIGNMENT_TIME_LIMIT";
      message: string;
    };

type AssignmentRow = {
  id: string;
  due_at: string | null;
  max_attempts: number | null;
  time_limit_sec: number | null;
};

const NO_TIME_LIMIT = { timeLimitSec: null, deadlineAt: null, remainingSec: null } as const;

/** Самый длинный лимит времени среди назначений (как `Math.max` по max_attempts). */
function effectiveTimeLimit(rows: AssignmentRow[]): number | null {
  const limits = rows
    .map((row) => Number(row.time_limit_sec))
    .filter((value) => Number.isFinite(value) && value > 0);
  return limits.length ? Math.max(...limits) : null;
}

/**
 * Лимит времени назначения на тест для конкретного студента (У-016).
 * null — назначение лимита не задаёт (или назначений нет). Используется
 * карточкой теста, чтобы показать студенту лимит назначения, а не теста.
 */
export async function assignmentTimeLimit(db: any, userId: string, testId: string): Promise<number | null> {
  const rows = await assignedRows(db, userId, testId);
  return effectiveTimeLimit(rows);
}

/** Назначения на этот тест для групп и персональных выдач студента. */
async function assignedRows(db: any, userId: string, testId: string): Promise<AssignmentRow[]> {
  const { data: memberships, error: memberError } = await db
    .from("group_memberships")
    .select("group_id")
    .eq("user_id", userId)
    .eq("is_active", true)
    .limit(200);
  if (memberError) throw memberError;
  const groupIds = (memberships || []).map((row: any) => String(row.group_id)).filter(Boolean);

  const { data: personal, error: personalError } = await db
    .from("test_assignment_students")
    .select("assignment_id")
    .eq("student_id", userId)
    .limit(500);
  if (personalError) throw personalError;
  const personalIds = (personal || []).map((row: any) => String(row.assignment_id)).filter(Boolean);

  const select = "id,due_at,max_attempts,time_limit_sec";
  const queries: Promise<{ data: AssignmentRow[] | null; error: unknown }>[] = [];
  if (groupIds.length) {
    queries.push(
      db.from("test_assignments").select(select).eq("test_id", testId).in("group_id", groupIds).limit(50),
    );
  }
  if (personalIds.length) {
    queries.push(
      db.from("test_assignments").select(select).eq("test_id", testId).in("id", personalIds).limit(50),
    );
  }
  if (!queries.length) return [];

  const rows: AssignmentRow[] = [];
  for (const result of await Promise.all(queries)) {
    if (result.error) throw result.error;
    for (const row of (result.data || []) as AssignmentRow[]) rows.push(row);
  }
  return rows;
}

/**
 * Какие из перечисленных тестов студенту вообще видны (Ф9-13).
 *
 * Один проход по `test_assignments` на список, а не запрос на каждый тест:
 * каталог отдаёт до 60 карточек, и поштучный гейт был бы 60 запросами.
 * Тест без назначений открыт всем (подготовка), с назначениями — только
 * своей группе или персональной выдаче.
 */
export async function visibleTestIds(db: any, userId: string, testIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(testIds.filter(Boolean))];
  const visible = new Set<string>(ids);
  if (!ids.length) return visible;
  // assignments, memberships и personal читаются по разным таблицам и не зависят
  // друг от друга — один раунд вместо трёх. Ошибки memberships/personal, как и
  // раньше, проверяются только когда назначения вообще есть (иначе они не нужны).
  const [assignmentsResult, membershipsResult, personalResult] = await Promise.all([
    db.from("test_assignments").select("id,test_id,group_id").in("test_id", ids).limit(2000),
    db.from("group_memberships").select("group_id")
      .eq("user_id", userId).eq("is_active", true).limit(200),
    db.from("test_assignment_students").select("assignment_id")
      .eq("student_id", userId).limit(500),
  ]);
  const { data: assignments, error } = assignmentsResult as any;
  if (error) throw error;
  const rows = (assignments || []) as Array<{ id: string; test_id: string; group_id: string | null }>;
  if (!rows.length) return visible;

  // Ошибку этих двух чтений нельзя глотать: при сбое (таймаут на холодном
  // изоляте) myGroups/myPersonal оставались пустыми, и назначенный тест
  // молча исчезал из каталога (247/218 вместо 248/219, QA-WAVE48B-LIVE 25.12).
  // Теперь ошибка уходит наверх — маршрут отвечает 503 DB_UNAVAILABLE и
  // пишет `[tests:catalog]`, а не отдаёт неполный список без признаков сбоя.
  const { data: memberships, error: membershipsError } = membershipsResult as any;
  if (membershipsError) throw membershipsError;
  const myGroups = new Set((memberships || []).map((row: any) => String(row.group_id)));
  const { data: personal, error: personalError } = personalResult as any;
  if (personalError) throw personalError;
  const myPersonal = new Set((personal || []).map((row: any) => String(row.assignment_id)));

  const allowedTests = new Set<string>();
  const assignedTests = new Set<string>();
  for (const row of rows) {
    const testId = String(row.test_id);
    assignedTests.add(testId);
    if (myPersonal.has(String(row.id)) || (row.group_id && myGroups.has(String(row.group_id)))) {
      allowedTests.add(testId);
    }
  }
  for (const testId of assignedTests) {
    if (!allowedTests.has(testId)) visible.delete(testId);
  }
  return visible;
}

export async function assignmentGate(
  db: any,
  userId: string,
  testId: string,
): Promise<AssignmentGateResult> {
  const rows = await assignedRows(db, userId, testId);
  if (!rows.length) return { ok: true, ...NO_TIME_LIMIT };

  // Одно просроченное назначение не закрывает доступ по другому: дедлайн
  // действует только когда истёк у всех.
  const dueTimes = rows.map((row) => (row.due_at ? Date.parse(row.due_at) : Number.NaN));
  const hasDue = dueTimes.some((time) => Number.isFinite(time));
  if (hasDue && dueTimes.every((time) => Number.isFinite(time) && time < Date.now())) {
    return { ok: false, code: "ASSIGNMENT_OVERDUE", message: "Срок сдачи назначения истёк" };
  }

  const limits = rows
    .map((row) => Number(row.max_attempts))
    .filter((value) => Number.isFinite(value) && value > 0);
  if (limits.length) {
    const { count, error: countError } = await db
      .from("test_attempts")
      .select("id", { count: "exact", head: true })
      .eq("test_id", testId)
      .eq("user_id", userId)
      .not("finished_at", "is", null);
    if (countError) throw countError;
    if (Number(count || 0) >= Math.max(...limits)) {
      return { ok: false, code: "ASSIGNMENT_EXHAUSTED", message: "Попытки по назначению закончились" };
    }
  }

  // У-016: лимит времени назначения. Считается от started_at активной попытки:
  // новая попытка получит полный лимит, продолжение — остаток.
  const timeLimitSec = effectiveTimeLimit(rows);
  if (!timeLimitSec) return { ok: true, ...NO_TIME_LIMIT };
  const { data: activeRows, error: activeError } = await db
    .from("test_attempts")
    .select("id,started_at")
    .eq("test_id", testId)
    .eq("user_id", userId)
    .eq("status", "in_progress")
    .limit(1);
  if (activeError) throw activeError;
  const active = (activeRows || [])[0];
  const startedAt = active?.started_at ? Date.parse(String(active.started_at)) : Number.NaN;
  if (!Number.isFinite(startedAt)) {
    return { ok: true, timeLimitSec, deadlineAt: null, remainingSec: null };
  }
  const deadlineMs = startedAt + timeLimitSec * 1000;
  if (deadlineMs <= Date.now()) {
    return {
      ok: false,
      code: "ASSIGNMENT_TIME_LIMIT",
      message: "Время, отведённое на назначение, истекло — завершите попытку",
    };
  }
  return {
    ok: true,
    timeLimitSec,
    deadlineAt: new Date(deadlineMs).toISOString(),
    remainingSec: Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000)),
  };
}

/**
 * Видимость теста для студента по назначениям (Ф9-13).
 *
 * Правило: назначений на тест нет — тест открыт всем (самостоятельная
 * подготовка); назначения есть — тест видит только тот, кому его выдали
 * (группа или персонально). Остальные получают 403, а не «тест не найден»:
 * так видно, что работа существует, но выдана другой группе.
 *
 * `assignmentGate` этого не покрывал: он проверял только дедлайн и лимит
 * попыток, поэтому тест, выданный группе B, спокойно открывался группой A.
 */
export type AssignmentVisibility = "open" | "allowed" | "denied";

export async function assignmentVisibility(
  db: any,
  userId: string,
  testId: string,
): Promise<AssignmentVisibility> {
  const { count, error } = await db
    .from("test_assignments")
    .select("id", { count: "exact", head: true })
    .eq("test_id", testId);
  if (error) throw error;
  if (!Number(count || 0)) return "open";
  const mine = await assignedRows(db, userId, testId);
  return mine.length ? "allowed" : "denied";
}

/**
 * Открытое назначение на тест: хотя бы одна выдача без истёкшего дедлайна.
 * Отвечает на вопрос «это ещё контрольная для студента?», а не «можно ли
 * начать попытку» — лимит попыток здесь не считается.
 */
export async function hasActiveAssignment(db: any, userId: string, testId: string): Promise<boolean> {
  const rows = await assignedRows(db, userId, testId);
  if (!rows.length) return false;
  const now = Date.now();
  return rows.some((row) => !row.due_at || (Number.isFinite(Date.parse(row.due_at)) && Date.parse(row.due_at) > now));
}
