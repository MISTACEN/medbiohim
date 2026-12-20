"use client";

/**
 * «День» — стрик, цель по вопросам и XP одной карточкой (Duolingo-подход:
 * одно кольцо прогресса вместо трёх текстовых счётчиков).
 *
 * Данные считает сервер (`/study-prep/summary`) из попыток, ответов и событий
 * SRS, поэтому карточка ничего не пересчитывает и не расходится с картой
 * активности. Смена цели — здесь же: 10/20/40, сервер сохраняет в настройках.
 *
 * Цвета только токенами темы: `--primary` для кольца, `--status-*` для статуса.
 * Серия подаётся без наказаний: пропуск дня просто сбрасывает число.
 */
import { useEffect, useState } from "react";
import { Flame, Loader2, Target } from "lucide-react";
import { pluralRu } from "@/lib/plural";
import { setDailyGoal, type StudyDailySummary } from "@/lib/api/misc";
import { describeApiError } from "@/lib/errors";

const RING_SIZE = 92;
const RING_STROKE = 8;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

export function DailyGoalCard({
  data,
  loading,
  onGoalChanged,
}: {
  data: StudyDailySummary | null;
  loading: boolean;
  onGoalChanged?: () => void;
}) {
  const [target, setTarget] = useState<number>(data?.goal.target ?? 20);
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (data?.goal.target) setTarget(data.goal.target);
  }, [data?.goal.target]);

  if (loading) {
    // QA-07: резерв высоты 228 px — высота загруженной карточки, чтобы
    // замена скелетона не сдвигала ленту ниже.
    return (
      <div className="min-h-[228px] rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4" aria-busy="true">
        <div className="h-5 w-36 animate-pulse rounded bg-[var(--border)]/40" aria-hidden />
        <div className="mt-3 flex items-center gap-4">
          <div className="h-[92px] w-[92px] shrink-0 animate-pulse rounded-full bg-[var(--border)]/30" aria-hidden />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-40 animate-pulse rounded bg-[var(--border)]/30" aria-hidden />
            <div className="h-4 w-28 animate-pulse rounded bg-[var(--border)]/30" aria-hidden />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
          <div className="h-3 w-16 animate-pulse rounded bg-[var(--border)]/30" aria-hidden />
          <div className="h-9 w-32 animate-pulse rounded-full bg-[var(--border)]/30" aria-hidden />
        </div>
      </div>
    );
  }
  if (!data) return null;

  const answered = Number(data.goal.answered) || 0;
  // Процент считаем от текущей цели локально: после смены 20→40 кольцо
  // перерисовывается сразу, не дожидаясь повторного запроса сводки.
  const percent = target > 0 ? Math.max(0, Math.min(100, Math.round((Math.min(answered, target) / target) * 100))) : 0;
  const dash = (RING_LENGTH * percent) / 100;
  const remaining = Math.max(0, target - answered);
  const streakDays = Number(data.streak.current) || 0;
  const options = Array.isArray(data.goal.options) && data.goal.options.length ? data.goal.options : [10, 20, 40];

  async function chooseGoal(next: number) {
    if (saving !== null || next === target) return;
    setSaving(next);
    setError(null);
    const response = await setDailyGoal(next);
    setSaving(null);
    if (!response.ok) {
      setError(describeApiError(response.error));
      return;
    }
    setTarget(Number(response.data?.goal || next));
    onGoalChanged?.();
  }

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-soft)]">
            <Target className="h-4.5 w-4.5 text-[var(--primary)]" />
          </span>
          <div>
            <div className="font-bold">День</div>
            <div className="text-xs text-[var(--muted)]">цель по вопросам</div>
          </div>
        </div>
        <span
          className={
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold " +
            (data.streak.today_active
              ? "bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
              : "bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]")
          }
        >
          <Flame className="h-3.5 w-3.5" />
          {streakDays > 0 ? `${streakDays} ${pluralRu(streakDays, ["день", "дня", "дней"])}` : "0 дней"}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-4">
        <div className="relative" style={{ width: RING_SIZE, height: RING_SIZE }}>
          <svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`} role="img" aria-label={`Цель дня: ${Math.min(answered, target)} из ${target} вопросов`}>
            <circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill="none"
              stroke="var(--border)"
              strokeWidth={RING_STROKE}
            />
            <circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill="none"
              stroke="var(--primary)"
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              strokeDasharray={`${dash} ${RING_LENGTH}`}
              transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-lg font-bold leading-none">{Math.min(answered, target)}</span>
            <span className="text-[11px] text-[var(--muted)]">из {target}</span>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {data.goal.met
              ? "Цель дня выполнена"
              : `Осталось ${remaining} ${pluralRu(remaining, ["вопрос", "вопроса", "вопросов"])}`}
          </p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {data.streak.today_active
              ? "Сегодня уже занимались — серия идёт"
              : "Сегодня ещё не занимались: тест или карточка продолжат серию"}
          </p>
          <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--primary)]">
            +{Number(data.xp.today) || 0} XP сегодня
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
        <span className="text-xs text-[var(--muted)]">Цель дня</span>
        <div className="flex items-center gap-1" role="group" aria-label="Вопросов в день">
          {options.map((option) => {
            const active = option === target;
            return (
              <button
                key={option}
                type="button"
                onClick={() => void chooseGoal(option)}
                disabled={saving !== null}
                aria-pressed={active}
                className={
                  "inline-flex h-9 min-w-[44px] items-center justify-center rounded-full px-2 text-xs font-semibold transition disabled:opacity-60 " +
                  (active
                    ? "bg-[var(--primary)] text-[var(--on-primary)]"
                    : "bg-[var(--primary-soft)] text-[var(--primary)] hover:bg-[var(--primary)]/15")
                }
              >
                {saving === option ? <Loader2 className="h-3 w-3 animate-spin" /> : option}
              </button>
            );
          })}
        </div>
      </div>
      {error ? <p className="mt-2 text-xs text-[var(--status-critical-fg)]">{error}</p> : null}
    </div>
  );
}
