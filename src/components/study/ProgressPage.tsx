"use client";

/**
 * «Прогресс» — самостоятельная страница (Ф6-03).
 *
 * Раньше `/progress` был редиректом на `/study#progress`, и прогресс жил внутри
 * хаба: две страницы с одной задачей, но ни одна не отвечала на вопрос «где у
 * меня проседает». Теперь разделение такое:
 *   /study     — что делать сегодня (план дня, лента, подготовка, отработки);
 *   /progress  — как обстоят дела (цифры по предметам и темам, что подтянуть).
 *
 * Цифры не пересчитываются на клиенте: `GET /progress` (общая сводка),
 * `/progress/summary` (точность по предметам) и `/progress/mastery` (темы).
 * Нет данных — прочерк, а не «null%» и не выдуманный ноль.
 */
import Link from "next/link";
import { useMemo } from "react";
import { ArrowLeft, Loader2, RefreshCw, Target, TrendingUp } from "lucide-react";
import { getProgressMastery, getProgressSummary } from "@/lib/api";
import { ReadinessCard } from "@/components/study/ReadinessCard";
import SimulationProgressCard from "@/components/labs/SimulationProgressCard";
import { describeApiError } from "@/lib/errors";
import { hasSessionMarker } from "@/lib/auth/session";
import { useApiRequest } from "@/hooks/useApiRequest";
import { pluralRu } from "@/lib/plural";
import { fmtBuildTime } from "@/lib/study/plan-cache";
import { useStudyProgress } from "@/lib/study/study-data";
import { StudyEmptyState } from "@/components/study/StudyEmptyState";
import { useStudySession } from "@/components/study/useStudySession";
import { MasteryBadge } from "@/components/progress/MasteryBadge";
import { assessMastery } from "@/lib/mastery-confidence";
import { radarForErrors } from "@/lib/learning-radar";
import { topicTestHref } from "@/lib/learning/topicLinks";

type SubjectSummary = {
  subject_id: string;
  name: string | null;
  slug: string | null;
  test_attempts: number;
  test_accuracy: number | null;
  trainer_answered: number;
  trainer_accuracy: number | null;
  attendance?: { present: number; total: number; percent: number } | null;
  srs?: { total: number; due: number } | null;
};

type SummaryPayload = {
  subjects: SubjectSummary[];
  focus: Array<{ subject_id: string; name: string | null; slug: string | null; accuracy: number; source: string }>;
  activity30: Array<{ date: string; count: number }>;
  srs: { total: number; due: number };
};

type MasteryTopic = {
  topic_id?: string | null;
  title?: string | null;
  percent?: number | null;
  answered?: number;
  /** Разных вопросов темы, затронутых ответами (из /progress/mastery). */
  answered_questions?: number;
  wrong?: number;
  questions_in_source?: number;
  last_answered_at?: string | null;
  last_error_at?: string | null;
};
type MasteryPayload = {
  subject?: { slug?: string | null; name?: string | null } | null;
  topics?: MasteryTopic[];
  /** Очередь отработки с сервера: слабые вопросы по темам (для радара ошибок). */
  queue?: Array<{
    question_id?: string | null;
    topic_id?: string | null;
    topic_title?: string | null;
    prompt?: string | null;
    wrong?: number;
    streak?: number;
    correct?: number;
  }>;
};

/** Процент или прочерк: `null` не должен превращаться в «null%». */
function pctLabel(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? `${Math.round(value)}%` : "—";
}

function toneFor(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "var(--muted)";
  if (value >= 80) return "var(--status-ok-fg)";
  if (value >= 50) return "var(--status-warn-fg)";
  return "var(--status-critical-fg)";
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
      <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">{label}</p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums text-[var(--text)]">{value}</p>
      {hint ? <p className="mt-1 text-xs text-[var(--muted)]">{hint}</p> : null}
    </div>
  );
}

