"use client";

/**
 * У-391/A-03: слой данных вместо «каждый хук решает сам».
 *
 * `useApiRequest` умел только «запусти fetch и отмени при размонтировании»:
 * без ключа, кэша, `staleTime` и инвалидации. Два компонента с одним запросом
 * делали два запроса, а `enabled: false` оставлял вечный скелетон.
 *
 * Здесь у ресурса есть ключ и общий на всю вкладку стор:
 * - одинаковый `key` в двух местах — один сетевой запрос (in-flight map);
 * - `staleTime` — свежие данные отдаются без сети, устаревшие показываются
 *   сразу и тихо обновляются (stale-while-revalidate);
 * - `invalidateApiResource(keyPrefix)` — после мутации данные читаются заново;
 * - `enabled: false` (например, `Boolean(user)`) — запроса нет и `loading`
 *   равно `false`, а не скелетон;
 * - ушёл последний подписчик — общий запрос гасится вместе с ним.
 *
 * `useApiRequest` остаётся для вызовов-действий (посторонние зависимости,
 * результат «здесь и сейчас») и как совместимая обёртка.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export type ApiResourceSnapshot<T> = {
  data: T | null;
  error: string | null;
  loading: boolean;
  /** Показан устаревший кэш после временного сбоя — UI обязан это сказать. */
  stale: boolean;
  /** Время последнего успешного ответа (ms) или null, если данных не было. */
  updatedAt: number | null;
  refetch: () => void;
};

type FetchOutcome<T> = { data: T | null; error: string | null; stale: boolean };

type Entry = {
  data: unknown;
  updatedAt: number;
  stale: boolean;
  error: string | null;
  promise: Promise<FetchOutcome<unknown>> | null;
  controller: AbortController | null;
  subscribers: number;
};

const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();

/** Свежесть по умолчанию: 60 с — как у общего GET-кэша. */
export const DEFAULT_STALE_TIME = 60_000;

function notify(key: string) {
  const set = listeners.get(key);
  if (!set) return;
  for (const listener of [...set]) {
    try { listener(); } catch { /* подписчик размонтирован */ }
  }
}

function subscribe(key: string, listener: () => void): () => void {
  let set = listeners.get(key);
  if (!set) { set = new Set(); listeners.set(key, set); }
  set.add(listener);
  return () => {
    set!.delete(listener);
    if (set!.size === 0) listeners.delete(key);
  };
}

function messageOf(cause: unknown): string {
  return cause instanceof Error && cause.message ? cause.message : "Не удалось загрузить данные";
}

function startRequest<T>(key: string, fetcher: (signal: AbortSignal) => Promise<T>, seed?: Entry): Entry {
  const controller = new AbortController();
  const entry: Entry = {
    // Устаревшие данные остаются на экране, пока идёт тихое обновление:
    // stale-while-revalidate вместо мигания скелетоном.
    data: seed?.data ?? null,
    updatedAt: seed?.updatedAt ?? 0,
    stale: Boolean(seed?.data),
    error: null,
    promise: null,
    controller,
    subscribers: 0,
  };
  entries.set(key, entry);
  const promise = (async (): Promise<FetchOutcome<unknown>> => {
    try {
      const data = await fetcher(controller.signal);
      // Отданный кэш может принести флаг stale из apiCached (A-20/У-394).
      const stale = Boolean(data && typeof data === "object" && (data as { stale?: boolean }).stale);
      return { data, error: null, stale };
    } catch (cause) {
      return { data: null, error: messageOf(cause), stale: false };
    }
  })();
  entry.promise = promise;
  void promise.then((outcome) => {
    entry.promise = null;
    entry.controller = null;
    if (outcome.data != null) {
      entry.data = outcome.data;
      entry.updatedAt = Date.now();
      entry.error = null;
      entry.stale = outcome.stale;
    } else {
      entry.error = outcome.error;
      // Данные остаются: ошибка обновления не должна стирать экран.
      entry.stale = Boolean(entry.data) && outcome.error !== null;
    }
    notify(key);
  });
  return entry;
}

/**
 * Сбросить ресурсы по префиксу ключа (после мутации).
 * Без аргумента — весь слой.
 */
export function invalidateApiResource(keyPrefix = ""): void {
  for (const [key, entry] of [...entries.entries()]) {
    if (keyPrefix && !key.startsWith(keyPrefix)) continue;
    if (entry.controller) entry.controller.abort();
    entries.delete(key);
    notify(key);
  }
  if (!keyPrefix) entries.clear();
}

