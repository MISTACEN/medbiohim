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

/** Легаси MC-тесты (биология, физика, математика, история, оргхим, физиология). */
export default function LegacyMCTests({ subjectIds, initialTestId }: { subjectIds?: string[]; initialTestId?: string }) {
  const [index, setIndex] = useState<PortalMcIndexEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [archive, setArchive] = useState(false);
  const [questions, setQuestions] = useState<PortalMcQuestion[] | null>(null);
  const [picks, setPicks] = useState<Record<string, number | string>>({});
  const [checked, setChecked] = useState(false);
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
    setChecked(false);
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
    setChecked(false);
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
      <div className="card flex items-center gap-2 p-5 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Загружаем тесты…
      </div>
    );
  }

  if (activeId) {
    // Вопросы с рисунком из методички не оцениваются: их нельзя ответить в интерфейсе,
    // поэтому они не входят ни в «отвечено», ни в знаменатель результата.
    const scored = questions?.filter((q) => !q.needsFigure) ?? [];
    const answeredCount = Object.values(picks).filter((value) => typeof value === "number" || value.trim().length > 0).length;
    const correctCount = scored.filter((q) => isQuestionCorrect(q, picks[String(q.id)])).length;
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => {
            setActiveId(null);
            setQuestions(null);
          }}
          className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-slate-700"
        >
          <ChevronLeft className="size-4" /> Ко всем тестам
        </button>

        {!questions && (
          <div className="card flex items-center gap-2 p-5 text-sm text-slate-500">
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
                return (
                  <article key={String(q.id)} className="card p-4">
                    <h3 className="font-semibold text-slate-800">{qi + 1}. {q.text}</h3>
                    {q.image && (
                      <img
                        src={q.image}
                        alt={`Иллюстрация к вопросу ${qi + 1}`}
                        width={q.imageWidth}
                        height={q.imageHeight}
                        loading="lazy"
                        className="mt-3 max-h-80 max-w-full rounded-xl border border-slate-200 bg-white"
                      />
                    )}
                    {q.needsFigure ? (
                      // Варианты ответа в методичке были рисунком: в банке остался только
                      // ключ буквами, ответить нечем. Показываем честно, а не пустой список.
                      <p className="mt-3 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
                        Вопрос с рисунком из методички — варианты в источнике изображением.
                        Откройте PDF и сверьтесь с заданием; здесь ответ не оценивается.
                      </p>
                    ) : q.kind === "text" ? (
                      <label className="mt-3 block">
                        <span className="sr-only">Ответ на вопрос {qi + 1}</span>
                        <input
                          type="text"
                          value={typeof pick === "string" ? pick : ""}
                          disabled={checked}
                          onChange={(event) => setPicks((current) => ({ ...current, [String(q.id)]: event.target.value }))}
                          placeholder="Введите ответ"
                          autoComplete="off"
                          className={
                            "w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50 " +
                            (checked
                              ? isQuestionCorrect(q, pick)
                                ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)]"
                                : "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]"
                              : "border-slate-200")
                          }
                        />
                        {checked && (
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
                        let cls = "border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40";
                        if (checked) {
                          if (isCorrect) cls = "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)]";
                          else if (isPick) cls = "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]";
                          else cls = "border-slate-200 opacity-70";
                        } else if (isPick) {
                          cls = "border-indigo-400 bg-indigo-50";
                        }
                        return (
                          <button
                            key={oi}
                            type="button"
                            disabled={checked}
                            onClick={() => setPicks((p) => ({ ...p, [String(q.id)]: oi }))}
                            className={"flex items-start gap-2 rounded-xl border px-3 py-2 text-left text-sm transition " + cls}
                          >
                            <span className="mt-0.5 text-xs font-bold text-slate-400">{String.fromCharCode(65 + oi)}</span>
                            <span className="flex-1">{opt}</span>
                            {checked && isCorrect && <CheckCircle2 className="size-4 shrink-0 text-[var(--status-ok-fg)]" />}
                            {checked && isPick && !isCorrect && <XCircle className="size-4 shrink-0 text-[var(--status-critical-fg)]" />}
                          </button>
                        );
                      })}
                    </div>
                    )}
                    {checked && q.answer && (
                      <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                        {q.kind === "text" ? "Эталонный ответ: " : "Ответ: "}
                        <RichChemText text={q.answer} />
                      </p>
                    )}
                    {checked && q.note && (
                      <p className="mt-2 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
                        <RichChemText text={q.note} />
                      </p>
                    )}
                  </article>
                );
              })}
            </div>

            <div className="sticky bottom-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white/95 p-3 shadow-lg backdrop-blur">
              <span className="text-sm font-semibold text-slate-600">
                {checked
                  ? `Результат: ${correctCount} из ${scored.length}`
                  : `Отвечено ${answeredCount} из ${scored.length}`}
              </span>
              {checked ? (
                <button
                  type="button"
                  onClick={() => {
                    setPicks({});
                    setChecked(false);
                  }}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-700"
                >
                  Пройти заново
                </button>
              ) : (
                <button
                  type="button"
                  disabled={answeredCount < scored.length}
                  onClick={() => setChecked(true)}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-indigo-500 disabled:opacity-40"
                >
                  Проверить
                </button>
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {tests.length === 0 && (
        <div className="card p-5 text-sm text-slate-500 sm:col-span-2">Тесты для этого предмета пока не загружены.</div>
      )}
      {tests.map((t) => (
        <button key={t.id} type="button" onClick={() => open(t.id)} className="card p-4 text-left transition hover:border-indigo-300">
          <div className="text-xs text-slate-400">{t.subject}{t.topic ? ` · ${t.topic}` : ""}</div>
          <div className="mt-1 font-semibold text-slate-800">{t.title}</div>
          <div className="mt-1 text-xs text-slate-500">{t.count} вопросов</div>
        </button>
      ))}
    </div>
  );
}
