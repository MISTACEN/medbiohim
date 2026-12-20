"use client";

/**
 * «Микро-сессия» (У-753): 5 вопросов в день вместо цели «пройди 2 045».
 *
 * Прогресс за сегодня и серию закрытых микро-сессий считает сервер
 * (GET /study-prep/micro-session) по ответам из test_answers — карточка ничего
 * не пересчитывает. Размер (3 / 5 / 10) и включение сохраняются там же
 * (PATCH), сервер отвечает той же формой, что и GET, поэтому после смены
 * размера прогресс и серия обновляются сразу.
 *
 * Серия подаётся без наказаний: пропущенный день просто сбрасывает число.
 * Цвета — токенами темы, как у остальных карточек /study.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Flame, Loader2, Timer } from "lucide-react";
import { api } from "@/lib/api";
import { describeApiError } from "@/lib/errors";
import { pluralRu } from "@/lib/plural";

/** Ручка микро-сессии (чужой файл endpoints.ts не правим — путь один и тот же). */
export const MICRO_SESSION_API = "/study-prep/micro-session";
/** Куда ведёт «Начать микро-сессию»: база вопросов на /tests. */
export const MICRO_SESSION_HREF = "/tests?view=questions";

export type MicroSessionData = {
  date: string;
  timezone?: string;
  enabled: boolean;
  size: number;
  options?: number[];
  today: {
    target: number;
    answered: number;
    remaining: number;
    percent: number;
    completed: boolean;
  };
  streak: {
    current: number;
    longest: number;
    today_completed: boolean;
    last_completed: string | null;
    completed_days: number;
  };
};

const FALLBACK_OPTIONS = [3, 5, 10];

function questions(count: number): string {
  return `${count} ${pluralRu(count, ["вопрос", "вопроса", "вопросов"])}`;
}

function days(count: number): string {
  return `${count} ${pluralRu(count, ["день", "дня", "дней"])}`;
}

