/**
 * Возвращает строку триггера VALARM в формате iCalendar.
 * Для занятий — за день (-P1D), для зачётов/экзаменов — за 3 дня (-P3D).
 * Если тип не требует напоминания — null.
 *
 * В БД schedule_entries.type хранятся машинные ключи (lecture, practice,
 * laboratory, seminar, exam, credit, consultation, other — подписи в
 * src/components/schedule/utils.ts, TYPE_LABELS), поэтому сравниваем и точные
 * ключи, и русские подписи/свободный текст (старые данные).
 */
const EXAM_KEYS = new Set(["exam", "credit"]);
const LESSON_KEYS = new Set([
  "lecture",
  "practice",
  "laboratory",
  "seminar",
  "consultation",
  "other",
]);

export function alarmTriggerFs(kind: string | null | undefined): string | null {
  if (!kind) return null;
  const lowered = kind.toLowerCase().trim();
  if (!lowered) return null;
  // Точные ключи из базы — самый надёжный сигнал.
  if (EXAM_KEYS.has(lowered)) return "-P3D";
  if (LESSON_KEYS.has(lowered)) return "-P1D";
  // Свободный текст (русские подписи и legacy-значения) — по подстроке.
  if (
    lowered.includes("зач") ||
    lowered.includes("экзам") ||
    lowered.includes("exam") ||
    lowered.includes("credit")
  ) {
    return "-P3D";
  }
  if (
    lowered.includes("заняти") ||
    lowered.includes("лекци") ||
    lowered.includes("практик") ||
    lowered.includes("лаборатор") ||
    lowered.includes("семинар") ||
    lowered.includes("консультац") ||
    lowered.includes("lesson") ||
    lowered.includes("lecture") ||
    lowered.includes("practice")
  ) {
    return "-P1D";
  }
  return null;
}

/** Подпись типа события для текста будильника (ключи БД → по-русски). */
export function alarmKindLabel(kind: string | null | undefined): string {
  if (!kind) return "Занятие";
  const lowered = kind.toLowerCase().trim();
  const labels: Record<string, string> = {
    lecture: "Лекция",
    practice: "Практика",
    laboratory: "Лабораторная",
    seminar: "Семинар",
    exam: "Экзамен",
    credit: "Зачёт",
    consultation: "Консультация",
    other: "Занятие",
  };
  return labels[lowered] || kind;
}

export default alarmTriggerFs;
