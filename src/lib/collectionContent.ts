/**
 * Чтение вспомогательных учебных наборов из Supabase (`content_collections`).
 * MIGRATE-15: статический JSON из `public/content` больше не запасной путь —
 * при ошибке API промис отклоняется, и экран показывает ошибку или пустое
 * состояние (каждый вызывающий это уже обрабатывает).
 */
import { api } from "./api";
import { describeApiError } from "./errors";
import { endpoints } from "./endpoints";

const cache = new Map<string, unknown>();

/**
 * Собирает исходный JSON из нормализованного ответа API коллекций:
 * `metadata.rest` + список элементов. Если в наборе было несколько
 * массивов, импортёр хранит весь документ одним элементом. Для массива-корня
 * `source_keys` пуст, а элементы и есть исходный массив.
 */
export function restoreCollectionPayload<T>(response: any): T | null {
  const rows = response?.items;
  if (!Array.isArray(rows)) return null;
  const items = rows.map((row: any) => row?.data);
  const meta = response?.collection?.metadata;
  const rest = meta?.rest;
  if (rest && typeof rest === "object" && !Array.isArray(rest) && Object.keys(rest).length > 0) {
    const sourceKeys = Array.isArray(meta?.source_keys) ? meta.source_keys.map(String) : [];
    const restKeys = new Set(Object.keys(rest));
    const missing = sourceKeys.filter((key: string) => !restKeys.has(key));
    if (missing.length === 1) return { ...rest, [missing[0]]: items } as T;
    return null;
  }
  if (items.length === 1) return items[0] as T;
  const sourceKeys = Array.isArray(meta?.source_keys) ? meta.source_keys : [];
  if (sourceKeys.length === 0 && Array.isArray(rows)) return items as T;
  return null;
}

export type LoadCollectionOptions = { signal?: AbortSignal };

/** Каталог тестов из API для legacy-экрана MC. */
export async function fetchTestsCatalog(): Promise<any[] | null> {
  try {
    const result = await api<any>(endpoints.tests.list("limit=500"));
    return result.ok && Array.isArray(result.data?.items) ? result.data.items : null;
  } catch {
    return null;
  }
}

/** Вопросы теста в режиме учебного банка (эталоны разрешает сервер). */
export async function fetchTestBank(testId: string): Promise<any | null> {
  try {
    const result = await api<any>(endpoints.tests.detail(testId, "view=bank&mode=solution"));
    return result.ok ? result.data : null;
  } catch {
    return null;
  }
}

/**
 * Чтение набора из API (MIGRATE-15: статического fallback нет).
 * `_fallbackUrl` больше не читается — параметр оставлен необязательным, чтобы
 * не ломать сигнатуру у вызывающих, которые ещё передают старый URL.
 */
export async function loadCollection<T>(
  key: string,
  _fallbackUrl?: string,
  options: LoadCollectionOptions = {},
): Promise<T> {
  const cacheKey = `collection:${key}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached as T;
  const result = await api<any>(endpoints.content.contentCollection(key), { signal: options.signal });
  if (!result.ok) throw new Error(describeApiError(result.error));
  const data = restoreCollectionPayload<T>(result.data);
  if (data == null) throw new Error(`Набор «${key}» недоступен: API не вернул данные.`);
  cache.set(cacheKey, data);
  return data;
}
