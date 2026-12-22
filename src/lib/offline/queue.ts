/**
 * Очередь офлайн-записей (outbox).
 *
 * Правила, которые фиксирует очередь:
 * - каждая запись помечается `origin: "user"` и получает `client_id`, чтобы
 *   повтор отправки не создал второй ответ;
 * - отправка идёт в исходном порядке: сетевая ошибка останавливает очередь и
 *   сохраняет остаток, а окончательный отказ сервера (422/401) снимает запись;
 * - ответ `409 VERSION_CONFLICT` — не сетевой сбой и не окончательный отказ:
 *   запись помечается `conflict: true`, остаётся в очереди до решения
 *   пользователя («сохранить локальную», «оставить серверную», «сохранить обе
 *   версии») и не мешает остальным записям уходить; сама она больше не
 *   повторяется, пока конфликт не разрешён;
 * - очередь не растёт бесконечно — храним последние `OUTBOX_LIMIT` записей.
 *
 * Здесь нет ни IndexedDB, ни сети: хранилище и отправка передаются снаружи,
 * поэтому правила очереди проверяются обычным тестом.
 */

export const OUTBOX_ORIGIN = "user";
export const OUTBOX_LIMIT = 200;

export type OutboxMethod = "POST" | "PATCH" | "PUT" | "DELETE";

/**
 * Версия записи, которую сервер прислал в 409 (`error.details.current`).
 * Из неё строится база для повтора «сохранить локальную».
 */
export type ConflictCurrent = {
  id?: string | null;
  updated_at?: string | null;
  version_no?: number | null;
} | null;

export type OutboxItem = {
  id?: number;
  path: string;
  method: OutboxMethod;
  /** Тело уже сериализовано: повтор отправляет ровно то, что видел пользователь. */
  body: string;
  created_at: string;
  attempts: number;
  /** Сервер ответил 409 VERSION_CONFLICT: запись ждёт решения пользователя. */
  conflict?: true;
  /** Что сейчас лежит на сервере (из 409) — база для «сохранить локальную». */
  conflict_current?: ConflictCurrent;
  /** Когда обнаружен конфликт (ISO). */
  conflict_at?: string;
  /** `If-Match` для повтора «сохранить локальную»: `W/"<версия>"`. */
  if_match?: string;
};

export type OutboxStore = {
  add(item: OutboxItem): Promise<number>;
  all(): Promise<OutboxItem[]>;
  remove(id: number): Promise<void>;
  /** Перезаписать запись с тем же `id` (нужно, чтобы сохранить признак конфликта). */
  update(item: OutboxItem): Promise<void>;
};

export type SendOutcome =
  | { ok: true }
  | {
      ok: false;
      /** Временная ошибка (сеть/5xx): очередь останавливается, запись остаётся. */
      retryable: boolean;
      /** 409 VERSION_CONFLICT: запись остаётся в очереди с пометкой конфликта. */
      conflict?: boolean;
      current?: ConflictCurrent;
    };

export type FlushReport = {
  sent: number;
  dropped: number;
  pending: number;
  /** Сколько записей в очереди с неразрешённым конфликтом (включая новые в этом прогоне). */
  conflicts: number;
};

/** UUID для идемпотентного повтора; запасной вариант — без crypto.randomUUID. */
export function newClientId(): string {
  const randomUuid = typeof crypto !== "undefined" ? crypto.randomUUID : undefined;
  if (typeof randomUuid === "function") return randomUuid.call(crypto);
  return `cid-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createOutbox(store: OutboxStore, now: () => number = Date.now) {
  async function trim(): Promise<void> {
    const items = await store.all();
    if (items.length > OUTBOX_LIMIT) {
      for (const stale of items.slice(0, items.length - OUTBOX_LIMIT)) {
        if (stale.id != null) await store.remove(stale.id);
      }
    }
  }

  async function enqueue(
    path: string,
    payload: Record<string, unknown>,
    method: OutboxMethod = "POST",
  ): Promise<OutboxItem> {
    const item: OutboxItem = {
      path,
      method,
      body: JSON.stringify({
        ...payload,
        origin: OUTBOX_ORIGIN,
        client_id: payload.client_id ?? newClientId(),
      }),
      created_at: new Date(now()).toISOString(),
      attempts: 0,
    };
    item.id = await store.add(item);
    await trim();
    return item;
  }

  /** Положить готовую запись в конец очереди (новая запись при «сохранить обе версии»). */
  async function append(item: OutboxItem): Promise<OutboxItem> {
    const { id: _ignored, ...row } = item;
    const next: OutboxItem = { ...row };
    next.id = await store.add(next);
    await trim();
    return next;
  }

  async function flush(send: (item: OutboxItem) => Promise<SendOutcome>): Promise<FlushReport> {
    let sent = 0;
    let dropped = 0;
    for (const item of await store.all()) {
      // Конфликт ждёт решения пользователя: сам не повторяется и не держит остальных.
      if (item.conflict) continue;
      const outcome = await send(item);
      if (outcome.ok) {
        sent += 1;
        if (item.id != null) await store.remove(item.id);
        continue;
      }
      if (outcome.conflict) {
        // 409: сервер ничего не записал — локальная версия цела, но ждёт выбора.
        if (item.id != null) {
          await store.update({
            ...item,
            conflict: true,
            conflict_current: outcome.current ?? null,
            conflict_at: new Date(now()).toISOString(),
          });
        }
        continue;
      }
      // Сеть лежит — остаток остаётся в очереди в том же порядке.
      if (outcome.retryable) break;
      dropped += 1;
      if (item.id != null) await store.remove(item.id);
    }
    const rest = await store.all();
    return {
      sent,
      dropped,
      pending: rest.length,
      conflicts: rest.filter((item) => item.conflict === true).length,
    };
  }

  async function pending(): Promise<number> {
    return (await store.all()).length;
  }

  /** Записи с неразрешённым конфликтом (в порядке очереди). */
  async function conflicts(): Promise<OutboxItem[]> {
    return (await store.all()).filter((item) => item.conflict === true);
  }

  async function get(id: number): Promise<OutboxItem | null> {
    return (await store.all()).find((item) => item.id === id) ?? null;
  }

  /** Снять запись с очереди и вернуть её (null — такой записи уже нет). */
  async function discard(id: number): Promise<OutboxItem | null> {
    const item = await get(id);
    if (!item) return null;
    await store.remove(id);
    return item;
  }

  /** Заменить запись её разрешённой версией: тот же `id`, очередь не переупорядочивается. */
  async function replace(item: OutboxItem): Promise<void> {
    if (item.id == null) return;
    await store.update(item);
  }

  return { enqueue, append, flush, pending, conflicts, get, discard, replace };
}

export type Outbox = ReturnType<typeof createOutbox>;
