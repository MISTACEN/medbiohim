/**
 * Статические снимки препаратов (`/library/...`).
 *
 * Часть карточек хранит снимок не в Upstash Blob: `preparation.imageStatic`
 * (путь `/library/...`), `preparation.imageUrl` (раньше — полный URL вида
 * `https://<site>/library/...`) или `preparation.imageCleanUrl` (чистый скан).
 *
 * Медиа-контракт (docs/architecture/STATIC-FREE-PLAN-2026-12-19.md §2):
 * значение — ключ объекта в публичном бакете без ведущего слэша
 * (`library/...`), а база — env воркера `MEDIA_BASE_URL` (приоритет) или
 * `APP_ORIGIN`. Зашитого хоста автора здесь нет: без базы функции возвращают
 * `null`, и маршрут отвечает обычным 404/503.
 *
 * Функции чистые: без Hono и сети, проверяются в
 * `workers/api/test/trainers-image-fallback.test.js`.
 */

/** Путь `/library/...` из значения препарата. */
const STATIC_PATH = /^\/library\/[A-Za-z0-9._~\-/]+$/u;
/** Ключ бакета `library/...` без ведущего слэша. */
const LIBRARY_KEY = /^library\/[A-Za-z0-9._~\-/]+$/u;

export type MediaBaseEnv = { MEDIA_BASE_URL?: string; APP_ORIGIN?: string };

/** База медиа из env воркера: `MEDIA_BASE_URL` → `APP_ORIGIN` → `""`. */
export function mediaBaseFromEnv(env: MediaBaseEnv | null | undefined): string {
  const raw = String(env?.MEDIA_BASE_URL ?? "").trim() || String(env?.APP_ORIGIN ?? "").trim();
  return raw.replace(/\/+$/, "");
}

function normalizeBase(value: unknown): string {
  return String(value ?? "").trim().replace(/\/+$/, "");
}

function isSafeKey(key: string): boolean {
  if (!key || key.endsWith("/") || key.includes("\\")) return false;
  return key.split("/").every((segment) => Boolean(segment) && segment !== "." && segment !== "..");
}

function keyFromPath(pathname: string): string | null {
  if (!STATIC_PATH.test(pathname)) return null;
  const key = pathname.slice(1); // `library/...`
  return isSafeKey(key) ? key : null;
}

/**
 * Ключ бакета `library/...` (без ведущего слэша) из относительного пути,
 * голого ключа или абсолютной https-ссылки на `/library/...`.
 */
export function libraryAssetKey(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  if (LIBRARY_KEY.test(raw)) return isSafeKey(raw) ? raw : null;
  if (STATIC_PATH.test(raw)) return keyFromPath(raw);
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    return keyFromPath(url.pathname);
  } catch {
    return null;
  }
}

/** Абсолютный URL снимка на базе медиа; без базы или без ключа — `null`. */
function libraryUrl(value: unknown, mediaBase: unknown): string | null {
  const base = normalizeBase(mediaBase);
  if (!base) return null;
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const prefix = `${base}/`;
  if (raw.startsWith(prefix)) {
    const key = libraryAssetKey(raw.slice(prefix.length));
    return key ? `${base}/${key}` : null;
  }
  const key = libraryAssetKey(raw);
  return key ? `${base}/${key}` : null;
}

/**
 * Прямой снимок карточки: `imageStatic` или `imageUrl`.
 * Возвращает абсолютный URL на базе медиа (`mediaBase`) или `null`.
 */
export function staticImageRedirect(
  preparation: Record<string, unknown> | null | undefined,
  mediaBase = "",
): string | null {
  if (!preparation) return null;
  const direct = libraryUrl(preparation.imageStatic, mediaBase);
  if (direct) return direct;
  return libraryUrl(preparation.imageUrl, mediaBase);
}

/**
 * Чистый скан как запасной вариант, когда подписанного снимка нет ни в Drive,
 * ни в Blob. `has_clean_image === false` — чистого скана заведомо нет.
 */
export function cleanImageFallback(
  preparation: Record<string, unknown> | null | undefined,
  mediaBase = "",
): string | null {
  if (!preparation || preparation.has_clean_image === false) return null;
  return libraryUrl(preparation.imageCleanUrl, mediaBase);
}
