/**
 * Один список разделов сайта для десктопа и телефона (У-107/У-108, У-321).
 *
 * Пункты и подписи теперь заданы в едином манифесте
 * `src/lib/navigation-manifest.ts`; здесь — только иконки и прежние имена
 * экспортов для компонентов и тестов:
 * `PRIMARY_NAV` — четыре частых раздела (они же четыре кнопки снизу),
 * `MORE_NAV` и `ACCOUNT_NAV` — остальное, что раскрывается в «Ещё» с
 * поиском по названиям.
 *
 * moduleKey — раздел из реестра Access Control: без выданного доступа пункт
 * скрывается, а сервер не отдаёт данные раздела даже при прямом URL.
 */
import type { LucideIcon } from "lucide-react";
import {
  Home,
  Calendar,
  BookOpen,
  Sparkles,
  Users,
  Search,
  Landmark,
  Wrench,
  Layers,
  ClipboardList,
  ListChecks,
  Settings,
  Bell,
  Bookmark,
  HelpCircle,
  Info,
  LayoutDashboard,
  Folders,
  Blocks,
  Zap,
} from "lucide-react";
import {
  NAV_MANIFEST,
  navItemsByGroup,
  type NavManifestItem,
} from "@/lib/navigation-manifest";

export type SiteNavItem = NavManifestItem & {
  icon: LucideIcon;
  /** Совместимость со старыми фильтрами ролей (выводится из `roles`). */
  adminOnly?: boolean;
  teacherOnly?: boolean;
  starostaOnly?: boolean;
};

/** Иконка на каждый адрес манифеста; манифест без React, поэтому здесь. */
const NAV_ICONS: Readonly<Record<string, LucideIcon>> = {
  "/": Home,
  "/schedule": Calendar,
  "/subjects": BookOpen,
  "/study": Sparkles,
  "/tests": ListChecks,
  "/community": Users,
  "/homework": ClipboardList,
  "/search": Search,
  "/library": BookOpen,
  "/mentor": BookOpen,
  "/university": Landmark,
  "/tools": Wrench,
  "/workspaces": Folders,
  "/apps": Blocks,
  "/automation": Zap,
  "/workshop": Layers,
  "/attestations": ClipboardList,
  "/teacher": ClipboardList,
  "/group": Users,
  "/notifications": Bell,
  "/settings": Settings,
  "/changelog": Sparkles,
  "/bookmarks": Bookmark,
  "/help": HelpCircle,
  "/about": Info,
  "/tech": Layers,
  "/admin": LayoutDashboard,
};

function toSiteNavItem(item: NavManifestItem): SiteNavItem {
  const icon = NAV_ICONS[item.href];
  if (!icon) throw new Error(`Нет иконки для пункта навигации ${item.href}`);
  return {
    ...item,
    icon,
    // adminOnly — только «чисто админский» пункт (не teacher+admin).
    adminOnly: item.roles?.length === 1 && item.roles[0] === "admin",
    teacherOnly: item.roles?.includes("teacher") ?? false,
    starostaOnly: item.roles?.includes("starosta") ?? false,
  };
}

/** Четыре главных раздела: они же — нижняя навигация на телефоне. */
export const PRIMARY_NAV: SiteNavItem[] = navItemsByGroup("primary").map(toSiteNavItem);

/** Второстепенные разделы — раскрываются в «Ещё». */
export const MORE_NAV: SiteNavItem[] = navItemsByGroup("more").map(toSiteNavItem);

/** Служебные и личные разделы — низ бокового меню и «Ещё» на телефоне. */
export const ACCOUNT_NAV: SiteNavItem[] = navItemsByGroup("account").map(toSiteNavItem);

/** Все href'ы навигации — для инвариант-теста «пункт меню = существующий маршрут». */
export const SITE_NAV_HREFS: string[] = NAV_MANIFEST.map((item) => item.href);

/** Фильтр доступа по выданным разделам; `keys === null` — доступ ещё не посчитан. */
export function filterByAccess<T extends { moduleKey?: string }>(items: readonly T[], keys: Set<string> | null): T[] {
  return keys ? items.filter((item) => !item.moduleKey || keys.has(item.moduleKey)) : [...items];
}

/** Поиск по названию пункта — общий для «Ещё» на обеих платформах. */
export function filterByQuery<T extends { label: string; short?: string }>(items: readonly T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...items];
  return items.filter((item) => `${item.label} ${item.short ?? ""}`.toLowerCase().includes(needle));
}
