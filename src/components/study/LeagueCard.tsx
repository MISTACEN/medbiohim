"use client";

/**
 * Лига недели (фаза 2.10): очки за учебные события (тесты, ДЗ, отработки,
 * SRS, лекции) за текущую неделю — анти-чит по построению, события пишет
 * только воркер. Показываем свою лигу, место в топе и ближайших соперников.
 *
 * B-238: платформенный /league и групповой /study-prep/league грузит
 * useStudyAside одной волной; блок получает готовый срез.
 */
import { Award, Trophy } from "lucide-react";
import type { WeeklyLeague as GroupLeague } from "@/lib/api/misc";
import type { StudyLeague } from "./use-study-aside";

/**
 * B-199: бейдж уровня красился парой Tailwind-палитр (text-yellow-300 на
 * bg-yellow-400/15). Пара «жёлтый на жёлтом» давала 1.2:1, а `dark:`-вариант
 * зависел от того, подсвечен ли контейнер классом `.dark`, а не от темы.
 * Теперь у каждого уровня семантическая тройка темы (fg/bg/border), и она
 * контрастна во всех семи темах по построению токенов.
 */
const TIER_STYLES: Record<string, string> = {
  "Алмаз": "text-[var(--status-info-fg)] border-[var(--status-info-border)] bg-[var(--status-info-bg)]",
  "Платина": "text-[var(--status-neutral-fg)] border-[var(--status-neutral-border)] bg-[var(--status-neutral-bg)]",
  "Золото": "text-[var(--status-warn-fg)] border-[var(--status-warn-border)] bg-[var(--status-warn-bg)]",
  "Серебро": "text-[var(--status-neutral-fg)] border-[var(--status-neutral-border)] bg-[var(--status-neutral-bg)]",
  "Бронза": "text-[var(--status-critical-fg)] border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]",
};

const KIND_LABELS: Record<string, string> = {
  test_finished: "тесты",
  assignment_updated: "отработки",
  homework_marked: "ДЗ",
  srs_review: "повторения",
  lecture_opened: "лекции",
  quest_chest: "квесты",
  tutor_message: "тьютор",
};

function tierStyle(name: string): string {
  return TIER_STYLES[name] || "text-[var(--text)] border-[var(--border)] bg-[var(--primary-soft)]";
}

export function LeagueCard({ data, loading }: { data: StudyLeague | null; loading: boolean }) {
  if (loading) {
    return (
      <section className="card p-4">
        <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold"><Trophy className="h-4 w-4 text-[var(--primary)]" /> Лига недели</h2>
        <div className="mt-3 h-[84px] animate-pulse rounded-xl bg-[var(--border)]/40" aria-hidden />
      </section>
    );
  }

  const league = data?.league ?? null;
  const group: GroupLeague | null = data?.group ?? null;

  // Лига недоступна — тихо не рисуем блок: он не обязан появляться в каждой вкладке.
  if (!league) return null;

  const { my, top, total } = league;
  const progress = my.next_league && my.points > 0
    ? Math.min(100, Math.round(((my.points / (my.points + my.next_league.remaining)) * 100)))
    : my.points > 0 ? 100 : 0;

  return (
    <section className="card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold"><Trophy className="h-4 w-4 text-[var(--primary)]" /> Лига недели</h2>
        <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold ${tierStyle(my.league)}`}>{my.league}</span>
      </div>

      <div className="mt-3 flex items-end justify-between gap-2">
        <div>
          <div className="text-3xl font-extrabold leading-none">{my.points}</div>
          <div className="mt-1 text-xs text-[var(--muted)]">очков за неделю{my.rank ? ` · ${my.rank} место из ${total}` : ""}</div>
        </div>
        {my.next_league ? (
          <div className="text-right text-xs text-[var(--muted)]">
            до лиги «{my.next_league.name}»<br />
            <b className="text-[var(--text)]">{my.next_league.remaining}</b> очков
          </div>
        ) : (
          <div className="text-right text-xs font-semibold text-[var(--status-ok-fg)]">максимальная лига</div>
        )}
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
        <div className="h-full rounded-full bg-[var(--primary)] transition-all" style={{ width: `${progress}%` }} />
      </div>

      {/* Групповое место (свой источник, без имён) — строкой внутри карточки,
          чтобы на /study не было двух «Лиг недели» с разными очками. */}
      {group?.available && (group.members ?? 0) > 1 ? (
        <p className="mt-2 text-xs text-[var(--muted)]">
          В своей группе: <b className="text-[var(--text)]">{group.rank}-е из {group.members}</b> · {group.points} XP за 7 дней
        </p>
      ) : null}

      {top.length ? (
        <div className="mt-4">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--muted)]"><Award className="h-3.5 w-3.5" /> Топ недели</p>
          <ul className="space-y-1">
            {top.map((row) => (
              <li key={row.rank} className={"flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-sm " + (row.is_me ? "bg-[var(--primary-soft)] font-bold" : "")}>
                <span className="min-w-0 truncate">
                  <span className="mr-2 inline-block w-5 text-right text-xs text-[var(--muted)]">{row.rank}</span>
                  {row.name}{row.is_me ? " — это ты" : ""}
                </span>
                <span className="shrink-0 text-xs font-semibold text-[var(--muted)]">{row.points}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-3 text-xs text-[var(--muted)]">
          Очки начисляются за тесты (+10), отработки (+8), ДЗ (+5), повторения и лекции (+2), тьютора (+1) — начни сегодня и займи место в топе.
        </p>
      )}

      <details className="mt-3">
        <summary className="flex min-h-[44px] cursor-pointer items-center text-xs font-semibold text-[var(--muted)]">Как начисляются очки</summary>
        <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
          {Object.entries(my.breakdown || {}).map(([kind, points]) => (
            <span key={kind}>{KIND_LABELS[kind] || kind}: <b className="text-[var(--text)]">+{points}</b></span>
          ))}
        </p>
        <p className="mt-1.5 text-xs text-[var(--muted)]">Окно — календарная неделя с понедельника; очки считает сервер по событиям ленты, подделать их из браузера нельзя.</p>
      </details>
    </section>
  );
}
