import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/diagnosticum-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/diagnosticum-api")>();
  return {
    ...actual,
    getDiagnosticumSessions: vi.fn(),
    getDiagnosticumSession: vi.fn(),
  };
});

import { getDiagnosticumSession, getDiagnosticumSessions } from "@/lib/diagnosticum-api";
import { TrainerHistory } from "@/components/trainers/TrainerHistory";
import type { Training } from "@/lib/content-api";

/**
 * Пак 2, стр.10: история тренировок и экзаменационных попыток — один список.
 *
 * Проверяем то, что видит студент: обе строки рядом с пометкой источника,
 * «Продолжить» ведёт в родной экран, разбор завершённой серии читается с
 * сервера, а старые тренировки не потеряны.
 */

const series = [
  {
    session_id: "s2",
    mode: "exam" as const,
    title: "Экзамен",
    section: "Соединительные ткани",
    status: "in_progress" as const,
    total: 5,
    score: null,
    correct_count: null,
    timer_sec: 120,
    remaining_sec: 45,
    created_at: "2026-12-17T09:00:00Z",
    finished_at: null,
  },
  {
    session_id: "s1",
    mode: "complex" as const,
    title: "Разбор препарата",
    section: "Пищеварительная система",
    status: "finished" as const,
    total: 2,
    score: 50,
    correct_count: 1,
    timer_sec: null,
    remaining_sec: null,
    created_at: "2026-12-16T09:00:00Z",
    finished_at: "2026-12-16T09:20:00Z",
  },
];

const legacy: Training[] = [
  {
    id: "t2",
    topics: [],
    content_type: "preparation",
    question_count: 4,
    label_mode: "without",
    layout_mode: "top",
    status: "in_progress",
    current_index: 1,
    total_questions: 4,
    answered_count: 1,
  },
  {
    id: "t1",
    topics: [],
    content_type: "all",
    question_count: 6,
    label_mode: "without",
    layout_mode: "top",
    status: "completed",
    current_index: 5,
    score: 83,
    total_questions: 6,
    answered_count: 6,
  },
];

const finishedReview = {
  session_id: "s1",
  mode: "complex" as const,
  section: "Пищеварительная система",
  timer_sec: null,
  status: "finished" as const,
  total: 2,
  score: 50,
  correct_count: 1,
  items: [
    {
      attempt_id: "a1",
      index: 0,
      section: "Пищеварительная система",
      question: {
        prompt: "Что это за препарат?",
        parts: [
          {
            id: "preparation",
            kind: "single" as const,
            title: "Что это за препарат?",
            options: [
              { id: "o1", label: "Печень" },
              { id: "o2", label: "Селезёнка" },
            ],
          },
        ],
      },
      answered: true,
      hints_total: 0,
      correct: false,
      score: 0,
      answers: { preparation: { correct: ["o1"] } },
    },
  ],
};

function renderHistory(overrides: Partial<Parameters<typeof TrainerHistory>[0]> = {}) {
  const props = {
    sessions: legacy,
    onResume: vi.fn(),
    onReview: vi.fn(),
    onCancel: vi.fn(),
    onResumeSeries: vi.fn(),
    ...overrides,
  };
  render(<TrainerHistory {...props} />);
  return props;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getDiagnosticumSessions).mockResolvedValue({
    ok: true,
    data: { items: series, total: series.length },
  } as never);
  vi.mocked(getDiagnosticumSession).mockResolvedValue({
    ok: true,
    data: finishedReview,
  } as never);
});

describe("Пак 2 · стр.10: единая история практики", () => {
  it("показывает серии и тренировки в одном списке с общим счётчиком", async () => {
    renderHistory();
    expect(await screen.findByText(/История практики · 4/)).toBeInTheDocument();
    expect(screen.getByText(/Экзамен/)).toBeInTheDocument();
    expect(screen.getByText(/Разбор препарата/)).toBeInTheDocument();
    expect(screen.getByText(/Пройдено · all/)).toBeInTheDocument();
    expect(screen.getByText(/Не завершено · preparation/)).toBeInTheDocument();
    // Пометки источника: не смешиваем старую тренировку с серверной серией.
    expect(screen.getAllByText("серия").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("тренировка").length).toBe(2);
  });

  it("«Продолжить» у незавершённой серии открывает её, у тренировки — свою", async () => {
    const props = renderHistory();
    await screen.findByText(/История практики · 4/);

    const continueButtons = screen.getAllByRole("button", { name: "Продолжить" });
    expect(continueButtons).toHaveLength(2);
    // Серии рисуются первыми: s2 — живая серия, t2 — старая тренировка.
    fireEvent.click(continueButtons[0]);
    expect(props.onResumeSeries).toHaveBeenCalledWith("s2");
    fireEvent.click(continueButtons[1]);
    expect(props.onResume).toHaveBeenCalledWith("t2");
  });

  it("незавершённая серия показывает остаток времени, а отмена тренировки работает", async () => {
    const props = renderHistory();
    await screen.findByText(/История практики · 4/);
    expect(screen.getByText("ещё 45 с")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Отменить" }));
    expect(props.onCancel).toHaveBeenCalledWith("t2");
  });

  it("разбор завершённой серии читается с сервера и показывает верный ответ", async () => {
    renderHistory();
    await screen.findByText(/История практики · 4/);

    const reviewButtons = screen.getAllByRole("button", { name: "Разбор" });
    expect(reviewButtons).toHaveLength(2);
    fireEvent.click(reviewButtons[0]);

    await waitFor(() => expect(getDiagnosticumSession).toHaveBeenCalledWith("s1"));
    expect(await screen.findByText(/Верно: Печень/)).toBeInTheDocument();
  });

  it("разбор старой тренировки уходит в её родной экран", async () => {
    const props = renderHistory();
    await screen.findByText(/История практики · 4/);
    const reviewButtons = screen.getAllByRole("button", { name: "Разбор" });
    fireEvent.click(reviewButtons[1]);
    expect(props.onReview).toHaveBeenCalledWith("t1");
    expect(getDiagnosticumSession).not.toHaveBeenCalled();
  });
});
