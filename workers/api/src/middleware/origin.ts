/**
 * B-031: сверка Origin у мутирующих запросов /api/v1.
 *
 * Зачем: SameSite=Lax на `mb_at` не пускает кросс-сайтовые POST с куками, но
 * это единственный барьер. Defense-in-depth: браузер сам проставляет Origin и
 * подделать его из JS кросс-сайтового скрипта нельзя, поэтому мутация с чужим
 * Origin отклоняется до маршрута.
 *
 * Что НЕ ломаем:
 *  - запросы без Origin — не браузерные клиенты (Telegram-бот, cron, curl,
 *    healthcheck, тесты, Next-прокси, который Origin не пробрасывает) —
 *    проходят: у сервера нет браузерного контекста, сверять нечего;
 *  - OPTIONS — предпросмотр CORS обрабатывается corsMiddleware и здесь не
 *    блокируется никогда;
 *  - чтение (GET/HEAD) — CSRF-угроза только у изменяющих методов, поэтому
 *    origin-guard их не трогает.
 *
 * Белого списка «разрешить всё» нет: сравниваем с CORS_ORIGINS/APP_ORIGIN
 * (нормализуя хвостовой слеш), всё остальное — 403.
 */
import type { Context, Next } from "hono";
import type { Env } from "../env";
import { fail } from "../lib/response";

/** Методы, которые не меняют состояние: Origin для них не проверяем. */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Приводит настроенный origin и заголовок Origin к одной форме:
 * схема+хост+порт в нижнем регистре, без хвостового слеша.
 */
function normalizeOrigin(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    return new URL(trimmed).origin.toLowerCase();
  } catch {
    return trimmed.replace(/\/+$/, "").toLowerCase();
  }
}

/**
 * Origin приложения по умолчанию — тот же, что уже используется в
 * `routes/auth/01-session.ts`. Нужен, чтобы забытый CORS_ORIGINS не превращал
 * guard в открытые двери: при отсутствии переменных прод-домен всё равно
 * сверяется.
 */
const DEFAULT_APP_ORIGIN = "https://medbiohim.vercel.app";

/** Доверенные origin'ы приложения: CORS_ORIGINS, затем APP_ORIGIN, затем дефолт. */
function trustedOrigins(env: Env): string[] {
  return (env.CORS_ORIGINS || env.APP_ORIGIN || DEFAULT_APP_ORIGIN)
    .split(",")
    .map(normalizeOrigin)
    .filter(Boolean);
}

export async function originGuard(
  c: Context<{ Bindings: Env }>,
  next: Next
) {
  const method = c.req.method.toUpperCase();
  if (SAFE_METHODS.has(method)) return next();

  const origin = c.req.header("Origin") || "";
  const fetchSite = (c.req.header("Sec-Fetch-Site") || "").toLowerCase();

  // Браузер помечает кросс-сайтовый запрос Sec-Fetch-Site: cross-site; Origin
  // при этом может отсутствовать (старые браузеры, sandboxed iframe). Такой
  // запрос — не наш клиент, отказываем.
  if (fetchSite === "cross-site") return block(c);

  // Не браузерный клиент (бот, cron, curl, healthcheck, тесты, Next-прокси).
  if (!origin) return next();

  const trusted = trustedOrigins(c.env);
  const normalized = normalizeOrigin(origin);
  // "null" (sandboxed iframe / file://) не пройдёт: его нет в списке.
  if (normalized && trusted.includes(normalized)) return next();

  return block(c);
}

function block(c: Context<{ Bindings: Env }>) {
  const { body, status } = fail(
    "CROSS_ORIGIN_BLOCKED",
    "Запрос с недопустимого origin отклонён",
    403
  );
  return c.json(body, status as 403);
}
