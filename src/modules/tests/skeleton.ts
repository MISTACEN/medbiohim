/**
 * У-513 — каркас модуля `tests`: engine, bank, attempt, preparation, oral.
 *
 * Чистые данные о частях модуля: где каждая живёт СЕЙЧАС и куда переедет
 * (docs/architecture/MODULE-ARCHITECTURE.md). Тест
 * `__tests__/tests-module-skeleton.test.tsx` проверяет, что пути существуют.
 * Аудит фиксирует: 601–670-строчный хаб `/tests`, 26 endpoint в группе
 * `endpoints.tests`, отдельный oral-режим без связи с обычной подготовкой.
 */

export type TestsModulePartId =
  | "hub"
  | "engine"
  | "bank"
  | "attempt"
  | "preparation"
  | "oral"
  | "api-client";

/** Одна часть модуля `tests`. */
export interface TestsModulePart {
  id: TestsModulePartId;
  title: string;
  summary: string;
  /** Где часть живёт СЕЙЧАС (пути от корня репозитория). */
  paths: readonly string[];
  /** Куда переедет после переноса в модуль. */
  target: string;
  migrated: boolean;
  /** Часть ещё не написана (проектируется). */
  planned?: boolean;
}

/** Семь частей модуля `tests` (У-513). */
export const TESTS_MODULE_PARTS: readonly TestsModulePart[] = [
  {
    id: "hub",
    title: "Хаб тестов",
    summary: "Страница /tests: рекомендованные тесты, банки, назначения и общая модель хаба.",
    paths: [
      "src/app/tests/page.tsx",
      "src/components/tests/TestsHub.tsx",
      "src/components/tests/TestsHubFullBanks.tsx",
      "src/components/tests/tests-hub-model.ts",
      "src/components/tests/hub/BankRow.tsx",
      "src/components/tests/hub/ContinueCard.tsx",
    ],
    target: "src/modules/tests/ui/hub/",
    migrated: false,
  },
  {
    id: "engine",
    title: "Движок прохождения",
    summary: "Раннер попытки, карточка вопроса, горячие клавиши и layout тестов.",
    paths: [
      "src/components/test-prep/AttemptRunner.tsx",
      "src/components/test-prep/useAttemptRunner.ts",
      "src/components/test-prep/QuestionCard.tsx",
      "src/components/test-prep/useTestHotkeys.ts",
      "src/components/test-prep/hotkeys.ts",
      "src/components/test-prep/view.ts",
      "src/app/tests/layout.tsx",
    ],
    target: "src/modules/tests/engine/",
    migrated: false,
  },
  {
    id: "bank",
    title: "Банк вопросов и методички",
    summary: "Режим банка /tests/bank/:id, методические тесты /tests/methodical/:id и воркер банков.",
    paths: [
      "src/app/tests/bank/[id]/page.tsx",
      "src/app/tests/methodical/[id]/page.tsx",
      "src/components/test-prep/InlineBank.tsx",
      "workers/api/src/routes/tests/03-banks.ts",
    ],
    target: "src/modules/tests/bank/",
    migrated: false,
  },
  {
    id: "attempt",
    title: "Попытка, разбор и пересдача",
    summary: "Прохождение /tests/attempt/:testId, разбор /tests/review/:attemptId, пересдача /tests/retest/:attemptId.",
    paths: [
      "src/app/tests/attempt/[testId]/page.tsx",
      "src/app/tests/review/[attemptId]/page.tsx",
      "src/app/tests/retest/[attemptId]/page.tsx",
      "src/components/test-prep/AttemptReview.tsx",
      "src/components/test-prep/AttemptFinished.tsx",
      "src/components/test-prep/RetestScreen.tsx",
      "workers/api/src/routes/tests/04-attempts.ts",
      "workers/api/src/routes/tests/06-retest.ts",
      "workers/api/src/routes/tests/07-review.ts",
    ],
    target: "src/modules/tests/attempt/",
    migrated: false,
  },
  {
    id: "preparation",
    title: "Подготовка",
    summary: "Режим подготовки /tests/preparation/:id: раннер, результаты, выбор режима и воркер.",
    paths: [
      "src/app/tests/preparation/[id]/page.tsx",
      "src/components/test-prep/usePreparation.ts",
      "src/components/test-prep/PreparationRunner.tsx",
      "src/components/test-prep/PreparationResults.tsx",
      "src/components/test-prep/PreparationModePicker.tsx",
      "workers/api/src/routes/preparation.ts",
      "workers/api/src/routes/preparations.ts",
      "workers/api/src/routes/tests/05-drill.ts",
    ],
    target: "src/modules/tests/preparation/",
    migrated: false,
  },
  {
    id: "oral",
    title: "Устный режим",
    summary: "Устная подготовка /tests/preparation/:id/oral: тренажёр, рубрика и её оценка.",
    paths: [
      "src/app/tests/preparation/[id]/oral/page.tsx",
      "src/components/tests/OralExamTrainer.tsx",
      "src/components/test-prep/OralRubricCard.tsx",
      "src/lib/oral-rubric.ts",
    ],
    target: "src/modules/tests/oral/",
    migrated: false,
  },
  {
    id: "api-client",
    title: "API-клиент тестов",
    summary: "Клиентские вызовы endpoints.tests, воркер-роуты тестов и реестр путей.",
    paths: [
      "src/lib/api/tests.ts",
      "src/lib/endpoints.ts",
      "workers/api/src/routes/tests.ts",
      "workers/api/src/routes/tests/01-catalog.ts",
    ],
    target: "src/modules/tests/api/",
    migrated: false,
  },
];

/** Часть каркаса по id; неизвестный id → undefined. */
export function getTestsModulePart(id: TestsModulePartId): TestsModulePart | undefined {
  return TESTS_MODULE_PARTS.find((part) => part.id === id);
}

/** Сводка каркаса: сколько частей всего и сколько уже в модуле. */
export function testsModuleCoverage(): { total: number; migrated: number; pending: TestsModulePartId[] } {
  const pending = TESTS_MODULE_PARTS.filter((part) => !part.migrated).map((part) => part.id);
  return {
    total: TESTS_MODULE_PARTS.length,
    migrated: TESTS_MODULE_PARTS.length - pending.length,
    pending,
  };
}
