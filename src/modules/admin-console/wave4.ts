/**
 * У-458 — волна 4 «Админка»: план работ модуля `admin-console`.
 *
 * Источник — «Модульная карта» §6 (волна 4: nav из манифеста, B-175/181/183,
 * health-экран) и «Архитектурная прожарка» §8. Здесь план как данные: шаг,
 * часть модуля, статус, приёмка и файлы-доказательства. Тест
 * `__tests__/wave4-plan.test.tsx` проверяет, что доказательства существуют,
 * порядок шагов цел, а «сделано» не врёт о несуществующих файлах.
 *
 * План не запускает работы и ничего не меняет: это карта волны.
 */

export type Wave4Status = "done" | "planned";

export interface Wave4Step {
  id: string;
  /** Номер шага внутри волны, с 1. */
  order: number;
  /** Часть модуля admin-console (или admin для health-экрана). */
  part: string;
  title: string;
  /** Что делаем — одна строка. */
  summary: string;
  status: Wave4Status;
  /** Как принимаем: проверяемое условие, а не «стало лучше». */
  acceptance: string;
  /** Файлы, по которым видно текущее состояние шага. */
  evidence: readonly string[];
}

export const ADMIN_CONSOLE_WAVE4: readonly Wave4Step[] = [
  {
    id: "nav-manifest",
    order: 1,
    part: "nav",
    title: "Навигация из манифеста",
    summary: "Один манифест разделов и пунктов меню вместо литералов в AdminNav.",
    status: "done",
    acceptance:
      "ADMIN_NAV_MANIFEST совпадает с ADMIN_SECTIONS по разделам, href, подписям, описаниям и strictAdmin; дублей href нет.",
    evidence: [
      "src/modules/admin-console/nav-manifest.ts",
      "src/components/admin/AdminNav.tsx",
      "src/modules/admin-console/__tests__/b175-moderation-mount.test.tsx",
    ],
  },
  {
    id: "moderation-mount",
    order: 2,
    part: "panels",
    title: "ModerationPanel и заявки старост смонтированы",
    summary: "Вкладка «Запросы старост и фиксы» на /admin/moderation показывает панель и её заявки.",
    status: "done",
    acceptance:
      "Страница /admin/moderation рендерит ModerationHub, вкладка fixes — ModerationPanel, панель — ModerationRequests; пункт меню один.",
    evidence: [
      "src/app/admin/moderation/page.tsx",
      "src/components/admin/ModerationHub.tsx",
      "src/components/admin/panels/ModerationPanel.tsx",
      "src/components/admin/panels/ModerationRequests.tsx",
    ],
  },
  {
    id: "tables-pagination",
    order: 3,
    part: "tables",
    title: "Серверная пагинация таблиц",
    summary: "Тяжёлые списки (вопросы тестов, карточки) грузят страницу, а не всю таблицу (B-183).",
    status: "planned",
    acceptance:
      "«Вопросы тестов» делают один запрос первой страницы и догружают по кнопке; «0 записей» не показывается до ответа.",
    evidence: [
      "src/components/ui/DataTable.tsx",
      "src/components/admin/tests-hub/TestQuestionsTable.tsx",
    ],
  },
  {
    id: "rights-single-rule",
    order: 4,
    part: "rights",
    title: "Одно правило прав для меню и страницы",
    summary: "strictAdmin пункта меню и гейт страницы читают один список ролей.",
    status: "planned",
    acceptance:
      "Пункт с strictAdmin скрыт у не-админа и страница отдаёт отказ той же проверкой; расхождений «меню видно — страница 403» нет.",
    evidence: [
      "src/lib/admin/access.ts",
      "src/components/admin/AdminGate.tsx",
      "src/components/admin/panels/AccessPanel.tsx",
    ],
  },
  {
    id: "health-screen",
    order: 5,
    part: "health",
    title: "Экран здоровья из манифестов модулей",
    summary: "Статус модуля (ok / degraded / missing): маршрут, данные, панель смонтирована.",
    status: "planned",
    acceptance:
      "Экран показывает список модулей со статусом и ловит класс B-175 (панель не смонтирована) без ручной проверки.",
    evidence: [
      "src/components/admin/SystemHealth.tsx",
      "src/components/admin/panels/healthStatus.ts",
      "src/modules/admin/skeleton.ts",
    ],
  },
];

/** Статусы волны: сколько шагов сделано и сколько впереди. */
export function adminConsoleWave4Summary(): {
  total: number;
  done: string[];
  planned: string[];
} {
  const done = ADMIN_CONSOLE_WAVE4.filter((step) => step.status === "done").map((step) => step.id);
  const planned = ADMIN_CONSOLE_WAVE4.filter((step) => step.status === "planned").map((step) => step.id);
  return { total: ADMIN_CONSOLE_WAVE4.length, done, planned };
}
