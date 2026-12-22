/**
 * «Недавние» команды палитры Ctrl+K (OS-COMMAND-CENTER, инкремент 2).
 *
 * Чистый модуль без React и DOM: хранилище передаётся параметром (в браузере —
 * `window.localStorage`), поэтому максимум/порядок/битый JSON проверяются
 * обычным тестом. В `HeaderSearch` доступ к `localStorage` дополнительно
 * обёрнут в try/catch: в приватном режиме или при переполнении квоты он может
 * бросать, и палитра не должна из-за этого падать.
 */
export type RecentCommand = { id: string; label: string };

export const RECENT_STORAGE_KEY = "mb-cmd-recent";
export const RECENT_LIMIT = 5;

export type RecentStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

function isValidEntry(value: unknown): value is RecentCommand {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" && v.id.trim().length > 0 &&
    typeof v.label === "string" && v.label.trim().length > 0
  );
}

/** Отбрасывает мусор, дубли по id (первое вхождение свежее) и режет до лимита. */
export function pruneRecent(list: unknown, limit: number = RECENT_LIMIT): RecentCommand[] {
  if (!Array.isArray(list)) return [];
  const max = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : RECENT_LIMIT;
  const seen = new Set<string>();
  const out: RecentCommand[] = [];
  for (const item of list) {
    if (!isValidEntry(item)) continue;
    const id = item.id.trim();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label: item.label.trim() });
    if (out.length >= max) break;
  }
  return out;
}

/** Новый элемент — в начало; уже бывший в списке поднимается наверх без дубля. */
export function pushRecent(
  list: readonly RecentCommand[],
  entry: RecentCommand,
  limit: number = RECENT_LIMIT,
): RecentCommand[] {
  if (!isValidEntry(entry)) return pruneRecent(list, limit);
  return pruneRecent([entry, ...list], limit);
}

/** Разбор строки из localStorage; битый JSON — пустой список, без исключения. */
export function parseRecent(raw: string | null | undefined): RecentCommand[] {
  if (!raw) return [];
  try {
    return pruneRecent(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function loadRecent(storage?: RecentStorage | null): RecentCommand[] {
  if (!storage) return [];
  try {
    return parseRecent(storage.getItem(RECENT_STORAGE_KEY));
  } catch {
    return [];
  }
}

/** Запоминает выбор команды и возвращает новый список (для состояния палитры). */
export function recordRecent(
  storage: RecentStorage | null | undefined,
  entry: RecentCommand,
  limit: number = RECENT_LIMIT,
): RecentCommand[] {
  const next = pushRecent(loadRecent(storage), entry, limit);
  if (storage) {
    try {
      storage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // приватный режим или квота — «Недавние» просто не сохранятся
    }
  }
  return next;
}
