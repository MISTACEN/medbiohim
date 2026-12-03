"use client";

/** Закрытый вопрос: варианты ответа, порядок и кнопка проверки. */
import { ChemRichText } from "@/modules/subjects/submodules/chemistry";
import { AnswerOption } from "@/components/questions/AnswerOption";
import { optionLabel, type QuestionOption } from "@/components/test-prep/answers";
import type { PreparationController } from "@/components/test-prep/usePreparation";
import type { QuestionView } from "@/components/test-prep/view";
import { SafeCtaBar } from "@/components/test-prep/SafeCtaBar";

export function ChoiceAnswer({ page, view }: { page: PreparationController; view: QuestionView }) {
  const { q, checked, experience, answer, toggleOption } = page;
  const {
    options,
    displayEntries,
    correctOptionKeys,
    isMulti,
    selectedOptionKeys,
    revealAnswers,
    partial,
    isChecking,
  } = view;

  return (
    <>
      {q.requires_order && (
        <div className="rounded-xl border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-3 py-2 text-sm text-[var(--status-info-fg)]">
          <b>Расставьте по порядку.</b> Нажимайте варианты в нужной последовательности — в квадрате появится
          номер выбора. Повторное нажатие снимает вариант.
          {selectedOptionKeys.length > 0 && (
            <span className="mt-1 block text-xs">
              Ваш ряд:{" "}
              {selectedOptionKeys
                .map((k) => {
                  const entry = displayEntries.find((e) => e.key === k);
                  return entry ? optionLabel(entry.option as QuestionOption) : k;
                })
                .join(" → ")}
            </span>
          )}
        </div>
      )}
      {options.length === 0 && (
        <div className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-4 text-sm text-[var(--status-warn-fg)]">
          Это закрытый вопрос, но варианты ответа не заполнены в банке. Ответ можно дать текстом — он уйдёт на ручную проверку.
        </div>
      )}
      {displayEntries.map(({ option: o, key, index, displayLetter }) => {
        const label = optionLabel(o as QuestionOption);
        const selected = selectedOptionKeys.includes(key);
        const isCorrectOption = checked[q.id] && correctOptionKeys.has(key);
        // В банке бывают закрытые вопросы без эталона (и контрольный режим, где
        // правильные флаги скрыты). Красить тогда нечего: подсветка «неверно»
        // на всех выбранных — ложь, а не проверка.
        const markable = correctOptionKeys.size > 0;
        const position = q.requires_order && selected ? selectedOptionKeys.indexOf(key) + 1 : null;
        return (
          <AnswerOption
            key={key + "-" + index}
            as="label"
            variant="choice"
            state={
              !revealAnswers || !markable
                ? selected
                  ? "selected"
                  : "idle"
                : isCorrectOption
                  ? "correct"
                  : selected
                    ? partial
                      ? "partial"
                      : "wrong"
                    : "idle"
            }
            badge={position ?? displayLetter ?? key}
            badgeVariant="square"
            leading={
              <input
                type={isMulti ? "checkbox" : "radio"}
                name={"q-" + q.id}
                checked={selected}
                disabled={!!checked[q.id] || isChecking}
                onChange={() => toggleOption(q, isMulti, key)}
                className="mt-1"
              />
            }
            trailing={
              isCorrectOption ? (
                <span className="rounded-full bg-[var(--status-ok-bg)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--status-ok-fg)]">эталон</span>
              ) : null
            }
          >
            <ChemRichText text={label} className="flex-1 space-y-1" />
          </AnswerOption>
        );
      })}
      <SafeCtaBar active={!checked[q.id]}>
        <button
          type="button"
          disabled={!!checked[q.id] || isChecking || selectedOptionKeys.length === 0}
          onClick={() => void answer(JSON.stringify(selectedOptionKeys))}
          className="btn-primary"
        >
          {isChecking
            ? "Проверяем…"
            : experience === "prepare"
              ? isMulti
                ? "Проверить выбор"
                : "Проверить ответ"
              : isMulti
                ? "Сохранить выбор"
                : "Сохранить ответ"}
        </button>
        {q.requires_order && selectedOptionKeys.length > 0 && (
          <button
            type="button"
            onClick={() => selectedOptionKeys.forEach((k) => toggleOption(q, true, k))}
            className="btn-ghost text-xs"
          >
            Сбросить порядок
          </button>
        )}
      </SafeCtaBar>
    </>
  );
}
