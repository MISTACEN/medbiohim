/**
 * Отпечаток релиза для клиентских кэшей.
 *
 * `next.config.ts` уже считает `BUILD_FINGERPRINT` (Vercel commit sha или
 * `MEDBIOHIM_BUILD`) и отдаёт его заголовком `X-Medbiohim-Build`. Тот же
 * отпечаток пробрасывается в клиент как `NEXT_PUBLIC_BUILD_ID`: service worker
 * открывает кэш под ключом с версией, а статический JSON запрашивается с
 * `?v=<версия>`, чтобы релиз не ждал истечения TTL.
 *
 * Пустая версия (локальный запуск без env) — прежнее поведение: URL не меняется.
 */
export const BUILD_VERSION = (process.env.NEXT_PUBLIC_BUILD_ID || "").trim();

/** Добавляет версию релиза в query, сохраняя существующие параметры и hash. */
export function buildVersionedUrl(url: string, version: string = BUILD_VERSION): string {
  const value = version.trim();
  if (!value) return url;
  const hashAt = url.indexOf("#");
  const hash = hashAt === -1 ? "" : url.slice(hashAt);
  const base = hashAt === -1 ? url : url.slice(0, hashAt);
  const glue = base.includes("?") ? "&" : "?";
  return `${base}${glue}v=${encodeURIComponent(value)}${hash}`;
}
