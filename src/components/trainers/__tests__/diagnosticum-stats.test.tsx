import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-648: статистика диагностикума — `DiagnosticumStats` (и `DiagnosticumStatsDetails`,
 * который рендерит его в диалоге). Состояния: загрузка, ошибка API, пустая статистика
 * (0 ответов) и непустая — числа/подписи проверяем по фактическому рендеру.
 */

const api = vi.hoisted(() => ({
  getDiagnosticumStats: vi.fn(),
  getDiagnosticumMistakes: vi.fn(),
}));

vi.mock("@/lib/diagnosticum-api", () => ({
  getDiagnosticumStats: api.getDiagnosticumStats,
  getDiagnosticumMistakes: api.getDiagnosticumMistakes,
}));

vi.mock("@/lib/errors", () => ({
  describeApiError: (error: { message?: string } | unknown) =>
    (error as { message?: string })?.message || "Ошибка API",
}));

import { DiagnosticumStats } from "@/components/trainers/DiagnosticumStats";
import { DiagnosticumStatsDetails } from "@/components/trainers/DiagnosticumStatsDetails";
import type { DiagnosticumStats as Stats, DiagnosticumMistakes } from "@/lib/diagnosticum-api";

const okStats = (over: Partial<Stats> = {}): Stats => ({
  migrated: true,
  answered: 3,
  correct: 2,
  correct_rate: 67,
  avg_score: 0.7,
  hints: 2,
  by_mode: [{ mode: "preparation", title: "Препарат", total: 3, correct: 2, correct_rate: 67 }],
  by_section: [{ section: "Пищеварительная система", total: 3, correct: 2, correct_rate: 67 }],
  weak_sections: [],
  ...over,
});

const mistakes = (count: number): DiagnosticumMistakes => ({
  items: Array.from({ length: count }, (_, i) => ({
    card_id: `c${i + 1}`,
    guide_key: `g${i + 1}`,
    section: "Пищеварительная система",
    score: null,
    created_at: "2026-12-01T00:00:00Z",
  })),
  total: count,
  migrated: true,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DiagnosticumStats: пустая и ошибочная статистика", () => {
  it("пока данные грузятся — показывает скелетон", async () => {
    api.getDiagnosticumStats.mockReturnValue(new Promise(() => undefined));
    api.getDiagnosticumMistakes.mockReturnValue(new Promise(() => undefined));
    const { container } = render(<DiagnosticumStats />);
    await waitFor(() => {
      expect(container.querySelector("[aria-busy='true']")).toBeTruthy();
    });
  });

  it("ошибка API — сообщение, а не пустой блок", async () => {
    api.getDiagnosticumStats.mockResolvedValue({
      ok: false,
      error: { message: "Сервер недоступен" },
    });
    api.getDiagnosticumMistakes.mockResolvedValue({ ok: false, error: {} });
    render(<DiagnosticumStats />);
    expect(await screen.findByText(/Статистика недоступна: Сервер недоступен/)).toBeTruthy();
  });

  it("нулевая статистика (answered: 0) — заглушка «после первых ответов», без чисел", async () => {
    api.getDiagnosticumStats.mockResolvedValue({ ok: true, data: okStats({ answered: 0, hints: 0 }) });
    api.getDiagnosticumMistakes.mockResolvedValue({ ok: true, data: mistakes(0) });
    render(<DiagnosticumStats />);
    expect(
      await screen.findByText("Статистика появится после первых ответов в разборе препаратов."),
    ).toBeTruthy();
    expect(screen.queryByText(/ответов:/)).toBeNull();
  });
});

describe("DiagnosticumStats: непустая статистика (3 ответа)", () => {
  it("показывает ответы, процент верных, средний балл и подсказки", async () => {
    api.getDiagnosticumStats.mockResolvedValue({ ok: true, data: okStats() });
    api.getDiagnosticumMistakes.mockResolvedValue({ ok: true, data: mistakes(0) });
    render(<DiagnosticumStats />);
    expect(await screen.findByText("Мой разбор препаратов")).toBeTruthy();
    expect(screen.getByText("ответов: 3")).toBeTruthy();
    expect(screen.getByText("верно: 67%")).toBeTruthy();
    expect(screen.getByText("средний балл: 0.7")).toBeTruthy();
    expect(screen.getByText("подсказок: 2")).toBeTruthy();
  });

  it("разбивка по разделам показывает correct/total", async () => {
    api.getDiagnosticumStats.mockResolvedValue({ ok: true, data: okStats() });
    api.getDiagnosticumMistakes.mockResolvedValue({ ok: true, data: mistakes(0) });
    render(<DiagnosticumStats />);
    await screen.findByText("Мой разбор препаратов");
    expect(screen.getByText("Пищеварительная система")).toBeTruthy();
    expect(screen.getByText("2/3")).toBeTruthy();
  });

  it("режимы и слабые разделы", async () => {
    api.getDiagnosticumStats.mockResolvedValue({
      ok: true,
      data: okStats({
        by_mode: [
          { mode: "preparation", title: "Препарат", total: 2, correct: 1, correct_rate: 50 },
          { mode: "structure", title: "Структура", total: 1, correct: 1, correct_rate: 100 },
        ],
        weak_sections: ["Мочевая система"],
      }),
    });
    api.getDiagnosticumMistakes.mockResolvedValue({ ok: true, data: mistakes(0) });
    render(<DiagnosticumStats />);
    await screen.findByText("Мой разбор препаратов");
    expect(screen.getByText("Препарат: 1/2")).toBeTruthy();
    expect(screen.getByText("Структура: 1/1")).toBeTruthy();
    expect(screen.getByText(/Стоит повторить: Мочевая система/)).toBeTruthy();
  });

  it("очередь повторения: ошибки попадают в deep-link ?cards=", async () => {
    api.getDiagnosticumStats.mockResolvedValue({ ok: true, data: okStats() });
    api.getDiagnosticumMistakes.mockResolvedValue({ ok: true, data: mistakes(2) });
    render(<DiagnosticumStats />);
    await screen.findByText("Мой разбор препаратов");
    expect(screen.getByText("Ошибок на повторение: 2")).toBeTruthy();
    const link = screen.getByText("Повторить ошибки").closest("a");
    expect(link?.getAttribute("href")).toBe("/trainers/feed/histology?cards=c1%2Cc2");
  });

  it("без ошибок блок повторения не показывается", async () => {
    api.getDiagnosticumStats.mockResolvedValue({ ok: true, data: okStats() });
    api.getDiagnosticumMistakes.mockResolvedValue({ ok: true, data: mistakes(0) });
    render(<DiagnosticumStats />);
    await screen.findByText("Мой разбор препаратов");
    expect(screen.queryByText(/Ошибок на повторение/)).toBeNull();
  });
});

describe("DiagnosticumStatsDetails: диалог со статистикой", () => {
  it("при open=false статистика не загружается", () => {
    render(<DiagnosticumStatsDetails open={false} onOpenChange={() => undefined} refreshKey={0} />);
    expect(api.getDiagnosticumStats).not.toHaveBeenCalled();
  });

  it("при open=true рендерит DiagnosticumStats и грузит данные", async () => {
    api.getDiagnosticumStats.mockResolvedValue({ ok: true, data: okStats() });
    api.getDiagnosticumMistakes.mockResolvedValue({ ok: true, data: mistakes(0) });
    render(<DiagnosticumStatsDetails open onOpenChange={() => undefined} refreshKey={0} />);
    expect(await screen.findByText("Мой разбор препаратов")).toBeTruthy();
    expect(api.getDiagnosticumStats).toHaveBeenCalled();
  });
});
