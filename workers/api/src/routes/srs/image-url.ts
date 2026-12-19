/**
 * Валидатор `image_url` карточки SRS (админ/преподаватель).
 *
 * Медиа-контракт (docs/architecture/STATIC-FREE-PLAN-2026-12-19.md §2)
 * принимает:
 *  - `https://…`;
 *  - старый путь `/content/…`;
 *  - ключ объекта в публичном бакете без ведущего слэша:
 *    `content/…`, `library/…`, `study/…`.
 * Отвергает `../`, пустые сегменты, чужие схемы (`http:`, `javascript:`, `data:`)
 * и значения длиной ≥ 500.
 *
 * Чистая функция: без Hono и Supabase, импортируется тестом напрямую.
 */

/** Префиксы ключей бакета, которые принимает админка. */
const BUCKET_PREFIXES = ["content", "library", "study"] as const;

function hasSafeSegments(value: string): boolean {
  if (!value || value.startsWith("/") || value.endsWith("/")) return false;
  if (value.includes("\\") || /\s/u.test(value)) return false;
  return value.split("/").every((segment) => Boolean(segment) && segment !== "." && segment !== "..");
}

function isBucketKey(value: string): boolean {
  if (!hasSafeSegments(value)) return false;
  const segments = value.split("/");
  if (segments.length < 2) return false;
  return (BUCKET_PREFIXES as readonly string[]).includes(segments[0]);
}

export function isValidCardImageUrl(value: unknown): boolean {
  const raw = String(value ?? "").trim();
  if (!raw || raw.length >= 500) return false;
  if (/\s/u.test(raw)) return false;

  if (/^https:\/\//iu.test(raw)) {
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" || !url.host) return false;
      const rest = raw.slice("https://".length);
      const slash = rest.indexOf("/");
      const pathPart = slash >= 0 ? rest.slice(slash) : "";
      return !pathPart.includes("//") && !/(^|\/)\.{1,2}(\/|$)/u.test(pathPart);
    } catch {
      return false;
    }
  }

  const path = raw.startsWith("/") ? raw.slice(1) : raw;
  return isBucketKey(path);
}
