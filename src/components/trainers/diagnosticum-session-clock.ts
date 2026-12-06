/**
 * Ф3-04: таймер восстановленной серии.
 *
 * Сервер отдаёт `remaining_sec` — сколько осталось от `timer_sec` от начала
 * серии. Раньше клиент после перезагрузки ставил полный `timer_sec`, и серия
 * «начиналась заново». Чистые функции: проверяются без React
 * (`__tests__/diagnosticum-session-clock.test.ts`).
 */
import type { DiagnosticumSession, DiagnosticumSessionSummary } from "@/lib/diagnosticum-api";

type SessionTimer = {
  timer_sec?: number | null;
  remaining_sec?: number | null;
  started_at?: string | null;
  status?: string | null;
};

/**
 * Сколько секунд поставить на таймер при восстановлении.
 *
 * Порядок доверия: остаток сервера → расчёт от `started_at` по часам клиента →
 * полный `timer_sec` (совместимость со старым воркером без `remaining_sec`).
 * Ноль означает «время вышло»: серия закрывается, а не начинается заново.
 */
export function resumeTimerSec(session: SessionTimer, now: number = Date.now()): number {
  const remaining = Number(session.remaining_sec);
  if (session.remaining_sec !== undefined && session.remaining_sec !== null && Number.isFinite(remaining)) {
    return clampSec(remaining);
  }
  const timer = Number(session.timer_sec);
  if (!Number.isFinite(timer) || timer <= 0) return 0;
  const startedAt = Date.parse(String(session.started_at || ""));
  if (!Number.isFinite(startedAt)) return clampSec(timer);
  // Часы клиента могут врать: остаток обрезается диапазоном [0, timer_sec].
  return clampSec(Math.min(timer, timer - (now - startedAt) / 1000));
}

function clampSec(value: number): number {
  const safe = Math.round(value);
  return safe > 0 ? safe : 0;
}

/** Человеческая подпись остатка для истории: «ещё 12 мин» / «время истекло». */
export function remainingLabel(
  session: Pick<DiagnosticumSessionSummary, "remaining_sec">,
): string | null {
  const remaining = session.remaining_sec;
  if (remaining === undefined || remaining === null) return null;
  const sec = Math.max(0, Math.round(Number(remaining) || 0));
  if (!sec) return "время истекло";
  if (sec < 60) return `ещё ${sec} с`;
  return `ещё ${Math.ceil(sec / 60)} мин`;
}

/** Незавершённая серия, которую можно продолжить (finished/abandoned — нет). */
export function isResumable(session: Pick<DiagnosticumSessionSummary, "status">): boolean {
  return session.status === "in_progress";
}

/** Сессия после reload: жива ли она по серверному времени. */
export function isSessionExpired(
  session: Pick<DiagnosticumSession, "status" | "timer_sec" | "remaining_sec" | "started_at">,
  now: number = Date.now(),
): boolean {
  if (session.status !== "in_progress") return false;
  if (!Number(session.timer_sec || 0)) return false;
  return resumeTimerSec(session, now) <= 0;
}
