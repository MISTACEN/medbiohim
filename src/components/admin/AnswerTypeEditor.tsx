"use client";

/**
 * Панель редактора типа ответа (Ф9-07).
 *
 * Вопрос приходит выбранным из списка страницы `/admin/answers`; здесь —
 * тип, эталон короткого ответа (и «порядок не важен») либо шаги развёрнутого
 * в виде строк «текст шага | признак1, признак2». Правила проверяет сервер:
 * `long_answer` без шагов и `short_answer` без эталона не сохранятся.
 */
import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { adminUpdateBankQuestion } from "@/lib/api";
import { QuestionVersions } from "@/components/admin/QuestionVersions";
import { describeApiError } from "@/lib/errors";
import { questionTypeLabel, resolveQuestionType } from "@/lib/question-types";

export type BankQuestionForEditor = {
  id: string;
  text: string;
  type: string;
  answer?: string | null;
  options?: unknown;
  answer_pattern?: { any_order?: boolean } | null;
  solution_steps?: Array<{ text: string; keywords: string[] }> | null;
};

/**
 * Типы банка вопросов, которые умеет менять редактор. Значения — как они лежат
 * в БД (легаси-написания), поэтому список остаётся явным; подписи берём из
 * реестра `@/lib/question-types`, кроме тех, где у админки своя формулировка.
 */
export const BANK_QUESTION_TYPES = ["mcq", "short_answer", "long_answer", "open", "theory", "matching", "practical"] as const;

/** Админские подписи, сознательно отличные от коротких подписей реестра. */
const BANK_TYPE_LABEL_OVERRIDES: Readonly<Record<string, string>> = {
  mcq: "Выбор вариантов",
  short_answer: "Короткий ответ",
  long_answer: "Развёрнутый ответ",
  open: "Открытый (без автопроверки)",
};

export const TYPE_LABELS: Record<string, string> = Object.fromEntries(
  BANK_QUESTION_TYPES.map((value) => [value, BANK_TYPE_LABEL_OVERRIDES[value] ?? questionTypeLabel(value)]),
);

/** `long_answer` реестр не знает (см. вопрос в отчёте У-520b) — проверяем по имени. */
const LONG_ANSWER = "long_answer";

function isSingleChoice(type: string): boolean {
  return resolveQuestionType(type)?.id === "single_choice";
}

function isShortText(type: string): boolean {
  return resolveQuestionType(type)?.id === "short_text";
}

function stepsToText(steps?: Array<{ text: string; keywords: string[] }> | null): string {
  return (steps || []).map((step) => `${step.text} | ${(step.keywords || []).join(", ")}`).join("\n");
}

function textToSteps(value: string): Array<{ text: string; keywords: string[] }> {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [text, keywords = ""] = line.split("|");
      return {
        text: text.trim().slice(0, 500),
        keywords: keywords.split(",").map((keyword) => keyword.trim()).filter(Boolean).slice(0, 10),
      };
    });
}

export default function AnswerTypeEditor({ question, onSaved }: {
  question: BankQuestionForEditor | null;
  onSaved?: () => void;
}) {
  const [type, setType] = useState("mcq");
  const [answer, setAnswer] = useState("");
  const [anyOrder, setAnyOrder] = useState(false);
  const [stepsText, setStepsText] = useState("");
  const [note, setNote] = useState("");
  // У-791: «и почему» — необязательная причина правки, уходит в журнал версий.
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!question) return;
    setType(question.type);
    setAnswer(String(question.answer || ""));
    setAnyOrder(question.answer_pattern?.any_order === true);
    setStepsText(stepsToText(question.solution_steps));
    setNote("");
    setReason("");
  }, [question]);

  async function save() {
    if (!question) return;
    setBusy(true);
    setNote("");
    const payload: Record<string, unknown> = {
      type,
      text: question.text,
      // Для mcq эталон и варианты не трогаем: страница редактирует только тип.
      answer: isSingleChoice(type) ? String(question.answer || "") : answer,
      options: isSingleChoice(type) ? question.options || [] : [],
    };
    if (isShortText(type)) payload.answer_pattern = { any_order: anyOrder };
    if (type === LONG_ANSWER) payload.solution_steps = textToSteps(stepsText);
    if (reason.trim()) payload.change_note = reason.trim().slice(0, 300);
    const result: any = await adminUpdateBankQuestion(question.id, payload);
    setBusy(false);
    if (!result?.ok) {
      setNote(describeApiError(result?.error));
      return;
    }
    setNote("Сохранено.");
    onSaved?.();
  }

  if (!question) return <p className="text-sm text-[var(--muted)]">Выберите вопрос слева.</p>;

  // У-804: то, что сейчас в форме, — чтобы панель версий показала diff правок до сохранения.
  const pendingSnapshot = {
    type,
    text: question.text,
    answer: isSingleChoice(type) ? String(question.answer || "") : answer,
    options: Array.isArray(question.options) ? question.options : [],
    answer_pattern: isShortText(type) ? { any_order: anyOrder } : null,
    solution_steps: type === LONG_ANSWER ? textToSteps(stepsText) : null,
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--text)]">{String(question.text).replace(/<[^>]*>/g, " ")}</p>

      <label className="block text-sm font-semibold">Тип ответа
        <select value={type} onChange={(event) => setType(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--border)] px-3" data-testid="answer-type">
          {Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>

      {isShortText(type) && (
        <>
          <label className="block text-sm font-semibold">Эталон (строка цифр или слово)
            <input value={answer} onChange={(event) => setAnswer(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--border)] px-3" placeholder="234165" data-testid="short-answer" />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={anyOrder} onChange={(event) => setAnyOrder(event.target.checked)} data-testid="any-order" />
            Порядок не важен (сравнивать как множество)
          </label>
        </>
      )}

      {type === LONG_ANSWER && (
        <label className="block text-sm font-semibold">Шаги эталона — по строке на шаг: «текст | признаки»
          <textarea
            value={stepsText}
            onChange={(event) => setStepsText(event.target.value)}
            rows={7}
            className="mt-1 w-full rounded-xl border border-[var(--border)] px-3 py-2 font-mono text-xs"
            placeholder={"Секретируют обкладочные клетки | обкладочн, париетальн\nCO2 + H2O → H2CO3 | карбоангидраз"}
            data-testid="solution-steps"
          />
        </label>
      )}

      {isSingleChoice(type) && <p className="text-sm text-[var(--muted)]">Варианты и эталон не меняются — здесь только тип.</p>}

      <label className="block text-sm font-semibold">Причина правки (в журнал версий)
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={300}
          className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--border)] px-3"
          placeholder="Например: опечатка в эталоне, уточнили формулировку"
          data-testid="change-note"
        />
      </label>

      {note && <p className="text-sm text-[var(--text)]">{note}</p>}

      <button type="button" onClick={() => void save()} disabled={busy} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--primary-solid)] px-4 text-sm font-bold text-[var(--on-primary)] disabled:opacity-50" data-testid="save-answer-type">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Сохранить
      </button>

      {/* У-804: версии вопроса (формулировка, эталон, критерии) и откат. */}
      <QuestionVersions
        questionId={question.id}
        baseline={question as unknown as Record<string, unknown>}
        pending={pendingSnapshot}
        onRestored={() => onSaved?.()}
      />
    </div>
  );
}
