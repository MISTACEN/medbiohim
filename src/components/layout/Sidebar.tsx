"use client";

/**
 * Боковое меню — короткая навигация.
 * Лекции, билеты, практика, материалы, SRS — внутри страницы предмета.
 */
import Link from "next/link";
import { SiteFeedbackButton } from "./SiteFeedbackButton";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ClipboardList, Shield, Search, MoreHorizontal, ChevronDown } from "lucide-react";
import clsx from "clsx";
import { useAuth } from "@/components/auth/AuthProvider";
import { canEnterAdminConsole, canUseTeacherWorkspace } from "@/shared/permissions";
import { useModuleAccess } from "@/hooks/useModuleAccess";
import {
  PRIMARY_NAV,
  MORE_NAV,
  ACCOUNT_NAV,
  filterByAccess,
  filterByQuery,
  type SiteNavItem,
} from "./nav-config";
// У-378: тяжёлые разделы (/study, /university) сайдбар не прогревает.
import { navPrefetch } from "@/lib/nav-prefetch";

// C8 (TECH-AUDIT-PLAN §5.7, чеклист #52-54): 4 главных пункта + «Ещё» с поиском.
// Список пунктов общий с MobileNav (nav-config.ts), чтобы навигации не расходились.

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { user } = useAuth();
  // Разделы, выданные администратором (Access Control). keys = null — ответа
  // ещё нет или доступ не вычислен: показываем всё, сервер проверит сам.
  const { keys } = useModuleAccess(Boolean(user));
  // Директива владельца: учитель работает только в кабинете — студенческие
  // разделы из меню убираем полностью, «Главной» для него становится /teacher.
  const teacherWorkspace = user?.role === "teacher";
  const visibleNavItems: SiteNavItem[] = teacherWorkspace
    ? [{ href: "/teacher", label: "Кабинет преподавателя", icon: ClipboardList }]
    : filterByAccess(PRIMARY_NAV, keys);
  const visibleMoreItems = teacherWorkspace ? [] : filterByAccess(MORE_NAV, keys);
  const displayName = user?.name || "Гость";
  const roleLabel =
    user?.role === "teacher"
      ? "Преподаватель"
      : user?.role === "admin"
        ? "Админ"
        : user?.role === "moderator"
          ? "Модератор"
          : user?.groupRole === "starosta"
            ? "Староста"
            : user
              ? "Студент"
              : "Не авторизован";

  // Admin-консоль — только admin. Teacher и moderator работают в своих
  // пространствах: скрытие пункта не заменяет серверную проверку.
  const showAdmin = canEnterAdminConsole([user?.role]);
  // Кабинет преподавателя — teacher и admin; модератор работает в Мастерской.
  const showTeacher = canUseTeacherWorkspace([user?.role]);

  // C8: «Ещё» раскрыто по умолчанию, если активен один из его разделов.
  const moreActive = MORE_NAV.some((item) =>
    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
  );
  const [moreOpen, setMoreOpen] = useState(moreActive);
  // Поиск внутри «Ещё» — тот же приём, что в мобильном листе (У-107/108).
  const [moreQuery, setMoreQuery] = useState("");
  const shownMoreItems = filterByQuery(visibleMoreItems, moreQuery);

  return (
    <aside className="app-sidebar fixed left-0 top-0 z-40 flex h-[100dvh] w-64 flex-col overflow-hidden shadow-xl">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
        <div
          className="flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-md"
          style={{ background: "var(--sidebar-active)" }}
        >
          <Shield className="h-5 w-5" />
        </div>
        <div>
          <div className="text-lg font-extrabold tracking-tight">Медбиохим</div>
          <div className="text-[10px] font-medium uppercase tracking-wider opacity-60">
            предмет · курс · семестр
          </div>
        </div>
      </div>

      <nav aria-label="Разделы сайта" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4">
        <ul className="space-y-1">
          {visibleNavItems.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  prefetch={navPrefetch(item.href)}
                  aria-current={active ? "page" : undefined}
                  className={clsx(
                    "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200",
                    active
                      ? "app-sidebar-active shadow-md"
                      : "opacity-80 hover:bg-white/10 hover:opacity-100"
                  )}
                >
                  <Icon className="h-5 w-5 shrink-0" strokeWidth={2} />
                  <span className="flex-1">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>

        {visibleMoreItems.length > 0 && (
        <div className="mt-1">
          <button
            type="button"
            onClick={() => setMoreOpen((value) => !value)}
            aria-expanded={moreOpen}
            className={clsx(
              "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200",
              moreActive
                ? "app-sidebar-active shadow-md"
                : "opacity-80 hover:bg-white/10 hover:opacity-100"
            )}
          >
            <MoreHorizontal className="h-5 w-5 shrink-0" strokeWidth={2} />
            <span className="flex-1 text-left">Ещё</span>
            <ChevronDown className={clsx("h-4 w-4 transition-transform", moreOpen && "rotate-180")} />
          </button>
          {moreOpen && (
            <ul className="mt-1 space-y-1">
              <li className="px-1 pb-1">
                <label className="flex items-center gap-2 rounded-xl bg-white/10 px-2 py-1.5">
                  <Search className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  <input
                    className="w-full bg-transparent text-xs outline-none placeholder:opacity-60"
                    placeholder="Поиск раздела"
                    value={moreQuery}
                    onChange={(event) => setMoreQuery(event.target.value)}
                    aria-label="Поиск раздела в меню"
                  />
                </label>
              </li>
              {shownMoreItems.map((item) => {
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      prefetch={navPrefetch(item.href)}
                      aria-current={active ? "page" : undefined}
                      className={clsx(
                        "flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-200",
                        active
                          ? "app-sidebar-active shadow-md"
                          : "opacity-75 hover:bg-white/10 hover:opacity-100"
                      )}
                    >
                      <Icon className="h-5 w-5 shrink-0" strokeWidth={2} />
                      <span className="flex-1">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        )}

        <p className="mt-4 px-3 text-[10px] leading-relaxed opacity-50">
          Лекции, билеты, практика, материалы и карточки — внутри выбранного предмета.
        </p>
      </nav>

      <div className="shrink-0 border-t border-white/10 px-3 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <ul className="space-y-1">
          {ACCOUNT_NAV
            .filter((item) => !item.adminOnly || showAdmin)
            .filter((item) => !item.starostaOnly || user?.groupRole === "starosta")
            .filter((item) => !item.teacherOnly || showTeacher)
            .filter((item) => !item.moduleKey || !keys || keys.has(item.moduleKey))
            .map((item) => {
              const active = pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={clsx(
                      "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
                      active
                        ? "app-sidebar-active shadow-md"
                        : "opacity-80 hover:bg-white/10 hover:opacity-100"
                    )}
                  >
                    <Icon className="h-5 w-5 shrink-0" strokeWidth={2} />
                    <span>{item.label}</span>
                  </Link>
                </li>
              );
            })}
        </ul>
        {user ? <SiteFeedbackButton /> : null}
        <div className="mt-3 rounded-xl bg-white/5 px-3 py-2.5">
          <div className="truncate text-sm font-semibold">{displayName}</div>
          <div className="text-[11px] opacity-60">{roleLabel}</div>
        </div>
      </div>
    </aside>
  );
}
