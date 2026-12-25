/**
 * Вопросы без эталона (B-109).
 *
 * Миграция `20261207120000_b109_answer_status.sql` размечает позиции без
 * эталона `answer_status = 'missing'`, а `20261207150000_b109_exclude_missing_from_score.sql`
 * убирает их из подсчёта попытки. Значит, в контроле и экзамене такой вопрос —
 * чистая потеря времени: он не идёт в зачёт, а студент на него отвечает.
 * Второй статус без эталона — `self_check` (вопрос-самопроверка физхимии:
 * эталона у него нет и не будет), поэтому политика одна на оба статуса
 * (`NO_ANSWER_STATUSES`).
 *
 * Политика выдачи одна на все поверхности тестов:
 * - `control`, `exam` — вопросы с `answer_status` из `NO_ANSWER_STATUSES`
 *   (`missing`, `self_check`) в выборку не попадают (`mode=control|exam`,
 *   у подготовки — `experience`);
 * - `solution` (клиентский алиас `solve`) — остаются, но со своей пометкой
 *   `answer_status`, чтобы интерфейс не обещал проверку;
 * - режим не указан или это обычная подготовка — поведение прежнее.
 *
 * Неизвестное значение режима — это `null`: роут отвечает 422. Молча угадывать
 * режим опаснее, чем отказать, — ошибка в сторону «выдать контроль как
 * подготовку» открывает эталон.
 */

export type AttemptMode = "" | "control" | "exam" | "solution";

/**
 * Статусы без эталона: оценивать вопрос нечем, в контроль/экзамен он не идёт
 * (B-109). `missing` — дефект данных, `self_check` — вопрос-самопроверка.
 */
export const NO_ANSWER_STATUSES = new Set(["missing", "self_check"]);

const STRICT_MODES = new Set<AttemptMode>(["control", "exam"]);
const KNOWN_MODES: Record<string, AttemptMode> = {
  control: "control",
  exam: "exam",
  solution: "solution",
  solve: "solution",
  prepare: "",
};

/** `null` — неизвестный режим (422 на роуте), `""` — режим не задан. */
export function normalizeAttemptMode(raw: unknown): AttemptMode | null {
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value) return "";
  return Object.prototype.hasOwnProperty.call(KNOWN_MODES, value) ? KNOWN_MODES[value] : null;
}

export function isStrictMode(mode: AttemptMode): boolean {
  return STRICT_MODES.has(mode);
}

/** Пометка из БД/снимка. Без `answer_status` не гадаем по пустому эталону. */
export function questionIsMissingAnswer(row: any): boolean {
  return NO_ANSWER_STATUSES.has(String(row?.answer_status ?? "").trim().toLowerCase());
}

const STATUS_CHUNK = 100;

/**
 * Пачка `id → answer_status` из `questions`. `null` — прочитать не удалось
 * (таблица/колонка недоступна): тогда остаётся только то, что пришло в payload.
 */
export async function loadAnswerStatuses(db: any, ids: string[]): Promise<Map<string, string> | null> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const statuses = new Map<string, string>();
  if (!unique.length) return statuses;
  try {
    for (let index = 0; index < unique.length; index += STATUS_CHUNK) {
      const chunk = unique.slice(index, index + STATUS_CHUNK);
      const { data, error } = await db.from("questions").select("id,answer_status").in("id", chunk);
      if (error) {
        console.warn("[tests:answer-status]", error?.message ?? error);
        return null;
      }
      for (const row of Array.isArray(data) ? data : []) {
        if (row?.id) statuses.set(String(row.id), String(row.answer_status ?? "known"));
      }
    }
    return statuses;
  } catch (error) {
    console.warn("[tests:answer-status]", error);
    return null;
  }
}

/**
 * DRAFT-LEAK-SNAPSHOT: вопрос скрыт от студента — черновик
 * (`is_published = false`) или архив (`archived_at` заполнен).
 *
 * Снимок попытки (`test_attempts.question_snapshot`) хранит текст, варианты и
 * эталон вопроса, но не его признаки публикации, поэтому источник правды —
 * текущая строка `questions`.
 */
export function questionIsHidden(row: any): boolean {
  return row?.is_published === false || row?.archived_at != null;
}

/**
 * Пачка id черновых/архивных вопросов из `questions`. `null` — прочитать не
 * удалось (таблица/колонка недоступна): тогда решает признак самого снимка
 * (`questionIsHidden`), как и у `loadAnswerStatuses` запасной путь — снимок.
 * Отдельная функция, а не расширение `loadAnswerStatuses`: у той значение
 * карты — строка статуса, её читают `07-review.ts` и `applyAnswerStatusPolicy`.
 */
