/**
 * У-454 — каркас модуля `admin`: манифест, оболочка, таблица, форма, здоровье.
 *
 * Здесь только чистые данные: какие пять частей составляют модуль, где каждая
 * лежит СЕЙЧАС и куда переедет (этап A из docs/architecture/MODULE-ARCHITECTURE.md,
 * волна 4 — «Админка»). Тест
 * `__tests__/admin-module-skeleton.test.tsx` проверяет, что все пути
 * существуют, поэтому «каркас» не разойдётся с деревом файлов.
 *
 * Ничего не импортирует из UI и сети: файл безопасен и для клиента, и для теста.
 */

export type AdminModulePartId = "manifest" | "shell" | "table" | "form" | "health";

/** Одна часть модуля `admin`. */
export interface AdminModulePart {
  id: AdminModulePartId;
  /** Человеческое название части (по-русски). */
  title: string;
  /** Что делает часть — одна строка, без деталей. */
  summary: string;
  /** Где часть живёт СЕЙЧАС (пути от корня репозитория). */
  paths: readonly string[];
  /** Куда переедет после переноса в модуль (целевой путь каркаса). */
  target: string;
  /** Перенесена ли часть в `src/modules/admin` уже сейчас. */
  migrated: boolean;
}

/**
 * Пять частей модуля `admin` (У-454, «Прожарка» 7.3: manifest, shell, table,
 * form, health). До переноса всё остаётся на старых местах — каркас это
 * фиксирует, а не притворяется, что перенос сделан.
 */
export const ADMIN_MODULE_PARTS: readonly AdminModulePart[] = [
  {
    id: "manifest",
    title: "Манифест админки",
    summary: "Один список разделов, маршрутов, подписей и прав для меню, поиска и плиток.",
    paths: [
      "src/components/admin/AdminNav.tsx",
      "src/components/admin/AdminBreadcrumbs.tsx",
      "src/components/admin/AdminSearch.tsx",
    ],
    target: "src/modules/admin/manifest/",
    migrated: false,
  },
  {
    id: "shell",
    title: "Оболочка",
    summary: "Каркас страницы админки: доступ, шапка, хлебные крошки и точки входа.",
    paths: [
      "src/app/admin/layout.tsx",
      "src/components/admin/AdminGate.tsx",
      "src/components/admin/AdminBreadcrumbs.tsx",
    ],
    target: "src/modules/admin/shell/",
    migrated: false,
  },
  {
    id: "table",
    title: "Таблицы",
    summary: "Общая таблица со страницами, пустым состоянием и скелетоном вместо «0 записей».",
    paths: [
      "src/components/ui/DataTable.tsx",
      "src/components/admin/panels/AuditDiffTable.tsx",
      "src/components/admin/tests-hub/TestQuestionsTable.tsx",
    ],
    target: "src/modules/admin/table/",
    migrated: false,
  },
  {
    id: "form",
    title: "Формы",
    summary: "Формы правок админки: выдача доступа, назначение преподавателей, правка полей.",
    paths: [
      "src/components/admin/panels/AccessGrantForm.tsx",
      "src/components/admin/panels/TeachersAssignmentForm.tsx",
    ],
    target: "src/modules/admin/form/",
    migrated: false,
  },
  {
    id: "health",
    title: "Здоровье",
    summary: "Экран здоровья: человеческие статусы backend вместо сырого JSON.",
    paths: [
      "src/components/admin/SystemHealth.tsx",
      "src/components/admin/panels/healthStatus.ts",
    ],
    target: "src/modules/admin/health/",
    migrated: false,
  },
];

/** Часть каркаса по id; неизвестный id → undefined. */
export function getAdminModulePart(id: AdminModulePartId): AdminModulePart | undefined {
  return ADMIN_MODULE_PARTS.find((part) => part.id === id);
}

/** Сводка каркаса: сколько частей всего и сколько уже в модуле. */
export function adminModuleCoverage(): { total: number; migrated: number; pending: AdminModulePartId[] } {
  const pending = ADMIN_MODULE_PARTS.filter((part) => !part.migrated).map((part) => part.id);
  return {
    total: ADMIN_MODULE_PARTS.length,
    migrated: ADMIN_MODULE_PARTS.length - pending.length,
    pending,
  };
}
