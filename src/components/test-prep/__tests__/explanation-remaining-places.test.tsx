import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * У-080b: рисунок в разборе (`![подпись](адрес)`) в остальных местах, где
 * показывается `explanation`: банк вопросов, личный банк преподавателя,
 * портал chem-sdf и физиологический тренажёр.
 */
vi.mock("@/components/QuestionReport", () => ({ QuestionReport: () => null }));
vi.mock("@/lib/api/myQuestions", () => ({
  listMyQuestions: vi.fn(async () => ({
    ok: true,
    data: {
      items: [
        {
          id: "q-1",
          text: "Вопрос",
          kind: "single",
          options: ["А", "Б"],
          answer: "А",
          explanation: "Пояснение ![Схема](library/chem-methodichka/m1-p115-otv48.webp) конец.",
        },
      ],
    },
  })),
  createMyQuestion: vi.fn(),
  updateMyQuestion: vi.fn(),
  deleteMyQuestion: vi.fn(),
}));
vi.mock("@/lib/portalContent", () => ({
  loadChemSdf: vi.fn(async () => ({
    subject: "Химия",
    tests: [
      {
        id: "t-1",
        title: "Тест",
        questions: [
          {
            id: "q-1",
            text: "Вопрос",
            options: ["А", "Б"],
            correct: 0,
            explanation: "Разбор ![Схема](library/chem-methodichka/m1-p115-otv48.webp).",
          },
        ],
      },
    ],
    tickets: [],
    cheatHtml: "",
    stats: { tests: 1, questions: 1, tickets: 0, cheatSections: 0 },
  })),
}));

import { BankQuestions } from "@/components/tests-hub/bank/BankQuestions";
import type { TestBankController } from "@/components/tests-hub/bank/useTestBank";
import { MyQuestionBank } from "@/components/teacher/MyQuestionBank";
import ChemSdf from "@/components/portals/ChemSdf";
import TestRunner from "@/components/physiology/TestRunner";

const EXPLANATION =
  "В ключе ответ дан рисунком.\n![Ответы к заданиям 48–50](library/chem-methodichka/m1-p115-otv48.webp)\nКонец.";

function expectFigureWithImage(alt: string) {
  const figure = screen.getByTestId("explanation-figure");
  expect(figure.textContent).toContain(alt);
  const img = screen.getByAltText(alt) as HTMLImageElement;
  expect(img.getAttribute("src")).toContain("m1-p115-otv48.webp");
  expect(document.body.textContent).not.toContain("![");
}

describe("У-080b: рисунок в разборе в остальных местах", () => {
  it("BankQuestions рисует картинку из explanation", () => {
    const question = {
      id: "q-1",
      text: "Вопрос",
      answer: "А",
      options: [{ key: "А", label: "А", correct: true }, { key: "Б", label: "Б", correct: false }],
      explanation: EXPLANATION,
    };
    const page = {
      questions: [question],
      visibleQuestions: [question],
      isAdmin: false,
      topicOptions: [],
      topicFilter: "all",
      setTopicFilter: vi.fn(),
      showAnswers: true,
      setShowAnswers: vi.fn(),
      mistakeFilter: "all",
      setMistakeFilter: vi.fn(),
      wrongCount: 0,
      editingId: null,
      openEditor: vi.fn(),
      closeEditor: vi.fn(),
      draft: null,
      setDraft: vi.fn(),
      saveMessage: "",
      saving: false,
      updateDraftOption: vi.fn(),
      addDraftOption: vi.fn(),
      removeDraftOption: vi.fn(),
      saveQuestion: vi.fn(),
    } as unknown as TestBankController;

    render(<BankQuestions page={page} />);
    expectFigureWithImage("Ответы к заданиям 48–50");
  });

  it("MyQuestionBank рисует картинку в списке", async () => {
    const { unmount } = render(<MyQuestionBank />);
    await waitFor(() => expect(screen.getByTestId("explanation-figure")).toBeTruthy());
    expectFigureWithImage("Схема");
    unmount();
  });

  it("ChemSdf рисует картинку после выбора ответа", async () => {
    render(<ChemSdf />);
    fireEvent.click(await screen.findByRole("button", { name: /Тесты с пояснениями/ }));
    fireEvent.click(await screen.findByRole("button", { name: "А" }));
    await waitFor(() => expect(screen.getByTestId("explanation-figure")).toBeTruthy());
    expectFigureWithImage("Схема");
  });

  it("TestRunner рисует картинку в разборе и не пропускает опасный адрес", () => {
    const group = {
      title: "Банк",
      questions: [
        {
          number: 1,
          text: "Вопрос",
          options: ["А", "Б"],
          answer: "1",
          explanation: EXPLANATION,
        },
      ],
    };
    const { unmount } = render(<TestRunner group={group} onExit={() => {}} />);
    fireEvent.click(screen.getByText("А"));
    fireEvent.click(screen.getByRole("button", { name: /Проверить/ }));
    expectFigureWithImage("Ответы к заданиям 48–50");
    unmount();

    const badGroup = {
      title: "Банк",
      questions: [
        {
          number: 1,
          text: "Вопрос",
          options: ["А", "Б"],
          answer: "1",
          explanation: "Ключ: ![x](javascript:alert(1))",
        },
      ],
    };
    render(<TestRunner group={badGroup} onExit={() => {}} />);
    fireEvent.click(screen.getByText("А"));
    fireEvent.click(screen.getByRole("button", { name: /Проверить/ }));
    expect(document.body.querySelector("img")).toBeNull();
    expect(document.body.textContent).toContain("![x](javascript:alert(1))");
  });
});
