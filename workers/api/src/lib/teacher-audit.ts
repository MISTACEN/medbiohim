/**
 * wave61 TEACHER-AUDIT-ACCESS (решение владельца 26.12, вариант А):
 * минимальный аудит доступа преподавателя к данным студентов — кто, маршрут,
 * студент, время.
 *
 * Таблица public.teacher_access_audit
 * (database/migrations/20261226120000_teacher_access_audit.sql): RLS без
 * политик + revoke у anon/authenticated, пишет только service_role.
 *
 * Принципы:
 *  1. Никогда не бросает и не ломает ответ преподавателя: любые сбои записи
 *     аудита — только console.warn.
 *  2. Без actor (нет user в контексте) не пишет.
 *  3. Без service-клиента — предупреждение и выход.
 *  4. Запись уходит в waitUntil, если ExecutionContext есть; иначе —
 *     fire-and-forget (тесты/скрипты вне Worker).
 */
import { createServiceClient } from "./supabase";

export const TEACHER_AUDIT_TABLE = "teacher_access_audit";

function warnFailure(failure: unknown): void {
  const detail = failure instanceof Error ? failure.message : failure ? String(failure) : "";
  console.warn(`[teacher-audit] insert failed${detail ? `: ${detail}` : ""}`);
}

export function auditTeacherAccess(
  c: any,
  action: string,
  studentId?: string | null,
  meta?: Record<string, unknown>,
): void {
  try {
    const actorId = c?.get?.("user")?.id;
    if (!actorId) return;
    const service = createServiceClient(c.env);
    if (!service) {
      console.warn("[teacher-audit] service unavailable");
      return;
    }
    const insert = service.from(TEACHER_AUDIT_TABLE).insert({
      actor_id: String(actorId),
      action: String(action || ""),
      student_id: studentId ?? null,
      route: String(c?.req?.path ?? ""),
      meta: meta ?? {},
    });
    const write: Promise<void> = Promise.resolve(insert as any).then(
      (result: any) => {
        if (result?.error) warnFailure(result.error?.message ?? result.error);
      },
      (failure: unknown) => warnFailure(failure),
    );
    let scheduled = false;
    try {
      const ctx = c.executionCtx;
      if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(write);
        scheduled = true;
      }
    } catch {
      // Вне Worker (тесты/скрипты) ExecutionContext нет — пишем fire-and-forget.
    }
    if (!scheduled) void write.catch(warnFailure);
  } catch (failure) {
    warnFailure(failure);
  }
}
