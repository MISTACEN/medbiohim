import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * У-797: «Спросить ИИ» по одному вопросу — не больше трёх обращений.
 *
 * Проверяем контракт компонента, а не сервер:
 *  1. счётчик ответа сервера показывается рядом с кнопкой («осталось N из 3»);
 *  2. на 429 AI_QUESTION_LIMIT кнопка блокируется с подписью «Лимит исчерпан»
 *     и сообщение сервера видно студенту — без падения и без ухода в чат;
 *  3. после исчерпания клики не уходят в сеть.
 */

const mocks = vi.hoisted(() => ({
  aiChat: vi.fn(),
  aiExplain: vi.fn(),
  aiBreakdownGet: vi.fn(),
  aiBreakdownCreate: vi.fn(),
}));

vi.mock("@/lib/features-api", () => ({
  aiChat: mocks.aiChat,
  aiCheckAnswer: vi.fn(async () => ({ ok: false })),
  aiBreakdownGet: mocks.aiBreakdownGet,
  aiBreakdownCreate: mocks.aiBreakdownCreate,
}));

vi.mock("@/lib/ai-explain-api", () => ({ aiExplain: mocks.aiExplain }));

vi.mock("@/lib/settings-api", () => ({
  getAccountSettings: async () => ({ ok: false, data: { preferences: {} } }),
}));

vi.mock("@/lib/api", () => ({ getTrainerImageUrl: async () => null }));

vi.mock("@/modules/subjects/submodules/chemistry", () => ({
  ChemRichText: ({ text }: { text: string }) => <div>{text}</div>,
}));

import { ExplainWithAi } from "@/components/tests/ExplainWithAi";

const QUESTION_ID = "0556a114-e018-5fee-b09c-177a40e85919";

function renderExplain() {
  render(
    <ExplainWithAi
      question="Что изображено на электронограмме?"
      chosen="митохондрия"
      correct="пластинчатое тельце"
      subjectName="Гистология, цитология"
      questionId={QUESTION_ID}
    />,
  );
}

describe("У-797: лимит «Спросить ИИ» по вопросу", () => {
  beforeEach(() => {
    mocks.aiChat.mockReset();
    mocks.aiExplain.mockReset();
    mocks.aiBreakdownGet.mockReset();
    mocks.aiBreakdownCreate.mockReset();
  });

  it("остаток попыток из ответа сервера виден рядом с кнопкой", async () => {
    mocks.aiExplain.mockResolvedValue({
      ok: true,
      data: { text: "Что требует вопрос: определить структуру.", cached: true, key: "explain:v1:x", limit: 3, used: 1, remaining: 2 },
    });

    renderExplain();
    fireEvent.click(screen.getByRole("button", { name: /Объяснить/i }));

    await waitFor(() => expect(screen.getByText(/осталось 2 из 3/i)).toBeTruthy());
  });

  it("429 AI_QUESTION_LIMIT: кнопка блокируется с подписью «Лимит исчерпан», сообщение сервера показано, чат не зовётся", async () => {
    mocks.aiExplain.mockResolvedValue({
      ok: false,
      error: {
        code: "AI_QUESTION_LIMIT",
        message: "Лимит обращений к ИИ по этому вопросу исчерпан (3 из 3). Разберите эталон и методичку или задайте вопрос тьютору.",
        details: { limit: 3, used: 3, remaining: 0 },
      },
    });

    renderExplain();
    const button = screen.getByRole("button", { name: /Объяснить/i });
    fireEvent.click(button);

    await waitFor(() => expect(button).toHaveProperty("disabled", true));
    await waitFor(() => expect(screen.getByText(/Лимит исчерпан \(3 из 3\)/i)).toBeTruthy());
    // Сообщение сервера — русское, с числом исчерпанных попыток.
    expect(screen.getByText(/Лимит обращений к ИИ по этому вопросу исчерпан/i)).toBeTruthy();
    // Запрет не обходится фолбэком в чат.
    expect(mocks.aiChat).not.toHaveBeenCalled();
  });

  it("после исчерпания повторный клик не уходит в сеть", async () => {
    mocks.aiExplain.mockResolvedValue({
      ok: false,
      error: {
        code: "AI_QUESTION_LIMIT",
        message: "Лимит обращений к ИИ по этому вопросу исчерпан (3 из 3).",
        details: { limit: 3, used: 3, remaining: 0 },
      },
    });

    renderExplain();
    const button = screen.getByRole("button", { name: /Объяснить/i });
    fireEvent.click(button);
    await waitFor(() => expect(button).toHaveProperty("disabled", true));

    fireEvent.click(button);
    await waitFor(() => expect(mocks.aiExplain).toHaveBeenCalledTimes(1));
    expect(mocks.aiChat).not.toHaveBeenCalled();
  });

  it("без полей квоты в ответе (старый воркер) кнопка не блокируется", async () => {
    mocks.aiExplain.mockResolvedValue({
      ok: true,
      data: { text: "Разбор.", cached: false, key: "explain:v1:x" },
    });

    renderExplain();
    fireEvent.click(screen.getByRole("button", { name: /Объяснить/i }));

    await waitFor(() => expect(screen.getByText(/Разбор\./i)).toBeTruthy());
    expect(screen.queryByText(/осталось/i)).toBeNull();
    expect(screen.queryByText(/Лимит исчерпан/i)).toBeNull();
  });
});
