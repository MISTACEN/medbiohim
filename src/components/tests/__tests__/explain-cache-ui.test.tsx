import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * У-772: «Объяснить» идёт в общий кэш вопроса.
 *
 * Проверяем контракт компонента, а не текст модели:
 *  1. с `questionId` запрос уходит в `/ai/explain` (общий кэш), а не в чат;
 *  2. текст из кэша помечен «Общий разбор вопроса»;
 *  3. без `questionId` и при отказе маршрута работает старый путь через чат —
 *     молчаливой пустоты быть не должно.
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

function renderExplain(props: { questionId?: string } = {}) {
  render(
    <ExplainWithAi
      question="Что изображено на электронограмме?"
      chosen="митохондрия"
      correct="пластинчатое тельце"
      subjectName="Гистология, цитология"
      {...props}
    />,
  );
}

describe("У-772: объяснение вопроса из общего кэша", () => {
  it("с question_id уходит в /ai/explain и показывает пометку общего разбора", async () => {
    mocks.aiExplain.mockResolvedValue({
      ok: true,
      data: { text: "Что требует вопрос: определить структуру.", cached: true, key: "explain:v1:x" },
    });

    renderExplain({ questionId: QUESTION_ID });
    fireEvent.click(screen.getByRole("button", { name: /Объяснить/i }));

    await waitFor(() => expect(mocks.aiExplain).toHaveBeenCalledTimes(1));
    expect(mocks.aiExplain.mock.calls[0][0]).toMatchObject({ questionId: QUESTION_ID });
    expect(mocks.aiChat).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText(/Общий разбор вопроса/i)).toBeTruthy());
  });

  it("свежий разбор (cached=false) показывается без пометки", async () => {
    mocks.aiExplain.mockResolvedValue({
      ok: true,
      data: { text: "Что требует вопрос: определить структуру.", cached: false, key: "explain:v1:x", stored: true },
    });

    renderExplain({ questionId: QUESTION_ID });
    fireEvent.click(screen.getByRole("button", { name: /Объяснить/i }));

    await waitFor(() => expect(screen.getByText(/Что требует вопрос/i)).toBeTruthy());
    expect(screen.queryByText(/Общий разбор вопроса/i)).toBeNull();
  });

  it("без question_id остаётся путь через /ai/chat", async () => {
    mocks.aiChat.mockResolvedValue({ ok: true, data: { message: { role: "assistant", content: "Разбор из чата." } } });

    renderExplain();
    fireEvent.click(screen.getByRole("button", { name: /Объяснить/i }));

    await waitFor(() => expect(mocks.aiChat).toHaveBeenCalledTimes(1));
    expect(mocks.aiExplain).not.toHaveBeenCalled();
  });

  it("маршрут кэша отказал — разбор всё равно приходит, уже из чата", async () => {
    mocks.aiExplain.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND", message: "нет" } });
    mocks.aiChat.mockResolvedValue({ ok: true, data: { message: { role: "assistant", content: "Разбор из чата." } } });

    renderExplain({ questionId: QUESTION_ID });
    fireEvent.click(screen.getByRole("button", { name: /Объяснить/i }));

    await waitFor(() => expect(mocks.aiChat).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText(/Разбор из чата/i)).toBeTruthy());
  });
});
