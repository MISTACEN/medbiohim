import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-648: экзамен диагностикума — полный проход серии из 10 вопросов до итога
 * 10/10 на живом компоненте `DiagnosticumRunner` с фейковым API.
 *
 * Покрывает то, чего не достаёт в hints/stats-тестах:
 * - старт серии 10 вопросов через `startDiagnosticumSession`;
 * - на каждый вопрос студент выбирает вариант и жмёт «Ответить»;
 * - подсказок в экзамене нет (раннер их не показывает);
 * - после 10-го вопроса — «Показать итог» → `finishDiagnosticumSession`;
 * - итог показывает «без ошибок 10 из 10», эталон открывается только в разборе.
 */

vi.mock("next/link", () => ({
  default: ({ children, ...rest }: { children: React.ReactNode }) => (
    <a {...rest}>{children}</a>
  ),
}));

const api = vi.hoisted(() => ({
  getDiagnosticumOverview: vi.fn(),
  startDiagnosticumSession: vi.fn(),
  submitDiagnosticumAnswer: vi.fn(),
  finishDiagnosticumSession: vi.fn(),
  getDiagnosticumSession: vi.fn(),
  getDiagnosticumAttempt: vi.fn(),
  startDiagnosticumAttempt: vi.fn(),
}));

vi.mock("@/lib/diagnosticum-api", () => ({
  getDiagnosticumOverview: api.getDiagnosticumOverview,
  startDiagnosticumSession: api.startDiagnosticumSession,
  submitDiagnosticumAnswer: api.submitDiagnosticumAnswer,
  finishDiagnosticumSession: api.finishDiagnosticumSession,
  getDiagnosticumSession: api.getDiagnosticumSession,
  getDiagnosticumAttempt: api.getDiagnosticumAttempt,
  startDiagnosticumAttempt: api.startDiagnosticumAttempt,
}));

vi.mock("@/lib/errors", () => ({
  describeApiError: (error: { message?: string } | unknown) =>
    (error as { message?: string })?.message || "Ошибка API",
}));

vi.mock("@/lib/features-api", () => ({
  srsAddTrainerCard: vi.fn(),
}));

vi.mock("@/lib/settings-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/settings-api")>();
  return { ...actual, getAccountSettings: async () => ({ ok: false, error: {} }) };
});

import { DiagnosticumRunner } from "@/components/trainers/DiagnosticumRunner";

const TOTAL = 10;

/** Один вопрос серии: один препарат, один выбор из двух вариантов. */
const item = (index: number) => ({
  attempt_id: `a${index}`,
  index,
  section: "Пищеварительная система",
  question: {
    prompt: `Диагностикум: вопрос ${index}`,
    parts: [
      {
        id: "preparation",
        kind: "single" as const,
        title: "Что это за препарат?",
        options: [
          { id: "o1", label: "Гиалиновый хрящ" },
          { id: "o2", label: "Эластический хрящ" },
        ],
      },
    ],
  },
  answered: false,
  hints_total: 0,
});

const sessionData = {
  session_id: "exam-1",
  mode: "exam",
  section: "Пищеварительная система",
  timer_sec: 0,
  status: "in_progress",
  total: TOTAL,
  requested_length: TOTAL,
  truncated: false,
  missing: [],
  items: Array.from({ length: TOTAL }, (_, i) => item(i)),
};

const reviewData = {
  session_id: "exam-1",
  status: "finished",
  total: TOTAL,
  answered: TOTAL,
  skipped: 0,
  correct_count: TOTAL,
  score: 100,
  items: Array.from({ length: TOTAL }, (_, i) => ({
    ...item(i),
    answered: true,
    correct: true,
    score: 100,
    answers: { preparation: { correct: ["o1"] } },
  })),
};

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  api.getDiagnosticumOverview.mockResolvedValue({
    ok: true,
    data: {
      sections: [{ section: "Пищеварительная система", total: 10, systems: [] }],
      modes: [{ mode: "exam", title: "Экзамен" }],
      total_guides: 10,
      total_cards: 10,
      migrated: true,
    },
  } as never);
});

