/**
 * B-196: экран `/study` читает из `GET /progress` поля `overall_pct`, `homework`
 * и `tests`, но маршрут отдавал только сырые строки предметов и тем — шапка
 * всегда показывала «ДЗ —», «Тесты —», «Общий прогресс —», хотя данные есть.
 *
 * Сводка собирается здесь отдельной функцией, чтобы её можно было проверить
 * без Supabase: роут только достаёт строки.
 */

export type SubjectProgressRow = { percent?: number | string | null };

export type TestAttemptRow = {
  status?: string | null;
  percent?: number | string | null;
};

export type HomeworkRow = { id: string };

export type HomeworkProgressRow = { homework_id: string; completed?: boolean | null };

export type HomeworkSubmissionRow = { homework_id: string; status?: string | null };

export type ProgressSummary = {
  overall_pct: number | null;
  homework: { total: number; done: number };
  tests: { attempts: number; finished: number; avg_score: number | null };
};

/** Статусы попытки, которые считаются завершёнными (как в остальных маршрутах). */
const FINISHED_ATTEMPT_STATUSES = new Set(["submitted", "graded", "completed", "finished"]);

/** Статусы сдачи ДЗ, которые значат «работа сдана» (как в planner). */
const SUBMITTED_HOMEWORK_STATUSES = new Set(["graded", "returned", "submitted"]);

function numeric(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * `homework.done` — сданные работы: либо сдача с любым «сданным» статусом,
 * либо отметка `homework_progress.completed`. Одно ДЗ считается один раз.
 */
export function countHomeworkDone(
  homeworks: HomeworkRow[],
  progressRows: HomeworkProgressRow[],
  submissions: HomeworkSubmissionRow[],
): number {
  const ids = new Set(homeworks.map((row) => String(row.id)));
  const done = new Set<string>();
  for (const row of progressRows) {
    const id = String(row.homework_id);
    if (row.completed === true && ids.has(id)) done.add(id);
  }
  for (const row of submissions) {
    const id = String(row.homework_id);
    if (SUBMITTED_HOMEWORK_STATUSES.has(String(row.status || "")) && ids.has(id)) done.add(id);
  }
  return done.size;
}

export function buildProgressSummary(input: {
  subjects: SubjectProgressRow[];
  attempts: TestAttemptRow[];
  homeworks: HomeworkRow[];
  homeworkProgress: HomeworkProgressRow[];
  homeworkSubmissions: HomeworkSubmissionRow[];
}): ProgressSummary {
  const subjectPercents = input.subjects
    .map((row) => numeric(row.percent))
    .filter((value): value is number => value !== null && value >= 0);
  const overall = subjectPercents.length
    ? Math.round(subjectPercents.reduce((sum, value) => sum + value, 0) / subjectPercents.length)
    : null;

  const finished = input.attempts.filter((row) => FINISHED_ATTEMPT_STATUSES.has(String(row.status || "")));
  const scores = finished
    .map((row) => numeric(row.percent))
    .filter((value): value is number => value !== null);
  const avgScore = scores.length
    ? Math.round((scores.reduce((sum, value) => sum + value, 0) / scores.length) * 10) / 10
    : null;

  return {
    overall_pct: overall,
    homework: {
      total: input.homeworks.length,
      done: countHomeworkDone(input.homeworks, input.homeworkProgress, input.homeworkSubmissions),
    },
    tests: {
      attempts: input.attempts.length,
      finished: finished.length,
      avg_score: avgScore,
    },
  };
}
