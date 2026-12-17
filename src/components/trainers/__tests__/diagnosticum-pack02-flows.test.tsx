import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Пак 2 (стр.7–9): сценарии диагностикума на живом компоненте.
 *
 * - стр.7: deep-link «Повторить ошибки» (`?cards=`) → «Экзамен по выбранным» →
 *   старт серии ровно с этими card_ids.
 * - стр.8: после перезагрузки таймер ставит серверный остаток, а не полный.
 * - стр.9: старая серия, восстановление которой ещё летит, не перетирает
 *   новую, запущенную кнопкой.
 */

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("cards=c1,c2"),
}));

const feedCards = [
  {
    id: "c1",
    preparation: { name: "Гиалиновый хрящ", imagePath: "/content/histology/c1.jpg" },
    tags: ["Соединительные ткани"],
    mode_set: "preparation",
  },
  {
    id: "c2",
    preparation: { name: "Печень", imagePath: "/content/histology/c2.jpg" },
    tags: ["Пищеварительная система"],
    mode_set: "preparation",
  },
];

vi.mock("@/lib/content-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/content-api")>();
  return {
    ...actual,
    listTrainerFeed: async () => ({ ok: true, data: { items: feedCards } }),
    listTrainerCatalog: async () => ({ ok: true, data: { items: feedCards } }),
    listTrainings: async () => ({ ok: true, data: { items: [] } }),
    listPreparationGuides: async () => ({ ok: true, data: { items: [], total: 0, migrated: true } }),
  };
});

vi.mock("@/lib/settings-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/settings-api")>();
  return { ...actual, getAccountSettings: async () => ({ ok: false, error: {} }) };
});

vi.mock("@/lib/diagnosticum-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/diagnosticum-api")>();
  return {
    ...actual,
    getDiagnosticumOverview: vi.fn(),
    startDiagnosticumSession: vi.fn(),
    getDiagnosticumSession: vi.fn(),
    finishDiagnosticumSession: vi.fn(),
    submitDiagnosticumAnswer: vi.fn(),
    startDiagnosticumAttempt: vi.fn(),
    getDiagnosticumAttempt: vi.fn(),
  };
});

import {
  getDiagnosticumOverview,
  getDiagnosticumSession,
  startDiagnosticumSession,
} from "@/lib/diagnosticum-api";
import HistologyTrainer from "@/components/trainers/HistologyTrainer";
import { DiagnosticumRunner } from "@/components/trainers/DiagnosticumRunner";
import { EXAM_STORAGE_KEY } from "@/components/trainers/diagnosticum-exam-storage";

const question = (prompt: string, card: string) => ({
  prompt,
  parts: [
    {
      id: "preparation",
      kind: "single" as const,
      title: "Что это за препарат?",
      options: [
        { id: "o1", label: "Вариант 1" },
        { id: "o2", label: "Вариант 2" },
      ],
    },
  ],
  image_card_id: card,
});

const sessionItem = (attemptId: string, prompt: string) => ({
  attempt_id: attemptId,
  index: 0,
  section: "Своя серия",
  question: question(prompt, "c1"),
  answered: false,
  hints_total: 0,
});

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  vi.mocked(getDiagnosticumOverview).mockResolvedValue({
    ok: true,
    data: { sections: [], modes: [], total_guides: 0, total_cards: 2, migrated: true },
  } as never);
});

