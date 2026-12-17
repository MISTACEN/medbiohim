/**
 * У-272 — каркас модуля `subjects`: каталог, карточка, вкладки, манифест
 * предмета, химический подмодуль (описание/каркас без переноса кода).
 *
 * Здесь только чистые данные: какие пять частей составляют модуль, где каждая
 * лежит СЕЙЧАС и куда переедет после переноса (этап A из
 * docs/architecture/MODULE-ARCHITECTURE.md). Тест
 * `__tests__/subjects-module-skeleton.test.tsx` проверяет, что все пути
 * существуют, поэтому «каркас» не разойдётся с деревом файлов.
 *
 * Ничего не импортирует из UI и сети: файл безопасен и для клиента, и для теста.
 */

export type SubjectModulePartId =
  | "catalog"
  | "card"
  | "tabs"
  | "manifest"
  | "chemistry-submodule";

/** Одна часть модуля `subjects`. */
export interface SubjectModulePart {
  id: SubjectModulePartId;
  /** Человеческое название части (по-русски, как в описании модуля). */
  title: string;
  /** Что делает часть — одна строка, без перечисления деталей. */
  summary: string;
  /** Где часть живёт СЕЙЧАС (пути от корня репозитория). */
  paths: readonly string[];
  /** Куда переедет после переноса в модуль (целевой путь каркаса). */
  target: string;
  /** Перенесена ли часть в `src/modules/subjects` уже сейчас. */
  migrated: boolean;
}

/**
 * Пять частей модуля `subjects` (У-272).
 *
 * Перенос идёт по одной части: сначала химический подмодуль (уже перенесён),
 * затем манифест (У-275, уже в модуле), потом вкладки, каталог и карточка.
 * До переноса часть остаётся на старом месте — каркас это фиксирует, а не
 * притворяется, что перенос сделан.
 */
export const SUBJECTS_MODULE_PARTS: readonly SubjectModulePart[] = [
  {
    id: "catalog",
    title: "Каталог предметов",
    summary: "Список предметов с фильтрами и карточками входа.",
    paths: [
      "src/app/subjects/page.tsx",
      "src/components/subjects/catalog/model.ts",
      "src/components/subjects/catalog/useCatalogPage.ts",
      "src/components/subjects/catalog/CatalogCards.tsx",
      "src/components/subjects/catalog/CatalogFilters.tsx",
    ],
    target: "src/modules/subjects/catalog/",
    migrated: false,
  },
  {
    id: "card",
    title: "Карточка предмета",
    summary: "Шапка предмета, вкладки, панели и загрузка данных карточки.",
    paths: [
      "src/app/subjects/[id]/page.tsx",
      "src/components/subjects/useSubjectPage.ts",
      "src/components/subjects/subject-loaders.ts",
      "src/components/subjects/SubjectHeader.tsx",
    ],
    target: "src/modules/subjects/card/",
    migrated: false,
  },
  {
    id: "tabs",
    title: "Вкладки предмета",
    summary: "Единый словарь вкладок и их порядок (У-273).",
    paths: [
      "src/components/subjects/tabs-config.ts",
      "src/components/subjects/SubjectTabs.tsx",
      "src/lib/subjects-manifest.ts",
    ],
    target: "src/modules/subjects/tabs/",
    migrated: false,
  },
  {
    id: "manifest",
    title: "Манифест предмета",
    summary: "Одна модель предмета: разделы, тип практики, экзамен, признаки (У-275/У-277).",
    paths: [
      "src/modules/subjects/manifest.ts",
      "src/modules/subjects/resolve.ts",
      "src/modules/subjects/state.ts",
      "src/lib/subjects-manifest.ts",
    ],
    target: "src/modules/subjects/manifest.ts",
    migrated: true,
  },
  {
    id: "chemistry-submodule",
    title: "Химический подмодуль",
    summary: "Разделы химии (структуры, реакции, растворы, лаборатория, элементы) из реестра.",
    paths: [
      "src/modules/subjects/registry.json",
      "src/modules/subjects/registry.ts",
      "src/modules/subjects/submodules/chemistry/index.ts",
    ],
    target: "src/modules/subjects/submodules/chemistry/",
    migrated: true,
  },
];

/** Часть каркаса по id; неизвестный id → undefined. */
export function getSubjectModulePart(id: SubjectModulePartId): SubjectModulePart | undefined {
  return SUBJECTS_MODULE_PARTS.find((part) => part.id === id);
}

/** Сводка каркаса: сколько частей всего и сколько уже в модуле. */
export function subjectModuleCoverage(): { total: number; migrated: number; pending: SubjectModulePartId[] } {
  const pending = SUBJECTS_MODULE_PARTS.filter((part) => !part.migrated).map((part) => part.id);
  return {
    total: SUBJECTS_MODULE_PARTS.length,
    migrated: SUBJECTS_MODULE_PARTS.length - pending.length,
    pending,
  };
}
