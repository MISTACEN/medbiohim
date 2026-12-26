"use client";

/**
 * Шапка главной: приветствие, группа/курс/семестр, источник API и быстрые ссылки.
 *
 * «Clinical clarity»: спокойная карточка на токенах темы, одна главная кнопка
 * (расписание), остальные действия — вторичные и тихие. Учебные факты вынесены
 * в правую колонку (dl): на телефоне она встаёт под действиями, на десктопе —
 * рядом, за тонкой линейкой.
 */
import Link from "next/link";
import { GraduationCap, Landmark } from "lucide-react";
import type { HomeDashboardState } from "@/components/home/useHomeDashboard";

function apiLabel(transport: HomeDashboardState["apiTransport"]): string {
  if (!transport) return "проверяем источник…";
  if (transport.source === "cloudflare") return "Cloudflare";
  if (transport.source.includes("fallback")) return "совместимый резервный маршрут Cloudflare";
  if (transport.source === "cloudflare-unavailable") return "Cloudflare недоступен";
  if (transport.source === "unavailable") return "бэкенд не настроен";
  return "источник не определён";
}

function apiDotClass(transport: HomeDashboardState["apiTransport"]): string {
  if (!transport) return "bg-[var(--muted)]";
  if (transport.source === "cloudflare") return "bg-[var(--status-ok-fg)]";
  if (transport.source === "spaceweb") return "bg-[var(--status-warn-fg)]";
  if (transport.source.includes("fallback")) return "bg-[var(--status-warn-fg)]";
  return "bg-[var(--status-critical-fg)]";
}

const DT_CLASS = "flex items-center gap-1.5 text-xs text-[var(--muted)]";
const DD_CLASS = "mt-1 break-words text-sm font-semibold tabular-nums text-[var(--text)]";

export function HomeHero({ page }: { page: HomeDashboardState }) {
  const { user, apiTransport } = page;
  const name = user?.name?.split(" ")[0] || "студент";

  return (
    <section className="cl-card overflow-hidden" aria-labelledby="home-hero-title">
      <div className="grid gap-6 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-10">
        <div className="min-w-0">
          <p className="cl-eyebrow">Сегодня</p>
          <h1
            id="home-hero-title"
            className="mt-1 text-2xl font-semibold leading-tight tracking-tight text-[var(--text)] sm:text-[32px]"
          >
            Привет, {name}
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--muted)]">
            Расписание, предметы, задания и подготовка — в одном месте.
          </p>

          <div className="mt-6 flex flex-wrap gap-2">
            <Link href="/schedule" className="cl-btn cl-btn-primary">
              Расписание
            </Link>
            <Link href="/subjects" className="cl-btn cl-btn-secondary">
              Предметы
            </Link>
            <Link href="/homework" className="cl-btn cl-btn-quiet">
              Задания
            </Link>
            <Link href="/study#assignments" className="cl-btn cl-btn-quiet">
              Отработки
            </Link>
            <Link href="/study#plan" className="cl-btn cl-btn-quiet">
              Учебный план
            </Link>
            <Link href="/university" className="cl-btn cl-btn-quiet">
              <Landmark className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" /> Вуз и ЕИОС
            </Link>
          </div>
        </div>

        <div
          className="min-w-0 border-t border-[var(--hairline)] pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-1"
          data-testid="academic-identity"
        >
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 lg:grid-cols-1">
            <div className="min-w-0">
              <dt className={DT_CLASS}>
                <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Группа
              </dt>
              <dd className={DD_CLASS}>{user?.groupName || user?.groupCode || "не назначена"}</dd>
            </div>
            <div className="min-w-0">
              <dt className={DT_CLASS}>Курс</dt>
              <dd className={DD_CLASS}>{user?.course != null ? user.course : "—"}</dd>
            </div>
            <div className="min-w-0">
              <dt className={DT_CLASS}>Семестр</dt>
              <dd className={DD_CLASS}>{user?.semester != null ? user.semester : "—"}</dd>
            </div>
          </dl>

          {!user?.groupId ? (
            <p className="mt-4 text-xs leading-relaxed text-[var(--status-warn-fg)]">
              Админ может назначить группу в разделе «Пользователи»
            </p>
          ) : null}

          <div
            className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[var(--hairline)] pt-3 text-xs text-[var(--muted)]"
            role="status"
            aria-live="polite"
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${apiDotClass(apiTransport)}`} aria-hidden="true" />
            <span className="font-semibold text-[var(--text)]">Связь:</span>
            <span>{apiLabel(apiTransport)}</span>
            {apiTransport?.fallback && (
              <span className="rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 font-medium text-[var(--status-warn-fg)]">
                резервный маршрут
              </span>
            )}
            {/* Технический путь последнего запроса студенту не нужен: он не помогает
                и раскрывает внутренний маршрут (B-160). */}
          </div>
        </div>
      </div>
    </section>
  );
}
