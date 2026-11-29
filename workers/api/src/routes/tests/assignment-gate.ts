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
 * - завершённых попыток не меньше `max_attempts` — 409 `ASSIGNMENT_EXHAUSTED`.
 *
 * Незавершённая попытка в лимит не считается: RPC продолжает её, а не создаёт новую.
 */

export type AssignmentGateResult =
  | { ok: true }
  | { ok: false; code: "ASSIGNMENT_OVERDUE" | "ASSIGNMENT_EXHAUSTED"; message: string };

type AssignmentRow = { id: string; due_at: string | null; max_attempts: number | null };

export async function assignmentGate(
  db: any,
  userId: string,
  testId: string,
): Promise<AssignmentGateResult> {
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

  const select = "id,due_at,max_attempts";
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
  if (!queries.length) return { ok: true };

  const rows: AssignmentRow[] = [];
  for (const result of await Promise.all(queries)) {
    if (result.error) throw result.error;
    for (const row of (result.data || []) as AssignmentRow[]) rows.push(row);
  }
  if (!rows.length) return { ok: true };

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

  return { ok: true };
}
