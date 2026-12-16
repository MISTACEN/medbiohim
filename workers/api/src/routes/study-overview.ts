/**
 * У-223 / У-379: BFF `GET /api/v1/study/overview`.
 *
 * Тонкая обёртка: авторизация — как у остальных студенческих ручек, сборка —
 * в `lib/study-overview.ts` (там же контракт `partial: true` и `null`-поля).
 * Отдельные эндпоинты остаются: `/academic/state`, `/progress`, `/srs/summary`,
 * `/league`, `/activity` — для точечных обновлений.
 */
import { Hono } from "hono";
import type { Env } from "../env";
import { ok, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import { loadStudyOverview } from "../lib/study-overview";

const studyOverview = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

studyOverview.get("/overview", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  // Служебный клиент — только для RPC-агрегата лиги; без него лига считается
  // по своим событиям недели, а всё остальное читает пользовательский клиент.
  const service = createServiceClient(c.env);
  const overview = await loadStudyOverview({
    db: c.get("supabase"),
    service,
    userId: user.id,
  });
  return c.json(ok(overview, rid));
});

export default studyOverview;
