/**
 * Кейсы («одно условие — несколько вопросов», механика №5): вопросы практики и
 * попытки должны нести условие, иначе студент видит «что изображено?» без
 * вводного текста кейса.
 *
 * Один RPC на весь набор: у попытки бывает 187 вопросов, по одному в базу
 * ходить нельзя. Функция возвращает только опубликованные кейсы.
 */
export type CaseInfo = {
  id: string;
  title: string;
  stem: string;
  media: unknown[];
};

// SupabaseClient.rpc возвращает builder, а не Promise: тип описываем свободно
// и ждём результат через await — иначе клиент не подходит под интерфейс.
type Db = { rpc: (name: string, args: Record<string, unknown>) => { data?: unknown; error?: { message: string } | null } | PromiseLike<{ data?: unknown; error?: { message: string } | null }> };

export async function loadCasesForQuestions(
  db: Db | null,
  questionIds: string[],
): Promise<Map<string, CaseInfo>> {
  const map = new Map<string, CaseInfo>();
  const ids = Array.from(new Set(questionIds.filter((id) => typeof id === "string" && id)));
  // SEC-004 (26.12): RPC service-only; нет сервисного клиента — fail-closed
  // пустой картой (кейсы — дополнение к заданию, тренировку не ломаем).
  if (!ids.length || !db) return map;
  try {
    const result = (await db.rpc("medbiohim_cases_for_questions", { p_question_ids: ids })) as { data?: unknown; error?: { message: string } | null };
    const { data, error } = result;
    if (error?.message) {
      // Кейсы — дополнение к заданию: их отсутствие не должно ломать тренировку.
      console.error("[cases:rpc]", error.message);
      return map;
    }
    for (const row of (data || []) as Array<Record<string, unknown>>) {
      const questionId = String(row.question_id || "");
      if (!questionId) continue;
      map.set(questionId, {
        id: String(row.case_id || ""),
        title: String(row.title || ""),
        stem: String(row.stem || ""),
        media: Array.isArray(row.media) ? (row.media as unknown[]) : [],
      });
    }
  } catch (error) {
    console.error("[cases]", error);
  }
  return map;
}

/** Подкладывает `case` в готовые элементы ответа (по полю id). */
export function attachCases<T extends { id: string }>(items: T[], cases: Map<string, CaseInfo>): Array<T & { case?: CaseInfo }> {
  if (!cases.size) return items;
  return items.map((item) => {
    const found = cases.get(String(item.id));
    return found ? { ...item, case: found } : item;
  });
}


/**
 * Подкладывает условие кейса прямо в объекты вопросов (как attachQuestionMedia):
 * попытки получают вопросы из RPC с фиксированным набором полей, и менять
 * SQL-функции ради одного поля рискованнее, чем домешать в Worker'е.
 */
export async function attachQuestionCases(db: Db, questions: unknown): Promise<void> {
  const list = Array.isArray(questions) ? (questions as Array<Record<string, unknown>>) : [];
  if (!list.length) return;
  const ids = list.map((question) => String(question?.id ?? "")).filter(Boolean);
  const cases = await loadCasesForQuestions(db, ids);
  if (!cases.size) return;
  for (const question of list) {
    const found = cases.get(String(question?.id ?? ""));
    if (found) question.case = found;
  }
}
