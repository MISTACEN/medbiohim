import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-763: «Продолжить с места» на главной.
 *
 * Карточка та же, что в хабе тестов (ContinueCard): для вошедшего студента с
 * незавершённой попыткой она показывает возврат к тесту, без попытки — молчит,
 * а гость видит прежний экран входа и запрос попыток не уходит.
 */

const api = vi.hoisted(() => ({
  hasToken: vi.fn(() => true),
  listMyAttempts: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  hasToken: api.hasToken,
}));

vi.mock("@/lib/api/tests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/tests")>()),
  listMyAttempts: api.listMyAttempts,
}));

const pageState = vi.hoisted(() => ({ value: null as unknown }));

vi.mock("@/components/home/useHomeDashboard", () => ({
  useHomeDashboard: () => pageState.value,
}));

vi.mock("@/components/home/HomeHero", () => ({ HomeHero: () => null }));
vi.mock("@/components/home/HomeStateBanner", () => ({ HomeStateBanner: () => null }));
vi.mock("@/components/home/HomeDashboard", () => ({ HomeDashboard: () => null }));
vi.mock("@/components/home/NextStepCard", () => ({ default: () => null }));
vi.mock("@/components/home/HomeWidgets", () => ({ homeWidgets: () => ({}) }));

import DashboardPage from "@/app/page";

function signedInPage() {
  return {
    authLoading: false,
    loading: false,
    user: { id: "u-1", name: "Иван", role: "student" },
    error: null,
    data: { tests: [], homeworks: [], schedule: [] },
    subjects: [],
    summary: { date: "", isToday: true, rows: [] },
    summaryIsTomorrow: false,
    activeHomeworks: [],
    academic: null,
    homePrefs: { layout: {}, note: "" },
    homeSync: null,
    apiTransport: null,
    applyHome: vi.fn(),
  };
}

describe("Главная — ContinueCard «Продолжить с места»", () => {
  beforeEach(() => {
    api.hasToken.mockReset().mockReturnValue(true);
    api.listMyAttempts.mockReset();
    pageState.value = signedInPage();
  });

  it("показывает незавершённую попытку со ссылкой возврата", async () => {
    api.listMyAttempts.mockResolvedValue({
      ok: true,
      data: {
        items: [
          {
            id: "a-1",
            test_id: "test-42",
            test_title: "Раздел 1. Кровь",
            status: "in_progress",
            percent: 40,
            started_at: "2026-12-20T09:30:00Z",
          },
        ],
      },
    });

    render(<DashboardPage />);

    const link = await screen.findByRole("link", { name: /Продолжить/ });
    expect(link).toHaveAttribute("href", "/tests/attempt/test-42");
    expect(screen.getByText("Раздел 1. Кровь")).toBeInTheDocument();
    expect(screen.getByLabelText("Продолжить попытку")).toBeInTheDocument();
  });

  it("без незавершённой попытки карточка не рендерится", async () => {
    api.listMyAttempts.mockResolvedValue({
      ok: true,
      data: { items: [{ test_id: "test-1", status: "finished" }] },
    });

    render(<DashboardPage />);

    await waitFor(() => expect(api.listMyAttempts).toHaveBeenCalled());
    expect(screen.queryByLabelText("Продолжить попытку")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Продолжить/ })).not.toBeInTheDocument();
  });

  it("гость видит прежний экран входа и попытки не запрашиваются", () => {
    pageState.value = { ...signedInPage(), user: null };

    render(<DashboardPage />);

    expect(screen.getByRole("link", { name: "Войти" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Продолжить попытку")).not.toBeInTheDocument();
    expect(api.listMyAttempts).not.toHaveBeenCalled();
  });
});
