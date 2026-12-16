"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { MobileNav } from "./MobileNav";
import { OfflineAnswersBadge } from "./OfflineAnswersBadge";
import { hasToken, presenceHeartbeat } from "@/lib/api";
import { GlobalLoadingBar } from "@/components/ui/GlobalLoadingBar";
import { FallbackBanner } from "@/components/layout/FallbackBanner";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();

  // Auth, theme and other client-only state use localStorage.
  // Keep the server HTML and the first client render identical to avoid React #418.
  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!hasToken()) return;
    // Таймер живёт в браузере: тип `number` (DOM), а не NodeJS.Timeout —
    // иначе `window.setInterval` не присваивается под @types/node.
    let timer: number | null = null;
    // Heartbeat only while this tab is visible; stop the interval entirely in
    // the background and resume with a single update when the user returns.
    const clearTimer = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const beat = () => {
      if (document.visibilityState !== "visible") return;
      void presenceHeartbeat();
    };
    const syncVisibility = () => {
      if (document.visibilityState === "visible") {
        if (timer === null) {
          beat();
          timer = window.setInterval(beat, 60_000);
        }
      } else {
        clearTimer();
      }
    };

    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      document.removeEventListener("visibilitychange", syncVisibility);
      clearTimer();
    };
  }, []);

  if (!mounted) {
    return <div className="min-h-dvh bg-background" aria-hidden="true" />;
  }
  const bare = pathname === "/login" || pathname === "/register";

  if (bare) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-dvh bg-background">
      <GlobalLoadingBar />
      <div className="hidden md:block">
        <Sidebar />
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full w-64">
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      <div className="md:pl-64">
        <FallbackBanner />
        <TopBar onMenuClick={() => setMobileOpen(true)} />
        {/* pb — ровно высота меню + 24px: последняя кнопка страницы остаётся над
            навигацией даже в конце прокрутки. Высота берётся из той же
            переменной, что и в MobileNav (B-124/B-227). */}
        <main
          id="main"
          tabIndex={-1}
          data-app-main="nav-safe"
          className="min-h-[calc(100dvh-4rem)] px-3 pb-[calc(var(--bottom-nav-safe)+24px)] pt-3 sm:px-6 sm:pb-[calc(var(--bottom-nav-safe)+24px)] sm:pt-6 md:p-8"
        >
          <Breadcrumbs />
          {children}
        </main>
        <OfflineAnswersBadge />
        {!mobileOpen && <MobileNav />}
      </div>
    </div>
  );
}
/* synced-2026-09-15 */
