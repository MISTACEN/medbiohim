/**
 * Единый манифест навигации сайта (У-321).
 *
 * До этого пункты меню жили в нескольких местах: три массива в
 * `nav-config.ts`, отдельные «учительские» списки внутри `Sidebar.tsx` и
 * `MobileNav.tsx`, а также карта ИА в `navigation-map.ts`. Теперь источник
 * один — этот манифест:
 *
 *  - `href`        — адрес раздела;
 *  - `label`       — подпись (одна на десктоп и телефон);
 *  - `mobile`      — показывать ли пункт в мобильной навигации («внизу» или
 *                    в листе «Ещё»);
 *  - `roles`       — кому виден пункт (нет поля — виден всем); `starosta`
 *                    проверяется по `groupRole`, остальные — по `role`;
 *  - `group`       — `primary` (четыре главных раздела внизу/вверху),
 *                    `more` («Ещё» со второго уровня) или `account` (личное);
 *  - `deprecatedAt`— дата, когда пункт признан устаревшим (у живых нет).
 *
 * Модуль без React и иконок: иконки и обратная совместимость экспортов
 * (`SiteNavItem`, `PRIMARY_NAV`, …) остаются в `components/layout/nav-config.ts`.
 */

export type NavGroup = "primary" | "more" | "account";

export type NavRole = "student" | "teacher" | "moderator" | "admin" | "starosta";

export type NavManifestItem = {
  href: string;
  label: string;
  /** Показывать в мобильной навигации (нижняя лента / лист «Ещё»). */
  mobile: boolean;
  /** Кому доступен пункт; отсутствие — всем. */
  roles?: readonly NavRole[];
  group: NavGroup;
  /** Дата снятия пункта с навигации (ISO), у живых пунктов отсутствует. */
  deprecatedAt?: string;
  /** Короткая подпись для мобильной ленты и плиток. */
  short?: string;
  /** Раздел Access Control: без выданного доступа пункт скрывается. */
  moduleKey?: string;
};

export type NavViewer = {
  role?: string | null;
  groupRole?: string | null;
};

/** Единственный список пунктов навигации (У-321). */
export const NAV_MANIFEST: readonly NavManifestItem[] = [
  // Четыре главных раздела: они же — нижняя навигация на телефоне.
  { href: "/", label: "Главная", mobile: true, group: "primary" },
  { href: "/schedule", label: "Расписание", mobile: true, group: "primary", moduleKey: "schedule" },
  { href: "/subjects", label: "Предметы", mobile: true, group: "primary", moduleKey: "subjects" },
  { href: "/study", label: "Учёба", mobile: true, group: "primary" },

  // Второстепенные разделы — раскрываются в «Ещё».
  // У-114: хаб тестов /tests обязан быть в меню и на телефоне.
  { href: "/tests", label: "Тесты", mobile: true, group: "more", moduleKey: "subjects" },
  { href: "/community", label: "Сообщество", mobile: true, group: "more", moduleKey: "community" },
  { href: "/homework", label: "Домашние задания", short: "ДЗ", mobile: true, group: "more" },
  { href: "/search", label: "Поиск", mobile: true, group: "more", moduleKey: "search" },
  { href: "/library", label: "Библиотека", mobile: true, group: "more", moduleKey: "library" },
  { href: "/mentor", label: "PdfMentor", mobile: true, group: "more" },
  { href: "/university", label: "Вуз и ЕИОС", mobile: true, group: "more", moduleKey: "university" },
  { href: "/tools", label: "Инструменты", mobile: true, group: "more" },
  { href: "/workshop", label: "Мастерская", mobile: true, group: "more", moduleKey: "workshop" },
  { href: "/attestations", label: "Аттестации", mobile: true, group: "more", moduleKey: "attestations" },

  // Служебные и личные разделы — низ бокового меню и «Ещё» на телефоне.
  {
    href: "/teacher",
    label: "Кабинет преподавателя",
    short: "Кабинет",
    mobile: true,
    group: "account",
    roles: ["teacher", "admin"],
  },
  {
    href: "/group",
    label: "Кабинет старосты",
    mobile: true,
    group: "account",
    roles: ["starosta"],
    moduleKey: "group",
  },
  { href: "/notifications", label: "Уведомления", mobile: true, group: "account" },
  { href: "/settings", label: "Настройки", short: "Профиль", mobile: true, group: "account" },
  { href: "/changelog", label: "Что нового", mobile: true, group: "account" },
  { href: "/bookmarks", label: "Закладки", mobile: true, group: "account" },
  // Рабочие пространства: личные/учебные/групповые (OS-PERSONAL-SPACE, pack-268).
  { href: "/workspaces", label: "Пространства", mobile: true, group: "account" },
  // Мини-приложения: конструктор экранов из готовых блоков (OS-APP-CONSTRUCTOR).
  { href: "/apps", label: "Приложения", mobile: true, group: "account" },
  // Автоматизации: личные правила «триггер → условие → действие» (OS-AUTOMATION, этап 2).
  { href: "/automation", label: "Автоматизации", mobile: true, group: "account" },
  { href: "/help", label: "Помощь", mobile: true, group: "account" },
  { href: "/about", label: "О проекте", mobile: true, group: "account" },
  { href: "/tech", label: "Как устроен сайт", mobile: true, group: "account" },
  { href: "/admin", label: "Админ", mobile: true, group: "account", roles: ["admin"] },
];

/** Пункты одной группы в порядке манифеста. */
export function navItemsByGroup(group: NavGroup): NavManifestItem[] {
  return NAV_MANIFEST.filter((item) => item.group === group);
}

/** Пункт манифеста по адресу (без query и якоря). */
export function navItemByHref(href: string): NavManifestItem | undefined {
  const path = String(href ?? "").split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  const item = NAV_MANIFEST.find((candidate) => candidate.href === path);
  if (item) return item;
  return NAV_MANIFEST.find((candidate) => candidate.href === href);
}

/** Все пункты, которые показываются на телефоне. */
export function mobileNavItems(): NavManifestItem[] {
  return NAV_MANIFEST.filter((item) => item.mobile);
}

/**
 * Виден ли пункт конкретному пользователю по ролям.
 * `starosta` — это `groupRole`, остальные роли — `role`.
 * Пункт без `roles` виден всем (доступ по разделам режет `filterByAccess`).
 */
export function canSeeNavItem(item: Pick<NavManifestItem, "roles">, viewer: NavViewer | null | undefined): boolean {
  if (!item.roles || item.roles.length === 0) return true;
  const role = viewer?.role ?? "";
  const groupRole = viewer?.groupRole ?? "";
  return item.roles.some((allowed) =>
    allowed === "starosta" ? groupRole === "starosta" : role === allowed,
  );
}
