/**
 * У-512 — каркас модуля `homework`: ДЗ, задания, сдача, проверка.
 *
 * Чистые данные о частях модуля: где каждая живёт СЕЙЧАС и куда переедет
 * (docs/architecture/MODULE-ARCHITECTURE.md). Тест
 * `__tests__/homework-module-skeleton.test.tsx` проверяет, что пути существуют.
 * Болевые точки, зафиксированные аудитом: два места для ДЗ (`/homework` и
 * `/schedule`), два термина в API (`homework` и `assignments`) и отсутствие
 * правки ответа после сдачи (B-161).
 */

export type HomeworkModulePartId =
  | "screen"
  | "assignments"
  | "schedule-embed"
  | "submit-grade"
  | "sync"
  | "api-client";

/** Одна часть модуля `homework`. */
export interface HomeworkModulePart {
  id: HomeworkModulePartId;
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

/** Шесть частей модуля `homework` (У-512). */
export const HOMEWORK_MODULE_PARTS: readonly HomeworkModulePart[] = [
  {
    id: "screen",
    title: "Экран ДЗ",
    summary: "Страница /homework: карточка ДЗ, модель и загрузка данных.",
    paths: [
      "src/app/homework/page.tsx",
      "src/components/homework/HomeworkCard.tsx",
      "src/components/homework/model.ts",
      "src/components/homework/useHomeworkData.ts",
    ],
    target: "src/modules/homework/ui/",
    migrated: false,
  },
  {
    id: "assignments",
    title: "Задания (assignments)",
    summary: "Второй термин того же домена: /assignments, секции в предмете/обучении и у преподавателя.",
    paths: [
      "src/app/assignments/page.tsx",
      "src/components/learning/AssignmentsSection.tsx",
      "src/components/subjects/SubjectAssignments.tsx",
      "src/components/teacher/TestAssignments.tsx",
    ],
    target: "src/modules/homework/assignments/",
    migrated: false,
  },
  {
    id: "schedule-embed",
    title: "ДЗ внутри расписания",
    summary: "Планировщик и биты ДЗ в расписании — второе место для одной сущности.",
    paths: [
      "src/components/schedule/HomeworkPlanner.tsx",
      "src/components/schedule/HomeworkBits.tsx",
    ],
    target: "src/modules/homework/ui/schedule-embed/",
    migrated: false,
  },
  {
    id: "submit-grade",
    title: "Сдача и проверка",
    summary: "Создание, сдача, правка и проверка ДЗ: воркер-роуты homework и submissions.",
    paths: [
      "workers/api/src/routes/homework.ts",
      "workers/api/src/routes/homework/02-submit.ts",
      "workers/api/src/routes/homework/03-submissions.ts",
      "workers/api/src/routes/submissions.ts",
      "workers/api/src/routes/teacher/assignments.ts",
    ],
    target: "workers/api/src/modules/homework/",
    migrated: false,
  },
  {
    id: "sync",
    title: "Синхронизация и напоминания",
    summary: "Дедупликация, напоминания, синхронизация ДЗ и админ-паритет/проверка.",
    paths: [
      "workers/api/src/routes/assignments.ts",
      "workers/api/src/routes/admin-parity/homeworks.ts",
      "workers/api/src/routes/admin/preparation-submissions.ts",
      "workers/api/src/lib/homework-dedup.ts",
      "workers/api/src/lib/homework-reminders.ts",
      "workers/api/src/lib/homework-sync.ts",
    ],
    target: "workers/api/src/modules/homework/",
    migrated: false,
  },
  {
    id: "api-client",
    title: "API-клиент ДЗ",
    summary: "Клиентские вызовы endpoints.homeworks и единственный реестр путей endpoints.ts.",
    paths: ["src/lib/api/homeworks.ts", "src/lib/endpoints.ts"],
    target: "src/modules/homework/api/",
    migrated: false,
  },
];

/** Часть каркаса по id; неизвестный id → undefined. */
export function getHomeworkModulePart(id: HomeworkModulePartId): HomeworkModulePart | undefined {
  return HOMEWORK_MODULE_PARTS.find((part) => part.id === id);
}

/** Сводка каркаса: сколько частей всего и сколько уже в модуле. */
export function homeworkModuleCoverage(): { total: number; migrated: number; pending: HomeworkModulePartId[] } {
  const pending = HOMEWORK_MODULE_PARTS.filter((part) => !part.migrated).map((part) => part.id);
  return {
    total: HOMEWORK_MODULE_PARTS.length,
    migrated: HOMEWORK_MODULE_PARTS.length - pending.length,
    pending,
  };
}
