import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import LegacyMCTests from "../LegacyMCTests";

/**
 * Банки физхимии `physchem-selfcheck-1..5` — перечень вопросов к занятию: ни
 * вариантов, ни эталона. Движок рисовал для них пустой грид вариантов, ответить
 * было нечем, «Отвечено» не росло, а «Проверить» оставалась заблокированной
 * навсегда — тест был непроходим (мобильный аудит 09.12).
 */
const index = [
  { id: "physchem-selfcheck-1", title: "Физхимия — самопроверка 1", subject: "Химия", subjectId: "chemistry", topic: "Термодинамика", count: 3 },
];

const bank = {
  id: "physchem-selfcheck-1",
  title: "Физхимия — самопроверка 1",
  questions: [
    {
      id: "PC1-1",
      selfCheck: true,
      text: "Что означают понятия «система» и «окружающая среда»?",
      answer: null,
    },
    {
      id: "PC1-2",
      selfCheck: true,
      text: "Что называют компонентом и фазой?",
      answer: null,
    },
    { id: "PC1-3", text: "Обычный вопрос с вариантами", kind: "choice", options: ["а", "б"], correct: 0 },
  ],
};

vi.mock("@/lib/portalContent", () => ({
  loadMcIndex: async () => ({ tests: index }),
  loadMcTest: async () => bank,
}));

function renderBank() {
  return render(<LegacyMCTests subjectIds={["chemistry"]} initialTestId="physchem-selfcheck-1" />);
}

describe("LegacyMCTests: вопросы для самопроверки", () => {
  it("рисует отметку вместо пустого списка вариантов", async () => {
    renderBank();
    await waitFor(() => expect(screen.getByText(/«система» и «окружающая среда»/)).toBeTruthy());

    expect(screen.getAllByText(/Вопрос для самопроверки/)).toHaveLength(2);
    expect(screen.getAllByText("Ответил сам — отметить")).toHaveLength(2);
  });

  it("отметка самопроверки разблокирует проверку и не портит знаменатель", async () => {
    renderBank();
    await waitFor(() => expect(screen.getByText(/Отвечено 0 из 1/)).toBeTruthy());
    // В знаменателе только оцениваемый вопрос: две самопроверки вне него.
    expect(screen.getByText(/самопроверка 0 из 2/)).toBeTruthy();

    fireEvent.click(screen.getAllByText("Ответил сам — отметить")[0]);
    fireEvent.click(screen.getAllByText("Ответил сам — отметить")[0]);
    expect(screen.getByText(/самопроверка 2 из 2/)).toBeTruthy();

    // Отметки самопроверки не заменяют ответ на оцениваемый вопрос.
    expect(screen.getByText(/Отвечено 0 из 1/)).toBeTruthy();

    // Проверка по вопросу: отвечаем и сразу получаем вердикт, не дожидаясь
    // остальных вопросов банка (аудит мобильного интерфейса 09.12).
    fireEvent.click(screen.getByText("а"));
    expect(screen.getByText(/Отвечено 1 из 1/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Проверить" }));
    await waitFor(() => expect(screen.getByText(/проверено 1/)).toBeTruthy());
    expect(screen.getByText(/верно 1/)).toBeTruthy();
  });

  it("банк целиком из самопроверки показывает счёт отметок, а не «0 из 0»", async () => {
    const onlySelfCheck = {
      ...bank,
      questions: bank.questions.filter((question) => question.id !== "PC1-3"),
    };
    vi.doMock("@/lib/portalContent", () => ({
      loadMcIndex: async () => ({ tests: index }),
      loadMcTest: async () => onlySelfCheck,
    }));
    vi.resetModules();
    const { default: Fresh } = await import("../LegacyMCTests");

    render(<Fresh subjectIds={["chemistry"]} initialTestId="physchem-selfcheck-1" />);
    await waitFor(() => expect(screen.getByText(/Самопроверка: отмечено 0 из 2/)).toBeTruthy());

    fireEvent.click(screen.getAllByText("Ответил сам — отметить")[0]);
    expect(screen.getByText(/Самопроверка: отмечено 1 из 2/)).toBeTruthy();
  });
});