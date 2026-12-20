"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import PracticeBodyBlock from "./PracticeBodyBlock";
import { itemAnswer, itemRestored, itemText, type PhysiologyItem } from "@/lib/physiologyContent";
import { gradePracticeAnswer, type PracticeGrade } from "@/lib/features-api";

/**
 * Позиция для самоподготовки: контрольный вопрос, учебная или ситуационная
 * задача. Если в контенте есть разбор из методички, он спрятан за
 * раскрывающимся блоком — сначала пробуем ответить сами, потом сверяемся.
 *
 * Свободный ответ проверяется по смыслу: правила клиента дают быстрый ответ, а
 * если формулировка не совпала — сервер спрашивает модель и возвращает вердикт
 * с разбором «чего не хватает». Тот же порядок, что в тестах и диагностикуме.
 */
export default function StudyItem({ item }: { item: PhysiologyItem }) {
  const text = itemText(item);
  const answer = itemAnswer(item);
  const restored = itemRestored(item);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PracticeGrade | null>(null);
  const [error, setError] = useState("");

  /** Эталон для сравнения: краткая формулировка, если она есть, иначе полный разбор. */
  const reference = (answer?.short || answer?.answer || "").trim();

  async function check() {
    const value = draft.trim();
    if (!value || !reference || busy) return;
    setBusy(true);
    setError("");
    const res = await gradePracticeAnswer({
      question: text,
      reference,
      explanation: answer && answer.answer && answer.answer !== answer.short ? answer.answer : "",
      answer: value,
    });
    setBusy(false);
    if (res.ok && res.data) setResult(res.data);
    else setError("Не удалось проверить ответ. Попробуйте ещё раз.");
  }

  const verdictTone = !result
    ? ""
    : result.unavailable
      ? "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]"
      : result.accepted
        ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
        : "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]";

  const verdictText = !result
    ? ""
    : result.unavailable
      ? "Проверка смысла сейчас недоступна — сверьтесь с разбором"
      : result.accepted
        ? result.verdict === "partial"
          ? "◐ Засчитано частично"
          : "✓ Ответ засчитан"
        : "✗ Ответ не засчитан";

  return (
    <div>
      <span>{text}</span>

      {reference && (
        <div className="mt-3 rounded-xl border border-[var(--border)] bg-white p-3">
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--muted)]">
            Ответить своими словами
          </div>
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={4}
            placeholder="Пишите по смыслу — дословно повторять методичку не нужно"
            className="mt-2 w-full resize-y rounded-xl border border-[var(--border)] p-2 text-sm leading-6 outline-none focus:border-[var(--primary)]"
          />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void check()}
              disabled={busy || !draft.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary-solid)] px-3 py-1.5 text-xs font-bold text-[var(--on-primary)] disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {busy ? "Проверяем по смыслу" : "Проверить ответ"}
            </button>
            {result && !result.unavailable && (
              <span className="text-xs text-[var(--muted)]">
                совпадение с эталоном: {Math.round(Number(result.score ?? 0))}%
              </span>
            )}
            {error && <span className="text-xs text-[var(--status-critical-fg)]">{error}</span>}
          </div>

          {result && (
            <div className={`mt-3 rounded-xl border p-3 text-sm ${verdictTone}`}>
              <div className="font-semibold">{verdictText}</div>
              {result.reason && <div className="mt-1 text-xs opacity-80">{result.reason}</div>}
              {result.missing && (
                <div className="mt-1 text-sm">
                  <span className="font-semibold">Чего не хватает: </span>
                  {result.missing}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {answer && (
        <details className="mt-2 rounded-xl border border-[var(--border)] bg-white p-3">
          <summary className="cursor-pointer text-xs font-bold text-[var(--primary)]">Показать разбор</summary>
          {restored && (
            <p className="mt-2 text-[11px] leading-5 text-[var(--muted)]">
              В методичке ответ для этой задачи стоял у другого задания — разбор подобран по смежному
              контрольному вопросу темы.
            </p>
          )}
          {answer.short && (
            <div className="mt-3 rounded-xl bg-[var(--status-ok-bg)]/60 p-3">
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--status-ok-fg)]">Кратко</div>
              <p className="mt-1 text-sm leading-6 text-[var(--text)]">{answer.short}</p>
            </div>
          )}
          {answer.answer && (
            <div className="mt-3">
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--primary)]">Разбор</div>
              <div className="mt-1 space-y-2 text-sm leading-6 text-[var(--text)]">
                {answer.answer.split(/\n{2,}/).map((paragraph, index) => (
                  <PracticeBodyBlock key={index} text={paragraph} />
                ))}
              </div>
            </div>
          )}
        </details>
      )}
    </div>
  );
}
