/**
 * Вопросы без эталона (B-109).
 *
 * Миграция `20261207120000_b109_answer_status.sql` размечает позиции без
 * эталона `answer_status = 'missing'`, а `20261207150000_b109_exclude_missing_from_score.sql`
 * убирает их из подсчёта попытки. Значит, в контроле и экзамене такой вопрос —
 * чистая потеря времени: он не идёт в зачёт, а студент на него отвечает.
 *
 * Политика выдачи одна на все поверхности тестов:
 * - `control`, `exam` — вопросы с `answer_status = 'missing'` в выборку не
 *   попадают (`mode=control|exam`, у подготовки — `experience`);
 * - `solution` (клиентский алиас `solve`) — остаются, но с пометкой
 *   `answer_status: "missing"`, чтобы интерфейс не обещал проверку;
 * - режим не указан или это обычная подготовка — поведение прежнее.
 *
 * Неизвестное значение режима — это `null`: роут отвечает 422. Молча угадывать
 * режим опаснее, чем отказать, — ошибка в сторону «выдать контроль как
 * подготовку» открывает эталон.
 */

export type AttemptMode = "" | "control" | "exam" | "solution";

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
  return String(row?.answer_status ?? "").trim().toLowerCase() === "missing";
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
 * Применяет политику к списку вопросов попытки. Возвращает новый массив:
 * вопросы без эталона отброшены в `control`/`exam` и помечены в `solution`.
 */
export async function applyAnswerStatusPolicy(db: any, questions: unknown, mode: AttemptMode): Promise<any[]> {
  const list = Array.isArray(questions) ? (questions as any[]) : [];
  if (!list.length || !mode) return list;
  const statuses = await loadAnswerStatuses(db, list.map((question) => String(question?.id ?? "")));
  const statusOf = (question: any) =>
    String(statuses?.get(String(question?.id ?? "")) ?? question?.answer_status ?? "").trim().toLowerCase();
  if (isStrictMode(mode)) return list.filter((question) => statusOf(question) !== "missing");
  return list.map((question) => (statusOf(question) === "missing" ? { ...question, answer_status: "missing" } : question));
}
