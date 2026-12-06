/**
 * Ф3-04: сколько времени осталось у серверной серии.
 *
 * Раньше клиент после перезагрузки брал `timer_sec` и запускал отсчёт заново с
 * полного времени: серия на 60 секунд после reload показывала 60 секунд, хотя
 * часть уже прошла. Здесь считается фактический остаток от начала серии
 * (`created_at` + `timer_sec` − сейчас), и он уходит клиенту как `remaining_sec`.
 *
 * Чистые функции без Hono и Supabase: проверяются юнит-тестами
 * (`test/diagnosticum-session-clock.test.js`).
 */

/** Сколько секунд уже идёт серия; отрицательное время обрезается нулём. */
export function elapsedSessionSec(
  session: { created_at?: string | null },
  now: number = Date.now(),
): number | null {
  const startedAt = Date.parse(String(session.created_at || ""));
  if (!Number.isFinite(startedAt)) return null;
  return Math.max(0, Math.floor((now - startedAt) / 1000));
}

/**
 * Остаток серии в секундах или `null`, если таймера нет.
 *
 * `null` — честный ответ «таймера у этой серии нет» (timer_sec не задан,
 * серия уже завершена или время начала неизвестно): подставлять полный
 * `timer_sec` вместо остатка нельзя, это и был дефект.
 */
export function remainingSessionSec(
  session: {
    created_at?: string | null;
    timer_sec?: number | null;
    status?: string | null;
  },
  now: number = Date.now(),
): number | null {
  const timer = Number(session.timer_sec);
  if (!Number.isFinite(timer) || timer <= 0) return null;
  const status = String(session.status || "");
  if (status === "finished" || status === "abandoned") return null;
  const elapsed = elapsedSessionSec(session, now);
  if (elapsed === null) return null;
  // Округление вверх: 0.4 секунды остатка — это ещё одна секунда на экране,
  // иначе таймер показывал бы 0:00 при живом времени.
  return Math.max(0, timer - elapsed);
}

/** Истекла ли серия: таймер есть и остаток нулевой. */
export function sessionExpired(
  session: { created_at?: string | null; timer_sec?: number | null; status?: string | null },
  now: number = Date.now(),
): boolean {
  const remaining = remainingSessionSec(session, now);
  return remaining !== null && remaining <= 0;
}
