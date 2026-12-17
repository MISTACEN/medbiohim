/**
 * У-514 — каркас модуля `notifications`: транспорты (in-app, e-mail,
 * Telegram), шаблоны, outbox.
 *
 * Чистые данные о частях модуля: где каждая живёт СЕЙЧАС и куда переедет
 * (docs/architecture/MODULE-ARCHITECTURE.md). Тест
 * `__tests__/notifications-module-skeleton.test.tsx` проверяет, что пути
 * существуют, а честные пробелы (`planned: true`, пустые paths) видны в
 * сводке. По аудиту: «Уведомления» обещают больше, чем есть — заявка старосты
 * уходит в in-app строку, e-mail транспорта и outbox нет (B-175).
 */

export type NotificationsModulePartId =
  | "in-app"
  | "telegram"
  | "admin-telegram"
  | "settings"
  | "templates"
  | "outbox"
  | "email"
  | "api-client";

/** Одна часть модуля `notifications`. */
export interface NotificationsModulePart {
  id: NotificationsModulePartId;
  title: string;
  summary: string;
  /** Где часть живёт СЕЙЧАС (пути от корня репозитория); у планируемых — пусто. */
  paths: readonly string[];
  /** Куда переедет после переноса в модуль. */
  target: string;
  migrated: boolean;
  /** Часть ещё не написана (проектируется) — путей может не быть. */
  planned?: boolean;
}

/** Восемь частей модуля `notifications` (У-514). */
export const NOTIFICATIONS_MODULE_PARTS: readonly NotificationsModulePart[] = [
  {
    id: "in-app",
    title: "In-app уведомления",
    summary: "Центр уведомлений /notifications, счётчик непрочитанного и запись в таблицу notifications.",
    paths: [
      "src/app/notifications/page.tsx",
      "src/components/notifications/NotificationsCenter.tsx",
      "src/lib/api/notifications.ts",
      "workers/api/src/routes/notifications.ts",
      "workers/api/src/routes/staff/05-notifications.ts",
    ],
    target: "src/modules/notifications/in-app/",
    migrated: false,
  },
  {
    id: "telegram",
    title: "Telegram-транспорт",
    summary: "Бот, дайджесты, ingest, привязка аккаунта и настройки Telegram в воркере.",
    paths: [
      "workers/api/src/routes/telegram.ts",
      "workers/api/src/routes/telegram-digest.ts",
      "workers/api/src/routes/telegram-ingest.ts",
      "workers/api/src/routes/telegram-trainer.ts",
      "workers/api/src/routes/settings/03-telegram.ts",
      "workers/api/src/routes/settings/telegram.ts",
      "workers/api/src/routes/auth/02-telegram.ts",
      "workers/api/src/lib/telegram-classify.ts",
      "workers/api/src/lib/telegram-drafts.ts",
      "workers/api/src/lib/telegram-widget.ts",
    ],
    target: "src/modules/notifications/telegram/",
    migrated: false,
  },
  {
    id: "admin-telegram",
    title: "Админка Telegram",
    summary: "Панель администратора: чаты, черновики, сообщения и подтверждение публикаций.",
    paths: [
      "src/app/admin/telegram/page.tsx",
      "src/components/admin/panels/TelegramPanel.tsx",
      "src/components/admin/panels/TelegramDrafts.tsx",
      "src/components/admin/panels/TelegramChats.tsx",
      "src/components/admin/panels/TelegramMessages.tsx",
      "src/components/admin/panels/useTelegramPanel.ts",
      "workers/api/src/routes/admin/telegram.ts",
    ],
    target: "src/modules/notifications/admin/",
    migrated: false,
  },
  {
    id: "settings",
    title: "Настройки уведомлений",
    summary: "Карточки «Уведомления» и «Telegram» на странице /settings.",
    paths: [
      "src/app/settings/page.tsx",
      "src/components/settings/NotificationsCard.tsx",
      "src/components/settings/TelegramCard.tsx",
    ],
    target: "src/modules/notifications/settings/",
    migrated: false,
  },
  {
    id: "templates",
    title: "Шаблоны сообщений",
    summary: "Тексты уведомлений пока инлайновые: строки в notifyUser/notifyManagers и черновики Telegram; отдельного реестра шаблонов нет.",
    paths: [
      "workers/api/src/routes/staff/shared.ts",
      "workers/api/src/lib/telegram-drafts.ts",
    ],
    target: "src/modules/notifications/templates/",
    migrated: false,
  },
  {
    id: "outbox",
    title: "Outbox-очередь",
    summary: "Очереди исходящих нет: in-app уведомление пишется строкой в notifications, Telegram отправляет синхронно. Нужны таблица outbox, статусы и повторная доставка.",
    paths: [],
    target: "src/modules/notifications/outbox/",
    migrated: false,
    planned: true,
  },
  {
    id: "email",
    title: "E-mail транспорт",
    summary: "Транспорта e-mail нет: в системе только in-app и Telegram; нужны провайдер, шаблоны писем и отписка.",
    paths: [],
    target: "src/modules/notifications/email/",
    migrated: false,
    planned: true,
  },
  {
    id: "api-client",
    title: "API-клиент уведомлений",
    summary: "Клиентские вызовы endpoints.staff.notifications и реестр путей endpoints.ts.",
    paths: ["src/lib/api/notifications.ts", "src/lib/endpoints.ts"],
    target: "src/modules/notifications/api/",
    migrated: false,
  },
];

/** Часть каркаса по id; неизвестный id → undefined. */
export function getNotificationsModulePart(id: NotificationsModulePartId): NotificationsModulePart | undefined {
  return NOTIFICATIONS_MODULE_PARTS.find((part) => part.id === id);
}

/** Сводка каркаса: сколько частей всего, сколько перенесено и какие ещё не написаны. */
export function notificationsModuleCoverage(): {
  total: number;
  migrated: number;
  planned: NotificationsModulePartId[];
  pending: NotificationsModulePartId[];
} {
  const pending = NOTIFICATIONS_MODULE_PARTS.filter((part) => !part.migrated).map((part) => part.id);
  const planned = NOTIFICATIONS_MODULE_PARTS.filter((part) => part.planned).map((part) => part.id);
  return {
    total: NOTIFICATIONS_MODULE_PARTS.length,
    migrated: NOTIFICATIONS_MODULE_PARTS.length - pending.length,
    planned,
    pending,
  };
}
