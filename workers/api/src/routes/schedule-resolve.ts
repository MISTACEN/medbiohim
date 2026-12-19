/**
 * У-465: резолвер когорты — «МБХ 201» → стабильная группа по году поступления.
 *
 * Нужен тем, кто загружает расписание: staff (teacher/moderator/admin) и
 * старосте группы. Раньше маршрут жил только под /admin — путь намекал на
 * админское право, а весь раздел /admin закрыт AdminGate, хотя админского
 * доступа обработчик не требует (`canResolveCohort`: staff или активный
 * староста группы). Поэтому канонический путь перенесён из /admin:
 *   GET /api/v1/cohort/resolve-group?label=МБХ+201   (монтируется на /cohort)
 * Префикс /cohort, а не /schedule: все gatedModule("schedule", …) вешают
 * moduleGate на /schedule/*, и он отсекает преподавателя (403
 * MODULE_FORBIDDEN) до обработчика — а резолверу нужны и staff, и староста.
 * Старый путь GET /api/v1/admin/schedule/resolve-group оставлен алиасом на
 * один релиз (routes/admin-schedule/01-resolve.ts) и использует тот же
 * обработчик — поведение не расходится.
 */
import { Hono, type Context } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { resolveGroupByCohort } from "../lib/cohort-resolver";
import { canResolveCohort } from "./admin-schedule/shared";

type Ctx = Context<{ Bindings: Env; Variables: AuthVariables }>;

/** Общий обработчик для канонического пути и алиаса /admin/… на один релиз. */
export async function resolveGroupHandler(c: Ctx) {
  const rid = requestId(), db = c.get("supabase");
  if (!(await canResolveCohort(c))) {
    const { body, status } = fail("FORBIDDEN", "Резолвер доступен staff и старостам", 403, rid);
    return c.json(body, status as 403);
  }
  const label = String(c.req.query("label") || "").trim();
  if (!label || label.length > 120) {
    const { body, status } = fail("VALIDATION_ERROR", "Нужен label — название файла или группы (до 120 символов)", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    const { data: groups, error } = await db
      .from("groups")
      .select("id,code,name,admission_year,stream,course_number,is_active")
      .limit(500);
    if (error) {
      console.error("[schedule:resolve-group]", error);
      const { body, status } = fail("DB_UNAVAILABLE", "Список групп недоступен", 503, rid);
      return c.json(body, status as 503);
    }
    const resolution = resolveGroupByCohort(label, groups || []);
    // Ничего не выдумываем: пустой результат — это reason, UI покажет честно.
    return c.json(ok({
      computed: resolution.computed,
      match: resolution.match,
      candidates: resolution.candidates,
      reason: resolution.reason,
    }, rid));
  } catch (err) {
    console.error("[schedule:resolve-group]", err);
    const { body, status } = fail("RESOLVE_FAILED", "Не удалось распознать группу", 503, rid);
    return c.json(body, status as 503);
  }
}

const scheduleResolve = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

// Гард — requireAuth + canResolveCohort внутри обработчика (staff или староста).
scheduleResolve.get("/resolve-group", requireAuth, resolveGroupHandler);

export default scheduleResolve;
