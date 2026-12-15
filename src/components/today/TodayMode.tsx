"use client";

/**
 * Режим «сегодня» (Том V, OS-01).
 *
 * Главная показывает всё сразу: виджеты, прогресс, каталоги. Этот экран отвечает
 * на один вопрос — «что делать сейчас», и ничего больше не показывает: один шаг,
 * дневная норма, занятия дня. Источники данных уже есть — серверный
 * `GET /me/next-step` (шаг + норма + серия дней) и расписание на сегодня.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Flame, GraduationCap, ListChecks, Loader2, Target } from "lucide-react";
import { getNextStep } from "@/lib/api/next-step";
import { fetchWeekPlan, type WeekPlan } from "@/lib/api/agents";
import { hasToken } from "@/lib/api";
import { listSchedule } from "@/lib/api/schedule";
import type { ScheduleEntry } from "@/lib/api/types";

type NextStep = {
  kind: "start" | "marathon" | "practice" | "done" | "lab";
  subject: { slug: string; name: string } | null;
  topic: { title: string; wrong?: number } | null;
  question_count: number;
  action_url: string | null;
  daily?: { target: number; answered: number; xp_today: number; done: boolean; streak?: number };
};

const STEP_LABEL: Record<NextStep["kind"], string> = {
  start: "Начать",
  marathon: "Открыть марафон по провалам",
  practice: "Продолжить тренировку",
  done: "Норма закрыта — в банк вопросов",
  lab: "Норма закрыта — к опытам",
};

const todayIso = () => {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const clock = (value?: string | null) => String(value || "").slice(0, 5);

/**
 * Вид события — только те, что студенту важно видеть в списке дня.
 * Сырые значения расписания («class», «lecture») в интерфейс не выводим: они
 * ничего не говорят, а место занимают.
 */
const EVENT_LABEL: Record<string, string> = {
  colloquium: "коллоквиум",
  control: "контрольная",
  test: "зачёт",
  exam: "экзамен",
};

const eventLabel = (value?: unknown): string | null => EVENT_LABEL[String(value || "").toLowerCase()] ?? null;

