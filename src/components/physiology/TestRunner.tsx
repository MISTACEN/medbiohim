"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ListChecks, RotateCcw, XCircle } from "lucide-react";
import {
  MATCH_LETTERS,
  answersAsSet,
  answersInOrder,
  hasGradedAnswer,
  isCorrect,
  isCorrectMatch,
  isCorrectOrder,
  isMatchQuestion,
  isOrderingQuestion,
  matchAnswerMap,
  type PhysiologyTestGroup,
} from "@/lib/physiologyContent";
import { AnswerOption } from "@/components/questions/AnswerOption";
import { ExplainWithAi } from "@/components/tests/ExplainWithAi";
import PracticeBodyBlock from "./PracticeBodyBlock";
import { VoiceAnswerButton } from "@/components/site-focus/VoiceAnswerButton";

export default function TestRunner({
  group,
  onExit,
  subjectSlug,
  subjectName,
}: {
  group: PhysiologyTestGroup;
  onExit: () => void;
  /** Слаг предмета — по нему тьютор подбирает лекции для разбора ошибки. */
  subjectSlug?: string;
  subjectName?: string;
}) {
  const total = group.questions.length;
  // Ключ есть не у каждого вопроса: в части банков размечена только половина.
  // Оцениваем лишь вопросы с ключом, остальные идут режимом разбора.
  const gradedCount = useMemo(
    () => group.questions.filter((item) => hasGradedAnswer(item)).length,
    [group]
  );
  const [index, setIndex] = useState(0);
  const [picks, setPicks] = useState<number[]>([]);
  /** Выбор в задании на соответствие: буква → номера вариантов справа. */
  const [matchPicks, setMatchPicks] = useState<Record<string, number[]>>({});
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  const question = group.questions[index];
  const correctAnswer = useMemo(() => answersAsSet(question?.answer || ""), [question]);
  const expectedOrder = useMemo(() => answersInOrder(question?.answer || ""), [question]);
  const matchQuestion = isMatchQuestion(question) ? question : undefined;
  const expectedMatch = useMemo(
    () => (matchQuestion ? matchAnswerMap(question?.answer || "") : {}),
    [question, matchQuestion]
  );
  const questionGraded = matchQuestion ? Object.keys(expectedMatch).length > 0 : correctAnswer.length > 0;
  // Задание на последовательность: порядок кликов — это и есть ответ.
  const ordering = useMemo(
    () => isOrderingQuestion(question?.text || "", question?.answer || ""),
    [question]
  );
  const multiple = !ordering && correctAnswer.length > 1;
  const matchFilled = matchQuestion
    ? matchQuestion.match.left.filter((_, leftIndex) => (matchPicks[MATCH_LETTERS[leftIndex]] ?? []).length > 0).length
    : 0;
  const canCheck = matchQuestion ? matchFilled === matchQuestion.match.left.length : picks.length > 0;
  const answerOk = checked
    ? matchQuestion
      ? isCorrectMatch(matchPicks, question.answer)
      : ordering
        ? isCorrectOrder(picks, question.answer)
        : isCorrect(picks, question.answer)
    : false;
  // В модель уходит текст вариантов: номера без расшифровки бесполезны.
  const matchChosenText = matchQuestion
    ? matchQuestion.match.left
        .map((leftItem, leftIndex) => {
          const letter = MATCH_LETTERS[leftIndex];
          const numbers = matchPicks[letter] ?? [];
          const options = numbers.map((number) => matchQuestion.match.right[number - 1]).filter(Boolean);
          return `${letter}. ${leftItem} → ${options.length ? options.join(", ") : "—"}`;
        })
        .join("; ")
    : "";
  const matchExpectedText = matchQuestion
    ? Object.entries(expectedMatch)
        .map(([letter, numbers]) => `${letter} → ${numbers.join(", ")}`)
        .join("; ")
    : "";
  const matchExpectedFullText = matchQuestion
    ? Object.entries(expectedMatch)
        .map(([letter, numbers]) => {
          const options = numbers.map((number) => matchQuestion.match.right[number - 1]).filter(Boolean);
          return `${letter}. ${options.join(", ")}`;
        })
        .join("; ")
    : "";

  function toggle(option: number) {
    if (checked) return;
    if (ordering) {
      setPicks((current) =>
        current.includes(option) ? current.filter((value) => value !== option) : [...current, option]
      );
      return;
    }
    if (multiple) {
      setPicks((current) =>
        current.includes(option) ? current.filter((value) => value !== option) : [...current, option]
      );
      return;
    }
    setPicks([option]);
  }

  function toggleMatch(letter: string, option: number) {
    if (checked) return;
    setMatchPicks((current) => {
      const chosen = current[letter] ?? [];
      return {
        ...current,
        [letter]: chosen.includes(option) ? chosen.filter((value) => value !== option) : [...chosen, option],
      };
    });
  }

  function check() {
    if (!canCheck || !questionGraded) return;
    const right = matchQuestion
      ? isCorrectMatch(matchPicks, question.answer)
      : ordering
        ? isCorrectOrder(picks, question.answer)
        : isCorrect(picks, question.answer);
    if (right) setScore((value) => value + 1);
    setChecked(true);
  }

  function next() {
    if (index + 1 >= total) {
      setFinished(true);
      return;
    }
    setIndex((value) => value + 1);
    setPicks([]);
    setMatchPicks({});
    setChecked(false);
  }

  function restart() {
    setIndex(0);
    setPicks([]);
    setMatchPicks({});
    setChecked(false);
    setScore(0);
    setFinished(false);
  }

  if (finished) {
    const percent = gradedCount ? Math.round((score / gradedCount) * 100) : 0;
    return (
      <div className="card p-6">
        <p className="text-xs font-bold uppercase tracking-wider text-indigo-500">Результат</p>
        <p className="mt-2 text-3xl font-extrabold text-slate-900">
          {score} / {gradedCount}
        </p>
        <p className="mt-1 text-sm text-slate-600">{percent}% верных ответов</p>
        {total > gradedCount && (
          <p className="mt-1 text-xs text-slate-500">
            Без оценки: {total - gradedCount} вопросов без ключа в источнике — они шли режимом разбора.
          </p>
        )}
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-indigo-500" style={{ width: `${percent}%` }} />
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" onClick={restart} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700">
            <RotateCcw className="h-4 w-4" /> Пройти снова
          </button>
          <button type="button" onClick={onExit} className="inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <ArrowLeft className="h-4 w-4" /> К тестам
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={onExit} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline">
          <ArrowLeft className="h-4 w-4" /> К списку тестов
        </button>
        <span className="text-xs font-semibold text-slate-500">
          {gradedCount > 0 ? `Верно: ${score} · ` : ""}
          Вопрос {index + 1} из {total}
        </span>
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${((index + 1) / total) * 100}%` }} />
      </div>

      <p className="mt-4 text-base font-semibold leading-7 text-slate-900">
        {question.text}
        {question.restored && (
          <span
            className="ml-2 inline-block align-middle rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--status-warn-fg)]"
            title="Эталона в сборнике нет: ключ восстановлен редакцией по лекции"
          >
            ключ восстановлен
          </span>
        )}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-400">
          {questionGraded
            ? matchQuestion
              ? "Для каждого пункта слева отметьте номера подходящих вариантов"
              : ordering
                ? "Нажимайте варианты в нужном порядке — позиция появится на бейдже"
                : multiple
                  ? "Отметьте все верные варианты — их несколько"
                  : "Выберите один вариант"
            : "Ключа в источнике нет — режим разбора без оценки"}
        </span>
        {questionGraded && multiple && !checked && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--status-warn-fg)]">
            <ListChecks className="h-3.5 w-3.5" /> несколько ответов
          </span>
        )}
        {questionGraded && ordering && !checked && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--status-warn-fg)]">
            <ListChecks className="h-3.5 w-3.5" /> выбран порядок: {picks.length || 0} из {correctAnswer.length}
          </span>
        )}
        {questionGraded && matchQuestion && !checked && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--status-warn-fg)]">
            <ListChecks className="h-3.5 w-3.5" /> заполнено: {matchFilled} из {matchQuestion.match.left.length}
          </span>
        )}
      </div>

      <div className="mt-3 grid gap-2">
        {matchQuestion ? (
          <>
            <div className="rounded-xl bg-slate-50 p-3 text-sm leading-5 text-slate-700">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                {matchQuestion.match.headers?.[1] ?? "Варианты"}
              </p>
              <ol className="mt-1 space-y-0.5">
                {matchQuestion.match.right.map((option, optionIndex) => (
                  <li key={optionIndex}>
                    <span className="font-bold text-slate-500">{optionIndex + 1})</span> {option}
                  </li>
                ))}
              </ol>
            </div>
            {matchQuestion.match.left.map((leftItem, leftIndex) => {
              const letter = MATCH_LETTERS[leftIndex];
              const chosen = matchPicks[letter] ?? [];
              const expected = expectedMatch[letter] ?? [];
              return (
                <div key={letter} className="rounded-xl border border-slate-200 p-3">
                  <p className="text-sm font-semibold leading-5 text-slate-900">
                    <span className="mr-1 font-extrabold text-indigo-600">{letter}.</span>
                    {leftItem}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {matchQuestion.match.right.map((option, optionIndex) => {
                      const number = optionIndex + 1;
                      const selected = chosen.includes(number);
                      const isRight = checked && expected.includes(number);
                      const isWrong = checked && selected && !expected.includes(number);
                      return (
                        <button
                          key={number}
                          type="button"
                          title={option}
                          onClick={() => toggleMatch(letter, number)}
                          disabled={checked}
                          className={
                            "h-8 w-8 rounded-lg border text-sm font-bold " +
                            (isRight
                              ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
                              : isWrong
                                ? "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]"
                                : selected
                                  ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                                  : "border-slate-200 text-slate-600 hover:border-indigo-300")
                          }
                        >
                          {number}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </>
        ) : (
          question.options.map((option, optionIndex) => {
            const number = optionIndex + 1;
            const selected = picks.includes(number);
            const isRight = checked && correctAnswer.includes(number);
            const isWrong = checked && selected && !correctAnswer.includes(number);
            return (
              <AnswerOption
                key={number}
                badge={ordering && selected ? picks.indexOf(number) + 1 : number}
                state={isRight ? "correct" : isWrong ? "wrong" : selected ? "selected" : "idle"}
                onSelect={() => toggle(number)}
              >
                {option}
              </AnswerOption>
            );
          })
        )}
      </div>

      {checked && (
        <div
          className={
            "mt-4 flex items-start gap-2 rounded-xl p-3 text-sm " +
            (answerOk ? "bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]" : "bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]")
          }
        >
          {answerOk ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>
            {answerOk
              ? "Верно."
              : matchQuestion
                ? `Неверно. Правильное соответствие: ${matchExpectedText}.`
                : ordering
                  ? `Неверно. Правильная последовательность: ${expectedOrder.join(" → ")}.`
                  : `Неверно. Правильный ответ: ${correctAnswer.join(", ")}.`}
          </span>
        </div>
      )}

      {checked && (question.explanation || question.short) && (
        <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-indigo-700">Разбор</p>
          {question.short && (
            <p className="mt-1 text-sm font-semibold leading-6 text-slate-900">{question.short}</p>
          )}
          {question.explanation && (
            <div className="mt-1 space-y-2 text-sm leading-6 text-slate-700">
              {question.explanation.split(/\n{2,}/).map((paragraph, index) => (
                <PracticeBodyBlock key={index} text={paragraph} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Непонятный вопрос — спросить ИИ сразу, до ответа: он объяснит смысл и
          термины, но не назовёт правильный вариант. */}
      {questionGraded && !checked && (
        <ExplainWithAi
          className="mt-3"
          clarify
          question={question.text}
          options={question.options}
          subjectSlug={subjectSlug}
          subjectName={subjectName}
        />
      )}

      {!questionGraded && (
        <ExplainWithAi
          className="mt-3"
          review
          question={question.text}
          chosen={picks.map((number) => question.options[number - 1]).filter(Boolean).join("; ")}
          subjectSlug={subjectSlug}
          subjectName={subjectName}
        />
      )}

      {checked && !answerOk && (
        <ExplainWithAi
          className="mt-3"
          question={question.text}
          // В модель уходит текст вариантов, а не номера: «2» без текста бесполезен.
          chosen={
            matchQuestion
              ? matchChosenText
              : picks.map((number) => question.options[number - 1]).filter(Boolean).join(" → ")
          }
          correct={
            matchQuestion
              ? matchExpectedFullText
              : (ordering ? expectedOrder : correctAnswer)
                  .map((number) => question.options[number - 1])
                  .filter(Boolean)
                  .join(" → ")
          }
          subjectSlug={subjectSlug}
          subjectName={subjectName}
        />
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {questionGraded ? (
          <button
            type="button"
            onClick={checked ? next : check}
            disabled={!canCheck}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {checked ? "Далее" : "Проверить"}
            <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button type="button" onClick={next} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700">
            {index + 1 >= total ? "Завершить" : "Далее"} <ArrowRight className="h-4 w-4" />
          </button>
        )}
        {/* Голосом — с этого же вопроса: экзаменатор читает банк, а не первый. */}
        <VoiceAnswerButton
          focus={{
            subjectSlug: subjectSlug ?? "physiology",
            kind: "test",
            questionId: String(question.number),
            questionIndex: index,
            total,
          }}
          questions={group.questions.map((item) => ({
            id: String(item.number),
            text: item.text,
            answer: item.explanation || item.short || item.answer,
          }))}
        />
        {gradedCount === 0 && (
          <span className="self-center text-xs text-slate-500">
            В источнике нет машиночитаемого ключа к этому блоку — режим разбора без оценки.
          </span>
        )}
      </div>
    </div>
  );
}
