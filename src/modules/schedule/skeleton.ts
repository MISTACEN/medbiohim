/**
 * У-511 — каркас модуля `schedule`: расписание, iCal, посещаемость, planner.
 *
 * Только чистые данные: какие части составляют модуль, где каждая лежит СЕЙЧАС
 * и куда переедет (docs/architecture/MODULE-ARCHITECTURE.md, §2 «Целевая схема»).
 * Тест `__tests__/schedule-module-skeleton.test.tsx` проверяет, что все пути
 * существуют, поэтому каркас не разойдётся с деревом файлов.
 *
 * Ничего не импортирует из UI и сети: файл безопасен и для клиента, и для теста.
 */

export type ScheduleModulePartId =
  | "views"
  | "state"
  | "ical"
  | "attendance"
  | "planner"
  | "admin"
  | "api-client";

/** Одна часть модуля `schedule`. */
export interface ScheduleModulePart {
  id: ScheduleModulePartId;
  /** Человеческое название части (по-русски). */
  title: string;
  /** Что делает часть — одна строка. */
  summary: string;
  /** Где часть живёт СЕЙЧАС (пути от корня репозитория). */
  paths: readonly string[];
  /** Куда переедет после переноса в модуль. */
  target: string;
  /** Перенесена ли часть в `src/modules/schedule` уже сейчас. */
  migrated: boolean;
  /** Часть ещё не написана (проектируется) — путей может не быть. */
  planned?: boolean;
}

/**
 * Семь частей модуля `schedule` (У-511).
 *
 * Самый тяжёлый узел — `useSchedulePage.ts` (22+ состояния, загрузка
 * расписания, ДЗ, отработок и посещаемости сразу), поэтому `state` выделен в
 * отдельную часть и переносится раньше представлений.
 */
export const SCHEDULE_MODULE_PARTS: readonly ScheduleModulePart[] = [
  {
    id: "views",
    title: "Представления расписания",
    summary: "Неделя, месяц, день, семестр, шапка, карточка занятия и drawer урока.",
    paths: [
      "src/components/schedule/WeekView.tsx",
      "src/components/schedule/MonthView.tsx",
      "src/components/schedule/DayView.tsx",
      "src/components/schedule/SemesterView.tsx",
      "src/components/schedule/ScheduleHeader.tsx",
      "src/components/schedule/ScheduleCard.tsx",
      "src/components/schedule/LessonDrawer.tsx",
      "src/components/schedule/model.ts",
      "src/components/schedule/utils.ts",
    ],
    target: "src/modules/schedule/ui/",
    migrated: false,
  },
  {
    id: "state",
    title: "Состояние страницы расписания",
    summary: "Композиция загрузки `useSchedulePage.ts`: расписание, ДЗ, отработки, посещаемость и 22+ состояния в одном хуке.",
    paths: ["src/app/schedule/page.tsx", "src/components/schedule/useSchedulePage.ts"],
    target: "src/modules/schedule/model/",
    migrated: false,
  },
  {
    id: "ical",
    title: "iCal-фид и импорт",
    summary: "Экспорт расписания в iCal (feed/ical/напоминания) и импорт iCal в расписание.",
    paths: [
      "src/components/schedule/IcalImportCard.tsx",
      "workers/api/src/routes/schedule-feed.ts",
      "workers/api/src/routes/schedule-ical.ts",
      "workers/api/src/lib/ical.ts",
      "workers/api/src/lib/calendar-feed.ts",
      "workers/api/src/lib/ics-alarm.ts",
    ],
    target: "src/modules/schedule/ical/",
    migrated: false,
  },
  {
    id: "attendance",
    title: "Посещаемость",
    summary: "Отметка присутствия/пропуска/болезни по занятию и её чтение вместе с расписанием.",
    paths: [
      "workers/api/src/routes/attendance.ts",
      "src/components/schedule/LessonDrawer.tsx",
    ],
    target: "src/modules/schedule/attendance/",
    migrated: false,
  },
  {
    id: "planner",
    title: "Планировщик и отработки",
    summary: "Планирование ДЗ, перенос/отработки и карточка подготовки к занятию.",
    paths: [
      "src/components/schedule/HomeworkPlanner.tsx",
      "src/components/schedule/HomeworkBits.tsx",
      "src/components/schedule/PreClassPackCard.tsx",
      "src/components/schedule/RecoveryPanel.tsx",
      "workers/api/src/routes/planner.ts",
    ],
    target: "src/modules/schedule/planner/",
    migrated: false,
  },
  {
    id: "admin",
    title: "Админ-сетка занятий",
    summary: "Редактор сетки расписания: недельный вид, модалка занятия, версии и откат.",
    paths: [
      "src/app/admin/schedule/page.tsx",
      "src/components/admin/schedule-hub/ScheduleHubPanel.tsx",
      "src/components/admin/schedule-hub/ScheduleLessonModal.tsx",
      "src/components/admin/schedule-hub/ScheduleWeekGrid.tsx",
      "src/components/admin/schedule-hub/model.ts",
      "src/components/admin/schedule-hub/useScheduleHub.ts",
      "workers/api/src/routes/admin-schedule.ts",
      "workers/api/src/routes/admin-schedule/03-save.ts",
    ],
    target: "src/modules/schedule/admin/",
    migrated: false,
  },
  {
    id: "api-client",
    title: "API-клиент расписания",
    summary: "Клиентские вызовы endpoints.schedule и единственный реестр путей endpoints.ts.",
    paths: ["src/lib/api/schedule.ts", "src/lib/endpoints.ts"],
    target: "src/modules/schedule/api/",
    migrated: false,
  },
];

/** Часть каркаса по id; неизвестный id → undefined. */
export function getScheduleModulePart(id: ScheduleModulePartId): ScheduleModulePart | undefined {
  return SCHEDULE_MODULE_PARTS.find((part) => part.id === id);
}

/** Сводка каркаса: сколько частей всего и сколько уже в модуле. */
export function scheduleModuleCoverage(): { total: number; migrated: number; pending: ScheduleModulePartId[] } {
  const pending = SCHEDULE_MODULE_PARTS.filter((part) => !part.migrated).map((part) => part.id);
  return {
    total: SCHEDULE_MODULE_PARTS.length,
    migrated: SCHEDULE_MODULE_PARTS.length - pending.length,
    pending,
  };
}
