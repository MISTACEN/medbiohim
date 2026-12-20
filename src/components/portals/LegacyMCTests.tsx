"use client";

import { RichChemText } from "@/components/chemistry/RichChemText";

import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronLeft, Loader2, XCircle } from "lucide-react";
import {
  loadMcIndex,
  loadMcTest,
  type PortalMcIndexEntry,
  type PortalMcQuestion,
} from "@/lib/portalContent";
import { mediaUrl } from "@/lib/media-url";

function normalizeAnswer(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("ru")
    .replace(/ё/g, "е")
    .replace(/[\s\u00a0.,;:()–—-]+/g, "");
}

function isQuestionCorrect(question: PortalMcQuestion, value: number | string | undefined) {
  if (question.kind === "text") {
    if (typeof value !== "string") return false;
    const submitted = normalizeAnswer(value);
    return Boolean(submitted && question.acceptedAnswers?.some((answer) => normalizeAnswer(answer) === submitted));
  }
  return typeof question.correct === "number" && value === question.correct;
}

/**
 * Вопросы для самопроверки: в банке нет ни вариантов ответа, ни эталона (банки
 * физхимии `physchem-selfcheck-*` — перечень вопросов к занятию). Без отдельной
 * ветки они рисовались пустым гридом вариантов: ответить нечем, «Отвечено» не
 * росло, и кнопка «Проверить» оставалась заблокированной навсегда.
 */
const SELF_CHECK_MARK = "самопроверка";

function isSelfCheckQuestion(question: PortalMcQuestion): boolean {
  if (question.selfCheck) return true;
  return !question.needsFigure
    && question.kind !== "text"
    && (question.options ?? []).length === 0
    && !String(question.answer ?? "").trim();
}

