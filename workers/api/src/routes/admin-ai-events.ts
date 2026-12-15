import { Hono } from "hono";
import type { Env } from "../env";
import { fail, ok, requestId } from "../lib/response";
import { requireAdmin, type AuthVariables } from "../middleware/auth";
import { runAiEventSweep } from "../jobs/ai-events";

/**
 * Ручной прогон разбора событий AI-контура.
 *
 * Cron идёт раз в сутки, и проверить пайплайн «ответил неверно дважды → появилась
 * подсказка» иначе пришлось бы ждать до ночи. Маршрут админский и делает ровно
 * то же, что cron: никаких «тестовых режимов» с другим поведением.
 */
const adminAiEvents = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

adminAiEvents.post("/ai-events/run", requireAdmin, async (c) => {
  const rid = requestId();
  try {
    const result = await runAiEventSweep(c.env);
    return c.json(ok({ ...result, ran_at: new Date().toISOString() }, rid));
  } catch (error) {
    console.error("[admin:ai-events:run]", error instanceof Error ? error.message : String(error));
    const { body, status } = fail("DB_UNAVAILABLE", "Разбор событий не выполнен", 503, rid);
    return c.json(body, status as 503);
  }
});

export default adminAiEvents;