export async function loadHiddenQuestionIds(db: any, ids: string[]): Promise<Set<string> | null> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const hidden = new Set<string>();
  if (!unique.length) return hidden;
  try {
    for (let index = 0; index < unique.length; index += STATUS_CHUNK) {
      const chunk = unique.slice(index, index + STATUS_CHUNK);
      const { data, error } = await db.from("questions").select("id,is_published,archived_at").in("id", chunk);
      if (error) {
        console.warn("[tests:question-visibility]", error?.message ?? error);
        return null;
      }
      for (const row of Array.isArray(data) ? data : []) {
        if (row?.id && questionIsHidden(row)) hidden.add(String(row.id));
      }
    }
    return hidden;
  } catch (error) {
    console.warn("[tests:question-visibility]", error);
    return null;
  }
}

/**
 * Применяет политику к списку вопросов попытки. Возвращает новый массив:
 * вопросы без эталона (`NO_ANSWER_STATUSES`) отброшены в `control`/`exam`
 * и помечены своим статусом в `solution`.
 */
export async function applyAnswerStatusPolicy(db: any, questions: unknown, mode: AttemptMode): Promise<any[]> {
  const list = Array.isArray(questions) ? (questions as any[]) : [];
  if (!list.length || !mode) return list;
  const statuses = await loadAnswerStatuses(db, list.map((question) => String(question?.id ?? "")));
  const statusOf = (question: any) =>
    String(statuses?.get(String(question?.id ?? "")) ?? question?.answer_status ?? "").trim().toLowerCase();
  if (isStrictMode(mode)) return list.filter((question) => !NO_ANSWER_STATUSES.has(statusOf(question)));
  return list.map((question) => {
    const status = statusOf(question);
    return NO_ANSWER_STATUSES.has(status) ? { ...question, answer_status: status } : question;
  });
}

/**
 * SELF-CHECK-GUARD: ни одного оцениваемого вопроса не осталось — все
 * опубликованные вопросы теста без эталона (`NO_ANSWER_STATUSES`).
 *
 * По этому предикату роут старта попытки отсекает `control`/`exam` до
 * вызова RPC: иначе попытка создаётся, а после фильтра `questions: []` —
 * студент получает пустой тест. Пустой список — `false`: это не «тест из
 * самопроверок», а тест без вопросов, его отдельно отвергает RPC
 * (`NO_QUESTIONS`), поведение не меняем.
 */
export function allQuestionsWithoutAnswer(questions: unknown): boolean {
  const list = Array.isArray(questions) ? (questions as any[]) : [];
  if (!list.length) return false;
  return list.every((question) => questionIsMissingAnswer(question));
}

/** SELF-CHECK-GUARD: код и текст 422, когда в строгом режиме нечего решать. */
export const NO_GRADABLE_QUESTIONS = "NO_GRADABLE_QUESTIONS";
export const SELF_CHECK_ONLY_MESSAGE = "Тест состоит только из вопросов-самопроверок — откройте его в режиме решения";

const COMPOSITION_PAGE = 500;

/**
 * Состав теста для проверки ДО вызова RPC (он создаёт попытку и расходует
 * лимит назначения): только опубликованные вопросы, как в снимке RPC —
 * `is_published = true AND archived_at IS NULL`.
 *
 * `null` — состав прочитать не удалось (таблица/колонка недоступна): тогда
 * не блокируем старт, а решает guard после фильтра. Страницы по 500, как в
 * `loadBankQuestionLinks`: PostgREST отдаёт не больше 1000 строк за запрос.
 */
export async function loadPublishedQuestionStatuses(readDb: any, testId: string): Promise<any[] | null> {
  const questions: any[] = [];
  try {
    for (let from = 0; from < 100_000; from += COMPOSITION_PAGE) {
      const { data, error } = await readDb
        .from("test_questions")
        .select("question:questions(id,answer_status,is_published,archived_at)")
        .eq("test_id", testId)
        .order("order_index", { ascending: true })
        .range(from, from + COMPOSITION_PAGE - 1);
      if (error) return null;
      const page = Array.isArray(data) ? data : [];
      for (const link of page) {
        const question = Array.isArray(link?.question) ? link.question[0] : link?.question;
        if (!question || question.is_published !== true || question.archived_at != null) continue;
        questions.push(question);
      }
      if (page.length < COMPOSITION_PAGE) break;
    }
    return questions;
  } catch {
    return null;
  }
}
