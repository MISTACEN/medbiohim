/**
 * Цвет карты вопросов: верно / частично / ошибка / без ответа.
 *
 * Раньше навигатор красил всё отвеченное одинаково зелёным — по факту клика,
 * а не по результату. Здесь одна функция на все экраны (навигатор в проходе,
 * итоги попытки, разбор), чтобы цвета не расходились.
 */

export type MapTone = "ok" | "partial" | "wrong" | "skipped" | "pending" | "self_check";

export type ToneInput = {
  answered: boolean;
  grading?: {
    is_correct?: boolean | null;
    score?: number | string | null;
    /** Вердикт поставил студент (`self_check`), а не машина. */
    grading_source?: string | null;
  } | null;
  checking?: boolean;
};

export function mapTone({ answered, grading, checking }: ToneInput): MapTone {
  if (checking) return "pending";
  if (!answered) return "skipped";
  if (!grading) return "pending";
  // Ждёт выбора студента: это не «проверяется» и не ошибка.
  if (grading.grading_source === "self_check" && grading.is_correct == null) return "self_check";
  const score = Number(grading.score);
  if (grading.is_correct === true) return "ok";
  if (Number.isFinite(score) && score > 0 && score < 1) return "partial";
  if (grading.is_correct === false) return "wrong";
  return "pending";
}

export const TONE_LABEL: Record<MapTone, string> = {
  ok: "верно",
  partial: "частично",
  wrong: "ошибка",
  skipped: "без ответа",
  pending: "проверяется",
  self_check: "ждёт самопроверки",
};

/** Классы для ячейки: статус — из токенов темы, не из сырых цветов. */
export const TONE_CLASS: Record<MapTone, string> = {
  ok: "bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]",
  partial: "bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]",
  wrong: "bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]",
  skipped: "bg-slate-100 text-slate-500",
  pending: "bg-[var(--status-info-bg)] text-[var(--status-info-fg)]",
  self_check: "bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]",
};
