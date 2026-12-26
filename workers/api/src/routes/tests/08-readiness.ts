/**
 * GET /tests/readiness — индекс готовности к зачёту (У-782).
 *
 * Считается по трём источникам, каждый уже есть в базе:
 *  - `user_topic_progress.percent` — лучшая попытка по теме (её пишет
 *    завершение теста, `lib/topic-mastery.ts`);
 *  - `topics` — программа: сколько тем вообще есть;
 *  - `test_preparation_results` — повторял ли студент вопросы темы (больше
 *    одного ответа), это и есть «повторение».
 *
 * Отдаём и итог, и три составляющие, и подсказку, что тормозит сильнее всего:
 * студент видит не абстрактное число, а «не хватает покрытия тем».
 */
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import type { TestsRouter } from "./types";
import { cachedValue } from "../../lib/cached-replies";
import {
  clampPercent,
  computeReadiness,
  weakestPart,
  verdictLabel,
  type ReadinessTopic,
} from "../../lib/readiness";

/** Тем больше — тем дольше запросы; ограничение защищает от «всё и сразу». */
const MAX_TOPICS = 2000;
const MAX_PREP_ROWS = 20000;

export function registerReadinessRoutes(tests: TestsRouter): void {
  tests.get("/readiness", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const user = c.get("user");

  try {
    // QA54-PROGRESS-SHELL: три чтения независимы (темы, прогресс пользователя,
    // подготовка) — идём одним раундом. Раньше последовательные await давали
    // тройную задержку холодного /progress («Считаю готовность…» на 3 с).
    const [topics, progressRes, prepRes] = await Promise.all([
      // Список тем общий для всех пользователей: кэшируем целиком (SWR),
      // ошибка БД пробрасывается и в кэш не попадает.
      cachedValue<{ rows: Array<{ id: string; title: string }> }>(
        c,
        "tests:readiness-topics",
        {},
        async () => {
          const { data, error } = await db
            .from("topics")
            .select("id,title")
            .order("order_index", { ascending: true })
            .limit(MAX_TOPICS);
          if (error) throw error;
          return {
            rows: (data || []).map((row: any) => ({ id: String(row.id), title: String(row.title || "") })),
          };
        },
      ),
      db
        .from("user_topic_progress")
        .select("topic_id,percent")
        .eq("user_id", user.id),
      db
        .from("test_preparation_results")
        .select("question_id,questions!inner(topic_id)")
        .eq("user_id", user.id)
        .not("answered_at", "is", null)
        .limit(MAX_PREP_ROWS),
    ]);
    const topicRows = topics.rows;
    if (!topicRows.length) {
      return c.json(ok({ ...computeReadiness([]), weakest: null, label: verdictLabel("not_ready") }, rid));
    }

    const topicIds = new Set(topicRows.map((row) => row.id));
    const { data: progressRows, error: progressError } = progressRes;
    if (progressError) throw progressError;
    const percentByTopic = new Map<string, number>();
    for (const row of progressRows || []) {
      const topicId = String((row as any).topic_id);
      if (!topicIds.has(topicId)) continue;
      percentByTopic.set(topicId, clampPercent((row as any).percent));
    }

    // Повторение: вопрос темы отвечен больше одного раза. Считаем по разбору
    // ошибок и подготовке — там студент возвращается к теме сам.
    const { data: prepRows, error: prepError } = prepRes;
    if (prepError) {
      // Без повторений индекс считается по двум составляющим: ноль в третьей
      // честнее, чем 500.
      console.error("[tests:readiness:prep]", prepError.message || prepError);
    }
    const answersByTopic = new Map<string, number>();
    for (const row of prepRows || []) {
      const question: any = Array.isArray((row as any).questions) ? (row as any).questions[0] : (row as any).questions;
      const topicId = String(question?.topic_id || "");
      if (!topicId) continue;
      answersByTopic.set(topicId, (answersByTopic.get(topicId) || 0) + 1);
    }

    const readinessTopics: ReadinessTopic[] = topicRows.map((row) => ({
      id: row.id,
      percent: percentByTopic.get(row.id) ?? 0,
      repeated: (answersByTopic.get(row.id) ?? 0) > 1,
    }));

    const readiness = computeReadiness(readinessTopics);
    return c.json(ok({
      ...readiness,
      weakest: weakestPart(readiness),
      label: verdictLabel(readiness.verdict),
    }, rid));
  } catch (error) {
    console.error("[tests:readiness]", error instanceof Error ? error.message : String(error));
    const { body, status } = fail("DB_UNAVAILABLE", "Готовность временно недоступна", 503, rid);
    return c.json(body, status as 503);
  }
  });

}
