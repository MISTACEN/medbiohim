/**
 * У-797: лимит «Спросить ИИ» по одному вопросу.
 *
 * Проблема: подсказку по вопросу можно было звать сколько угодно раз. Третий —
 * уже не подсказка: человек листает готовый ответ по кругу, а платформа платит
 * за одни и те же обращения. Поэтому на пару (пользователь, вопрос) — три
 * обращения, дальше кнопка блокируется.
 *
 * Отдельной таблицы счётчиков не заводим: маршрут `POST /ai/explain` уже пишет
 * каждый вызов в журнал `ai_call_log` (маршрут, пользователь,
 * `metadata.question_id`). Считаем прямо по нему — миграция не нужна.
 *
 * Правила, зашитые здесь, проверяются без базы и без Hono:
 *  - считаются только успешные обращения (`outcome = 'ok'`): отказ провайдера
 *    не должен съедать попытку студента;
 *  - попадание в общий кэш (У-772) — тоже обращение: студент просит разбор, а
 *    не проверку кэша, и лимит не должен зависеть от того, грел ли кэш кто-то
 *    другой;
 *  - при недоступном журнале лимит не блокирует (fail-open): телеметрия не
 *    имеет права отнимать у студента разбор.
 */

/** Сколько раз по одному вопросу можно спросить ИИ. */
export const AI_QUESTION_LIMIT = 3;

/** Код отказа: по нему клиент отличает лимит по вопросу от прочих 429. */
export const AI_QUESTION_LIMIT_CODE = "AI_QUESTION_LIMIT";

/** Маршрут, строки которого считаются обращениями к ИИ по вопросу. */
export const AI_QUESTION_LIMIT_ROUTE = "POST /ai/explain";

/** Состояние счётчика обращений по вопросу. */
export type QuestionAiUsage = {
  /** Сколько обращений уже сделано. */
  used: number;
  /** Предел обращений. */
  limit: number;
  /** Сколько осталось. */
  remaining: number;
  /** Обращение нужно отклонить: предел уже выбран. */
  exceeded: boolean;
};

/** Состояние счётчика по числу уже записанных обращений. */
export function questionAiUsage(used: number, limit = AI_QUESTION_LIMIT): QuestionAiUsage {
  const safeLimit = Math.max(1, Math.floor(Number(limit) || AI_QUESTION_LIMIT));
  const safeUsed = Math.max(0, Math.floor(Number(used) || 0));
  return {
    used: safeUsed,
    limit: safeLimit,
    remaining: Math.max(0, safeLimit - safeUsed),
    exceeded: safeUsed >= safeLimit,
  };
}

/**
 * Состояние после разрешённого обращения: студенту показываем «осталось N из 3»,
 * поэтому счётчик отдаётся уже с учётом текущего вызова (он пишется в журнал в
 * этом же запросе), а выше предела не растёт.
 */
export function afterQuestionAiUse(usage: QuestionAiUsage): QuestionAiUsage {
  return questionAiUsage(Math.min(usage.used + 1, usage.limit), usage.limit);
}

/** Текст отказа: одинаковый в API и в интерфейсе. */
export function questionAiLimitMessage(usage: QuestionAiUsage): string {
  return `Лимит обращений к ИИ по этому вопросу исчерпан (${usage.used} из ${usage.limit}). `
    + "Разберите эталон и методичку или задайте вопрос тьютору.";
}

/** Поля ответа с остатком попыток — их читает кнопка «Спросить ИИ». */
export function questionAiUsageFields(usage: QuestionAiUsage): { limit: number; used: number; remaining: number } {
  return { limit: usage.limit, used: usage.used, remaining: usage.remaining };
}

/**
 * Сколько раз студент уже обращался к ИИ по этому вопросу.
 *
 * Путь к вопросу в журнале — `metadata->>question_id`: PostgREST умеет фильтровать
 * по ключу jsonb, поэтому второй колонки не нужно. Любая ошибка чтения — это не
 * «попыток нет», а «не знаю»: возвращаем 0, чтобы разбор не пропал из-за журнала.
 */
export async function countQuestionAiUses(db: any, userId: string, questionId: string): Promise<number> {
  if (!db || !userId || !questionId) return 0;
  try {
    const { count, error } = await db
      .from("ai_call_log")
      .select("id", { count: "exact", head: true })
      .eq("route", AI_QUESTION_LIMIT_ROUTE)
      .eq("feature", "explain")
      .eq("user_id", String(userId))
      .eq("metadata->>question_id", String(questionId))
      .eq("outcome", "ok");
    if (error) {
      console.warn("[ai-question-limit:count]", error.message || error);
      return 0;
    }
    return Math.max(0, Math.floor(Number(count) || 0));
  } catch (readError) {
    console.warn("[ai-question-limit:count]", readError instanceof Error ? readError.message : "unavailable");
    return 0;
  }
}
