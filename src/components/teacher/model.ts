import {
  BookOpen,
  ClipboardList,
  FileUp,
  FlaskConical,
  Lightbulb,
  UsersRound,
} from "lucide-react";

export type Draft = { grade: string; comment: string };
export type Tab = "roster" | "queue" | "tests" | "create" | "publications" | "mnemonics";

export const TABS: Array<{ id: Tab; label: string; icon: typeof UsersRound }> = [
  { id: "roster", label: "Группы и студенты", icon: UsersRound },
  { id: "queue", label: "Работы на проверку", icon: ClipboardList },
  { id: "tests", label: "Тесты и назначения", icon: FlaskConical },
  { id: "create", label: "Создать тест", icon: FileUp },
  { id: "publications", label: "Публикации и редактор", icon: BookOpen },
  { id: "mnemonics", label: "Мнемоники", icon: Lightbulb },
];

export type TestCoverage = {
  targeted: number;
  completed: number;
  /** Процент охвата; null — если считать нечего или данные несогласованы. */
  percent: number | null;
  /** Сдали больше, чем было назначено: дубли студентов/попыток в выборке. */
  inconsistent: boolean;
};

/**
 * Охват тестирований по сумме назначений. Сервер отдаёт `completed` числом
 * студентов, но старые/смешанные выборки присылали число попыток: 3 сдачи на
 * 1 назначенного студента — это не «300% охвата», а дефект данных. Такой
 * случай помечаем, а не обрезаем процент до 100 (B-037).
 */
export function testCoverage(
  assignments: Array<{ students_targeted?: number | null; completed?: number | null }>,
): TestCoverage {
  let targeted = 0;
  let completed = 0;
  for (const item of assignments) {
    targeted += Math.max(0, Math.trunc(Number(item.students_targeted) || 0));
    completed += Math.max(0, Math.trunc(Number(item.completed) || 0));
  }
  const inconsistent = targeted > 0 && completed > targeted;
  const percent = targeted > 0 && !inconsistent ? Math.round((completed / targeted) * 100) : null;
  return { targeted, completed, percent, inconsistent };
}

export function chipStyle(kind: "ok" | "warn" | "info" | "neutral") {
  if (kind === "ok")
    return { background: "var(--status-ok-bg)", color: "var(--status-ok-fg)", borderColor: "var(--status-ok-border)" };
  if (kind === "warn")
    return { background: "var(--status-warn-bg)", color: "var(--status-warn-fg)", borderColor: "var(--status-warn-border)" };
  if (kind === "info")
    return { background: "var(--status-info-bg)", color: "var(--status-info-fg)", borderColor: "var(--status-info-border)" };
  return { background: "var(--status-neutral-bg)", color: "var(--status-neutral-fg)", borderColor: "var(--status-neutral-border)" };
}