export function MinuteSessionCard({ enabled = true, loading: forcedLoading = false }: { enabled?: boolean; loading?: boolean }) {
  const [data, setData] = useState<MicroSessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!enabled || forcedLoading) return;
    let alive = true;
    setLoading(true);
    void (async () => {
      const response = await api<MicroSessionData>(MICRO_SESSION_API);
      if (!alive) return;
      if (response.ok) {
        setData(response.data);
        setError(null);
      } else {
        setError(describeApiError(response.error));
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [enabled, reloadToken, forcedLoading]);

  async function patch(body: { size?: number; enabled?: boolean }, key: string) {
    if (saving) return;
    setSaving(key);
    setError(null);
    const response = await api<MicroSessionData>(MICRO_SESSION_API, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    setSaving(null);
    if (!response.ok) {
      setError(describeApiError(response.error));
      return;
    }
    setData(response.data);
  }

  if (!enabled) return null;

  if (forcedLoading || loading) {
    // QA-07: резерв высоты 308 px — высота загруженной карточки (~40 голова +
    // 112 прогресс + 59 размер + 52 переключатель + 32 отступы), чтобы замена
    // скелетона не сдвигала ленту ниже; aria-busy сообщает о загрузке.
    return (
      <div
        className="min-h-[308px] rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
        aria-busy="true"
      >
        <div className="h-5 w-36 animate-pulse rounded bg-[var(--border)]/40" aria-hidden />
        <div className="mt-3 h-2 animate-pulse rounded-full bg-[var(--border)]/30" aria-hidden />
        <div className="mt-3 h-9 w-40 animate-pulse rounded-full bg-[var(--border)]/30" aria-hidden />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm">
        <div className="flex items-center gap-2 font-bold">
          <Timer className="h-4 w-4 text-[var(--primary)]" /> Микро-сессия
        </div>
        <p className="mt-2 text-xs text-[var(--status-critical-fg)]" role="alert">
          {error || "Микро-сессия временно недоступна"}
        </p>
        <button
          type="button"
          onClick={() => setReloadToken((value) => value + 1)}
          className="mt-2 inline-flex min-h-[44px] items-center rounded-full bg-[var(--primary-soft)] px-3 text-xs font-semibold text-[var(--primary)]"
        >
          Повторить
        </button>
      </div>
    );
  }

  const today = data.today;
  const target = Math.max(1, Number(data.size) || Number(today.target) || 5);
  const answered = Math.max(0, Number(today.answered) || 0);
  const percent = Math.max(0, Math.min(100, Number(today.percent) || 0));
  const remaining = Math.max(0, target - answered);
  const counted = Math.min(answered, target);
  const completed = Boolean(today.completed);
  const streakDays = Math.max(0, Number(data.streak.current) || 0);
  const options = Array.isArray(data.options) && data.options.length ? data.options : FALLBACK_OPTIONS;

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-soft)]">
            <Timer className="h-4.5 w-4.5 text-[var(--primary)]" />
          </span>
          <div>
            <div className="font-bold">Микро-сессия</div>
            <div className="text-xs text-[var(--muted)]">{questions(target)} в день</div>
          </div>
        </div>
        <span
          className={
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold " +
            (completed
              ? "bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
              : "bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]")
          }
        >
          <Flame className="h-3.5 w-3.5" />
          {streakDays > 0 ? days(streakDays) : "0 дней"}
        </span>
      </div>

      {!data.enabled ? (
        <p className="mt-3 text-sm text-[var(--muted)]">
          Микро-сессия выключена — включите, чтобы каждый день закрывать {questions(target)}.
        </p>
      ) : (
        <div className="mt-3 space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-semibold">
              {completed ? "Микро-сессия на сегодня закрыта" : `Сегодня: ${answered} из ${target}`}
            </p>
            <span className="text-xs text-[var(--muted)]">
              {completed ? `${answered} ${pluralRu(answered, ["вопрос", "вопроса", "вопросов"])}` : `Осталось ${questions(remaining)}`}
            </span>
          </div>
          <div
            className="h-2 overflow-hidden rounded-full bg-[var(--border)]"
            role="progressbar"
            aria-label={`Микро-сессия: ${counted} из ${target}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div className="h-full rounded-full bg-[var(--primary)] transition-all" style={{ width: `${percent}%` }} />
          </div>
          <p className="text-xs text-[var(--muted)]">
            {completed
              ? "Серия идёт — завтра ещё одна короткая микро-сессия."
              : answered > 0
                ? "Продолжите — осталось меньше минуты."
                : "Один короткий заход: 5 вопросов вместо «пройди 2 045»."}
          </p>
          <Link
            href={MICRO_SESSION_HREF}
            className="inline-flex min-h-[44px] items-center rounded-full bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--on-primary)]"
          >
            {completed ? "Повторить ещё" : answered > 0 ? "Продолжить микро-сессию" : "Начать микро-сессию"}
          </Link>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
        <span className="text-xs text-[var(--muted)]">Вопросов за сессию</span>
        <div className="flex items-center gap-1" role="group" aria-label="Размер микро-сессии">
          {options.map((option) => {
            const active = option === target;
            return (
              <button
                key={option}
                type="button"
                onClick={() => void patch({ size: option }, `size:${option}`)}
                disabled={saving !== null}
                aria-pressed={active}
                className={
                  "inline-flex h-9 min-w-[44px] items-center justify-center rounded-full px-2 text-xs font-semibold transition disabled:opacity-60 " +
                  (active
                    ? "bg-[var(--primary)] text-[var(--on-primary)]"
                    : "bg-[var(--primary-soft)] text-[var(--primary)] hover:bg-[var(--primary)]/15")
                }
              >
                {saving === `size:${option}` ? <Loader2 className="h-3 w-3 animate-spin" /> : option}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-xs text-[var(--muted)]">{data.enabled ? "Микро-сессия включена" : "Микро-сессия выключена"}</span>
        <button
          type="button"
          onClick={() => void patch({ enabled: !data.enabled }, "toggle")}
          disabled={saving !== null}
          aria-pressed={data.enabled}
          className="inline-flex min-h-[44px] items-center rounded-full bg-[var(--primary-soft)] px-3 text-xs font-semibold text-[var(--primary)] disabled:opacity-60"
        >
          {saving === "toggle" ? <Loader2 className="h-3 w-3 animate-spin" /> : data.enabled ? "Выключить" : "Включить"}
        </button>
      </div>

      {error ? (
        <p className="mt-2 text-xs text-[var(--status-critical-fg)]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
