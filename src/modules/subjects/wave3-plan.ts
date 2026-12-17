/**
 * У-276 — волна 3 «subjects-model»: каркас плана внедрения.
 *
 * Не реализация, а машиночитаемый план: какие шаги волны уже сделаны (со
 * ссылками на реальные файлы), какой следующий и что осталось. Тест
 * `__tests__/subjects-model-wave3.test.tsx` проверяет, что все пути шагов
 * существуют, а целевые пути лежат в `src/modules/subjects/`, поэтому план не
 * расходится с деревом файлов. Описание — `docs/architecture/WAVE-3-SUBJECTS-MODEL.md`.
 *
 * Ничего не импортирует: файл безопасен и для клиента, и для теста.
 */

export type Wave3StepStatus = "done" | "planned";

/** Один шаг волны 3. */
export interface Wave3Step {
  id: string;
  /** ID реестра улучшений (У-…). */
  registryId: string;
  title: string;
  status: Wave3StepStatus;
  /** Что уже есть в репозитории на момент шага (пути от корня репо). */
  files: readonly string[];
  /** Целевой путь в модуле для ещё не перенесённой части. */
  target?: string;
  /** Результат шага одной строкой. */
  outcome: string;
}

/**
 * Порядок шагов: сначала манифест и его данные (У-275), затем смысл
 * «Практики» (У-277), затем перенос живого словаря вкладок и каталога/карточки.
 */
export const SUBJECTS_MODEL_WAVE3: readonly Wave3Step[] = [
  {
    id: "tabs-dictionary",
    registryId: "У-273",
    title: "Единый словарь вкладок и одна модель разделов",
    status: "done",
    files: ["src/lib/subjects-sections.ts", "src/components/subjects/tabs-config.ts"],
    outcome: "8 разделов в одном порядке у всех трёх предметов; подписи совпадают с NAV_ORDER/NAV_LABELS.",
  },
  {
    id: "practice-frame",
    registryId: "У-274",
    title: "«Практика» как один экран: общая рамка",
    status: "done",
    files: ["src/components/subjects/PracticeFrame.tsx", "src/components/subjects/SubjectPracticePanels.tsx"],
    outcome: "Рамка (заголовок, режимы, фильтры, старт) одинакова; тип наполнения приходит из манифеста.",
  },
  {
    id: "manifest-module",
    registryId: "У-275",
    title: "Манифест предмета в модуле subjects: вкладки, тип практики, секции, экзамен",
    status: "done",
    files: [
      "src/modules/subjects/manifest.ts",
      "src/modules/subjects/resolve.ts",
      "src/modules/subjects/state.ts",
      "src/lib/subjects-manifest.ts",
    ],
    target: "src/modules/subjects/manifest.ts",
    outcome: "Манифест, резолв строк и состояние секций живут в модуле; старый путь — совместимый ре-экспорт.",
  },
  {
    id: "practice-meaning",
    registryId: "У-277",
    title: "Единый набор вкладок и смысл «Практики»",
    status: "done",
    files: ["src/modules/subjects/manifest.ts", "src/lib/__tests__/subjects-model-contract.test.ts"],
    outcome: "subjectTabs/practiceMeaning: один набор из 8 вкладок; «Практикум» только у гистологии, остальным — «База вопросов».",
  },
  {
    id: "manifest-reality",
    registryId: "У-287",
    title: "Контракт «манифест ↔ панели»",
    status: "done",
    files: ["src/components/subjects/__tests__/manifest-tabs.test.tsx"],
    outcome: "Расхождение манифеста с живым tabs-config падает тестом.",
  },
  {
    id: "tabs-module",
    registryId: "У-276",
    title: "Перенести живой словарь вкладок в модуль",
    status: "planned",
    files: ["src/components/subjects/tabs-config.ts", "src/components/subjects/SubjectTabs.tsx"],
    target: "src/modules/subjects/tabs/",
    outcome: "tabs-config и SubjectTabs переезжают в модуль; снаружи — только баррель.",
  },
  {
    id: "catalog-module",
    registryId: "У-276",
    title: "Перенести каталог предметов в модуль",
    status: "planned",
    files: [
      "src/app/subjects/page.tsx",
      "src/components/subjects/catalog/model.ts",
      "src/components/subjects/catalog/useCatalogPage.ts",
      "src/components/subjects/catalog/CatalogCards.tsx",
      "src/components/subjects/catalog/CatalogFilters.tsx",
    ],
    target: "src/modules/subjects/catalog/",
    outcome: "Каталог читает манифест и реестр подмодулей, без ручных списков предметов.",
  },
  {
    id: "card-module",
    registryId: "У-276",
    title: "Перенести карточку предмета в модуль",
    status: "planned",
    files: [
      "src/app/subjects/[id]/page.tsx",
      "src/components/subjects/useSubjectPage.ts",
      "src/components/subjects/subject-loaders.ts",
      "src/components/subjects/SubjectHeader.tsx",
    ],
    target: "src/modules/subjects/card/",
    outcome: "Страница предмета — тонкая точка входа; вкладки и панели рендерятся из манифеста.",
  },
];

/** Сводка волны: всего шагов, сделано, что впереди. */
export function wave3Summary(): { total: number; done: number; planned: string[] } {
  const planned = SUBJECTS_MODEL_WAVE3.filter((step) => step.status === "planned").map((step) => step.id);
  return {
    total: SUBJECTS_MODEL_WAVE3.length,
    done: SUBJECTS_MODEL_WAVE3.length - planned.length,
    planned,
  };
}

/** Следующий шаг волны (первый запланированный) или undefined, если всё сделано. */
export function wave3NextStep(): Wave3Step | undefined {
  return SUBJECTS_MODEL_WAVE3.find((step) => step.status === "planned");
}

/** Шаги по ID реестра (например, все шаги У-275). */
export function wave3StepsByRegistryId(registryId: string): Wave3Step[] {
  return SUBJECTS_MODEL_WAVE3.filter((step) => step.registryId === registryId);
}
