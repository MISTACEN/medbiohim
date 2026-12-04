/**
 * TTL-кэш с single-flight для изолята воркера.
 *
 * Один и тот же дорогой срез данных запрашивают разные экраны и разные
 * пользователи («каталог тестов предмета», «лента препаратов»): без кэша один
 * и тот же выбор из Supabase с полной сборкой счётчиков повторяется на каждое
 * открытие страницы. Запись живёт `ttlMs`, параллельные обращения к тому же
 * ключу ждут один промис, а ошибки не кэшируются — при сбое следующий запрос
 * честно пробует снова.
 *
 * Это кэш ответа, а не прав: вызывающий код обязан проверять доступ
 * пользователя на каждый запрос, как и раньше.
 */
export type TtlCache<V> = {
  /** Значение по ключу: из кэша, из общего промиса или собранное заново. */
  get(key: string, load: () => Promise<V>): Promise<V>;
  /** Сброс одного ключа или всего кэша (тесты, ручная инвалидация). */
  invalidate(key?: string): void;
  /** Сколько записей сейчас лежит в кэше. */
  readonly size: number;
};

export type TtlCacheOptions = {
  /** Сколько миллисекунд запись считается свежей. */
  ttlMs: number;
  /** Потолок записей: при переполнении кэш очищается целиком. */
  limit?: number;
  /** Часы (подменяются в тестах). */
  now?: () => number;
};

type Entry<V> = { at: number; value: V };

export function createTtlCache<V>(options: TtlCacheOptions): TtlCache<V> {
  const ttlMs = Math.max(0, Number(options.ttlMs) || 0);
  const limit = Math.max(1, Number(options.limit) || 32);
  const now = options.now ?? (() => Date.now());
  const entries = new Map<string, Entry<V>>();
  const inFlight = new Map<string, Promise<V>>();

  return {
    async get(key, load) {
      const cached = entries.get(key);
      const at = now();
      if (cached && at - cached.at < ttlMs) return cached.value;
      const pending = inFlight.get(key);
      if (pending) return pending;
      const work = (async () => {
        const value = await load();
        if (entries.size >= limit) entries.clear();
        entries.set(key, { at: now(), value });
        return value;
      })();
      inFlight.set(key, work);
      try {
        return await work;
      } finally {
        inFlight.delete(key);
      }
    },
    invalidate(key) {
      if (key === undefined) entries.clear();
      else entries.delete(key);
    },
    get size() {
      return entries.size;
    },
  };
}