describe("Диагностикум · экзамен 10/10", () => {
  it("прогоняет серию из 10 вопросов до итога «без ошибок 10 из 10»", async () => {
    api.startDiagnosticumSession.mockResolvedValue({
      ok: true,
      data: sessionData,
    } as never);
    api.submitDiagnosticumAnswer.mockResolvedValue({
      ok: true,
      data: { correct: true, score: 100, hints_used: 0 },
    } as never);
    api.finishDiagnosticumSession.mockResolvedValue({
      ok: true,
      data: reviewData,
    } as never);

    render(<DiagnosticumRunner mode="exam" showModeChips={false} />);

    // Без таймера: экзамен отвечаем кликами, а не гонкой по времени.
    const timeSelect = screen.getByLabelText("Время на вопрос");
    fireEvent.change(timeSelect, { target: { value: "0" } });

    fireEvent.click(screen.getByRole("button", { name: "Начать экзамен" }));

    expect(await screen.findByText("Диагностикум: вопрос 0")).toBeInTheDocument();

    for (let i = 0; i < TOTAL; i++) {
      // Подсказок в экзамене нет: кнопки подсказки на экране не появляется.
      expect(screen.queryByText(/Подсказка \d+\/4/)).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Гиалиновый хрящ" }));
      fireEvent.click(screen.getByRole("button", { name: "Ответить" }));

      expect(await screen.findByText("Ответ принят · 100 баллов")).toBeInTheDocument();

      if (i < TOTAL - 1) {
        fireEvent.click(screen.getByRole("button", { name: "Следующий вопрос" }));
        // Следующий вопрос уже на экране, результат прошлого скрыт.
        expect(await screen.findByText(`Диагностикум: вопрос ${i + 1}`)).toBeInTheDocument();
      }
    }

    // Последний вопрос отвечен — теперь кнопка просит показать итог.
    fireEvent.click(screen.getByRole("button", { name: "Показать итог" }));

    expect(await screen.findByText("Экзамен завершён: без ошибок 10 из 10")).toBeInTheDocument();
    expect(screen.getByText(/Средний балл: 100/)).toBeInTheDocument();
    expect(screen.getByText(/Разбор серии/)).toBeInTheDocument();

    // Серия шла целиком через сервер: без подсказок и без эталона до конца.
    expect(api.submitDiagnosticumAnswer).toHaveBeenCalledTimes(TOTAL);
    expect(api.finishDiagnosticumSession).toHaveBeenCalledWith("exam-1");
    await waitFor(() => expect(api.startDiagnosticumSession).toHaveBeenCalledTimes(1));
  });

  it("до последнего вопроса эталон не раскрывается: верные варианты не отмечены до итога", async () => {
    // Этот сценарий проверяет серверную форму данных итога: каждый вопрос серии
    // получает эталон только в разборе (после finish), а не в answer-ответе.
    api.startDiagnosticumSession.mockResolvedValue({
      ok: true,
      data: { ...sessionData, total: 2, items: [item(0), item(1)] },
    } as never);
    api.submitDiagnosticumAnswer.mockResolvedValue({
      ok: true,
      data: { correct: true, score: 100, hints_used: 0 },
    } as never);
    api.finishDiagnosticumSession.mockResolvedValue({
      ok: true,
      data: { ...reviewData, total: 2, items: reviewData.items.slice(0, 2) },
    } as never);

    render(<DiagnosticumRunner mode="exam" showModeChips={false} />);

    const timeSelect = screen.getByLabelText("Время на вопрос");
    fireEvent.change(timeSelect, { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Начать экзамен" }));

    await screen.findByText("Диагностикум: вопрос 0");
    fireEvent.click(screen.getByRole("button", { name: "Гиалиновый хрящ" }));
    fireEvent.click(screen.getByRole("button", { name: "Ответить" }));
    await screen.findByText("Ответ принят · 100 баллов");

    // После ответа на серию до её конца видна только строка прогресса «вопрос
    // N из M» и подпись итога — но не эталон (нет «Верно: ...» в разборе).
    expect(screen.getByText("Ответ принят · 100 баллов")).toBeInTheDocument();
    expect(screen.getByText(/Вопрос 1 из 2/)).toBeInTheDocument();
    expect(screen.queryByText(/Разбор серии/)).toBeNull();

    // Дожимаем до конца: эталон появляется только после «Показать итог».
    fireEvent.click(screen.getByRole("button", { name: "Следующий вопрос" }));
    await screen.findByText("Диагностикум: вопрос 1");
    fireEvent.click(screen.getByRole("button", { name: "Гиалиновый хрящ" }));
    fireEvent.click(screen.getByRole("button", { name: "Ответить" }));
    await screen.findByText("Ответ принят · 100 баллов");
    fireEvent.click(screen.getByRole("button", { name: "Показать итог" }));

    expect(await screen.findByText("Экзамен завершён: без ошибок 2 из 2")).toBeInTheDocument();
    expect(screen.getByText(/Разбор серии/)).toBeInTheDocument();
  });
});
