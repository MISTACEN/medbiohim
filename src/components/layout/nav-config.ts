/**
 * Один список разделов сайта для десктопа и телефона (У-107/У-108).
 *
 * Раньше боковое меню и нижняя навигация описывали разные наборы пунктов:
 * на телефоне не было «Расписания» и «Предметов», а на десктопе — «ДЗ» и «Группы».
 * Теперь оба берут пункты отсюда: `PRIMARY_NAV` — четыре частых раздела
 * (они же четыре кнопки снизу), `MORE_NAV` и `ACCOUNT_NAV` — остальное,
 * что раскрывается в «Ещё» с поиском по названиям.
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
} from "lucide-react";

export type SiteNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  moduleKey?: string;
  /** Короткая подпись для мобильной ленты и плиток. */
  short?: string;
  adminOnly?: boolean;
  teacherOnly?: boolean;
  starostaOnly?: boolean;
};

/** Четыре главных раздела: они же — нижняя навигация на телефоне. */
export const PRIMARY_NAV: SiteNavItem[] = [
  { href: "/", label: "Главная", icon: Home },
  { href: "/schedule", label: "Расписание", icon: Calendar, moduleKey: "schedule" },
  { href: "/subjects", label: "Предметы", icon: BookOpen, moduleKey: "subjects" },
  { href: "/study", label: "Учёба", icon: Sparkles },
];

/** Второстепенные разделы — раскрываются в «Ещё». */
export const MORE_NAV: SiteNavItem[] = [
  // У-114: хаб тестов существовал (/tests), но в манифесте навигации его не
  // было — на телефоне раздел был недостижим из меню.
  { href: "/tests", label: "Тесты", icon: ListChecks, moduleKey: "tests" },
  { href: "/community", label: "Сообщество", icon: Users, moduleKey: "community" },
  // ДЗ было только в мобильном списке — при переходе на общий список пункт
  // не должен потеряться (У-107/У-108).
  { href: "/homework", label: "Домашние задания", short: "ДЗ", icon: ClipboardList },
  { href: "/search", label: "Поиск", icon: Search, moduleKey: "search" },
  { href: "/library", label: "Библиотека", icon: BookOpen, moduleKey: "library" },
  // PdfMentor — документный движок; без пункта страница /mentor была недостижима.
  { href: "/mentor", label: "PdfMentor", icon: BookOpen },
  { href: "/university", label: "Вуз и ЕИОС", icon: Landmark, moduleKey: "university" },
  // Атлас, калькуляторы и тьютор объединены в хаб /tools (старые маршруты
  // редиректят с сохранением параметров).
  { href: "/tools", label: "Инструменты", icon: Wrench },
  { href: "/workshop", label: "Мастерская", icon: Layers, moduleKey: "workshop" },
  { href: "/attestations", label: "Аттестации", icon: ClipboardList, moduleKey: "attestations" },
];

/** Служебные и личные разделы — низ бокового меню и «Ещё» на телефоне. */
export const ACCOUNT_NAV: SiteNavItem[] = [
  { href: "/teacher", label: "Кабинет преподавателя", short: "Кабинет", icon: ClipboardList, teacherOnly: true },
  { href: "/group", label: "Кабинет старосты", icon: Users, starostaOnly: true, moduleKey: "group" },
  { href: "/notifications", label: "Уведомления", icon: Bell },
  { href: "/settings", label: "Настройки", short: "Профиль", icon: Settings },
  { href: "/changelog", label: "Что нового", icon: Sparkles },
  { href: "/bookmarks", label: "Закладки", icon: Bookmark },
  { href: "/help", label: "Помощь", icon: HelpCircle },
  { href: "/about", label: "О проекте", icon: Info },
  { href: "/tech", label: "Как устроен сайт", icon: Layers },
  { href: "/admin", label: "Админ", icon: LayoutDashboard, adminOnly: true },
];

/** Все href'ы навигации — для инвариант-теста «пункт меню = существующий маршрут». */
export const SITE_NAV_HREFS: string[] = [...PRIMARY_NAV, ...MORE_NAV, ...ACCOUNT_NAV].map((item) => item.href);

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