describe("Пак 2 · стр.7: «Повторить ошибки → экзамен по выбранным»", () => {
  it("deep-link ?cards= доводит до старта экзамена с выбранными карточками", async () => {
    vi.mocked(startDiagnosticumSession).mockResolvedValue({
      ok: true,
      data: {
        session_id: "new-session",
        mode: "exam",
        section: "Своя серия",
        timer_sec: 0,
        status: "in_progress",
        total: 1,
        requested_length: 2,
        truncated: false,
        missing: [],
        items: [sessionItem("new-a1", "НОВЫЙ ВОПРОС ЭКЗАМЕНА")],
      },
    } as never);

    render(<HistologyTrainer />);

    // Deep-link сам выбирает карточки и открывает «Свою серию».
    const examSelected = await screen.findByRole("button", { name: "Экзамен по выбранным (2)" });
    fireEvent.click(examSelected);

    // Раннер в режиме экзамена: ждём его панель и жмём старт.
    await screen.findByLabelText("Вопросов в экзамене");
    const start = screen.getByRole("button", { name: "Экзамен по выбранным (2)" });
    fireEvent.click(start);

    await waitFor(() =>
      expect(startDiagnosticumSession).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: "exam",
          card_ids: ["c1", "c2"],
        }),
      ),
    );
    expect(await screen.findByText("НОВЫЙ ВОПРОС ЭКЗАМЕНА")).toBeInTheDocument();
  });
});

describe("Пак 2 · стр.8: восстановление таймера после перезагрузки", () => {
  it("ставит на таймер серверный remaining_sec, а не полный timer_sec", async () => {
    vi.mocked(getDiagnosticumSession).mockResolvedValue({
      ok: true,
      data: {
        session_id: "restored",
        mode: "exam",
        section: "Соединительные ткани",
        timer_sec: 120,
        remaining_sec: 45,
        started_at: new Date(Date.now() - 75_000).toISOString(),
        status: "in_progress",
        total: 1,
        score: null,
        items: [sessionItem("restored-a1", "ВОССТАНОВЛЕННЫЙ ВОПРОС")],
      },
    } as never);
    window.sessionStorage.setItem(EXAM_STORAGE_KEY, JSON.stringify({ sessionId: "restored" }));

    render(<DiagnosticumRunner mode="exam" showModeChips={false} />);

    expect(await screen.findByText("ВОССТАНОВЛЕННЫЙ ВОПРОС")).toBeInTheDocument();
    expect(screen.getByText("Серия продолжена с того же вопроса.")).toBeInTheDocument();
    const timer = screen.getByLabelText("Осталось времени на вопрос");
    // 45 секунд, а не 120: полный timer_sec после reload — это дефект.
    expect(timer.textContent).toMatch(/0:4[45]/);
  });
});

describe("Пак 2 · стр.9: гонка восстановления старой серии и новой", () => {
  it("поздний ответ восстановления не перетирает новую серию", async () => {
    let resolveOld: (value: unknown) => void = () => undefined;
    const oldRestore = new Promise((resolve) => {
      resolveOld = resolve;
    });
    vi.mocked(getDiagnosticumSession).mockReturnValueOnce(oldRestore as never);
    vi.mocked(startDiagnosticumSession).mockResolvedValue({
      ok: true,
      data: {
        session_id: "new-session",
        mode: "exam",
        section: "Своя серия",
        timer_sec: 0,
        status: "in_progress",
        total: 1,
        requested_length: 1,
        truncated: false,
        missing: [],
        items: [sessionItem("new-a1", "НОВЫЙ ВОПРОС")],
      },
    } as never);
    window.sessionStorage.setItem(EXAM_STORAGE_KEY, JSON.stringify({ sessionId: "old-session" }));

    render(<DiagnosticumRunner mode="exam" showModeChips={false} />);

    // Пока восстановление старой сессии «в пути», студент запускает новую.
    fireEvent.click(screen.getByRole("button", { name: "Начать экзамен" }));
    expect(await screen.findByText("НОВЫЙ ВОПРОС")).toBeInTheDocument();

    await act(async () => {
      resolveOld({
        ok: true,
        data: {
          session_id: "old-session",
          mode: "exam",
          section: "Старая серия",
          timer_sec: 0,
          status: "in_progress",
          total: 1,
          items: [sessionItem("old-a1", "СТАРЫЙ ВОПРОС")],
        },
      });
      await oldRestore;
    });

    expect(screen.getByText("НОВЫЙ ВОПРОС")).toBeInTheDocument();
    expect(screen.queryByText("СТАРЫЙ ВОПРОС")).toBeNull();
    expect(getDiagnosticumSession).toHaveBeenCalledWith("old-session");
  });
});
