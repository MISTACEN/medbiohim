/**
 * Наборы диагностикума в воркере.
 *
 * Сами данные и чистые преобразования живут в `src/shared/diagnosticum/sets-core`:
 * их тестирует фронтенд-тест, и импорт воркерных файлов из `src/**` ломал бы CI.
 * Здесь — только операции над уже загруженными наборами.
 */
import { preparationKey } from "../../../../../src/shared/histology/preparation-match";
import { FIRST_DIAGNOSTICUM, type DiagnosticumSet } from "../../../../../src/shared/diagnosticum/sets-core";

export { FIRST_DIAGNOSTICUM };
export type { DiagnosticumSet };

/**
 * Методички набора в порядке позиций. `missing` — ключи, для которых методички
 * нет: они возвращаются наружу, а не игнорируются.
 */
export function setGuides<T extends { key?: string | null }>(
  set: DiagnosticumSet,
  guides: T[],
): { guides: T[]; missing: string[] } {
  const byKey = new Map<string, T>();
  for (const guide of guides) {
    const key = preparationKey(guide.key);
    if (key) byKey.set(key, guide);
  }

  const picked: T[] = [];
  const missing: string[] = [];
  for (const item of set.items) {
    const guide = byKey.get(preparationKey(item.key));
    if (guide) picked.push(guide);
    else missing.push(item.key);
  }
  return { guides: picked, missing };
}

/** Раздел в запросе — это набор? Сравнение то же, что для названий препаратов. */
export function isSetSection(set: DiagnosticumSet, section: string): boolean {
  return preparationKey(section) === preparationKey(set.title);
}
