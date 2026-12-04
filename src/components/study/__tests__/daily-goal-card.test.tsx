import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Виджет «День»: кольцо цели, «осталось N вопросов», серия и XP.
 *
 * Проверяется то, что видит студент, а не внутренние поля: при цели 20 и
 * 13 ответах текст обязан сказать «осталось 7 вопросов», после смены цели на
 * 40 — «осталось 27», а перевыполнение не даёт кольцу больше 100 %.
 */

const setDailyGoal = vi.fn();
vi.mock("@/lib/api/misc", () => ({
  setDailyGoal: (...args: unknown[]) => setDailyGoal(...args),
}));

import { DailyGoalCard } from "@/components/study/DailyGoalCard";
import type { StudyDailySummary } from "@/lib/api/misc";

function summary(overrides: Partial<StudyDailySummary["goal"]> = {}, streakToday = true): StudyDailySummary {
  const goal = {
    target: 20,
    options: [10, 20, 40],
    answered: 13,
    correct: 9,
    counted: 13,
    remaining: 7,
    percent: 65,
    met: false,
    ...overrides,
  };
  return {
    date: "2026-12-05",
    timezone: "UTC",
    streak: { current: 5, longest: 9, today_active: streakToday, last_active: "2026-12-04" },
    goal,
    xp: { today: 102, week: 260, correct_today: 9, wrong_today: 4 },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  setDailyGoal.mockResolvedValue({ ok: true as const, data: { goal: 40, options: [10, 20, 40] }, requestId: "test" });
});

describe("DailyGoalCard", () => {
  it("показывает серию, остаток до цели и XP за сегодня", () => {
    render(<DailyGoalCard data={summary()} loading={false} />);

    expect(screen.getByText("5 дней")).toBeInTheDocument();
    expect(screen.getByText("Осталось 7 вопросов")).toBeInTheDocument();
    expect(screen.getByText("+102 XP сегодня")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Цель дня: 13 из 20 вопросов" })).toBeInTheDocument();
    expect(screen.getByText("Сегодня уже занимались — серия идёт")).toBeInTheDocument();
  });

  it("без активности сегодня пишет «ещё не занимались», но серию не обнуляет", () => {
    render(<DailyGoalCard data={summary({ answered: 0, remaining: 20, percent: 0 }, false)} loading={false} />);

    expect(screen.getByText("5 дней")).toBeInTheDocument();
    expect(screen.getByText("Осталось 20 вопросов")).toBeInTheDocument();
    expect(screen.getByText("Сегодня ещё не занимались: тест или карточка продолжат серию")).toBeInTheDocument();
  });

  it("перевыполнение не рисует кольцо больше 100 %", () => {
    render(<DailyGoalCard data={summary({ answered: 25, counted: 20, remaining: 0, percent: 125, met: true })} loading={false} />);

    expect(screen.getByText("Цель дня выполнена")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Цель дня: 20 из 20 вопросов" })).toBeInTheDocument();
    expect(screen.queryByText(/Осталось/)).not.toBeInTheDocument();
  });

  it("смена цели сохраняется на сервере и сразу меняет остаток", async () => {
    render(<DailyGoalCard data={summary()} loading={false} />);

    fireEvent.click(screen.getByRole("button", { name: "40" }));

    await waitFor(() => expect(setDailyGoal).toHaveBeenCalledWith(40));
    await waitFor(() => expect(screen.getByText("Осталось 27 вопросов")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "40" })).toHaveAttribute("aria-pressed", "true");
  });

  it("ошибка сохранения не теряет выбранную цель и показывается текстом", async () => {
    setDailyGoal.mockResolvedValue({
      ok: false as const,
      error: { code: "GOAL_SAVE_ERROR", message: "Не удалось сохранить цель дня", status: 503 },
      requestId: "test",
    });
    render(<DailyGoalCard data={summary()} loading={false} />);

    fireEvent.click(screen.getByRole("button", { name: "10" }));

    await waitFor(() => expect(screen.getByText(/Не удалось сохранить цель дня/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "20" })).toHaveAttribute("aria-pressed", "true");
  });
});