export function ProgressPage() {
  const session = useStudySession();
  // W58-AUTH-GATE-NOAUTHWAIT: при маркере cookie-сессии запросы стартуют сразу,
  // не дожидаясь /auth/me; экран входа/загрузки по-прежнему решает session.
  const eager = session.ready || hasSessionMarker();
  const source = useStudyProgress({ enabled: eager, scope: session.userId, groupId: session.groupId });

  const summaryRequest = useApiRequest<{ payload: SummaryPayload | null; error: string | null }>(
    async (signal) => {
      const result = await getProgressSummary({ signal });
      return result.ok
        ? { payload: result.data as SummaryPayload, error: null }
        : { payload: null, error: describeApiError(result.error) };
    },
    [eager],
    { enabled: eager },
  );

  const masteryRequest = useApiRequest<{ payload: MasteryPayload | null; error: string | null }>(
    async (signal) => {
      const result = await getProgressMastery({ limit: 50 }, { signal });
      return result.ok
        ? { payload: result.data as MasteryPayload, error: null }
        : { payload: null, error: describeApiError(result.error) };
    },
    [eager],
    { enabled: eager },
  );

  const overall = source.data?.overall_pct ?? null;
  const homework = source.data?.homework;
  const tests = source.data?.tests;
  const summary = summaryRequest.data?.payload ?? null;
  const mastery = masteryRequest.data?.payload ?? null;

  const subjects = summary?.subjects ?? [];
  const focus = summary?.focus ?? [];
  const topics = useMemo(
    () => (mastery?.topics ?? []).filter((topic) => typeof topic.percent === "number"),
    [mastery],
  );
  const lowest = useMemo(
    () => [...topics].sort((a, b) => Number(a.percent) - Number(b.percent)).slice(0, 8),
    [topics],
  );

  // У-801: «Радар ошибок» — очередь отработки (`queue`) раскладывается по темам
  // через `radarForErrors`: понятие здесь = тема, ошибка = слабый вопрос.
  // Ранжирование по числу неотработанных вопросов, без выдуманных связей.
  const radar = useMemo(() => {
    const concepts = new Map<string, { id: string; title: string; topicKey: string }>();
    for (const topic of mastery?.topics ?? []) {
      const id = String(topic.topic_id ?? "").trim();
      const title = String(topic.title ?? "").trim();
      if (id && title) concepts.set(id, { id, title, topicKey: id });
    }
    for (const item of mastery?.queue ?? []) {
      const id = String(item.topic_id ?? "").trim();
      if (!id || concepts.has(id)) continue;
      concepts.set(id, {
        id,
        title: String(item.topic_title ?? "").trim() || "Тема без названия",
        topicKey: id,
      });
    }
    const errors = (mastery?.queue ?? [])
      .map((item) => ({
        questionId: String(item.question_id ?? "").trim(),
        topicKey: String(item.topic_id ?? "").trim(),
      }))
      .filter((item) => item.questionId && item.topicKey);
    return radarForErrors({ errors, concepts: [...concepts.values()] }).slice(0, 5);
  }, [mastery]);
  const radarSlug = mastery?.subject?.slug ?? null;

  const builtAt = source.fetchedAt;
  const loading = source.loading || summaryRequest.loading || masteryRequest.loading;

  // Шапка статична: h1 «Прогресс» виден сразу, не дожидаясь /auth/me.
  // Гейт сессии — только блок состояния под шапкой (загрузка / вход).
  const header = (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <Link href="/study" className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--muted)] hover:text-[var(--primary)]">
          <ArrowLeft className="h-3.5 w-3.5" /> Учёба
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Прогресс</h1>
        <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
          Точность тестов и тренажёра, посещаемость и темы, которые проседают. План дня и отработки — на «Учёбе».
        </p>
      </div>
      {session.signedIn ? (
        <div className="flex flex-col items-end gap-1 text-[12px] text-[var(--muted)]">
          <span data-testid="progress-built">собрано в {fmtBuildTime(builtAt)}</span>
          <button
            type="button"
            data-testid="progress-refresh"
            onClick={() => {
              source.refresh();
              summaryRequest.reload();
              masteryRequest.reload();
            }}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-2.5 py-1 font-semibold text-[var(--primary)] transition hover:border-[var(--primary)]/50"
          >
            <RefreshCw className={"h-3 w-3" + (loading ? " animate-spin" : "")} aria-hidden="true" /> обновить
          </button>
        </div>
      ) : null}
    </header>
  );

  return (
    <div className="space-y-5">
      {header}
      {session.status === "loading" ? (
        <p className="card flex items-center gap-2 p-6 text-sm text-[var(--muted)]" role="status">
          <Loader2 className="h-4 w-4 animate-spin" /> Проверяем сессию…
        </p>
      ) : !session.signedIn ? (
        <div className="card flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold">Прогресс считается по вашей сессии</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Войдите — и страница покажет точность по предметам и темам.</p>
          </div>
          <Link href="/login?next=%2Fprogress" className="btn btn-primary w-fit text-sm">
            Войти
          </Link>
        </div>
      ) : (
        <>
          {/* У-782: готовность к зачёту стоит первой — это ответ на главный вопрос
              студента, а точность по темам ниже объясняет, из чего он сложился. */}
          <ReadinessCard enabled={session.ready} />

      {source.error ? <p className="text-sm text-[var(--status-critical-fg)]">{source.error}</p> : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat
          label="Общий"
          value={pctLabel(overall)}
          hint={overall == null ? "сервер ещё не считал" : "ДЗ и завершённые попытки"}
        />
        <Stat
          label="ДЗ"
          value={homework && homework.total > 0 ? `${homework.done}/${homework.total}` : "—"}
          hint={homework && homework.total > 0 ? pctLabel((homework.done / homework.total) * 100) : "заданий нет"}
        />
        <Stat
          label="Тесты"
          value={tests && tests.attempts > 0 ? `${tests.finished ?? 0}/${tests.attempts}` : "—"}
          hint={tests?.avg_score != null ? `средний балл ${Math.round(Number(tests.avg_score))}` : "оценок нет"}
        />
        <Stat
          label="Предметы"
          value={subjects.length ? String(subjects.length) : "—"}
          hint={subjects.length ? pluralRu(subjects.length, ["предмет", "предмета", "предметов"]) : "нет данных"}
        />
      </div>

      {/* Прогресс симуляций хранится локально (lib/learning/progress) и
          запросов не делает; раньше виджет жил в удалённом ProgressSection. */}
      <SimulationProgressCard />

      {summaryRequest.error ? (
        <p className="text-sm text-[var(--muted)]">Сводка по предметам недоступна: {summaryRequest.error}</p>
      ) : null}

      {summaryRequest.loading && !summary ? (
        <p className="card flex items-center gap-2 p-4 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" /> Считаем точность по предметам…
        </p>
      ) : subjects.length ? (
        <section className="card p-4">
          <h2 className="inline-flex items-center gap-1.5 text-base font-bold">
            <TrendingUp className="h-4 w-4 text-[var(--primary)]" /> По предметам
          </h2>
          <ul className="mt-3 space-y-3">
            {subjects.map((subject) => {
              const accuracy = subject.test_accuracy ?? subject.trainer_accuracy ?? null;
              return (
                <li key={subject.subject_id} className="rounded-xl border border-[var(--border)] px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/subjects/${subject.slug || subject.subject_id}`}
                      className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-[var(--text)] hover:text-[var(--primary)]"
                    >
                      {subject.name || "Предмет без названия"}
                    </Link>
                    <span className="text-xs font-semibold tabular-nums" style={{ color: toneFor(accuracy) }}>
                      {pctLabel(accuracy)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    тесты: {pctLabel(subject.test_accuracy)} ({subject.test_attempts}
                    {subject.test_attempts ? ` ${pluralRu(subject.test_attempts, ["попытка", "попытки", "попыток"])}` : ""}) ·
                    тренажёр: {pctLabel(subject.trainer_accuracy)} ({subject.trainer_answered}{" "}
                    {pluralRu(subject.trainer_answered, ["ответ", "ответа", "ответов"])})
                    {subject.attendance ? ` · посещаемость: ${pctLabel(subject.attendance.percent)} (${subject.attendance.present}/${subject.attendance.total}, самоотчёт)` : ""}
                  </p>
                  {accuracy != null ? (
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.max(3, Math.min(100, accuracy))}%`, background: toneFor(accuracy) }}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <StudyEmptyState
          title="Пока нет попыток тестов и ответов в тренажёре"
          body="Точность по предметам считается из завершённых попыток и ответов тренажёра. Пройди первый тест — цифры появятся здесь."
          action={{ href: "/tests", label: "Открыть тесты" }}
        />
      )}

      {focus.length ? (
        <section className="card p-4">
          <h2 className="inline-flex items-center gap-1.5 text-base font-bold">
            <Target className="h-4 w-4 text-[var(--status-critical-fg)]" /> Что подтянуть
          </h2>
          <ul className="mt-3 space-y-1.5">
            {focus.map((item) => (
              <li key={item.subject_id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full bg-[var(--status-critical-bg)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--status-critical-fg)]">
                  {pctLabel(item.accuracy)}
                </span>
                <Link href={`/subjects/${item.slug || item.subject_id}`} className="inline-flex min-h-[44px] items-center font-medium text-[var(--primary)] hover:underline">
                  {item.name || "Предмет без названия"}
                </Link>
                <span className="text-xs text-[var(--muted)]">по {item.source}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {masteryRequest.error ? (
        <p className="text-sm text-[var(--muted)]">Разбивка по темам недоступна: {masteryRequest.error}</p>
      ) : null}

      {lowest.length ? (
        <section className="card p-4">
          <h2 className="text-base font-bold">Темы, где проседает</h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {mastery?.subject?.name ? `${mastery.subject.name}: ` : ""}освоение ниже всего — по последнему прогону
          </p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {lowest.map((topic, index) => {
              // У-806: процент честен только при надёжной выборке — рядом бейдж.
              const masteryInput = {
                attempts: Number(topic.answered) || 0,
                correct: Math.max(0, (Number(topic.answered) || 0) - (Number(topic.wrong) || 0)),
                lastAt: topic.last_answered_at ?? null,
                now: new Date().toISOString(),
                totalQuestions: Number(topic.questions_in_source) || 0,
                questionsTouched: Number(topic.answered_questions) || 0,
              };
              const assessment = assessMastery(masteryInput);
              return (
              <li
                key={topic.topic_id || `${topic.title}-${index}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-3 py-2 text-sm"
              >
                <span className="min-w-0 truncate font-medium">{topic.title || "Тема без названия"}</span>
                <span className="flex shrink-0 items-center gap-2">
                  {assessment.reliable ? null : (
                    <span className="text-[11px] text-[var(--muted)]">{assessment.note}</span>
                  )}
                  <MasteryBadge input={masteryInput} percent={topic.percent} />
                  <span className="font-semibold tabular-nums" style={{ color: toneFor(topic.percent) }}>
                    {pctLabel(topic.percent)}
                  </span>
                </span>
              </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {radar.length ? (
        <section className="card p-4" data-testid="progress-radar">
          <h2 className="text-base font-bold">Радар ошибок</h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            Темы, где осталось больше всего неотработанных вопросов — по очереди последнего прогона
          </p>
          <ul className="mt-3 space-y-1.5">
            {radar.map((entry) => (
              <li key={entry.conceptId} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--status-warn-fg)]">
                  {entry.priority} {pluralRu(entry.priority, ["вопрос", "вопроса", "вопросов"])}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{entry.title}</span>
                <Link
                  href={radarSlug ? topicTestHref(radarSlug, entry.conceptId) : "/tests"}
                  aria-label={`Отработать: ${entry.title}`}
                  className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[var(--primary)] hover:underline"
                >
                  Отработать
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
        </>
      )}
    </div>
  );
}
