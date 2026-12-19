import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

import {
  CORRECT_TYPES,
  MATCH_TYPES,
  OPEN_TYPES,
  OPTION_TYPES,
  ORDERING_TYPES,
  QUESTION_TYPES,
  SINGLE_CHOICE_TYPES,
} from "@/components/admin/tests-hub/model";
import { TestQuestionModal } from "@/components/admin/tests-hub/TestQuestionModal";
import { BANK_QUESTION_TYPES, TYPE_LABELS } from "@/components/admin/AnswerTypeEditor";
import type { QuestionDraft } from "@/components/admin/tests-hub/model";
import { resolveQuestionType } from "@/lib/question-types";

/**
 * У-520b: подписи и наборы типов админки сведены к реестру
 * `@/lib/question-types`, но вид интерфейса остался прежним.
 */

const BANK_LABELS_BEFORE: Array<[string, string]> = [
  ["mcq", "Выбор вариантов"],
  ["short_answer", "Короткий ответ"],
  ["long_answer", "Развёрнутый ответ"],
  ["open", "Открытый (без автопроверки)"],
  ["theory", "Теория"],
  ["matching", "Соответствие"],
  ["practical", "Практика"],
];

const EDITOR_OPTIONS_BEFORE: Array<[string, string]> = [
  ["mcq", "Один вариант (mcq)"],
  ["multiple", "Несколько вариантов (multiple)"],
  ["open", "Открытый ответ"],
  ["short", "Короткий ответ"],
  ["number", "Число"],
  ["ordering", "Установить порядок"],
  ["match", "Соответствие (match)"],
];

const DRAFT: QuestionDraft = {
  id: "",
  text: "Какой эпителий выстилает трахею?",
  type: "mcq",
  answer: "1",
  options: [
    { label: "Мерцательный", correct: true },
    { label: "Плоский", correct: false },
  ],
  difficulty: "",
  is_published: false,
  subject_id: "s1",
  module_id: "",
  topic_id: "",
};

const PAGE = {
  subjects: [{ id: "s1", name: "Гистология" }],
  modules: [],
  topics: [],
  setDraft: vi.fn(),
  patchDraft: vi.fn(),
  setType: vi.fn(),
  addOption: vi.fn(),
  removeOption: vi.fn(),
  updateOption: vi.fn(),
  error: null,
  busy: null,
  save: vi.fn(),
};

function renderModal(type: string) {
  render(<TestQuestionModal page={PAGE as never} draft={{ ...DRAFT, type }} />);
  return screen.getByRole("dialog");
}

describe("AnswerTypeEditor: словарь подписей из реестра (У-520b)", () => {
  it("подписи и порядок типов банка — как до перехода на реестр", () => {
    expect(BANK_QUESTION_TYPES).toEqual(BANK_LABELS_BEFORE.map(([value]) => value));
    expect(Object.entries(TYPE_LABELS)).toEqual(BANK_LABELS_BEFORE);
  });

  it("все значения банка, кроме long_answer, реестр знает", () => {
    const unknown = BANK_QUESTION_TYPES.filter((value) => !resolveQuestionType(value));
    expect(unknown).toEqual(["long_answer"]);
  });
});

describe("редактор вопроса теста: наборы типов из реестра (У-520b)", () => {
  it("список типов в выпадающем списке не изменился", () => {
    renderModal("mcq");
    const select = screen.getAllByRole("combobox")[0] as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => [option.value, option.textContent])).toEqual(EDITOR_OPTIONS_BEFORE);
  });

  it("значения списка типов редактора есть в реестре (кроме легаси short)", () => {
    const unknown = QUESTION_TYPES.map(([value]) => value).filter((value) => !resolveQuestionType(value));
    expect(unknown).toEqual(["short"]);
  });

  it("наборы реестра покрывают легаси-написания", () => {
    expect(SINGLE_CHOICE_TYPES.has("mcq")).toBe(true);
    expect(SINGLE_CHOICE_TYPES.has("mc")).toBe(true);
    expect(SINGLE_CHOICE_TYPES.has("multiple")).toBe(false);
    expect(CORRECT_TYPES.has("multiple")).toBe(true);
    expect(CORRECT_TYPES.has("multi")).toBe(true);
    expect(CORRECT_TYPES.has("match")).toBe(false);
    expect(OPTION_TYPES.has("ordering")).toBe(true);
    expect(ORDERING_TYPES.has("sequence")).toBe(true);
    expect(MATCH_TYPES.has("conformity")).toBe(true);
    expect(OPEN_TYPES.has("theory")).toBe(true);
    expect(OPEN_TYPES.has("mcq")).toBe(false);
  });

  it("одиночный выбор — переключатель-радио, множественный — флажок, соответствие — без отметки", () => {
    const dialog = renderModal("mcq");
    expect(within(dialog).getAllByRole("radio", { name: /Пометить вариант/ })).toHaveLength(2);
    expect(within(dialog).queryAllByRole("checkbox", { name: /Пометить вариант/ })).toHaveLength(0);
  });

  it("множественный выбор и легаси-написание соответствия не ломают модалку", () => {
    renderModal("multiple");
    expect(screen.getAllByRole("checkbox", { name: /Пометить вариант/ })).toHaveLength(2);
  });

  it("для соответствия (match/conformity) отметки «правильный» нет, а подсказка про пары есть", () => {
    for (const type of ["match", "conformity"]) {
      const { unmount } = render(<TestQuestionModal page={PAGE as never} draft={{ ...DRAFT, type }} />);
      expect(screen.queryAllByRole("radio", { name: /Пометить вариант/ })).toHaveLength(0);
      expect(screen.queryAllByRole("checkbox", { name: /Пометить вариант/ })).toHaveLength(0);
      expect(screen.getByText(/Левые части пар/)).toBeInTheDocument();
      unmount();
    }
  });
});
