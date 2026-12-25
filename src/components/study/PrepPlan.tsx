"use client";

/**
 * «План подготовки» — сохранённый план к событию расписания (Фаза 1 дорожной
 * карты, docs/AI-STUDY-ROADMAP.md §2.1).
 *
 * Готовность и темы приходят из /academic/state (prep_topics, mastery_pct),
 * сам план — из /study-prep/plan: дни с шагами и «почему» у каждого шага.
 * План детерминированный (правила, без LLM), поэтому открывается мгновенно.
 * Если миграция study_plans ещё не применена, воркер отдаёт предпросмотр и
 * честно помечает, что отметки не сохраняются.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, Layers, Loader2, Mic, RefreshCw, Save, Sparkles, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { PrepChecklistBody } from "@/components/study/PrepChecklist";
import PrepDebts, { collectPrepDebts } from "@/components/study/PrepDebts";
import { siteFocusHref } from "@/components/site-focus";
import { compressStudyPlan, generateStudyPlan, getStudyPlan, toggleStudyPlanItem, updateStudyPlanBudget } from "@/lib/api/misc";
import { describeApiError } from "@/lib/errors";
import type { AcademicDebt, MyAssignment, StudyPlan } from "@/lib/api/types";
import { EVENT_LABEL, type AgendaItem } from "@/lib/study/agenda";

const BUDGET_OPTIONS = [15, 30, 60] as const;

function barTone(pct: number): string {
  if (pct >= 70) return "bg-[var(--status-ok-fg)]";
  if (pct >= 40) return "bg-[var(--status-warn-fg,var(--primary))]";
  return "bg-[var(--status-critical-fg)]";
}

export function PrepPlan({ item, onClose, debts, assignments }: {
  item: AgendaItem;
  onClose: () => void;
  debts?: AcademicDebt[] | null;
  assignments?: MyAssignment[] | null;
}) {
  const eventId = item.scheduleEntryId ?? null;
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [persisted, setPersisted] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [compressNote, setCompressNote] = useState<string | null>(null);
  const [showAi, setShowAi] = useState(false);
  const [budget, setBudget] = useState<number | null>(null);

  const debtRows = useMemo(
    () => collectPrepDebts({ debts, assignments, eventDate: item.date, subjectName: item.subject }),
    [debts, assignments, item.date, item.subject],
  );

  useEffect(() => {
    if (!eventId) {
      setBusy(false);
      setError("У события нет записи в расписании — по нему нельзя собрать план.");
      return;
    }
    let cancelled = false;
    void (async () => {
      const result = await getStudyPlan(eventId);
      if (cancelled) return;
      if (result.ok) {
        setPlan(result.data.plan);
        setPersisted(result.data.persisted);
        setNotice(result.data.service_notice ?? null);
        // Черновик ещё не в study_plans: сохраняем сразу, чтобы «Готовиться» была
        // одним экраном (план + акценты), а отметки не терялись после закрытия.
        if (!result.data.persisted && !result.data.plan.id) {
          const saved = await generateStudyPlan(eventId);
          if (cancelled) return;
          if (saved.ok) {
            setPlan(saved.data.plan);
            setPersisted(saved.data.persisted);
            setNotice(saved.data.service_notice ?? null);
          }
        }
      } else {
        setError(describeApiError(result.error));
      }
      setBusy(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  const save = useCallback(async () => {
    if (!eventId) return;
    setBusy(true);
    setError(null);
    const result = await generateStudyPlan(eventId);
    setBusy(false);
    if (!result.ok) {
      setError(describeApiError(result.error));
      return;
    }
    setPlan(result.data.plan);
    setPersisted(result.data.persisted);
    setNotice(result.data.service_notice ?? null);
  }, [eventId]);

  // Фаза 6: повторения предмета подтягиваются к вечеру накануне события.
  const compress = useCallback(async () => {
    const current = plan;
    if (!current?.id) return;
    setBusy(true);
    const result = await compressStudyPlan(current.id);
    setBusy(false);
    if (!result.ok) {
      setError(describeApiError(result.error));
      return;
    }
    const when = result.data.target_due.slice(0, 10).split("-").reverse().join(".");
    setCompressNote(`Повторения сжаты: ${result.data.moved} карточек доступны с ${when}.`);
  }, [plan]);

  // S1-B: смена дневного бюджета — сохранённый план пересобирает воркер
  // (отметки переносятся), черновик пересобирается предпросмотром.
  const changeBudget = useCallback(async (minutes: number) => {
    setBudget(minutes);
    const current = plan;
    if (!current) return;
    if (current.id && persisted) {
      const result = await updateStudyPlanBudget(current.id, minutes);
      if (result.ok) setPlan(result.data.plan);
      return;
    }
    if (!eventId) return;
    const result = await getStudyPlan(eventId, { cache: "no-store" }, minutes);
    if (result.ok) {
      setPlan(result.data.plan);
      setPersisted(result.data.persisted);
      setNotice(result.data.service_notice ?? null);
    }
  }, [plan, persisted, eventId]);

  const toggle = useCallback(
    (dayDate: string, index: number) => {
      const current = plan;
      if (!current) return;
      const done = !current.days.find((day) => day.date === dayDate)?.items[index]?.done;
      setPlan({
        ...current,
        days: current.days.map((day) =>
          day.date === dayDate
            ? { ...day, items: day.items.map((entry, i) => (i === index ? { ...entry, done } : entry)) }
            : day,
        ),
      });
      if (!current.id || !persisted) return;
      void toggleStudyPlanItem(current.id, { day: dayDate, index, done }).then((result) => {
        if (result.ok) setPlan(result.data.plan);
      });
    },
    [plan, persisted],
  );

  // null = темы ещё не измерены (нет ни одной попытки по ним). Тогда честно
  // пишем «нет данных», а не «готовность 0%».
  // Свежее значение — из /academic/state (item.masteryPct, там null = не измерено),
  // в сохранённом плане лежит число для истории.
  const measured = item.masteryPct !== undefined ? item.masteryPct : plan?.mastery_pct ?? null;
  const readiness = measured == null ? null : Math.max(0, Math.min(100, Math.round(Number(measured))));
  const kindLabel = EVENT_LABEL[item.kind] || "занятие";
  const totalItems = plan?.days.reduce((sum, day) => sum + day.items.length, 0) ?? 0;
  const doneItems = plan?.days.reduce((sum, day) => sum + day.items.filter((entry) => entry.done).length, 0) ?? 0;
  const effectiveBudget = budget ?? plan?.daily_minutes ?? 30;
  const indicators = plan?.indicators ?? null;
  // S1-C: устный прогон — билет аттестации, а без неё — экзаменатор в звонке.
  const oralHref = plan?.attestation?.test_id
    ? `/tests/preparation/${plan.attestation.test_id}/oral`
    : item.subjectSlug
      ? siteFocusHref({ subjectSlug: item.subjectSlug, kind: "colloquium" })
      : null;

  return (
    <Modal
      open
      onClose={onClose}
      labelledBy="prep-plan-title"
      sheet
      size="none"
      card={false}
      className="max-h-[88dvh] max-w-2xl overflow-y-auto rounded-t-2xl bg-[var(--card)] p-5 shadow-2xl sm:rounded-2xl"
    >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="prep-plan-title" className="flex items-center gap-2 text-lg font-bold">
              <CalendarClock className="h-5 w-5 text-[var(--primary)]" /> Подготовка к событию
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {item.title} · {kindLabel}
              {item.date ? ` · ${item.date.split("-").reverse().join(".")}` : ""}
              {item.daysLeft != null ? ` · через ${item.daysLeft} дн.` : ""}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl p-1 hover:bg-slate-100" aria-label="Закрыть">
            <X className="h-5 w-5" />
          </button>
        </div>

        {debtRows.length ? <div className="mt-4"><PrepDebts rows={debtRows} /></div> : null}

        {busy && !plan ? (
          <p className="mt-4 inline-flex items-center gap-2 text-sm text-[var(--muted)]">
            <Loader2 className="h-4 w-4 animate-spin" /> Собираем темы события и освоенность…
          </p>
        ) : error ? (
          <p className="mt-4 text-sm text-[var(--status-critical-fg)]">{error}</p>
        ) : plan ? (
          <>
            <div className="mt-4 rounded-xl border border-[var(--border)] px-3 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-semibold">
                  Готовность: {readiness == null ? "нет данных" : `${readiness}%`}
                </span>
                <span className="text-xs text-[var(--muted)]">
                  {plan.topics.length ? `тем события: ${plan.topics.length}` : "темы события пока не привязаны — начнём с программы и диагностики"}
                  {totalItems ? ` · шагов: ${doneItems} из ${totalItems}` : ""}
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--border)]">
                <div
                  className={"h-full rounded-full transition-all " + (readiness == null ? "bg-[var(--border)]" : barTone(readiness))}
                  style={{ width: `${readiness ?? 0}%` }}
                />
              </div>
              {totalItems ? (
                <>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--muted)]">
                    <span>Шаги плана</span>
                    <span className="font-semibold">{doneItems} из {totalItems} · {Math.round((doneItems / totalItems) * 100)}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
                    <div
                      className="h-full rounded-full bg-[var(--primary)] transition-all"
                      style={{ width: `${Math.round((doneItems / totalItems) * 100)}%` }}
                    />
                  </div>
                </>
              ) : null}
              {plan.topics.length ? (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {plan.topics.map((topic, index) => (
                    <li
                      key={topic.topic_id || `${topic.title}-${index}`}
                      className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--muted)]"
                      title={typeof topic.mastery_pct === "number" ? `Освоено ${Math.round(topic.mastery_pct)}%` : "Освоенность ещё не измерена"}
                    >
                      {topic.title}
                      {typeof topic.mastery_pct === "number" ? ` · ${Math.round(topic.mastery_pct)}%` : ""}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
              <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[var(--muted)]">
                {indicators?.viewed != null ? `Просмотрено: ${indicators.viewed} из ${indicators.measured}` : "Просмотрено: не измерено"}
              </span>
              <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[var(--muted)]">
                {indicators?.recognized != null ? `Узнаю в тесте: ${indicators.recognized} из ${indicators.measured}` : "Узнаю в тесте: не измерено"}
              </span>
              <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[var(--muted)]">
                {indicators?.speakable != null ? `Могу рассказать: ${indicators.speakable} из ${indicators.measured}` : "Могу рассказать: не измерено"}
              </span>
              <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[var(--muted)]">
                {indicators?.durable != null ? `Устойчиво 3+ дня: ${indicators.durable} из ${indicators.measured}` : "Устойчиво: не измерено"}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[var(--muted)]">Бюджет дня:</span>
              {BUDGET_OPTIONS.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => void changeBudget(minutes)}
                  aria-pressed={effectiveBudget === minutes}
                  className={
                    "rounded-full border px-2.5 py-1 font-semibold transition " +
                    (effectiveBudget === minutes
                      ? "border-transparent bg-[var(--primary-soft)] text-[var(--primary)]"
                      : "border-[var(--border)] text-[var(--muted)] hover:border-[var(--primary)]/50")
                  }
                >
                  {minutes} мин
                </button>
              ))}
            </div>

            {plan.attestation ? (
              <div className="mt-3 rounded-xl border border-[var(--border)] px-3 py-2">
                <p className="text-xs font-bold uppercase tracking-wide text-[var(--primary)]">Программа аттестации</p>
                <p className="mt-0.5 text-sm text-[var(--text)]">
                  {plan.attestation.title} · этапов {plan.attestation.stages_count} · тестов {plan.attestation.tests_count} · задач {plan.attestation.tasks_count}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-3 text-xs font-semibold">
                  <Link href={`/subjects/${plan.subject_slug ?? item.subjectSlug ?? ""}/attestations/${plan.attestation.slug}`} className="text-[var(--primary)]">
                    Программа →
                  </Link>
                  {plan.attestation.test_id ? (
                    <Link href={`/tests?open=${plan.attestation.test_id}`} className="text-[var(--primary)]">Полный проход →</Link>
                  ) : null}
                </div>
              </div>
            ) : null}
            {oralHref ? (
              <Link href={oralHref} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--primary-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--primary)]">
                <Mic className="h-3.5 w-3.5" /> Устный прогон голосом
              </Link>
            ) : null}

            {compressNote ? <p className="mt-2 text-xs text-[var(--status-ok-fg)]">{compressNote}</p> : null}

            <ol className="mt-4 space-y-3">
              {plan.days.map((day) => (
                <li key={day.date} className="rounded-xl border border-[var(--border)] px-3 py-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--primary)]">{day.label}</p>
                  <ul className="mt-1.5 space-y-1.5">
                    {day.items.map((entry, index) => (
                      <li key={`${day.date}-${index}`} className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => toggle(day.date, index)}
                          aria-pressed={entry.done}
                          aria-label={entry.done ? "Снять отметку" : "Отметить выполненным"}
                          className={
                            "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] transition " +
                            (entry.done
                              ? "border-transparent bg-[var(--status-ok-fg)] text-[var(--status-solid-ink)]"
                              : "border-[var(--border)] hover:border-[var(--primary)]")
                          }
                        >
                          {entry.done ? "✓" : ""}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className={"text-sm " + (entry.done ? "text-[var(--muted)] line-through" : "")}>{entry.title}</p>
                          <p className="text-[11px] text-[var(--muted)]">почему: {entry.why}</p>
                        </div>
                        <Link
                          href={entry.href}
                          className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--primary)]"
                        >
                          Открыть <ArrowRight className="h-3 w-3" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>

            <div className="mt-4 rounded-xl border border-[var(--border)] px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-[var(--primary)]">Акценты ИИ</p>
                <button
                  type="button"
                  onClick={() => setShowAi((value) => !value)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--primary)]/50"
                >
                  <Sparkles className="h-3.5 w-3.5" /> {showAi ? "Скрыть" : "Показать акценты"}
                </button>
              </div>
              {showAi ? (
                <PrepChecklistBody item={item} />
              ) : (
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Подсказки ИИ по темам события поверх плана — по запросу, чтобы не тратить квоту.
                </p>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
              <p className="max-w-sm text-xs text-[var(--muted)]">
                {persisted
                  ? "План сохранён: отметки вернутся при следующем открытии."
                  : notice || "План не сохранён — сохраните, чтобы отметки не терялись."}
              </p>
              {persisted && plan.id ? (
                <button
                  type="button"
                  onClick={() => void compress()}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--primary)]/50 disabled:opacity-50"
                >
                  <Layers className="h-3.5 w-3.5" /> Сжать повторения
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => void save()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--primary)]/40 px-3 py-1.5 text-xs font-semibold text-[var(--primary)] transition hover:bg-[var(--primary-soft)] disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : persisted ? <RefreshCw className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                {persisted ? "Пересобрать" : "Сохранить план"}
              </button>
            </div>
          </>
        ) : null}
    </Modal>
  );
}
