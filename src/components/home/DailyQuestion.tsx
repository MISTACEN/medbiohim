"use client";

/**
 * «Вопрос дня» (У-793): один вопрос банка на главной за 30 секунд, без захода
 * в разделы. Сервер выбирает вопрос детерминированно на дату и пользователя —
 * при обновлении страницы вопрос тот же. Вопросы бывают закрытыми (варианты) и
 * открытыми: для закрытых можно выбрать вариант и сверить с эталоном, для
 * открытых — подумать и нажать «Показать ответ». Это само-проверка, а не
 * оценённая попытка, поэтому в историю ответов она не пишется.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, HelpCircle, Loader2 } from "lucide-react";
import { getQuestionOfDay } from "@/lib/api/content";

type DayOption = { key?: string; label: string; correct?: boolean };
type DayQuestion = {
  id: string;
  text: string;
  type: string;
  options: DayOption[];
  answer: string;
  subject: string;
  topic: string;
  href: string;
};

export function DailyQuestion() {
  const [item, setItem] = useState<DayQuestion | null>(null);
  const [loading, setLoading] = useState(true);
  const [revealed, setRevealed] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setRevealed(false);
    setPicked(null);
    try {
      const response: any = await getQuestionOfDay();
      setItem(response?.ok ? ((response.data?.item as DayQuestion) ?? null) : null);
    } catch {
      setItem(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const hasOptions = (item?.options?.length ?? 0) >= 2;
  // Флаги correct приходят с сервера, но у части банков эталон — просто текст
  // верного варианта: тогда ищем его по подписи, иначе подсветка пропадает.
  const flagged = (item?.options || []).map((option, index) => (option.correct ? index : -1)).filter((index) => index >= 0);
  const norm = (value: string) => value.toLowerCase().replace(/^[а-яa-z0-9]+[.)]\s*/i, "").replace(/[^а-яa-z0-9]+/gi, " ").trim();
  const answerNorm = norm(item?.answer || "");
  const correctIndexes = flagged.length
    ? flagged
    : answerNorm
      ? (item?.options || []).map((option, index) => (norm(option.label) === answerNorm ? index : -1)).filter((index) => index >= 0)
      : [];

  return (
    <section className="cl-card flex h-full flex-col p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="section-title inline-flex items-center gap-1.5">
          <HelpCircle className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" /> Вопрос дня
        </h2>
        {item && (
          <span className="cl-eyebrow">
            {[item.subject, item.topic].filter(Boolean).join(" · ") || "банк вопросов"}
          </span>
        )}
      </div>

      {loading ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Подбираем вопрос…
        </p>
      ) : !item ? (
        <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
          В банке пока нет вопросов с эталоном.{" "}
          <Link href="/tests?view=questions" className="font-semibold text-[var(--on-primary-soft)] underline-offset-2 hover:underline">
            Открыть банк
          </Link>
        </p>
      ) : (
        <>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text)]">{item.text}</p>

          {hasOptions && (
            <ul className="mt-4 space-y-2">
              {item.options.map((option, index) => {
                const isCorrect = revealed && option.correct;
                const isWrongPick = revealed && picked === index && !option.correct;
                return (
                  <li key={option.key || index}>
                    <button
                      type="button"
                      disabled={revealed}
                      onClick={() => setPicked(index)}
                      className={
                        "flex min-h-[44px] w-full items-start gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors " +
                        (isCorrect
                          ? "border-[var(--primary-line)] bg-[var(--primary-soft)] font-semibold text-[var(--on-primary-soft)]"
                          : isWrongPick
                            ? "border-[var(--status-critical-fg)] text-[var(--status-critical-fg)] line-through"
                            : picked === index
                              ? "border-[var(--primary-line)] bg-[var(--surface-sunk)] text-[var(--text)]"
                              : "border-[var(--hairline-strong)] bg-[var(--card)] text-[var(--text)] hover:border-[var(--primary-line)] hover:bg-[var(--surface-sunk)] disabled:cursor-default")
                      }
                    >
                      <span className="shrink-0 font-semibold tabular-nums">{option.key || index + 1}.</span>
                      <span className="min-w-0">{option.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {revealed ? (
            <div className="cl-sunk mt-4 p-3 text-sm text-[var(--muted)]">
              <p className="cl-eyebrow">Ответ</p>
              {hasOptions && correctIndexes.length > 0 ? (
                <p className="mt-1 font-semibold text-[var(--text)]">
                  {correctIndexes.map((index) => item.options[index]?.label).join("; ")}
                </p>
              ) : (
                <p className="mt-1 whitespace-pre-wrap leading-relaxed text-[var(--text)]">{item.answer}</p>
              )}
              {picked !== null && (
                <p className="mt-1.5 text-xs">
                  {correctIndexes.includes(picked) ? "Ваш выбор верный." : "Ваш выбор неверный — сверьтесь с ответом."}
                </p>
              )}
            </div>
          ) : (
            <button type="button" onClick={() => setRevealed(true)} className="cl-btn cl-btn-secondary mt-4 self-start">
              Показать ответ
            </button>
          )}

          <Link href={item.href} className="cl-link mt-2 self-start text-xs">
            Открыть в банке вопросов <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </>
      )}
    </section>
  );
}
