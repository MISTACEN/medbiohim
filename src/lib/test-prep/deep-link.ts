/**
 * Deep link «Ссылка для группы» (У-784): староста даёт ссылку на тест с готовой
 * настройкой (режим + количество вопросов). Чистые функции — без React.
 *
 * Параметры URL: `experience` (или legacy `mode` как запасной) и `count`.
 * Допустимые объёмы: 10/20/50/100. `all` не поддерживается в ссылке —
 * это режим «весь банк», он уходит через гостевую ссылку `count=all` отдельно.
 */

export const DEEP_LINK_EXPERIENCES = ["prepare", "solve", "control", "exam"] as const;
export type DeepLinkExperience = (typeof DEEP_LINK_EXPERIENCES)[number];

export const DEEP_LINK_COUNTS = [10, 20, 50, 100] as const;

export function parseDeepLink(search: URLSearchParams): { experience: DeepLinkExperience | null; count: number | null } {
  const rawExperience = (search.get("experience") ?? search.get("mode") ?? "").trim().toLowerCase();
  const experience = (DEEP_LINK_EXPERIENCES as readonly string[]).includes(rawExperience)
    ? (rawExperience as DeepLinkExperience)
    : null;

  const rawCount = (search.get("count") ?? "").trim().toLowerCase();
  let count: number | null = null;
  if (rawCount && rawCount !== "all") {
    const n = Number(rawCount);
    if (Number.isInteger(n) && (DEEP_LINK_COUNTS as readonly number[]).includes(n)) count = n;
  }

  return { experience, count };
}

export function buildDeepLink(
  testId: string,
  experience: string,
  count?: number | null,
  origin?: string,
): string {
  const exp = (DEEP_LINK_EXPERIENCES as readonly string[]).includes(experience)
    ? experience
    : "prepare";
  const n = typeof count === "number" && (DEEP_LINK_COUNTS as readonly number[]).includes(count) ? count : null;
  const params = new URLSearchParams({ experience: exp });
  if (n != null) params.set("count", String(n));
  const path = `/tests/preparation/${encodeURIComponent(String(testId))}?${params.toString()}`;
  if (!origin) return path;
  return `${origin.replace(/\/+$/, "")}${path}`;
}

/** Текст плашки наверху экрана запуска: что пришло из ссылки. */
export function describeDeepLink(experience: DeepLinkExperience | null, count: number | null, titles: Record<DeepLinkExperience, string>): string {
  const parts: string[] = [];
  if (experience) parts.push(titles[experience] || experience);
  if (count != null) parts.push(`${count} вопросов`);
  return parts.join(" · ");
}
