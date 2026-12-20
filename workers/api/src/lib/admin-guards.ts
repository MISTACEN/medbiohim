/**
 * У-464: guard деструктивных админ-действий.
 *
 * Необратимые операции (удаление аттестации, sweep удаления аккаунтов, откат
 * версии БД/расписания, отмена записи расписания) должны требовать осознанного
 * подтверждения на проде: без `ALLOW_DESTRUCTIVE_ADMIN = "1"` они отвечают
 * 403 DESTRUCTIVE_ADMIN_BLOCKED и ничего не меняют.
 *
 * Безопасный дефолт (fail-closed): окружение считается прод-подобным, пока
 * APP_ENV явно не назван dev-окружением (development/dev/local/test). Пустой
 * APP_ENV — это тоже «не dev», как и в health.ts / mentor, где отсутствие
 * APP_ENV трактуется как production. В wrangler.toml прод задаёт
 * APP_ENV = "production" явно ([vars] и [env.production]).
 */
import { fail, requestId } from "./response";
import type { Env } from "../env";

export const DESTRUCTIVE_ADMIN_CODE = "DESTRUCTIVE_ADMIN_BLOCKED";

/** Явно dev-окружения: только они пропускают деструктив без флага. */
const DEV_ENVS = new Set(["development", "dev", "local", "test"]);

/** true — действие нужно заблокировать (403), false — пропустить как раньше. */
export function isDestructiveAdminBlocked(
  env: Pick<Env, "APP_ENV" | "ALLOW_DESTRUCTIVE_ADMIN">
): boolean {
  if (String(env.ALLOW_DESTRUCTIVE_ADMIN ?? "").trim() === "1") return false;
  const appEnv = String(env.APP_ENV ?? "").trim().toLowerCase();
  return !DEV_ENVS.has(appEnv);
}

/**
 * Возвращает готовый 403-ответ, если действие заблокировано, иначе null.
 * Использование: `const blocked = checkDestructiveAdmin(c, c.env); if (blocked) return blocked;`
 */
export function checkDestructiveAdmin(c: any, env: Env): Response | null {
  if (!isDestructiveAdminBlocked(env)) return null;
  const appEnv = String(env.APP_ENV ?? "").trim() || "unset";
  console.warn(
    `[admin:guard] ${DESTRUCTIVE_ADMIN_CODE} ${c.req.method} ${c.req.path} (APP_ENV=${appEnv})`
  );
  const { body, status } = fail(
    DESTRUCTIVE_ADMIN_CODE,
    "Деструктивное админ-действие заблокировано. Чтобы выполнить его осознанно, " +
      "задайте на воркере ALLOW_DESTRUCTIVE_ADMIN=1 (или APP_ENV=development для локальной разработки).",
    403,
    requestId()
  );
  return c.json(body, status as any);
}
