/**
 * Разбор завершённой попытки (идея У-747).
 *
 * После сдачи эталон раскрывать можно и нужно: студент уже не может переиграть
 * ответ, а без разбора ошибка остаётся без объяснения. Маршрут отдаёт вопросы
 * попытки с верными вариантами, ответом студента и вердиктом; визуальную часть
 * (формулы, структуры, «почему не ваш вариант») даёт кэшированный ИИ-разбор
 * `GET /ai/breakdown?question_id=…` — один на вопрос, а не на студента.
 *
 * Границы:
 * - только своя попытка (`user_id = текущий`), чужая отвечает 404, а не 403 —
 *   иначе по коду ответа можно перебирать id;
 * - только завершённая попытка: до сдачи эталон не отдаётся (409);
 * - состав вопросов — снимок попытки (`question_snapshot`): тест могли
 *   отредактировать после сдачи. Сборка вынесена в `lib/attempt-review.ts`,
 *   чтобы правило проверялось тестом без БД.
 */
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { UUID, invalid, loadBankQuestionLinks } from "./shared";
import { createServiceClient } from "../../lib/supabase";
import { buildReviewQuestions, snapshotQuestionIds } from "../../lib/attempt-review";

import type { TestsRouter } from "./types";

export function registerReviewRoutes(tests: TestsRouter) {
  tests.get("/attempts/:id/review", requireAuth, async (c) => {
    const rid = requestId();
    const db = c.get("supabase");
    const user = c.get("user");
    const id = (c.req.param("id") ?? "").trim();
    if (!UUID.test(id)) return invalid(c, rid, "Некорректный ID попытки");
    try {
      // Колоночные гранты (20261209120000) закрывают `question_snapshot` для
      // `authenticated`, поэтому снимок читаем сервисным клиентом. Владение
      // проверяется фильтром в самом запросе `.eq("user_id", …)`, а не после
      // выборки: чужая попытка не выберется вовсе.
      const readDb = createServiceClient(c.env) ?? db;
      const { data: attempt, error: attemptError } = await readDb
        .from("test_attempts")
        .select("id,test_id,status,score,max_score,percent,started_at,finished_at,question_snapshot")
        .eq("id", id)
        .eq("user_id", user.id)
        .maybeSingle();
      if (attemptError) {
        const { body, status } = fail("DB_UNAVAILABLE", "Попытка временно недоступна", 503, rid);
        return c.json(body, status as 503);
      }
      if (!attempt) {
        const { body, status } = fail("NOT_FOUND", "Попытка не найдена", 404, rid);
        return c.json(body, status as 404);
      }
      if (!attempt.finished_at) {
        const { body, status } = fail(
          "ATTEMPT_NOT_FINISHED",
          "Разбор открывается после сдачи: сейчас ответы ещё нельзя раскрывать",
          409,
          rid,
        );
        return c.json(body, status as 409);
      }

      // Состав и эталон читает тот же сервисный клиент, что и снимок: колоночные
      // гранты закрывают answer/options/explanation для `authenticated`.
      const { rows: links, error: linkError } = await loadBankQuestionLinks(readDb, String(attempt.test_id));
      if (linkError) {
        const { body, status } = fail("DB_UNAVAILABLE", "Состав попытки временно недоступен", 503, rid);
        return c.json(body, status as 503);
      }

      const { data: answerRows } = await db
        .from("test_answers")
        .select("question_id,answer_text,is_correct,score,grading_feedback")
        .eq("attempt_id", id);

      const questions = buildReviewQuestions(
        links || [],
        (answerRows || []) as any[],
        snapshotQuestionIds(attempt.question_snapshot),
      );
      const wrong = questions.filter((q) => q.is_correct === false).length;

      return c.json(ok({
        attempt: {
          id: attempt.id,
          test_id: attempt.test_id,
          status: attempt.status,
          score: attempt.score,
          max_score: attempt.max_score,
          percent: attempt.percent,
          started_at: attempt.started_at,
          finished_at: attempt.finished_at,
        },
        questions,
        total: questions.length,
        wrong,
        revealed: true,
      }, rid));
    } catch {
      const { body, status } = fail("REVIEW_UNAVAILABLE", "Разбор временно недоступен", 503, rid);
      return c.json(body, status as 503);
    }
  });
}
