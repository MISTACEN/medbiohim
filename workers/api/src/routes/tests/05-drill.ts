/**
 * «Отработка ошибок»: прогресс после закрытия слабых вопросов полного прохода.
 *
 * Новых таблиц нет. Пишем ту же `user_topic_progress`, что и завершение попытки
 * (`recordTopicMastery`): отработка — ещё одно свидетельство освоенности темы,
 * а функция берёт максимум, поэтому ухудшить сохранённый процент она не может.
 *
 * Процент — доля закрытых вопросов отработки: 12 из 12 → 100. Серия верных
 * подряд проверяется на клиенте, сервер лишь фиксирует итог.
 */
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { UUID, invalid } from "./shared";

import type { TestsRouter } from "./types";

export function registerDrillRoutes(tests: TestsRouter) {
  tests.post("/:id/drill", requireAuth, async (c) => {
    const rid = requestId();
    const db = c.get("supabase");
    const testId = String(c.req.param("id") || "");
    if (!UUID.test(testId)) return invalid(c, rid, "Некорректный ID теста");
    let body: any;
    try { body = await c.req.json(); } catch { return invalid(c, rid, "Некорректный JSON"); }
    const closed = Number(body?.closed);
    const total = Number(body?.total);
    if (!Number.isFinite(closed) || !Number.isFinite(total) || total <= 0 || total > 500 || closed < 0 || closed > total) {
      return invalid(c, rid, "Нужны closed и total: 0 ≤ closed ≤ total ≤ 500");
    }
    try {
      const { data: test, error } = await db
        .from("tests")
        .select("id,topic_id")
        .eq("id", testId)
        .eq("is_published", true)
        .maybeSingle();
      if (error) throw error;
      if (!test) {
        const { body: payload, status } = fail("NOT_FOUND", "Тест не найден", 404, rid);
        return c.json(payload, status as 404);
      }
      const percent = Math.round((closed / total) * 100);
      // Тот же писатель прогресса, что у завершения попытки: сбой логируется
      // внутри и не превращает отработку в ошибку экрана.
      const { recordTopicMastery } = await import("../../lib/topic-mastery");
      await recordTopicMastery(db, c.get("user").id, testId, percent);
      return c.json(ok({ test_id: testId, topic_id: test?.topic_id ?? null, percent }, rid));
    } catch (err) {
      console.error("[tests:drill]", err);
      const { body: payload, status } = fail("DB_UNAVAILABLE", "Не удалось сохранить отработку", 503, rid);
      return c.json(payload, status as 503);
    }
  });
}
