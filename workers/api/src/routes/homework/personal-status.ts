/**
 * Личный статус задания для конкретного студента.
 *
 * Задание группы (`homeworks`) — одно на всех: заголовок, описание и срок
 * общие. Но «сдал / не сдал» — личное. Строка `homeworks.status` описывает
 * само задание («open» / «archived»), а не студента; пока список отдавал её
 * как `my_status`, отметка одного ученика выглядела как отметка всей группы:
 * тому, кто сдал, показывалось «не сдано», а остальным — «сдано».
 *
 * Здесь статус собирается только из строк самого `user_id`:
 *   • homework_submissions — последняя сдача (graded / returned / submitted);
 *   • homework_progress    — отметка «выполнено» без формальной сдачи.
 * Строка с чужим `user_id` не влияет на результат ни при каких условиях —
 * это защита от групповой утечки, а не только фильтр запроса.
 */

export type PersonalStatusSource = "submission" | "progress" | "none";

export type PersonalHomeworkStatus = {
  my_status: "pending" | "done" | "submitted" | "graded" | "returned";
  my_completed: boolean;
  my_status_source: PersonalStatusSource;
  submission_status: string | null;
  submission_id: string | null;
  grade: number | null;
  teacher_comment: string | null;
  completed_at: string | null;
};

/** Статус «ничего не сдано» — база для заданий без личных строк. */
export const EMPTY_PERSONAL_STATUS: PersonalHomeworkStatus = {
  my_status: "pending",
  my_completed: false,
  my_status_source: "none",
  submission_status: null,
  submission_id: null,
  grade: null,
  teacher_comment: null,
  completed_at: null,
};

const DONE_SUBMISSION_STATUSES = new Set(["submitted", "graded", "returned"]);

type ProgressRow = {
  user_id?: unknown;
  homework_id?: unknown;
  completed?: unknown;
  submitted_at?: unknown;
};

type SubmissionRow = {
  id?: unknown;
  user_id?: unknown;
  homework_id?: unknown;
  status?: unknown;
  grade?: unknown;
  teacher_comment?: unknown;
  submitted_at?: unknown;
};

function timeOf(value: unknown): number {
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function gradeOf(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

/** Последняя сдача по каждому заданию — строго строки этого студента. */
function latestSubmissionByHomework(
  userId: string,
  rows: readonly SubmissionRow[],
): Map<string, SubmissionRow> {
  const latest = new Map<string, SubmissionRow>();
  for (const row of rows) {
    // Чужая строка не должна попасть в личный статус даже при ошибке выборки.
    if (String(row?.user_id || "") !== userId) continue;
    const homeworkId = String(row?.homework_id || "");
    if (!homeworkId) continue;
    const current = latest.get(homeworkId);
    if (!current || timeOf(row.submitted_at) > timeOf(current.submitted_at)) {
      latest.set(homeworkId, row);
    }
  }
  return latest;
}

/** Отметки «выполнено» этого студента по заданиям. */
function completedByHomework(
  userId: string,
  rows: readonly ProgressRow[],
): Map<string, ProgressRow> {
  const completed = new Map<string, ProgressRow>();
  for (const row of rows) {
    if (String(row?.user_id || "") !== userId) continue;
    const homeworkId = String(row?.homework_id || "");
    if (!homeworkId) continue;
    if (row.completed !== true) continue;
    completed.set(homeworkId, row);
  }
  return completed;
}

/**
 * Статус одного задания: сдача важнее отметки «выполнено» — если работа
 * проверена или возвращена, это и есть актуальное состояние.
 */
export function personalStatusOf(
  submission: SubmissionRow | undefined,
  progress: ProgressRow | undefined,
): PersonalHomeworkStatus {
  const submissionStatus = String(submission?.status || "").trim().toLowerCase();
  if (submission && DONE_SUBMISSION_STATUSES.has(submissionStatus)) {
    return {
      my_status: submissionStatus as PersonalHomeworkStatus["my_status"],
      my_completed: true,
      my_status_source: "submission",
      submission_status: submissionStatus,
      submission_id: submission.id ? String(submission.id) : null,
      grade: gradeOf(submission.grade),
      teacher_comment: submission.teacher_comment == null ? null : String(submission.teacher_comment),
      completed_at: submission.submitted_at ? String(submission.submitted_at) : null,
    };
  }
  if (progress?.completed === true) {
    return {
      ...EMPTY_PERSONAL_STATUS,
      my_status: "done",
      my_completed: true,
      my_status_source: "progress",
      completed_at: progress.submitted_at ? String(progress.submitted_at) : null,
    };
  }
  return { ...EMPTY_PERSONAL_STATUS };
}

/**
 * Карта «задание → личный статус» по уже загруженным строкам студента.
 * Возвращает только задания, у которых есть личное состояние: остальным
 * вызывающий код подставляет EMPTY_PERSONAL_STATUS.
 */
export function buildPersonalStatuses(input: {
  userId: string;
  progressRows?: readonly ProgressRow[] | null;
  submissionRows?: readonly SubmissionRow[] | null;
}): Map<string, PersonalHomeworkStatus> {
  const userId = String(input.userId || "");
  const result = new Map<string, PersonalHomeworkStatus>();
  if (!userId) return result;
  const submissions = latestSubmissionByHomework(userId, input.submissionRows || []);
  const completed = completedByHomework(userId, input.progressRows || []);
  for (const homeworkId of new Set([...submissions.keys(), ...completed.keys()])) {
    result.set(homeworkId, personalStatusOf(submissions.get(homeworkId), completed.get(homeworkId)));
  }
  return result;
}

/**
 * Приклеить личный статус к общей строке задания. Общая строка одна на всю
 * группу; отличается только этот хвост — поэтому у двух студентов один и тот
 * же `homework.id` даёт разные `my_status`.
 */
export function withPersonalStatus<T extends { id?: unknown }>(
  homework: T,
  statuses: Map<string, PersonalHomeworkStatus>,
): T & PersonalHomeworkStatus {
  const personal = statuses.get(String(homework?.id || ""));
  return { ...homework, ...(personal || EMPTY_PERSONAL_STATUS) };
}
