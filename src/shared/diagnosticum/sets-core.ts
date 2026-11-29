/**
 * Чистая модель наборов диагностикума: типы, сид и преобразования.
 *
 * Живёт в `src/shared`, а не в воркере, по двум причинам:
 * 1) эту логику тестирует фронтенд-тест, а импорт `workers/api/**` из `src/**`
 *    втягивает воркерные зависимости (hono, supabase-js) в корневой typecheck
 *    и ломает CI;
 * 2) воркер и так импортирует `src/shared` (например, `preparation-match`).
 */

export type SetItem = { exam: string; key: string };

export type DiagnosticumSet = {
  id: string;
  title: string;
  /** Позиции в порядке концепции: номер из списка и ключ методички. */
  items: SetItem[];
};

export const MAX_SET_ITEMS = 60;

/** «Первая диагностика»: 19 позиций концепции §8 (см. docs/FIRST-DIAGNOSTICUM-18-19). */
export const FIRST_DIAGNOSTICUM: DiagnosticumSet = {
  id: "first",
  title: "Первая диагностика",
  items: [
    { exam: "1.1", key: "cytology-fat-inclusions" },
    { exam: "1.2", key: "cytology-mitosis" },
    { exam: "2.1", key: "embryology-sperm" },
    { exam: "2.2", key: "embryology-egg" },
    { exam: "2.3", key: "embryology-axial-organs" },
    { exam: "3.1", key: "epithelium-columnar-intestine" },
    { exam: "3.2", key: "epithelium-ciliated-trachea" },
    { exam: "3.3", key: "epithelium-nonkeratinized-cornea" },
    { exam: "3.4", key: "epithelium-transitional-bladder" },
    { exam: "4.1", key: "ct-blood-smear" },
    { exam: "4.2", key: "ct-tendon" },
    { exam: "4.3", key: "ct-hyaline-cartilage" },
    { exam: "4.4", key: "ct-elastic-cartilage" },
    { exam: "5.1", key: "bone-tubular" },
    { exam: "5.2", key: "bone-development" },
    { exam: "5.3", key: "muscle-striated" },
    { exam: "6.1", key: "nerve-myelin" },
    { exam: "6.2", key: "nerve-astrocytes" },
    { exam: "6.3", key: "nerve-pacinian" },
  ],
};

/** Валидация состава из админки: порядок, дубликаты, лимит, пустые ключи. */
export function normalizeSetItems(value: unknown): SetItem[] | null {
  if (!Array.isArray(value)) return null;
  const items: SetItem[] = [];
  const seen = new Set<string>();
  for (const raw of value.slice(0, MAX_SET_ITEMS)) {
    const entry = raw as { exam?: unknown; key?: unknown };
    const key = String(entry?.key ?? "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    items.push({ exam: String(entry?.exam ?? "").slice(0, 16), key });
  }
  return items;
}

/** Строки `diagnosticum_sets` → наборы; строки без позиций отбрасываются. */
export function mapSetRows(data: unknown): DiagnosticumSet[] {
  if (!Array.isArray(data)) return [];
  return data
    .map((row) => {
      const source = row as { id?: unknown; title?: unknown; items?: unknown };
      const items = (Array.isArray(source.items) ? source.items : [])
        .map((item) => {
          const entry = item as { exam?: unknown; key?: unknown };
          return { exam: String(entry?.exam ?? ""), key: String(entry?.key ?? "") };
        })
        .filter((item) => item.key);
      return { id: String(source.id ?? ""), title: String(source.title ?? ""), items };
    })
    .filter((set) => set.id && set.title && set.items.length);
}
