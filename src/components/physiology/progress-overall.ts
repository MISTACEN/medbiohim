/**
 * «Общий» процент на вкладке «Прогресс» предмета (B-110).
 *
 * Канонический Worker `GET /api/v1/progress` отдаёт `items` (строки
 * user_subject_progress по всем предметам пользователя) и `summary`, но поля
 * `overall_pct` в ответе нет вообще — карточка читала несуществующее поле и
 * всегда показывала «—». Считаем из того, что действительно приходит:
 *  1) `percent` строки текущего предмета (если прогресс успел записаться);
 *  2) иначе — доля освоенных тем учебного плана (`summary.passed / total`).
 */
export function overallPercent(
  progress: { items?: unknown } | null | undefined,
  subjectId: string | null | undefined,
  planSummary?: { total?: number | null; passed?: number | null } | null,
): number | null {
  const items = Array.isArray(progress?.items) ? (progress!.items as Array<Record<string, unknown>>) : [];
  const id = String(subjectId || "");
  if (id) {
    const own = items.find(
      (row) =>
        String(row?.subject_id || "") === id &&
        row?.percent != null &&
        String(row.percent).trim() !== "" &&
        Number.isFinite(Number(row.percent)),
    );
    if (own) return clamp(Math.round(Number(own.percent)));
  }
  const total = Number(planSummary?.total ?? 0);
  const passed = Number(planSummary?.passed ?? 0);
  if (total > 0) return clamp(Math.round((passed / total) * 100));
  return null;
}

/** Процент в карточке не выходит за 0…100 даже при битых данных сервера. */
function clamp(value: number): number {
  return Math.min(100, Math.max(0, value));
}
