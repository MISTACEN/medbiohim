"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Dumbbell, FlaskConical, Loader2, PlayCircle, Target, Trophy } from "lucide-react";
import { getNextStep } from "@/lib/api/next-step";

type NextStep = {
  kind: "start" | "marathon" | "practice" | "done" | "lab";
  subject: { id: string; slug: string; name: string } | null;
  topic: { id: string; title: string; count: number; solved: number; wrong: number } | null;
  topics: Array<{ id: string; title: string; wrong?: number }>;
  question_count: number;
  action_url: string | null;
  /** Дневная норма и XP; норма не блокирует учёбу — только счётчик. */
  daily?: { target: number; answered: number; correct: number; xp_today: number; xp_total: number; done: boolean; streak?: number; best_streak?: number };
};

const COPY: Record<NextStep["kind"], { label: string; title: string; icon: typeof Target }> = {
  start: { label: "Начать", title: "С чего начать", icon: PlayCircle },
  marathon: { label: "Открыть марафон", title: "Сначала — провалы", icon: Dumbbell },
  practice: { label: "Продолжить", title: "Следующий шаг", icon: Target },
  done: { label: "К банку вопросов", title: "Всё закрыто", icon: Trophy },
  lab: { label: "Открыть опыты", title: "Норма выполнена", icon: FlaskConical },
};

/**
 * «Что дальше» на главной: одна кнопка, одно действие.
 *
 * Решение считает сервер (`GET /me/next-step`) по профилю ответов:
 * нет ответов → самая крупная тема; есть провалы (≥5) → марафон по ним;
 * провалов мало → следующая нетронутая тема; всё закрыто → банк вопросов.
 * Карточка только показывает и ведёт по готовому `action_url`.
 */
export default function NextStepCard() {
  const [step, setStep] = useState<NextStep | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getNextStep()
      .then((result: any) => {
        if (cancelled) return;
        if (result?.ok && result.data?.kind) setStep(result.data as NextStep);
        else setFailed(true);
      })
      .catch(() => !cancelled && setFailed(true))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, []);

  // Без данных карточка молчит: пустая плашка «что дальше» хуже, чем её отсутствие.
  if (loading) {
    return (
      <div
        className="cl-card flex items-center gap-2 px-4 py-3 text-sm text-[var(--muted)]"
        role="status"
        aria-live="polite"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Подбираю следующий шаг…
      </div>
    );
  }
  if (failed || !step) return null;

  const copy = COPY[step.kind];
  const Icon = copy.icon;
  const topicTitle = step.kind === "lab"
    ? "Лабораторные опыты"
    : step.kind === "marathon"
    ? step.topics.map((topic) => topic.title).slice(0, 3).join(" · ") || "пройденные с ошибками темы"
    : step.topic?.title || "банк вопросов";
  const subtitle = step.kind === "lab"
    ? "На сегодня норму закрыли — можно разобрать опыт в лаборатории или просто отдохнуть."
    : step.kind === "marathon"
    ? `Вы ошибались в ${step.question_count} заданиях — соберите их в один заход.`
    : step.kind === "start"
      ? `Самая крупная тема предмета «${step.subject?.name || ""}»: ${step.question_count} вопросов без подсказок.`
      : step.kind === "practice"
        ? `Тема «${topicTitle}»: ${step.question_count} вопросов, ответы появятся только после попытки.`
        : `Темы предмета «${step.subject?.name || ""}» закрыты — можно повторить любую из банка.`;

  return (
    <section className="cl-panel p-4 sm:p-5" aria-labelledby="next-step-title">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--on-primary-soft)]">
            <Icon className="h-4 w-4" aria-hidden="true" /> {copy.title}
          </p>
          <h2 id="next-step-title" className="section-title mt-1">
            {topicTitle}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">{subtitle}</p>
          {step.daily && step.daily.target > 0 && (
            <div
              className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--muted)]"
              data-testid="next-step-daily"
            >
              <span className="font-semibold text-[var(--text)]">
                {step.daily.done ? "Норма на сегодня выполнена" : `Сегодня ${step.daily.answered} из ${step.daily.target}`}
              </span>
              <span className="h-1.5 w-28 overflow-hidden rounded-full bg-[var(--track)]" aria-hidden="true">
                <span
                  className="block h-full rounded-full bg-[var(--primary-solid)]"
                  style={{ width: `${Math.min(100, Math.round((step.daily.answered / step.daily.target) * 100))}%` }}
                />
              </span>
              <span className="tabular-nums">
                +{step.daily.xp_today} XP за сегодня{step.daily.xp_total > step.daily.xp_today ? ` · всего ${step.daily.xp_total}` : ""}
              </span>
              {(step.daily.streak || 0) > 1 && <span data-testid="next-step-streak">серия {step.daily.streak} дн.</span>}
            </div>
          )}
        </div>
        {step.action_url && (
          <Link
            href={step.action_url}
            className="cl-btn cl-btn-primary w-full shrink-0 sm:w-auto"
            data-testid="next-step-action"
          >
            {copy.label} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </div>
    </section>
  );
}
