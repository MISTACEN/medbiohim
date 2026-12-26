/**
 * Прямой Upstash-кэш EffectiveAccess для moduleGate (W58-MODULEGATE-CACHE).
 *
 * Зачем: на каждый запрос /subjects*, /tests*, /progress* moduleGate делал 2–3
 * раунда чтений доступа (реестр разделов, группы, личные и групповые гранты).
 * Готовое решение доступа живёт в Redis ровно 30 секунд.
 *
 * Правила:
 * - НЕ `cached()` из cache.ts: доступ не должен переживать TTL, поэтому никакого
 *   stale-while-revalidate — запись ставится с `ex: 30` и только;
 * - нет Redis или ошибка Upstash → null / тихий пропуск: гейт работает как без кэша;
 * - `resolved: false` (fail-open, сервис-ключ не настроен, реестр не мигрирован)
 *   не кэшируется никогда — иначе временный сбой закрепился бы на весь TTL;
 * - ключ включает версию (`module-access:ver`): мутации грантов и режимов
 *   разделов поднимают её, и старые ключи становятся недостижимы сразу, без
 *   ожидания TTL. Смена ролей пользователя меняет сам ключ (rolesCsv).
 */
import type { Env } from "../env";
import { getRedis } from "./redis";

/** Значение кэша: только `resolved: true`; Set-ы EffectiveAccess храним массивами. */
export type CachedAccess = { allowed: string[]; granted: string[]; denied: string[] };

/** Жёсткий TTL записи доступа, секунды: дольше решение не живёт. */
export const ACCESS_CACHE_TTL_SECONDS = 30;
/** Ключ-счётчик версий: INCR после мутации грантов делает старые ключи недостижимыми. */
export const ACCESS_VERSION_KEY = "module-access:ver";
/** Префикс ключей записей: `module-access:v<ver>:<userId>:<rolesCsv>`. */
export const ACCESS_CACHE_PREFIX = "module-access";

/** Настроен ли Upstash: без него moduleGate идёт прежним путём (сразу в БД). */
export function accessCacheEnabled(env: Env): boolean {
  return getRedis(env) !== null;
}

/** Версия инвалидатора; нет ключа, Redis или ошибка → 0. */
export async function moduleAccessVersion(env: Env): Promise<number> {
  try {
    const redis = getRedis(env);
    if (!redis) return 0;
    const raw = await redis.get<unknown>(ACCESS_VERSION_KEY);
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
  } catch {
    return 0;
  }
}

/** Поднять версию после успешной мутации грантов/режимов. Ошибка или нет Redis — тихо. */
export async function bumpModuleAccessVersion(env: Env): Promise<void> {
  try {
    const redis = getRedis(env);
    if (redis) await redis.incr(ACCESS_VERSION_KEY);
  } catch {
    // Мутация прав не может падать из-за кэша: худший случай — инвалидация по TTL.
  }
}

/**
 * Ключ записи: версия, пользователь и отсортированный набор ролей.
 * Роли нормализуются (lowercase, без дублей) — одинаковый набор даёт один ключ.
 */
export function accessCacheKey(version: number, userId: string, roles: readonly string[]): string {
  const rolesCsv = [...new Set(roles.map((role) => String(role).trim().toLowerCase()).filter(Boolean))]
    .sort()
    .join(",");
  return `${ACCESS_CACHE_PREFIX}:v${version}:${userId}:${rolesCsv}`;
}

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return value.every((item) => typeof item === "string") ? (value as string[]) : null;
}

/**
 * Разбор записи: строка JSON (как отдаёт заглушка/старый клиент) или уже
 * разобранный объект (Upstash сам десериализует JSON). Битое значение → null.
 */
export function parseCachedAccess(raw: unknown): CachedAccess | null {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const allowed = stringList(record.allowed);
  const granted = stringList(record.granted);
  const denied = stringList(record.denied);
  if (!allowed || !granted || !denied) return null;
  return { allowed, granted, denied };
}

/** Чтение записи. Нет Redis, ошибка, битое значение → null (промах, гейт считает заново). */
export async function readAccessCache(env: Env, key: string): Promise<CachedAccess | null> {
  try {
    const redis = getRedis(env);
    if (!redis) return null;
    return parseCachedAccess(await redis.get<unknown>(key));
  } catch {
    return null;
  }
}

/** Запись решения на ACCESS_CACHE_TTL_SECONDS. Ошибка или нет Redis — тихий пропуск. */
export async function writeAccessCache(env: Env, key: string, value: CachedAccess): Promise<void> {
  try {
    const redis = getRedis(env);
    if (!redis) return;
    await redis.set(key, value, { ex: ACCESS_CACHE_TTL_SECONDS });
  } catch {
    // Кэш не может ронять гейт: следующее решение просто снова прочитает БД.
  }
}
