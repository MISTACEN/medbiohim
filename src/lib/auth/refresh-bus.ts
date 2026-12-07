/**
 * Межвкладочная координация обновления сессии (B-250).
 *
 * Supabase ротирует refresh-токен на каждом обновлении, а повторное
 * предъявление уже ротированного токена вне reuse-window обнуляет всю сессию.
 * Поэтому обновлять сессию должна одна вкладка за раз, а остальные получают
 * готовый результат — без своего сетевого вызова и без лишней ротации.
 *
 * Токенов здесь нет: канал передаёт access в памяти вкладок (он и так выдаётся
 * любому same-origin запросу), а в localStorage лежит только метка «какая
 * вкладка и когда обновляла» — она нужна браузерам без BroadcastChannel.
 */

const CHANNEL_NAME = "mbh:auth-refresh";
/**
 * Метка последнего обновления. Переживает закрытие вкладки: если она свежая,
 * соседняя вкладка сначала ждёт результат по каналу, а не ротирует токен сама.
 */
const STAMP_KEY = "mbh_auth_refresh_at";
/** Дольше этого метка считается мусором (вкладку закрыли посреди refresh). */
const STAMP_TTL_MS = 30_000;

type Stamp = { tab: string; at: number; done?: boolean };
type RefreshMessage =
  | { type: "refreshed"; access_token: string; at: number }
  | { type: "failed"; at: number };

/** Метка слушателей: `null` — соседняя вкладка не смогла обновить сессию. */
type RefreshListener = (accessToken: string | null) => void;

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function tabId(): string {
  return TAB_ID;
}

const TAB_ID = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

let channel: BroadcastChannel | null = null;
let channelUnavailable = false;
const listeners = new Set<RefreshListener>();

function bus(): BroadcastChannel | null {
  if (channel) return channel;
  if (channelUnavailable) return null;
  if (typeof BroadcastChannel === "undefined") {
    channelUnavailable = true;
    return null;
  }
  try {
    const created = new BroadcastChannel(CHANNEL_NAME);
    // В Node канал держит event loop открытым и тесты `node --test` висят;
    // в браузере unref нет — вызов необязательный и поведение не меняет.
    (created as unknown as { unref?: () => void }).unref?.();
    created.addEventListener("message", (event: MessageEvent) => {
      const data = (event as MessageEvent<RefreshMessage | null>).data;
      if (!data || typeof data !== "object") return;
      if (data.type === "refreshed" && typeof data.access_token === "string" && data.access_token) {
        for (const listener of [...listeners]) listener(data.access_token);
        return;
      }
      if (data.type === "failed") {
        for (const listener of [...listeners]) listener(null);
      }
    });
    channel = created;
  } catch {
    // Приватный режим/запрет каналов: остаётся метка в localStorage.
    channelUnavailable = true;
    channel = null;
  }
  return channel;
}

function readStamp(): Stamp | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(STAMP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Stamp> | null;
    if (!parsed || typeof parsed.at !== "number" || typeof parsed.tab !== "string") return null;
    return { tab: parsed.tab, at: parsed.at, done: parsed.done === true };
  } catch {
    return null;
  }
}

function writeStamp(done: boolean): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(STAMP_KEY, JSON.stringify({ tab: tabId(), at: Date.now(), done }));
  } catch {
    /* приватный режим — координация остаётся только в памяти вкладки */
  }
}

/**
 * Сколько миллисекунд назад другая вкладка начинала или заканчивала refresh.
 * `Number.POSITIVE_INFINITY` — соседних обновлений не было (или метка протухла).
 */
export function otherTabRefreshAgeMs(): number {
  const stamp = readStamp();
  if (!stamp || stamp.tab === tabId()) return Number.POSITIVE_INFINITY;
  const age = Date.now() - stamp.at;
  if (!Number.isFinite(age) || age < 0 || age > STAMP_TTL_MS) return Number.POSITIVE_INFINITY;
  return age;
}

/** Отметить начало собственного обновления — для соседних вкладок. */
export function markRefreshStarted(): void {
  writeStamp(false);
}

/** Отметить завершение: метка остаётся, чтобы соседняя вкладка не ротировала токен заново. */
export function markRefreshFinished(): void {
  writeStamp(true);
}

/** Разослать свежий access остальным вкладкам (ротация уже прошла, повтор не нужен). */
export function publishRefreshSuccess(accessToken: string): void {
  const target = bus();
  if (!target) return;
  try {
    target.postMessage({ type: "refreshed", access_token: accessToken, at: Date.now() } satisfies RefreshMessage);
  } catch {
    /* канал закрыт — соседи обновятся сами */
  }
}

/** Сообщить, что обновление не удалось: ждущие вкладки не должны висеть. */
export function publishRefreshFailure(): void {
  const target = bus();
  if (!target) return;
  try {
    target.postMessage({ type: "failed", at: Date.now() } satisfies RefreshMessage);
  } catch {
    /* см. выше */
  }
}

/**
 * Подписаться на результат refresh другой вкладки.
 * Возвращает функцию отписки.
 */
export function subscribeRefresh(listener: RefreshListener): () => void {
  bus();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Сбросить канал координации и заставить модуль пересоздать его при следующем
 * обращении. Нужно тестам и повторной инициализации после подмены глобального
 * BroadcastChannel. Подписчики намеренно не снимаются: они привязаны к набору
 * слушателей, а не к конкретному каналу.
 */
export function resetRefreshCoordination(): void {
  try {
    channel?.close();
  } catch {
    /* уже закрыт */
  }
  channel = null;
  channelUnavailable = false;
}
