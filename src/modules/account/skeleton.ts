/**
 * У-510 — каркас модуля `account`: вход, регистрация, callback, настройки,
 * данные, сессии, Telegram (архитектурная прожарка, 7.3).
 *
 * Только чистые данные: семь частей модуля, где каждая лежит СЕЙЧАС и куда
 * переедет. Тест `__tests__/account-module-skeleton.test.tsx` проверяет, что
 * все пути существуют, поэтому каркас не разойдётся с деревом файлов.
 *
 * Ничего не импортирует из UI и сети: файл безопасен и для клиента, и для теста.
 */

export type AccountModulePartId =
  | "login"
  | "register"
  | "callback"
  | "settings"
  | "data"
  | "sessions"
  | "telegram";

/** Одна часть модуля `account`. */
export interface AccountModulePart {
  id: AccountModulePartId;
  title: string;
  summary: string;
  /** Где часть живёт СЕЙЧАС (пути от корня репозитория). */
  paths: readonly string[];
  /** Целевой путь каркаса после переноса. */
  target: string;
  migrated: boolean;
}

/** Семь частей модуля `account` (У-510). */
export const ACCOUNT_MODULE_PARTS: readonly AccountModulePart[] = [
  {
    id: "login",
    title: "Вход",
    summary: "Страница входа, модель формы и способы входа (пароль, Google, Telegram).",
    paths: [
      "src/app/login/page.tsx",
      "src/components/auth/loginModel.ts",
      "src/components/auth/useLoginForm.ts",
    ],
    target: "src/modules/account/login/",
    migrated: false,
  },
  {
    id: "register",
    title: "Регистрация",
    summary: "Страница создания аккаунта и её проверки.",
    paths: ["src/app/register/page.tsx"],
    target: "src/modules/account/register/",
    migrated: false,
  },
  {
    id: "callback",
    title: "Callback и сессия",
    summary: "Возврат после OAuth/подтверждения и хранение сессии на клиенте.",
    paths: ["src/app/auth/callback/page.tsx", "src/lib/auth/session.ts"],
    target: "src/modules/account/callback/",
    migrated: false,
  },
  {
    id: "settings",
    title: "Настройки",
    summary: "Единая страница настроек и якоря её секций.",
    paths: ["src/app/settings/page.tsx", "src/components/settings/SettingsAnchors.tsx"],
    target: "src/modules/account/settings/",
    migrated: false,
  },
  {
    id: "data",
    title: "Данные аккаунта",
    summary: "Экспорт и удаление своих данных — отдельная страница настроек.",
    paths: [
      "src/app/settings/data/page.tsx",
      "src/components/settings/DataExportCard.tsx",
      "src/components/settings/DataDeletionCard.tsx",
    ],
    target: "src/modules/account/data/",
    migrated: false,
  },
  {
    id: "sessions",
    title: "Сессии и устройства",
    summary: "Активные устройства, провайдер входа и обновление сессии.",
    paths: [
      "src/components/settings/ActiveDevices.tsx",
      "src/components/auth/AuthProvider.tsx",
      "src/lib/auth/session.ts",
    ],
    target: "src/modules/account/sessions/",
    migrated: false,
  },
  {
    id: "telegram",
    title: "Telegram",
    summary: "Привязка Telegram к аккаунту и вход через Telegram.",
    paths: [
      "src/components/settings/TelegramCard.tsx",
      "src/components/auth/LoginMethodsPanel.tsx",
    ],
    target: "src/modules/account/telegram/",
    migrated: false,
  },
];

/** Часть каркаса по id; неизвестный id → undefined. */
export function getAccountModulePart(id: AccountModulePartId): AccountModulePart | undefined {
  return ACCOUNT_MODULE_PARTS.find((part) => part.id === id);
}

/** Сводка каркаса: сколько частей всего и сколько уже в модуле. */
export function accountModuleCoverage(): {
  total: number;
  migrated: number;
  pending: AccountModulePartId[];
} {
  const pending = ACCOUNT_MODULE_PARTS.filter((part) => !part.migrated).map((part) => part.id);
  return {
    total: ACCOUNT_MODULE_PARTS.length,
    migrated: ACCOUNT_MODULE_PARTS.length - pending.length,
    pending,
  };
}
