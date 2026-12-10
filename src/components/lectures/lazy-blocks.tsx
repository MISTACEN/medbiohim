"use client";

/**
 * У-382: тяжёлые острова читалки лекции.
 *
 * Тренажёр лейкоцитарной формулы и экзаменационная панель (≈92 КБ) нужны только
 * на лекциях с соответствующим блоком. Держать их в начальном чанке
 * LectureRenderer незачем: грузим при первом рендере блока, с честным
 * плейсхолдером вместо пустоты. Обёртки вынесены отдельным модулем, чтобы не
 * раздувать сам рендерер (бюджет LOC).
 */
import dynamic from "next/dynamic";

const placeholder = (text: string) => (
  <p role="status" aria-live="polite" className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-sm text-[var(--muted)]">
    {text}
  </p>
);

export const LeukocyteDifferentialTrainer = dynamic(
  () => import("@/components/lectures/LeukocyteDifferentialTrainer").then((m) => m.LeukocyteDifferentialTrainer),
  { ssr: false, loading: () => placeholder("Загружаю тренажёр лейкоцитарной формулы…") },
);

export const ExamModePanel = dynamic(
  () => import("@/components/lectures/ExamModePanel").then((m) => m.ExamModePanel),
  { ssr: false, loading: () => placeholder("Загружаю экзаменационный режим…") },
);
