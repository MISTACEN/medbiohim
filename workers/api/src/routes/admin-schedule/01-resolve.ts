import { requireAuth } from "../../middleware/auth";
import { resolveGroupHandler } from "../schedule-resolve";

import type { AdminScheduleRouter } from "./types";

/**
 * У-465: канонический путь резолвера когорты — GET /cohort/resolve-group
 * (`routes/schedule-resolve.ts`): он нужен старосте, а раздел /admin закрыт
 * администратору. Здесь остаётся алиас на один релиз для старых клиентов;
 * гард — requireAuth + canResolveCohort (staff или староста), как и раньше.
 */
export function registerResolveRoutes(adminSchedule: AdminScheduleRouter) {
  adminSchedule.get("/schedule/resolve-group", requireAuth, resolveGroupHandler);
}
