/**
 * У-457 — каркас модуля `admin-console`: навигация, панели, таблицы, права,
 * аудит (модульная карта, кандидат M03).
 *
 * Только чистые данные: пять частей, где они лежат СЕЙЧАС и куда переедут.
 * Тест `__tests__/admin-console-skeleton.test.tsx` проверяет существование
 * путей, поэтому каркас не расходится с деревом файлов.
 *
 * Навигация уже описана манифестом (`nav-manifest.ts`) — это первый шаг
 * волны 4 (`wave4.ts`).
 */

export type AdminConsolePartId = "nav" | "panels" | "tables" | "rights" | "audit";

/** Одна часть модуля `admin-console`. */
export interface AdminConsolePart {
  id: AdminConsolePartId;
  title: string;
  summary: string;
  /** Где часть живёт СЕЙЧАС (пути от корня репозитория). */
  paths: readonly string[];
  /** Целевой путь каркаса после переноса. */
  target: string;
  migrated: boolean;
}

/** Пять частей модуля `admin-console` (У-457). */
export const ADMIN_CONSOLE_MODULE_PARTS: readonly AdminConsolePart[] = [
  {
    id: "nav",
    title: "Навигация",
    summary: "Меню админки из одного манифеста: разделы, маршруты, подписи, права.",
    paths: [
      "src/components/admin/AdminNav.tsx",
      "src/components/admin/AdminSearch.tsx",
      "src/modules/admin-console/nav-manifest.ts",
    ],
    target: "src/modules/admin-console/nav/",
    migrated: false,
  },
  {
    id: "panels",
    title: "Панели",
    summary: "Рабочие панели разделов: модерация, пользователи, доступы, манифесты.",
    paths: [
      "src/components/admin/panels/ModerationPanel.tsx",
      "src/components/admin/ModerationHub.tsx",
      "src/components/admin/panels/UsersPanel.tsx",
    ],
    target: "src/modules/admin-console/panels/",
    migrated: false,
  },
  {
    id: "tables",
    title: "Таблицы",
    summary: "Таблицы списков с серверной пагинацией и честными состояниями загрузки.",
    paths: [
      "src/components/ui/DataTable.tsx",
      "src/components/admin/tests-hub/TestQuestionsTable.tsx",
      "src/components/admin/panels/AuditDiffTable.tsx",
    ],
    target: "src/modules/admin-console/tables/",
    migrated: false,
  },
  {
    id: "rights",
    title: "Права",
    summary: "Единое правило «кто видит раздел»: admin-only пункты и гейт страницы.",
    paths: [
      "src/lib/admin/access.ts",
      "src/components/admin/AdminGate.tsx",
      "src/components/admin/panels/AccessPanel.tsx",
    ],
    target: "src/modules/admin-console/rights/",
    migrated: false,
  },
  {
    id: "audit",
    title: "Аудит",
    summary: "Журнал изменений: человеческие имена объектов, diff и откат к версии.",
    paths: [
      "src/app/admin/audit/page.tsx",
      "src/components/admin/panels/AuditPanel.tsx",
      "src/components/admin/panels/AuditDiffTable.tsx",
    ],
    target: "src/modules/admin-console/audit/",
    migrated: false,
  },
];

/** Часть каркаса по id; неизвестный id → undefined. */
export function getAdminConsolePart(id: AdminConsolePartId): AdminConsolePart | undefined {
  return ADMIN_CONSOLE_MODULE_PARTS.find((part) => part.id === id);
}

/** Сводка каркаса: сколько частей всего и сколько уже в модуле. */
export function adminConsoleCoverage(): {
  total: number;
  migrated: number;
  pending: AdminConsolePartId[];
} {
  const pending = ADMIN_CONSOLE_MODULE_PARTS.filter((part) => !part.migrated).map((part) => part.id);
  return {
    total: ADMIN_CONSOLE_MODULE_PARTS.length,
    migrated: ADMIN_CONSOLE_MODULE_PARTS.length - pending.length,
    pending,
  };
}