export default function TodayMode() {
  // Гость видит приглашение войти, а не пустые блоки: шаг дня считается по
  // личной истории ответов, без входа его просто нет.
  const [guest] = useState(() => (typeof window === "undefined" ? false : !hasToken()));
  const [step, setStep] = useState<NextStep | null>(null);
  const [lessons, setLessons] = useState<ScheduleEntry[] | null>(null);
  const [plan, setPlan] = useState<WeekPlan | null>(null);
  const [planDenied, setPlanDenied] = useState(false);
  const [planLoading, setPlanLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (guest) return;
    let alive = true;
    const day = todayIso();
    void (async () => {
      const [stepResult, scheduleResult, planResult] = await Promise.all([
        getNextStep().catch(() => null),
        listSchedule(day, day).catch(() => null),
        fetchWeekPlan().catch(() => ({ plan: null, denied: false })),
      ]);
      if (!alive) return;
      setPlan(planResult.plan);
      setPlanDenied(planResult.denied);
      setPlanLoading(false);
      if (stepResult?.ok) setStep(stepResult.data as NextStep);
      else setError("Не удалось понять, что делать дальше — попробуйте обновить страницу.");
      if (scheduleResult?.ok) {
        const items = (scheduleResult.data?.items || []) as ScheduleEntry[];
        setLessons(items.slice().sort((a, b) => String(a.start_time).localeCompare(String(b.start_time))));
      } else {
        setLessons([]);
      }
    })();
    return () => { alive = false; };
  }, [guest]);

  if (guest) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10 text-center" data-testid="today-guest">
        <h1 className="text-2xl font-bold text-[var(--text)]">Сегодня</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Войдите — и здесь будет ваш шаг на день, норма и занятия.
        </p>
        <Link href="/login?next=/today" className="btn btn-primary mt-4 inline-flex min-h-[44px] items-center gap-2 px-4">
          Войти
        </Link>
      </div>
    );
  }

  const daily = step?.daily;
  const progress = daily && daily.target > 0 ? Math.min(100, Math.round((daily.answered / daily.target) * 100)) : 0;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6" data-testid="today-mode">
      <header className="mb-4">
        <h1 className="text-2xl font-bold text-[var(--text)]">Сегодня</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Один шаг, норма дня и занятия — без остальных виджетов.
        </p>
      </header>

      {error && <p className="card mb-3 p-3 text-sm text-[var(--status-danger-fg)]">{error}</p>}

      {/* Шаг дня: одна кнопка, решение принимает сервер. */}
      <section className="card mb-3 p-4" data-testid="today-step">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
          <Target size={14} /> Следующий шаг
        </div>
        {!step ? (
          <div className="mt-2 flex items-center gap-2 text-sm text-[var(--muted)]">
            <Loader2 size={16} className="animate-spin" /> Считаем…
          </div>
        ) : (
          <>
            <p className="mt-2 text-lg font-bold text-[var(--text)]">
              {step.topic?.title || step.subject?.name || "Банк вопросов"}
            </p>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {step.kind === "marathon" && step.topic?.wrong ? `Провалов в теме: ${step.topic.wrong}` : null}
              {step.kind === "start" ? "Самая крупная тема, где ещё нет ответов" : null}
              {step.kind === "practice" && step.question_count ? `Вопросов в наборе: ${step.question_count}` : null}
              {step.kind === "done" || step.kind === "lab" ? "Дневная норма выполнена" : null}
            </p>
            {step.action_url ? (
              <Link href={step.action_url} className="btn btn-primary mt-3 inline-flex min-h-[44px] items-center gap-2 px-4">
                {STEP_LABEL[step.kind]} <ArrowRight size={16} />
              </Link>
            ) : null}
          </>
        )}
      </section>

      {/* Норма дня: счётчик, а не запрет — так и в API. */}
      <section className="card mb-3 p-4" data-testid="today-norm">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
          <Flame size={14} /> Норма дня
        </div>
        {!daily ? (
          <p className="mt-2 text-sm text-[var(--muted)]">Считаем…</p>
        ) : (
          <>
            <p className="mt-2 text-sm text-[var(--text)]">
              Отвечено <span className="font-bold">{daily.answered}</span> из {daily.target}
              {daily.done ? " · норма закрыта" : ""}
            </p>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--border)]" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${progress}%` }} />
            </div>
            <p className="mt-2 text-xs text-[var(--muted)]">
              XP сегодня: {daily.xp_today}
              {typeof daily.streak === "number" && daily.streak > 0 ? ` · дней подряд: ${daily.streak}` : ""}
            </p>
          </>
        )}
      </section>

      {/* План недели: открывается паспортом «Методист», без него — не ошибка, а подсказка. */}
      <section className="card mb-3 p-4" data-testid="today-plan">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
          <ListChecks size={14} /> План недели
        </div>
        {planLoading ? (
          <p className="mt-2 text-sm text-[var(--muted)]">Собираем план…</p>
        ) : planDenied ? (
          <p className="mt-2 text-sm text-[var(--muted)]">
            План собирает ваш паспорт «Методист».{" "}
            <Link href="/settings" className="underline">Включить его в настройках</Link> — и здесь появится
            расписание подготовки по вашим ошибкам.
          </p>
        ) : !plan || !plan.days.length ? (
          <p className="mt-2 text-sm text-[var(--muted)]">План пока не собран — ответьте на несколько вопросов.</p>
        ) : (
          <>
            <p className="mt-2 text-xs text-[var(--muted)]">{plan.note}</p>
            <ul className="mt-2 space-y-1.5">
              {plan.days.map((day) => (
                <li key={day.date} className="text-sm">
                  <span className="font-semibold text-[var(--text)]">{day.weekday}, {day.date.slice(8, 10)}.{day.date.slice(5, 7)}</span>
                  <span className="text-[var(--text)]"> — {day.headline}</span>
                  {day.tasks.length ? (
                    <ul className="ml-4 mt-0.5 space-y-0.5">
                      {day.tasks.map((task, index) => (
                        <li key={`${day.date}-${index}`} className="text-xs text-[var(--muted)]">
                          {task.title} <span className="opacity-80">· {task.why}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {/* Занятия дня из расписания. */}
      <section className="card p-4" data-testid="today-schedule">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
          <CalendarDays size={14} /> Занятия сегодня
        </div>
        {lessons === null ? (
          <p className="mt-2 text-sm text-[var(--muted)]">Загружаем расписание…</p>
        ) : lessons.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">Занятий в расписании нет — можно спокойно идти по шагу выше.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {lessons.map((lesson, index) => (
              <li key={`${lesson.start_time}-${index}`} className="flex items-baseline gap-2 text-sm">
                <span className="font-semibold text-[var(--text)]">{clock(lesson.start_time)}–{clock(lesson.end_time)}</span>
                <span className="text-[var(--text)]">{String(lesson.subject_name || lesson.title || "Занятие")}</span>
                {lesson.room ? <span className="text-[var(--muted)]">· {String(lesson.room)}</span> : null}
                {eventLabel(lesson.event_kind) ? (
                  <span className="chip flex items-center gap-1"><GraduationCap size={12} />{eventLabel(lesson.event_kind)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