/** Только для тестов и `?debug=api`: что сейчас в полёте. */
export function apiResourceStats(): { key: string; subscribers: number; inflight: boolean; ageMs: number }[] {
  const now = Date.now();
  return [...entries.entries()].map(([key, entry]) => ({
    key,
    subscribers: entry.subscribers,
    inflight: Boolean(entry.promise),
    ageMs: entry.updatedAt ? now - entry.updatedAt : -1,
  }));
}

export function useApiResource<T>(options: {
  /** Ключ кэша: обычно `path` запроса или `path?query`. */
  key: string;
  fetcher: (signal: AbortSignal) => Promise<T>;
  /** Запрос не нужен (нет пользователя/раздела) — `loading` остаётся false. */
  enabled?: boolean;
  /** Сколько считать данные свежими; по умолчанию 60 с. */
  staleTime?: number;
}): ApiResourceSnapshot<T> {
  const { key, enabled = true, staleTime = DEFAULT_STALE_TIME } = options;
  const fetcherRef = useRef(options.fetcher);
  fetcherRef.current = options.fetcher;

  const [snapshot, setSnapshot] = useState<{ data: T | null; error: string | null; loading: boolean; stale: boolean; updatedAt: number | null }>(() => ({
    data: null,
    error: null,
    // A-03: при `enabled: false` грузить нечего — скелетон был бы ложью.
    loading: enabled,
    stale: false,
    updatedAt: null,
  }));
  const [attempt, setAttempt] = useState(0);
  // Заставляем перечитать стор при invalidation/приходе ответа соседа.
  const [, setVersion] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const unsubscribe = subscribe(key, () => {
      // Ресурс сброшен через invalidateApiResource: записи больше нет —
      // перезапускаем запрос (свежий кэш сам по себе не обновится).
      if (!entries.has(key)) {
        setAttempt((n) => n + 1);
        return;
      }
      setVersion((n) => n + 1);
    });
    return () => { unsubscribe(); };
  }, [key]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!enabled) {
      const cached = entries.get(key);
      setSnapshot({
        data: (cached?.data as T | null) ?? null,
        error: null,
        loading: false,
        stale: Boolean(cached?.stale),
        updatedAt: cached?.updatedAt ? cached.updatedAt : null,
      });
      return;
    }

    let active = true;
    const cached = entries.get(key);
    const fresh = Boolean(cached?.data) && Date.now() - (cached?.updatedAt ?? 0) < staleTime;
    const joined = cached?.promise ? cached : null;
    const entry = joined ?? (fresh && cached ? null : startRequest(key, fetcherRef.current, cached));

    // Свежий кэш: показываем сразу, в сеть не идём.
    if (!entry) {
      setSnapshot({
        data: (cached?.data as T | null) ?? null,
        error: null,
        loading: false,
        stale: Boolean(cached?.stale),
        updatedAt: cached?.updatedAt ?? null,
      });
      return;
    }

    const target = joined ?? entry!;
    target.subscribers += 1;
    const readStore = () => {
      if (!active) return;
      const current = entries.get(key) ?? target;
      const loading = Boolean(current.promise) && current.data == null;
      setSnapshot({
        data: (current.data as T | null) ?? null,
        error: current.error,
        loading,
        stale: Boolean(current.stale),
        updatedAt: current.updatedAt ? current.updatedAt : null,
      });
    };
    readStore();
    const unsubscribe = subscribe(key, readStore);
    // Если данные уже были, ответ придёт из стора через notify — повторно
    // skeleton не показываем.
    const queue: Promise<unknown> = target.promise ?? Promise.resolve();
    void queue.then(readStore).catch(() => undefined);

    return () => {
      active = false;
      unsubscribe();
      target.subscribers = Math.max(0, target.subscribers - 1);
      // Ушёл последний подписчик и ответа ещё нет — гасим общий запрос.
      if (target.subscribers === 0 && target.promise) {
        target.controller?.abort();
        entries.delete(key);
      }
    };
    // attempt — ручной перезапуск (refetch), key/enabled/staleTime — параметры.
  }, [key, enabled, staleTime, attempt]);

  const refetch = useCallback(() => {
    const entry = entries.get(key);
    if (entry?.controller) entry.controller.abort();
    entries.delete(key);
    setAttempt((n) => n + 1);
  }, [key]);

  return {
    data: snapshot.data,
    error: snapshot.error,
    loading: snapshot.loading,
    stale: snapshot.stale,
    updatedAt: snapshot.updatedAt,
    refetch,
  };
}
