/**
 * У-768: feature flags из БД (`app_flags`) — включать новое постепенно, без деплоя.
 *
 * Ответ воркера (`GET /api/v1/flags`) кэшируется в памяти на 60 с: один запрос
 * на сессию страницы, а не на каждый вызов `isFlagEnabled`. Ошибка сети или
 * сервера не кэшируется и трактуется как «флаг выключен» — новый функционал не
 * должен ломать страницу из-за недоступного флага.
 *
 * Доля `rollout_pct` детерминирована для пользователя: `fnv1a(userId) % 100 < pct`.
 * Один и тот же student видит один и тот же флаг между сессиями и устройствами.
 */
import { api } from "./api";

export type AppFlag = {
  key: string;
  enabled: boolean;
  rollout_pct: number;
  description: string | null;
  updated_at?: string | null;
};

/** Время жизни снимка флагов в памяти клиента. */
export const FLAGS_CACHE_TTL_MS = 60_000;

type FlagsSnapshot = { items: Map<string, AppFlag>; expiresAt: number };

let snapshot: FlagsSnapshot | null = null;
let inFlight: Promise<FlagsSnapshot | null> | null = null;

/** 32-битный FNV-1a: быстрый стабильный хэш строки (без внешних зависимостей). */
export function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Бакет пользователя 0..99 для розыгрыша доли `rollout_pct`. */
export function userBucket(userId: string): number {
  return fnv1a(String(userId ?? "")) % 100;
}

/** Попадает ли пользователь в долю флага (чистая функция — проверяется тестом). */
export function isFlagInRollout(
  flag: Pick<AppFlag, "enabled" | "rollout_pct"> | null | undefined,
  userId?: string | null,
): boolean {
  if (!flag || flag.enabled !== true) return false;
  const pct = Number(flag.rollout_pct);
  if (!Number.isFinite(pct) || pct <= 0) return false;
  if (pct >= 100) return true;
  // Без userId персональную долю не посчитать — флаг считается выключенным.
  if (!userId) return false;
  return userBucket(String(userId)) < pct;
}

async function loadFlags(): Promise<FlagsSnapshot | null> {
  const now = Date.now();
  if (snapshot && snapshot.expiresAt > now) return snapshot;
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const result = await api<{ items?: AppFlag[] }>("/flags");
      if (!result.ok) return null;
      const list = Array.isArray(result.data?.items) ? result.data.items : [];
      const items = new Map<string, AppFlag>();
      for (const item of list) {
        if (item && typeof item.key === "string" && item.key) items.set(item.key, item);
      }
      const next: FlagsSnapshot = { items, expiresAt: Date.now() + FLAGS_CACHE_TTL_MS };
      snapshot = next;
      return next;
    } catch {
      return null;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Включён ли флаг для пользователя. Неизвестный флаг или сбой сети — `false`. */
export async function isFlagEnabled(key: string, userId?: string | null): Promise<boolean> {
  if (!key) return false;
  const loaded = await loadFlags();
  const flag = loaded?.items.get(key);
  if (!flag) return false;
  return isFlagInRollout(flag, userId);
}

/** Полный снимок флагов (для отладки/админ-превью); пустой список при сбое. */
export async function getFlags(): Promise<AppFlag[]> {
  const loaded = await loadFlags();
  return loaded ? [...loaded.items.values()] : [];
}

/** Сброс кэша в памяти (тесты и смена аккаунта). */
export function clearFlagsCache(): void {
  snapshot = null;
  inFlight = null;
}
