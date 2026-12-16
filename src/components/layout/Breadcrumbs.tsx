"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";
import { subjectDisplayName } from "@/lib/subjectSlug";
import { displayName } from "@/lib/displayNames";

/** Человекочитаемые подписи сегментов пути (C9). */
const SEGMENT_LABELS: Record<string, string> = {
  subjects: "Предметы",
  schedule: "Расписание",
  tests: "Тесты",
  materials: "Материалы",
  lectures: "Лекции",
  tickets: "Билеты",
  homework: "Задания",
  assignments: "Отработки",
  progress: "Прогресс",
  community: "Сообщество",
  university: "Вуз и ЕИОС",
  settings: "Настройки",
  help: "Помощь",
  changelog: "Что нового",
  bookmarks: "Закладки",
  atlas: "Атлас",
  academic: "Учебный план",
  calculators: "Калькуляторы",
  attestations: "Аттестации",
  tutor: "AI-тьютор",
  practice: "База вопросов",
  // У-316: под /tests/preparation/<id> крошка показывала сырой `preparation`;
  // служебные ключи (preparation, supabase, histology…) берём из общего словаря.

  // /labs/game: было «labs / game» латиницей — это игровой модуль практикума.
  labs: "Лабораторные",
  game: "Игра",
  simulations: "Симуляции",
  attempt: "Попытка",
  retest: "Пересдача",
  methodical: "Методички",
  bank: "Банк вопросов",
  oral: "Устный ответ",
  mentor: "PdfMentor",
  tools: "Инструменты",
  workshop: "Мастерская",
  library: "Библиотека",
  search: "Поиск",
  group: "Кабинет старосты",
  teacher: "Кабинет преподавателя",
  admin: "Админка",
  moderation: "Модерация",
  audit: "Аудит",
  trainers: "Тренажёры",
  curriculum: "Куррикулум",
  cards: "Карточки",
  chemistry: "Химия",
  login: "Вход",
  register: "Регистрация",
};

function segmentLabel(segment: string, parent?: string): string | null {
  if (SEGMENT_LABELS[segment]) return SEGMENT_LABELS[segment];
  // У-316: служебный ключ (preparation, supabase, histology…) — название из словаря
  // либо скрыть сегмент, если ключ технический и показывать его нельзя.
  const named = displayName(segment);
  if (named !== segment) return named || null;
  // B-154: сегмент-слаг предмета показывался как `histology`. Для /subjects/<slug>
  // берём человеческое название из того же словаря, что и каталог.
  if (parent === "subjects") {
    const name = subjectDisplayName(segment);
    if (name && name !== segment) return name;
  }
  if (/^\[.+\]$/.test(segment)) return null; // динамический сегмент — подпись даст родитель
  // UUID-like segment (b62756f9-9b32-48e3-9254-9e05615c6885) — не рендерим в крошках,
  // иначе создаётся ссылка на /tests/attempt, которая даёт 404.
  if (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(segment)) return null;
  return decodeURIComponent(segment).replace(/-/g, " ");
}

/**
 * C9: хлебные крошки для вложенных страниц (глубина ≥ 2 сегментов).
 * Не рендерится на верхних разделах — там заголовок в TopBar достаточен.
 */
export function Breadcrumbs() {
  const pathname = usePathname();
  if (!pathname || pathname === "/") return null;
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length < 2) return null;

  type Crumb = { href: string | null; label: string; isLast: boolean };
  const crumbs: Crumb[] = segments
    .map((segment, index): Crumb | null => {
      const label = segmentLabel(segment, segments[index - 1]);
      if (label === null) return null;
      // Сегмент, за которым идёт динамический id, — не страница: ссылка на
      // `/tests/attempt` давала 404 (B-003). Оставляем подпись без href.
      const childIsDynamic = index + 1 < segments.length && segmentLabel(segments[index + 1], segment) === null;
      const href = childIsDynamic ? null : "/" + segments.slice(0, index + 1).join("/");
      return { href, label, isLast: index === segments.length - 1 };
    })
    .filter((crumb): crumb is Crumb => crumb !== null);

  return (
    <nav aria-label="Хлебные крошки" className="mb-3 flex flex-wrap items-center gap-1 text-xs text-[var(--muted)]">
      <Link href="/" className="inline-flex min-h-11 px-1 sm:min-h-6 sm:px-0.5 items-center gap-0.5 hover:text-[var(--primary)]">
        <Home className="h-3.5 w-3.5" /> Главная
      </Link>
      {crumbs.map((crumb) => (
        <span key={crumb.href ?? crumb.label} className="inline-flex items-center gap-1">
          <ChevronRight className="h-3 w-3 text-slate-300" aria-hidden="true" />
          {crumb.isLast ? (
            <span aria-current="page" className="font-semibold text-[var(--muted)]">
              {crumb.label || "…"}
            </span>
          ) : (
            crumb.href ? (
              <Link href={crumb.href} className="inline-flex min-h-11 px-1 sm:min-h-6 sm:px-0.5 items-center hover:text-[var(--primary)]">
                {crumb.label || "…"}
              </Link>
            ) : (
              <span className="text-[var(--muted)]">{crumb.label || "…"}</span>
            )
          )}
        </span>
      ))}
    </nav>
  );
}
