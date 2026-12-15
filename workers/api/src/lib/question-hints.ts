/**
 * Подсказки по вопросам (Том III → практикум).
 *
 * Ночной разбор событий пишет в `user_question_hints` серию провалов, но пока
 * эту таблицу никто не читал — пайплайн работал «в стол». Здесь чтение: один
 * запрос на набор вопросов, ответ получает `wrong_streak`, и карточка может
 * сказать «этот вопрос ты провалил дважды — пора повторить».
 *
 * Сбой чтения не ломает выдачу вопросов: без подсказок практикум работать
 * обязан.
 */

export type HintItem = { id?: string | null; wrong_streak?: number };

/** Порог, с которого подсказка вообще показывается. Один провал — случайность. */
export const HINT_MIN_STREAK = 2;

export async function attachHints<T extends HintItem>(db: any, userId: string, items: T[]): Promise<T[]> {
  const list = Array.isArray(items) ? items : [];
  if (!db || !userId || !list.length) return list;
  const ids = [...new Set(list.map((item) => String(item?.id ?? "")).filter(Boolean))];
  if (!ids.length) return list;
  try {
    const { data, error } = await db
      .from("user_question_hints")
      .select("question_id,wrong_streak")
      .eq("user_id", userId)
      .in("question_id", ids);
    if (error) {
      console.warn("[question-hints]", error.message || error);
      return list;
    }
    const streaks = new Map<string, number>(
      ((data || []) as any[]).map((row) => [String(row.question_id), Number(row.wrong_streak) || 0]),
    );
    for (const item of list) item.wrong_streak = streaks.get(String(item?.id ?? "")) ?? 0;
    return list;
  } catch (error) {
    console.warn("[question-hints]", error instanceof Error ? error.message : "unavailable");
    return list;
  }
}
