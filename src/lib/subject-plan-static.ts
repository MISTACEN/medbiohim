/**
 * Статические календарно-тематические планы кафедр (файлы в public/content).
 * Legacy: рантайм планы читает из API (/subject-plans, /subject-plans/:slug).
 * Карта и fetchStaticPlan оставлены только для обратной совместимости и
 * тестов; страницы и компоненты их больше не вызывают.
 */
export const SUBJECT_STATIC_PLANS: Record<string, string> = {
  organic_chemistry: "chem/plan-organic-2025-2026.json",
  optics: "chem/plan-optics-2025-2026.json",
  probability: "chem/plan-probability-2025-2026.json",
  informatics: "chem/plan-informatics-2025-2026.json",
  histology: "histology/plan-semester3-2026-2027.json",
  physiology: "physiology/plan-semester3-2026-2027.json",
};

/**
 * Слаги, для которых план кафедры (недели из site_content) — источник истины:
 * страницы берут их из API /subject-plans/:slug, статический JSON не читается.
 * Правка такого плана в БД применяется без деплоя.
 *
 * Все планы в БД дополнены лабораторными и контрольными (см.
 * tools/content/sync_plan_extras.mjs), поэтому переключение не обедняет вкладку.
 */
export const DB_FIRST_PLAN_SLUGS = new Set([
  "histology",
  "physiology",
  "organic_chemistry",
  "optics",
  "probability",
  "informatics",
]);

/** Legacy: загрузка JSON плана кафедры из public/content (рантайм не вызывает). */
import { fetchContentJson } from "./content-json";

export async function fetchStaticPlan(file: string, signal?: AbortSignal): Promise<unknown> {
  // no-cache = условная проверка: без изменений браузер получает 304, а после
  // правки плана студент видит новый файл сразу, а не старую копию из кеша.
  return fetchContentJson<unknown>(`/content/${file}`, { signal });
}
