/**
 * Статические снимки препаратов на сайте (`/library/...`).
 *
 * Часть карточек хранит снимок не в Upstash Blob, а на статике Vercel:
 * `preparation.imageStatic` (бонус-наборы, путь `/library/...`) или
 * `preparation.imageUrl` (админские карточки, полный URL вида
 * `https://medbiohim.vercel.app/library/...`). Раньше маршрут изображения
 * понимал только относительный `imageStatic`, а абсолютный `imageUrl`
 * уезжал в ключи Blob и давал 404 (8 карточек из 241 на 2026-12-16).
 *
 * Функции чистые: без Hono и сети, проверяются в
 * `workers/api/test/trainers-image-fallback.test.js`.
 */

/** Хосты, с которых разрешено редиректить на статику `/library/...`. */
const STATIC_PATH = /^\/library\/[A-Za-z0-9._~\-/]+$/u;
const SITE_HOST = /(^|\.)medbiohim\.vercel\.app$/i;

/** Путь `/library/...` из относительной или абсолютной ссылки сайта. */
export function libraryAssetPath(value: unknown, siteOrigin = "https://medbiohim.vercel.app"): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  if (STATIC_PATH.test(raw)) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    const siteHost = new URL(siteOrigin).host.toLowerCase();
    const host = url.host.toLowerCase();
    if (host !== siteHost && !SITE_HOST.test(host)) return null;
    if (!STATIC_PATH.test(url.pathname)) return null;
    return url.pathname;
  } catch {
    return null;
  }
}

/** Абсолютный URL статики: свой хост сохраняем как есть, относительный — от origin. */
function libraryUrl(value: unknown, siteOrigin: string): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const base = `${siteOrigin.replace(/\/+$/, "")}/`;
  if (STATIC_PATH.test(raw)) return new URL(raw, base).toString();
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    const siteHost = new URL(siteOrigin).host.toLowerCase();
    const host = url.host.toLowerCase();
    if (host !== siteHost && !SITE_HOST.test(host)) return null;
    if (!STATIC_PATH.test(url.pathname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Прямой статический снимок карточки: `imageStatic` или `imageUrl`.
 * Возвращает абсолютный URL на origin сайта или `null`.
 */
export function staticImageRedirect(
  preparation: Record<string, unknown> | null | undefined,
  siteOrigin = "https://medbiohim.vercel.app",
): string | null {
  if (!preparation) return null;
  const direct = libraryUrl(preparation.imageStatic, siteOrigin);
  if (direct) return direct;
  return libraryUrl(preparation.imageUrl, siteOrigin);
}

/**
 * Чистый скан как запасной вариант, когда подписанного снимка нет ни в Drive,
 * ни в Blob. `has_clean_image === false` — чистого скана заведомо нет.
 */
export function cleanImageFallback(
  preparation: Record<string, unknown> | null | undefined,
  siteOrigin = "https://medbiohim.vercel.app",
): string | null {
  if (!preparation || preparation.has_clean_image === false) return null;
  return libraryUrl(preparation.imageCleanUrl, siteOrigin);
}
