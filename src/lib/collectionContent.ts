/**
 * Чтение вспомогательных учебных наборов из Supabase (`content_collections`).
 * Если API недоступен, модуль возвращает статический JSON из `public/content`.
 */
import { api } from "./api";
import { endpoints } from "./endpoints";
import { fetchContentJson } from "./content-json";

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

/** Чтение набора из API; при недоступности — статический JSON. */
export async function loadCollection<T>(
  key: string,
  fallbackUrl: string,
  options: LoadCollectionOptions = {},
): Promise<T> {
  const cacheKey = `collection:${key}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached as T;
  try {
    const result = await api<any>(endpoints.content.contentCollection(key), { signal: options.signal });
    if (result.ok) {
      const data = restoreCollectionPayload<T>(result.data);
      if (data != null) {
        cache.set(cacheKey, data);
        return data;
      }
    }
  } catch {
    /* ниже читаем статический файл */
  }
  const data = await fetchContentJson<T>(fallbackUrl, { signal: options.signal });
  cache.set(cacheKey, data);
  return data;
}
