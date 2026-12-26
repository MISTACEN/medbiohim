/**
 * Дедлайн для GoTrue-вызовов, идущих мимо anon-клиента: у service/user-клиентов
 * нет authFetch (он бы накрыл и тяжёлые PostgREST-запросы того же клиента —
 * REVIEW54 Low), поэтому зависший вызов ограничиваем Promise.race.
 *
 * = AUTH_FETCH_TIMEOUT_MS из lib/supabase.ts; константа локальная, чтобы
 * тестовые заглушки lib/supabase не обязаны были её экспортировать.
 */
export const AUTH_DEADLINE_MS = 8_000;

export function withAuthDeadline<T>(promise: PromiseLike<T>, timeoutMs: number = AUTH_DEADLINE_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("AUTH_UPSTREAM")), timeoutMs);
  });
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}