/** Легаси MC-тесты (биология, физика, математика, история, оргхим, физиология). */
export default function LegacyMCTests({ subjectIds, initialTestId }: { subjectIds?: string[]; initialTestId?: string }) {
  const [index, setIndex] = useState<PortalMcIndexEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [archive, setArchive] = useState(false);
  const [questions, setQuestions] = useState<PortalMcQuestion[] | null>(null);
  const [picks, setPicks] = useState<Record<string, number | string>>({});
  // Проверка идёт по вопросу: студент видит вердикт сразу после ответа, а не
  // после того, как ответит на все 50 (аудит мобильного интерфейса 09.12).
  const [checkedIds, setCheckedIds] = useState<Record<string, true>>({});
  const initialTestOpened = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadMcIndex()
      .then((idx) => alive && setIndex(idx.tests))
      .catch((e) => alive && setError(String(e?.message || e)));
    return () => {
      alive = false;
    };
  }, []);

  const tests = useMemo(() => {
    if (!index) return [];
    if (!subjectIds?.length) return index;
    const set = new Set(subjectIds);
    return index.filter((t) => set.has(t.subjectId));
  }, [index, subjectIds]);

  async function open(id: string) {
    setActiveId(id);
    setArchive(false);
    setQuestions(null);
    setPicks({});
    setCheckedIds({});
    try {
      const t = await loadMcTest(id);
      setQuestions(t.questions);
    } catch (e: any) {
      setError(String(e?.message || e));
      setActiveId(null);
    }
  }

  /**
   * Архивные банки (занятия кафедры) выведены из каталога, но их файлы на месте и на
   * них ссылается поиск знаний (`?mc=chem-archive-l1`). Раньше такая ссылка упиралась
   * в «тест не найден»: банк есть, открыть нельзя. Пробуем файл напрямую.
   */
  async function openFromArchive(id: string) {
    setActiveId(id);
    setArchive(true);
    setQuestions(null);
    setPicks({});
    setCheckedIds({});
    try {
      const t = await loadMcTest(id);
      setQuestions(t.questions);
    } catch {
      setArchive(false);
      setActiveId(null);
      setError("Этот тест не найден ни в каталоге, ни в архиве.");
    }
  }

  useEffect(() => {
    if (!initialTestId || !index || initialTestOpened.current === initialTestId) return;
    initialTestOpened.current = initialTestId;
    if (index.some((test) => test.id === initialTestId)) {
      void open(initialTestId);
      return;
    }
    // В каталоге нет — но файл банка может существовать (архив кафедры).
    void openFromArchive(initialTestId);
  }, [index, initialTestId]);

  if (error) return <div className="card p-5 text-sm text-[var(--status-critical-fg)]">{error}</div>;
  if (!index) {
    return (
      <div className="card flex items-center gap-2 p-5 text-sm text-[var(--muted)]">
        <Loader2 className="size-4 animate-spin" /> Загружаем тесты…
      </div>
    );
  }

  if (activeId) {
    // Вопросы с рисунком из методички не оцениваются: их нельзя ответить в интерфейсе,
    // поэтому они не входят ни в «отвечено», ни в знаменатель результата.
    const scored = questions?.filter((q) => !q.needsFigure && !isSelfCheckQuestion(q)) ?? [];
    const selfCheck = questions?.filter(isSelfCheckQuestion) ?? [];
    // Считаем ответы только по оцениваемым вопросам: иначе отметки
    // самопроверки раздували «Отвечено» сверх знаменателя.
    const answeredCount = scored.filter((q) => {
      const value = picks[String(q.id)];
      return typeof value === "number" || (typeof value === "string" && value.trim().length > 0);
    }).length;
    const selfCheckMarked = selfCheck.filter((q) => picks[String(q.id)] === SELF_CHECK_MARK).length;
    const isCheckedQuestion = (q: PortalMcQuestion) => Boolean(checkedIds[String(q.id)]);
    const checkedCount = scored.filter(isCheckedQuestion).length;
    const correctCount = scored.filter((q) => isCheckedQuestion(q) && isQuestionCorrect(q, picks[String(q.id)])).length;
    const checkAll = () =>
      setCheckedIds((current) => {
        const next = { ...current };
        for (const q of scored) {
          const value = picks[String(q.id)];
          if (typeof value === "number" || (typeof value === "string" && value.trim().length > 0)) next[String(q.id)] = true;
        }
        return next;
      });
    const resetRun = () => {
      setPicks({});
      setCheckedIds({});
    };
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => {
            setActiveId(null);
            setQuestions(null);
          }}
          className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--muted)] hover:text-[var(--text)]"
        >
          <ChevronLeft className="size-4" /> Ко всем тестам
        </button>

        {!questions && (
          <div className="card flex items-center gap-2 p-5 text-sm text-[var(--muted)]">
            <Loader2 className="size-4 animate-spin" /> Загружаем тест…
          </div>
        )}

        {archive && (
          <p className="card border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
            Архив кафедры: банк не входит в каталог тем, но открывается по прямой ссылке
            (например, из поиска по конспектам).
          </p>
        )}

        {questions && (
          <>
            <div className="grid gap-3">
              {questions.map((q, qi) => {
                const pick = picks[String(q.id)];
                const isChecked = Boolean(checkedIds[String(q.id)]);
                // Кнопка показывается только у отвеченного оцениваемого вопроса:
                // у самопроверки отметка и есть подтверждение.
                const canCheck =
                  !isChecked && pick !== undefined && !isSelfCheckQuestion(q) && !q.needsFigure;
                return (
                  <article key={String(q.id)} className="card p-4">
                    <h3 className="font-semibold text-[var(--text)]">{qi + 1}. {q.text}</h3>
                    {q.image && (
                      <img
                        src={mediaUrl(q.image)}
                        alt={`Иллюстрация к вопросу ${qi + 1}`}
                        width={q.imageWidth}
                        height={q.imageHeight}
                        loading="lazy"
                        className="mt-3 max-h-80 max-w-full rounded-xl border border-[var(--border)] bg-white"
                      />
                    )}
                    {q.needsFigure ? (
                      // Варианты ответа в методичке были рисунком: в банке остался только
                      // ключ буквами, ответить нечем. Показываем честно, а не пустой список.
                      <p className="mt-3 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
                        Вопрос с рисунком из методички — варианты в источнике изображением.
                        Откройте PDF и сверьтесь с заданием; здесь ответ не оценивается.
                      </p>
                    ) : isSelfCheckQuestion(q) ? (
                      <div className="mt-3 rounded-xl border border-[var(--border)] bg-slate-50/60 p-3">
                        {(q.options ?? []).length > 0 && (
                          <ul className="mb-3 grid gap-1.5 text-sm text-[var(--text)]">
                            {q.options.map((opt, oi) => (
                              <li key={oi} className="flex items-start gap-2">
                                <span className="mt-0.5 text-xs font-bold text-[var(--muted)]">{String.fromCharCode(65 + oi)}</span>
                                <span>{opt}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        <p className="text-xs text-[var(--muted)]">
                          {(q.options ?? []).length > 0
                            ? "Вопрос для самопроверки: эталона в источнике нет — выберите вариант сами и сверьтесь с конспектом."
                            : "Вопрос для самопроверки: вариантов и эталона в источнике нет — сформулируйте ответ сами и сверьтесь с конспектом."}
                        </p>
                        <button
                          type="button"
                          aria-pressed={pick === SELF_CHECK_MARK}
                          onClick={() =>
                            setPicks((current) => {
                              const next = { ...current };
                              if (next[String(q.id)] === SELF_CHECK_MARK) delete next[String(q.id)];
                              else next[String(q.id)] = SELF_CHECK_MARK;
                              return next;
                            })
                          }
                          className={
                            "mt-2 rounded-xl border px-3 py-2 text-sm font-semibold transition " +
                            (pick === SELF_CHECK_MARK
                              ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
                              : "border-[var(--border)] text-[var(--muted)] hover:border-[var(--primary-border)] hover:bg-indigo-50/40")
                          }
                        >
                          {pick === SELF_CHECK_MARK ? "Отмечено: ответил сам" : "Ответил сам — отметить"}
                        </button>
                      </div>
                    ) : q.kind === "text" ? (
                      <label className="mt-3 block">
                        <span className="sr-only">Ответ на вопрос {qi + 1}</span>
                        <input
                          type="text"
                          value={typeof pick === "string" ? pick : ""}
                          disabled={isChecked}
                          onChange={(event) => setPicks((current) => ({ ...current, [String(q.id)]: event.target.value }))}
                          placeholder="Введите ответ"
                          autoComplete="off"
                          className={
                            "w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-indigo-100 disabled:bg-[var(--surface-muted)] " +
                            (isChecked
                              ? isQuestionCorrect(q, pick)
                                ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)]"
                                : "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]"
                              : "border-[var(--border)]")
                          }
                        />
                        {isChecked && (
                          <span className={"mt-2 block text-xs font-semibold " + (isQuestionCorrect(q, pick) ? "text-[var(--status-ok-fg)]" : "text-[var(--status-critical-fg)]")}>
                            {isQuestionCorrect(q, pick) ? "Верно" : "Ответ не совпал с эталоном"}
                          </span>
                        )}
                      </label>
                    ) : (
                    <div className="mt-3 grid gap-2">
                      {(q.options ?? []).map((opt, oi) => {
                        const isPick = pick === oi;
                        const isCorrect = q.correct === oi;
                        let cls = "border-[var(--border)] hover:border-[var(--primary-border)] hover:bg-indigo-50/40";
                        if (isChecked) {
                          if (isCorrect) cls = "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)]";
                          else if (isPick) cls = "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]";
                          else cls = "border-[var(--border)] opacity-70";
                        } else if (isPick) {
                          cls = "border-[var(--primary)] bg-[var(--primary-soft)]";
                        }
                        return (
                          <button
                            key={oi}
                            type="button"
                            disabled={isChecked}
                            onClick={() => setPicks((p) => ({ ...p, [String(q.id)]: oi }))}
                            className={"flex items-start gap-2 rounded-xl border px-3 py-2 text-left text-sm transition " + cls}
                          >
                            <span className="mt-0.5 text-xs font-bold text-[var(--muted)]">{String.fromCharCode(65 + oi)}</span>
                            <span className="flex-1">{opt}</span>
                            {isChecked && isCorrect && <CheckCircle2 className="size-4 shrink-0 text-[var(--status-ok-fg)]" />}
                            {isChecked && isPick && !isCorrect && <XCircle className="size-4 shrink-0 text-[var(--status-critical-fg)]" />}
                          </button>
                        );
                      })}
                    </div>
                    )}
                    {canCheck && (
                      <button
                        type="button"
                        onClick={() => setCheckedIds((current) => ({ ...current, [String(q.id)]: true }))}
                        className="mt-3 rounded-xl border border-[var(--primary-border)] px-3 py-2 text-sm font-semibold text-[var(--primary)] transition hover:bg-[var(--primary-soft)]"
                      >
                        Проверить
                      </button>
                    )}
                    {isChecked && q.answer && (
                      <p className="mt-3 rounded-xl bg-[var(--surface-muted)] p-3 text-xs text-[var(--muted)]">
                        {q.kind === "text" ? "Эталонный ответ: " : "Ответ: "}
                        <RichChemText text={q.answer} />
                      </p>
                    )}
                    {isChecked && q.note && (
                      <p className="mt-2 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
                        <RichChemText text={q.note} />
                      </p>
                    )}
                  </article>
                );
              })}
            </div>

            {/* Панель липнет выше нижней навигации: `bottom-4` (16px) попадал в
                полосу меню 773–844 при экране 844 — кнопку перекрывало (аудит
                09.12). Отступ = высота меню 62px + safe-area + 8px просвета. */}
            <div
              className="sticky flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white/95 p-3 shadow-lg backdrop-blur"
              style={{ bottom: "calc(62px + max(8px, env(safe-area-inset-bottom, 0px)) + 8px)" }}
            >
              <span className="text-sm font-semibold text-[var(--muted)]">
                {scored.length > 0
                  ? `Отвечено ${answeredCount} из ${scored.length} · проверено ${checkedCount}${
                    checkedCount ? ` (верно ${correctCount})` : ""
                  }${selfCheck.length ? ` · самопроверка ${selfCheckMarked} из ${selfCheck.length}` : ""}`
                  : `Самопроверка: отмечено ${selfCheckMarked} из ${selfCheck.length}`}
              </span>
              <div className="flex flex-wrap gap-2">
                {answeredCount > checkedCount && (
                  <button
                    type="button"
                    onClick={checkAll}
                    className="rounded-xl bg-[var(--primary-solid)] px-4 py-2 text-sm font-bold text-[var(--on-primary)] transition hover:bg-[var(--primary-solid-hover)]"
                  >
                    Проверить отвеченные
                  </button>
                )}
                {(checkedCount > 0 || answeredCount > 0) && (
                  <button
                    type="button"
                    onClick={resetRun}
                    className="rounded-xl bg-[var(--ink-solid)] px-4 py-2 text-sm font-bold text-[var(--on-ink)] hover:bg-[var(--ink-solid-hover)]"
                  >
                    Пройти заново
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {tests.length === 0 && (
        <div className="card p-5 text-sm text-[var(--muted)] sm:col-span-2">Тесты для этого предмета пока не загружены.</div>
      )}
      {tests.map((t) => (
        <button key={t.id} type="button" onClick={() => open(t.id)} className="card p-4 text-left transition hover:border-[var(--primary-border)]">
          <div className="text-xs text-[var(--muted)]">{t.subject}{t.topic ? ` · ${t.topic}` : ""}</div>
          <div className="mt-1 font-semibold text-[var(--text)]">{t.title}</div>
          <div className="mt-1 text-xs text-[var(--muted)]">{t.count} вопросов</div>
        </button>
      ))}
    </div>
  );
}
