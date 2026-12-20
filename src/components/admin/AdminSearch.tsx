"use client";

/**
 * Поиск и «недавние» для админ-меню.
 *
 * Список разделов остаётся один — ADMIN_SECTIONS в AdminNav. Здесь только
 * выборка из него: и поиск, и «недавние» держат ссылки на те же объекты
 * пунктов и не заводят вторую копию названий/описаний.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Clock, Search, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type SearchableNavItem = {
  href: string;
  label: string;
  short?: string;
  icon: LucideIcon;
  desc: string;
  strictAdmin?: boolean;
};
export type SearchableNavSection = { title: string; items: SearchableNavItem[] };
export type NavHit = { item: SearchableNavItem; sectionTitle: string };

/** Сколько последних страниц показываем и помним. */
export const RECENT_LIMIT = 5;
/** Ключ localStorage с последними открытыми разделами. */
export const RECENT_KEY = "mbh:admin:recent";

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase("ru");
}

/** Плоский поиск по label, short и desc без учёта регистра. */
export function searchAdminNav(sections: readonly SearchableNavSection[], query: string): NavHit[] {
  const needle = normalize(query);
  const hits: NavHit[] = [];
  for (const section of sections) {
    for (const item of section.items) {
      if (!needle) {
        hits.push({ item, sectionTitle: section.title });
        continue;
      }
      const haystack = [item.label, item.short, item.desc].filter(Boolean).map((part) => normalize(String(part)));
      if (haystack.some((part) => part.includes(needle))) hits.push({ item, sectionTitle: section.title });
    }
  }
  return hits;
}

/** Канонический пункт меню для пути (самый длинный подходящий href). */
export function matchAdminHref(sections: readonly SearchableNavSection[], pathname: string): string | undefined {
  let best: string | undefined;
  for (const section of sections) {
    for (const { href } of section.items) {
      const matches = href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(href + "/");
      if (matches && (!best || href.length > best.length)) best = href;
    }
  }
  return best;
}

function getStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** Прочитанные href из localStorage — без доверия к содержимому. */
export function readRecentHrefs(storage: Storage | undefined = getStorage()): string[] {
  if (!storage) return [];
  try {
    const parsed: unknown = JSON.parse(storage.getItem(RECENT_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === "string" && value.startsWith("/admin"));
  } catch {
    return [];
  }
}

function writeRecentHrefs(hrefs: string[], storage: Storage | undefined = getStorage()) {
  if (!storage) return;
  try {
    storage.setItem(RECENT_KEY, JSON.stringify(hrefs));
  } catch {
    // приватный режим/quota — «недавние» просто не сохранятся
  }
}

/** Запомнить открытую страницу первой, без дублей. */
export function rememberAdminHref(href: string, storage: Storage | undefined = getStorage()): string[] {
  const next = [href, ...readRecentHrefs(storage).filter((item) => item !== href)];
  writeRecentHrefs(next, storage);
  return next;
}

/**
 * «Недавние» без текущей страницы: до RECENT_LIMIT пунктов, только те,
 * что всё ещё есть в меню (и доступны роли).
 */
export function recentAdminNav(
  sections: readonly SearchableNavSection[],
  recentHrefs: readonly string[],
  currentHref: string | undefined
): NavHit[] {
  const byHref = new Map<string, NavHit>();
  for (const section of sections) {
    for (const item of section.items) byHref.set(item.href, { item, sectionTitle: section.title });
  }
  const seen = new Set<string>();
  const result: NavHit[] = [];
  for (const href of recentHrefs) {
    if (href === currentHref || seen.has(href)) continue;
    const hit = byHref.get(href);
    if (!hit) continue;
    seen.add(href);
    result.push(hit);
    if (result.length >= RECENT_LIMIT) break;
  }
  return result;
}

export function AdminSearch({ sections }: { sections: readonly SearchableNavSection[] }) {
  const pathname = usePathname();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [recentHrefs, setRecentHrefs] = useState<string[]>([]);

  const currentHref = useMemo(() => matchAdminHref(sections, pathname || ""), [sections, pathname]);
  const hits = useMemo(() => searchAdminNav(sections, query), [sections, query]);
  const recent = useMemo(
    () => (normalize(query) ? [] : recentAdminNav(sections, recentHrefs, currentHref)),
    [sections, recentHrefs, currentHref, query]
  );

  // Открыли страницу — она первая в «недавних»; текущая при показе исключается.
  useEffect(() => {
    if (!currentHref) return;
    const next = rememberAdminHref(currentHref);
    setRecentHrefs(next);
  }, [currentHref]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      const input = inputRef.current;
      if (!input) return;
      // Сайдбар и мобильная навигация вешают слушатель одновременно: видимый
      // экземпляр — тот, что CSS не прячет (getClientRects не пустой), поэтому
      // фокус получает только он. Скрытый (display:none) пропускает событие.
      if (input.getClientRects().length === 0) return;
      event.preventDefault();
      input.focus();
      input.select();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const visible = normalize(query) ? hits : recent;

  return (
    <div className="space-y-1 px-1 pt-1">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setQuery("");
              event.currentTarget.blur();
            }
          }}
          placeholder="Поиск по разделам…"
          aria-label="Поиск по разделам админ-панели"
          className="w-full rounded-xl border border-[var(--border)] bg-white py-1.5 pl-8 pr-8 text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-indigo-100"
        />
        {query && (
          <button
            type="button"
            aria-label="Сбросить поиск"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-xl p-1 text-[var(--muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--muted)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {visible.length > 0 && (
        <div data-testid={normalize(query) ? "admin-search-results" : "admin-search-recent"}>
          <div className="flex items-center gap-1 px-2 pb-0.5 pt-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
            {normalize(query) ? (
              <>Найдено: {hits.length}</>
            ) : (
              <>
                <Clock className="h-3 w-3" /> Недавние
              </>
            )}
          </div>
          {visible.map(({ item, sectionTitle }) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.desc}
                className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-sm font-semibold text-[var(--muted)] hover:bg-[var(--surface-muted)]"
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <span className="shrink-0 text-[11px] font-normal text-[var(--muted)]">{sectionTitle}</span>
              </Link>
            );
          })}
        </div>
      )}

      {!visible.length && normalize(query) && (
        <p className="px-2 py-1.5 text-xs text-[var(--muted)]" role="status">
          Ничего не найдено
        </p>
      )}
    </div>
  );
}
