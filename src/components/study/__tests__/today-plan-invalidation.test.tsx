import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-213/У-215: «Обновить» в шапке сбрасывает кэш плана дня.
 *
 * Без этого новый снимок ДЗ/отработок приходил, а «План отработки» оставался
 * прежним до истечения TTL — два блока на одной странице жили в разных мирах.
 */

const api = vi.hoisted(() => ({ getProgressMastery: vi.fn() }));

vi.mock("@/lib/api", () => ({
  getProgressMastery: (...args: unknown[]) => api.getProgressMastery(...args),
}));

import { TodayPlan, resetTodayPlanCache } from "@/components/study/TodayPlan";

const mastery = (since: string) => ({
  source_kind: "full_test" as const,
  since,
  subject: { id: "s-1", slug: "histology", name: "Гистология" },
  source_test: { id: "test-1", title: "Полный тест", percent: 72, questions: 40 },
  topics: [],
  queue: [{ question_id: "q-1", prompt: "Тромбоциты", wrong: 5, streak: 0 }],
});

const ok = (data: unknown) => ({ ok: true as const, data, requestId: "test" });

beforeEach(() => {
  vi.clearAllMocks();
  resetTodayPlanCache();
  api.getProgressMastery.mockResolvedValue(ok(mastery("2026-12-10T10:00:00.000Z")));
});

describe("TodayPlan: инвалидация по refreshToken", () => {
  it("растущий refreshToken перечитывает план, а не отдаёт кэш", async () => {
    const { rerender } = render(<TodayPlan refreshToken={0} />);
    await waitFor(() => expect(api.getProgressMastery).toHaveBeenCalledTimes(1));

    rerender(<TodayPlan refreshToken={1} />);

    await waitFor(() => expect(api.getProgressMastery).toHaveBeenCalledTimes(2));
  });

  it("повторный рендер с тем же токеном не стреляет в сеть", async () => {
    const { rerender } = render(<TodayPlan refreshToken={3} />);
    await waitFor(() => expect(api.getProgressMastery).toHaveBeenCalledTimes(1));

    rerender(<TodayPlan refreshToken={3} />);

    expect(api.getProgressMastery).toHaveBeenCalledTimes(1);
  });

  it("новый снимок сервера помечает «данные изменились»", async () => {
    const { rerender } = render(<TodayPlan refreshToken={0} />);
    await waitFor(() => expect(screen.getByTestId("today-plan-built")).toBeInTheDocument());
    expect(screen.queryByTestId("today-plan-changed")).not.toBeInTheDocument();

    api.getProgressMastery.mockResolvedValue(ok(mastery("2026-12-10T12:30:00.000Z")));
    rerender(<TodayPlan refreshToken={1} />);

    await waitFor(() => expect(screen.getByTestId("today-plan-changed")).toBeInTheDocument());
  });
});
