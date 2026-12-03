export const DONE_KEY = "study.program.done.v2";
export const KR_KEY = "study.program.krDate.v2";

export type ProgressPayload = {
  overall_pct?: number | null;
  homework?: { total: number; done: number };
  tests?: { attempts: number; finished?: number; avg_score?: number | null };
};

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function isoTodayLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86_400_000);
}

/**
 * Реестр секций /study: единственный источник правды для `id` секций и чипов
 * навигации. B-239: раньше ссылки и секции могли разъехаться (`#plan` вёл к
 * заголовку «Академическое состояние»), теперь и страница, и шапка берут один
 * список, а тест проверяет, что каждая цель реально отрисована.
 */
export const STUDY_SECTIONS = [
  { id: "today", label: "Сегодня", nav: true, sessionOnly: false },
  { id: "timeline", label: "Ближайшее", nav: true, sessionOnly: false },
  { id: "prep", label: "Подготовка", nav: true, sessionOnly: false },
  { id: "plan", label: "Учебный план", nav: true, sessionOnly: true },
  { id: "progress", label: "Прогресс", nav: true, sessionOnly: true },
  { id: "assignments", label: "Отработки", nav: true, sessionOnly: true },
  { id: "import", label: "Конспект из файла", nav: false, sessionOnly: false },
] as const;

export type StudySectionId = (typeof STUDY_SECTIONS)[number]["id"];

/** Чипы шапки — по одной ссылке на каждую секцию с `nav: true`. */
export const ANCHORS: ReadonlyArray<{ href: string; label: string; sessionOnly: boolean }> = STUDY_SECTIONS
  .filter((section) => section.nav)
  .map((section) => ({ href: `#${section.id}`, label: section.label, sessionOnly: section.sessionOnly }));

/** Чипы, доступные без сессии: не ведут на ещё не смонтированные секции. */
export const GUEST_ANCHORS = ANCHORS.filter((anchor) => !anchor.sessionOnly);
