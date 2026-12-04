import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RetestScreen } from "@/components/test-prep/RetestScreen";

const api = vi.hoisted(() => ({ getRetest: vi.fn(), startRetest: vi.fn() }));
vi.mock("@/lib/api/tests", () => api);

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
// next/link в jsdom без роутера не отдаёт href — подменяем обычной ссылкой.
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: any) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

const ATTEMPT = "11111111-1111-4111-8111-111111111111";

/** Ответ `GET /tests/retest` в том виде, в каком его отдаёт Worker. */
function payload(overrides: Record<string, unknown> = {}) {
  return {
    subject: "Биохимия",
    test: { id: "test-1", title: "Биохимия: итоговый" },
    before: { correct: 3, total: 12 },
    after: null,
    retest: null,
    questions: [
      {
        id: "q4",
        number: 4,
        text: "Четвёртый вопрос",
        options: [
          { key: "А", label: "Первый вариант", correct: false },
          { key: "Б", label: "Второй вариант", correct: true },
        ],
        answer: "Второй вариант",
      },
      { id: "q5", number: 5, text: "Пятый вопрос", options: [], answer: "Эталон" },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  api.getRetest.mockReset();
  api.startRetest.mockReset();
  push.mockReset();
});

describe("экран проверочного прогона: до/после по слабым вопросам", () => {
  it("до повтора показывает «было» и список слабых вопросов с номерами", async () => {
    api.getRetest.mockResolvedValue({ ok: true, data: payload() });
    api.startRetest.mockResolvedValue({ ok: true, data: { ...payload(), attempt: { id: "new-attempt" } } });

    render(<RetestScreen attemptId={ATTEMPT} />);

    expect(await screen.findByRole("heading", { name: /было 3 из 12/i })).toBeInTheDocument();
    // «Стало» без повтора показывать нечего: иначе экран обещает результат, которого нет.
    expect(screen.queryByText(/Стало \d+ из/)).toBeNull();
    expect(screen.getByText("Вопрос 4")).toBeInTheDocument();
    expect(screen.getByText("Вопрос 5")).toBeInTheDocument();
    expect(screen.getByText("Слабые вопросы: 2 вопроса")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Пройти проверочный прогон" }));

    await waitFor(() => expect(api.startRetest).toHaveBeenCalledWith(ATTEMPT));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/tests/attempt/new-attempt"));
  });

  it("после повтора показывает «стало» и разницу к «было»", async () => {
    api.getRetest.mockResolvedValue({
      ok: true,
      data: payload({
        after: { correct: 11, total: 12 },
        retest: {
          attempt_id: "retest-1",
          status: "submitted",
          score: 8,
          max_score: 9,
          percent: 88.89,
          answered: 9,
          fixed: 8,
          still_wrong: 1,
        },
      }),
    });

    render(<RetestScreen attemptId={ATTEMPT} />);

    expect(await screen.findByRole("heading", { name: /было 3 из 12/i })).toBeInTheDocument();
    expect(screen.getByText(/Стало 11 из 12/)).toBeInTheDocument();
    expect(screen.getByText(/\+8 вопросов добрано/)).toBeInTheDocument();
    // Слабые вопросы исходной попытки остаются на экране и после повтора.
    expect(screen.getByRole("button", { name: "Пройти проверочный прогон" })).toBeInTheDocument();
  });

  it("без ошибок пишет «Всё сдано, проверять нечего» и уводит назад", async () => {
    api.getRetest.mockResolvedValue({
      ok: true,
      data: payload({ before: { correct: 12, total: 12 }, questions: [] }),
    });

    render(<RetestScreen attemptId={ATTEMPT} />);

    expect(await screen.findByRole("heading", { name: "Всё сдано, проверять нечего" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Пройти проверочный прогон" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Назад" }));
    expect(push).toHaveBeenCalledWith("/tests");
  });
});
