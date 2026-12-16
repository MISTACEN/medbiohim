"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ClipboardList, MoreHorizontal, Search, UserRound, X } from "lucide-react";
import clsx from "clsx";
import { useAuth } from "@/components/auth/AuthProvider";
import { useModuleAccess } from "@/hooks/useModuleAccess";
import { canEnterAdminConsole, canUseTeacherWorkspace } from "@/shared/permissions";
import {
  ACCOUNT_NAV,
  MORE_NAV,
  PRIMARY_NAV,
  filterByAccess,
  filterByQuery,
  type SiteNavItem,
} from "./nav-config";
// У-378: тяжёлые разделы (/study, /university) не прогреваются из меню.
import { navPrefetch } from "@/lib/nav-prefetch";

/**
 * Нижняя навигация: те же четыре раздела, что и в боковом меню (nav-config.ts),
 * плюс «Ещё» — лист со всеми остальными пунктами и поиском по названию
 * (У-107/У-108). Раньше здесь был свой список (Учёба, Вуз, ДЗ, Группа),
 * и половина разделов на телефоне была недостижима в один тап.
 */
export function MobileNav() {
  const pathname = usePathname();
  const { user } = useAuth();
  const { keys } = useModuleAccess(Boolean(user));
  const [moreOpen, setMoreOpen] = useState(false);
  const [query, setQuery] = useState("");

  // Директива владельца: учитель видит только рабочее место и профиль —
  // студенческая нижняя навигация для него скрыта полностью.
  const teacherWorkspace = user?.role === "teacher";
  const showAdmin = canEnterAdminConsole([user?.role]);
  const showTeacher = canUseTeacherWorkspace([user?.role]);

  const primary: SiteNavItem[] = teacherWorkspace
    ? [
        { href: "/teacher", label: "Кабинет", icon: ClipboardList },
        { href: "/settings", label: "Профиль", icon: UserRound },
      ]
    : filterByAccess(PRIMARY_NAV, keys);

  const sheetItems: SiteNavItem[] = teacherWorkspace
    ? []
    : [
        ...filterByAccess(MORE_NAV, keys),
        ...filterByAccess(ACCOUNT_NAV, keys)
          .filter((item) => !item.adminOnly || showAdmin)
          .filter((item) => !item.teacherOnly || showTeacher)
          .filter((item) => !item.starostaOnly || user?.groupRole === "starosta"),
      ];

  const shownItems = filterByQuery(sheetItems, query);

  // Лист «Ещё» закрывается по Escape и при переходе на другой маршрут.
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");

  return (
    <>
      {moreOpen && (
        <div className="fixed inset-0 z-[60] md:hidden">
          <button
            type="button"
            aria-label="Закрыть меню «Ещё»"
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={() => setMoreOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Ещё разделы"
            className="absolute inset-x-0 bottom-0 flex max-h-[80dvh] flex-col rounded-t-2xl border-t bg-[var(--card)] shadow-2xl"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center gap-2 border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
              <label
                className="flex flex-1 items-center gap-2 rounded-xl border px-3 py-2"
                style={{ borderColor: "var(--border)" }}
              >
                <Search className="h-4 w-4 shrink-0 text-[var(--muted)]" />
                <input
                  autoFocus
                  className="w-full bg-transparent text-sm outline-none"
                  placeholder="Поиск раздела"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label="Поиск раздела"
                />
              </label>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Закрыть"
                className="flex h-11 w-11 items-center justify-center rounded-xl border"
                style={{ borderColor: "var(--border)" }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2 pb-[max(12px,env(safe-area-inset-bottom))]">
              {shownItems.length === 0 ? (
                <p className="px-4 py-6 text-sm text-[var(--muted)]">Ничего не найдено</p>
              ) : (
                <ul className="space-y-0.5">
                  {shownItems.map((item) => {
                    const Icon = item.icon;
                    const active = isActive(item.href);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setMoreOpen(false)}
                          prefetch={navPrefetch(item.href)}
                          aria-current={active ? "page" : undefined}
                          className={clsx(
                            "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold",
                            active ? "text-[var(--primary)]" : "text-[var(--text)]"
                          )}
                        >
                          <Icon className="h-5 w-5 shrink-0" />
                          <span>{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      <nav
        // iOS: fixed-элементы с backdrop-filter «уезжают» вместе со страницей
        // (WebKit bug 297779) и дрожат при rubber-banding. Непрозрачный фон и
        // собственный compositing-слой (translateZ) держат бар на месте.
        className="fixed inset-x-0 bottom-0 z-50 border-t bg-[var(--card)] px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-1.5 md:hidden"
        style={{
          borderColor: "var(--border)",
          boxShadow: "0 -8px 30px rgba(15,23,42,.08)",
          transform: "translateZ(0)",
        }}
        aria-label="Основная навигация"
      >
        <div className={clsx("mx-auto grid max-w-lg", teacherWorkspace ? "grid-cols-2" : "grid-cols-5")}>
          {primary.map((item) => {
            const active = isActive(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={navPrefetch(item.href)}
                className={clsx(
                  "relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl px-0.5 text-[12px] font-semibold leading-none transition active:scale-95",
                  active ? "text-[var(--primary)]" : "text-[var(--muted)]"
                )}
                aria-current={active ? "page" : undefined}
              >
                {active && (
                  <span className="absolute top-0 h-1 w-8 rounded-full" style={{ background: "var(--primary-solid)" }} />
                )}
                <span
                  className={clsx(
                    "flex h-8 w-11 items-center justify-center rounded-xl transition",
                    active && "bg-[var(--primary-soft)]"
                  )}
                >
                  <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.4 : 2} />
                </span>
                <span>{item.short || item.label}</span>
              </Link>
            );
          })}

          {!teacherWorkspace && (
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-expanded={moreOpen}
              aria-haspopup="dialog"
              className="relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl px-0.5 text-[12px] font-semibold leading-none text-[var(--muted)] transition active:scale-95"
            >
              <span className="flex h-8 w-11 items-center justify-center rounded-xl">
                <MoreHorizontal className="h-[19px] w-[19px]" strokeWidth={2} />
              </span>
              <span>Ещё</span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
}
