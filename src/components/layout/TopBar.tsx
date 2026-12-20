"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { getAnnouncements, getAvatarUrl } from "@/lib/api";
import type { Announcement } from "@/lib/guards";
import { Search as SearchIcon, Bell, MessageSquare, Menu, Moon, Sun, LogIn, LogOut, Palette } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useTheme } from "@/components/theme/ThemeProvider";
import { HeaderSearch } from "@/components/search/HeaderSearch";
import { SyncIndicator } from "@/components/layout/SyncIndicator";

const ANNOUNCEMENTS_SEEN = "mbh:announcements-seen";

export function TopBar({ onMenuClick }: { onMenuClick?: () => void }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { meta, toggleClassicMode } = useTheme();
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [noticeLoading, setNoticeLoading] = useState(false);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  // P-100: точка «есть непрочитанные» горела всегда, даже при нуле объявлений.
  // Список теперь подтягивается сразу через лёгкий /announcements, а «прочитано» —
  // id самого свежего объявления, открытого в этом браузере.
  const [unread, setUnread] = useState(false);
  // SA3: аватар подтягивается отдельным запросом и кэшируется в api.ts;
  // пока его нет — остаются инициалы, без «прыжка» вёрстки.
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const userId = user?.id ? String(user.id) : null;
  // false = сервер подтвердил «аватара нет»; undefined = признак неизвестен.
  const hasAvatar = user?.hasAvatar;
  useEffect(() => {
    let cancelled = false;
    // B-249: без загруженного аватара запрос не нужен — он всегда возвращал 404
    // на каждой странице и шумел в консоли. Инициалы — штатный вид.
    if (!userId || hasAvatar === false) { setAvatarUrl(null); return () => { cancelled = true; }; }
    void getAvatarUrl(userId).then((url) => { if (!cancelled) setAvatarUrl(url); });
    return () => { cancelled = true; };
  }, [userId, hasAvatar]);
  useEffect(() => {
    if (!userId) { setAnnouncements([]); setUnread(false); return; }
    let cancelled = false;
    void getAnnouncements().then((result) => {
      if (cancelled || !result.ok) return;
      const list = (result.data.items || []).slice(0, 5);
      setAnnouncements(list);
      let seen = "";
      try { seen = window.localStorage.getItem(ANNOUNCEMENTS_SEEN) || ""; } catch { seen = ""; }
      const latest = String(list[0]?.id || "");
      setUnread(Boolean(latest) && latest !== seen);
    });
    return () => { cancelled = true; };
  }, [userId]);

  /** Открытие попапа: догружаем список при первом заходе и гасим точку. */
  async function openNotices() {
    const next = !noticeOpen;
    setNoticeOpen(next);
    if (!next) return;
    let list = announcements;
    if (!list.length && !noticeLoading) {
      setNoticeLoading(true);
      const result = await getAnnouncements();
      if (result.ok) list = (result.data.items || []).slice(0, 5);
      setAnnouncements(list);
      setNoticeLoading(false);
    }
    setUnread(false);
    try { window.localStorage.setItem(ANNOUNCEMENTS_SEEN, String(list[0]?.id || "")); } catch { /* приватный режим */ }
  }

  const initials = (user?.name || "?").split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase();
  const course = user?.course ?? null;
  const semester = user?.semester ?? null;
  const pageTitle = pathname === "/" ? "Медбиохим" : pathname.startsWith("/schedule") ? "Расписание" : pathname.startsWith("/university") ? "Вуз и ЕИОС" : pathname.startsWith("/homework") ? "Задания" : pathname.startsWith("/study") ? "Учёба" : pathname.startsWith("/bookmarks") ? "Закладки" : pathname.startsWith("/subjects") ? "Предметы" : pathname.startsWith("/community") ? "Сообщество" : pathname.startsWith("/settings") ? "Профиль" : "Медбиохим";

  return (
    <header
      className="sticky top-0 z-30 flex h-16 items-center border-b px-4 backdrop-blur-xl sm:px-6"
      style={{ background: "color-mix(in srgb, var(--card) 85%, transparent)", borderColor: "var(--border)" }}
    >
      <button type="button" onClick={onMenuClick} className="mr-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl p-2 transition hover:opacity-80 lg:hidden" style={{ color: "var(--muted)" }} aria-label="Открыть меню"><Menu className="h-5 w-5" /></button>
      <div className="mr-3 min-w-0 lg:hidden"><div className="truncate text-[15px] font-extrabold tracking-tight" style={{ color: "var(--text)" }}>{pageTitle}</div><div className="text-[9px] font-medium uppercase tracking-[.12em]" style={{ color: "var(--muted)" }}>Медбиохим</div></div>
      <HeaderSearch />
      <div className="ml-auto flex items-center gap-0.5 sm:gap-2">
        {/* На телефоне поле поиска скрыто (оно есть с sm): отдельный вход, чтобы
            до поиска не идти через «Ещё» — Том VII, OS-02, мобильный режим. */}
        <Link href="/search" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl p-2 transition hover:opacity-80 sm:hidden" style={{ color: "var(--muted)" }} aria-label="Поиск по платформе" title="Поиск"><SearchIcon className="h-5 w-5" /></Link>
        {/* Пустые значения не рисуем: две плашки «Курс не указан · Семестр не
            указан» занимали место в шапке и ничего не сообщали — курс и семестр
            правятся в профиле. */}
        {course != null && (
          <span className="hidden rounded-full px-2.5 py-1 text-xs font-medium md:inline" style={{ background: "var(--primary-soft)", color: "var(--on-primary-soft)" }}>Курс {course}</span>
        )}
        {semester != null && (
          <span className="hidden rounded-full px-2.5 py-1 text-xs font-medium md:inline" style={{ background: "var(--primary-soft)", color: "var(--on-primary-soft)" }}>Сем. {semester}</span>
        )}
        <SyncIndicator />
        {meta.family === "classic" ? <button type="button" onClick={toggleClassicMode} aria-pressed={meta.dark} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl p-2 transition hover:opacity-80" style={{ color: "var(--muted)" }} title="Classic: светлая ↔ тёмная">{meta.dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}</button> : <Link href="/settings" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl p-2 transition hover:opacity-80" style={{ color: "var(--muted)" }} title="Смена темы в настройках"><Palette className="h-5 w-5" /></Link>}
        <div className="relative"><button type="button" onClick={openNotices} className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl p-2 transition hover:opacity-80" style={{ color: "var(--muted)" }} aria-label={unread ? "Объявления: есть непрочитанные" : "Объявления"} title="Объявления"><Bell className="h-5 w-5" />{unread && <><span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--status-critical-fg)]" aria-hidden="true" /><span className="sr-only">есть непрочитанные объявления</span></>}</button>{noticeOpen && <div className="absolute right-0 top-12 z-50 w-80 rounded-2xl border bg-[var(--card)] p-3 shadow-xl" style={{ borderColor: "var(--border)" }}><div className="mb-2 text-sm font-semibold">Объявления</div>{noticeLoading ? <div className="text-xs text-[var(--muted)]">Загрузка…</div> : announcements.length ? <div className="space-y-2">{announcements.map((a) => <div key={a.id} className="rounded-xl bg-[var(--background)] p-3"><div className="text-sm font-semibold">{a.title}</div><div className="mt-1 line-clamp-3 text-xs text-[var(--muted)]">{a.body}</div></div>)}</div> : <div className="text-xs text-[var(--muted)]">Новых объявлений нет.</div>}<Link href="/" onClick={() => setNoticeOpen(false)} className="mt-3 inline-flex text-xs font-semibold text-[var(--primary)]">Открыть главную →</Link></div>}</div><Link href="/community" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl p-2 transition hover:opacity-80" style={{ color: "var(--muted)" }} aria-label="Сообщество" title="Сообщество"><MessageSquare className="h-5 w-5" /></Link>
        {user ? <><Link href="/settings" className="ml-1 flex h-11 w-11 items-center justify-center overflow-hidden rounded-full text-xs font-bold text-white" style={{ background: "linear-gradient(135deg,#1e40af,var(--primary-solid))" }} title={user.name || "Профиль"} aria-label="Профиль">
          {avatarUrl
            ? /* eslint-disable-next-line @next/next/no-img-element */
              <img decoding="async" src={avatarUrl} alt="" className="h-full w-full object-cover" />
            : initials}
        </Link><button type="button" onClick={logout} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl p-2 transition hover:opacity-80" style={{ color: "var(--muted)" }} title="Выйти"><LogOut className="h-5 w-5" /></button></> : <Link href="/login" className="ml-1 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-white shadow-sm" style={{ background: "var(--primary-solid)" }}><LogIn className="h-3.5 w-3.5" /> Войти</Link>}
      </div>
    </header>
  );
}
