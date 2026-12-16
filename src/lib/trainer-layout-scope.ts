/**
 * У-516 (B-171): «Формат отображения тестов» действует ровно там, где его
 * читают, и подпись в настройках обязана называть эту область честно.
 *
 * Раньше подпись обещала «Общий параметр для всех тестов и тренировок», а
 * `preferences.trainer_layout` читал один экран. Теперь подпись переписана под
 * реальную область действия, а этот модуль фиксирует её: тест сверяет и
 * список экранов, которые формат применяют, и список экранов, которые его
 * игнорируют (Диагностикум, «База вопросов»), с кодом и с текстом подписи.
 */

export type LayoutScopeEntry = {
  /** Человеческое название экрана — как его видит студент. */
  label: string;
  /** Файл, который отвечает за экран. */
  file: string;
  /** Фрагмент подписи в настройках, который обещает/отрицает применение. */
  captionAnchor: string;
};

/** Где формат действительно применяется. */
export const LAYOUT_APPLIES: readonly LayoutScopeEntry[] = [
  {
    label: "Подготовка к тестам",
    file: "src/components/test-prep/PreparationRunner.tsx",
    captionAnchor: "подготовке к тестам",
  },
  {
    label: "Тренажёр по гистологии",
    file: "src/components/trainers/HistologyTrainer.tsx",
    captionAnchor: "тренажёре по гистологии",
  },
];

/** Где формат не применяется — и подпись говорит об этом прямо. */
export const LAYOUT_IGNORES: readonly LayoutScopeEntry[] = [
  {
    label: "Диагностикум",
    file: "src/components/trainers/DiagnosticumRunner.tsx",
    captionAnchor: "Диагностикума",
  },
  {
    label: "База вопросов",
    file: "src/components/practice/PracticeView.tsx",
    captionAnchor: "",
  },
];

/** Текст старой подписи, которая обещала больше, чем делала настройка. */
export const LEGACY_LAYOUT_PROMISE = "Общий параметр для всех тестов и тренировок";

/** Читает ли исходник `trainer_layout` (хук или напрямую из preferences). */
export function readsTrainerLayout(source: string): boolean {
  const text = String(source ?? "");
  return text.includes("useTestLayout") || text.includes("trainer_layout");
}
