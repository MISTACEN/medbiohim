import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

const getContentChangelog = vi.fn();
vi.mock("@/lib/api/content", () => ({
  getContentChangelog: (...args: unknown[]) => getContentChangelog(...args),
}));

import { ContentChangelog } from "@/components/changelog/ContentChangelog";

const week = {
  from: "2026-12-09T00:00:00.000Z",
  to: "2026-12-16T00:00:00.000Z",
  counts: { questions: 8, tests: 1, materials: 0 },
  items: {
    questions: [
      { id: "q-1", label: "Пресинаптическое торможение…", href: "/tests?view=questions&id=q-1" },
      { id: "q-2", label: "Гемостаз — это…", href: "/tests?view=questions&id=q-2" },
    ],
    tests: [{ id: "t-1", label: "Физиология ЦНС", href: "/tests/preparation/t-1" }],
    materials: [],
  },
};

describe("ContentChangelog — что добавилось в банк за недели", () => {
  beforeEach(() => getContentChangelog.mockReset());

  it("показывает счётчики и названия со ссылками", async () => {
    getContentChangelog.mockResolvedValue({ ok: true, data: { weeks: [week] } });
    render(<ContentChangelog weeks={4} />);
    expect(await screen.findByText("Последние 7 дней")).toBeInTheDocument();
    expect(screen.getByText(/8 вопросов · 1 тест/)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Гемостаз — это…" });
    expect(link.getAttribute("href")).toBe("/tests?view=questions&id=q-2");
    // материалов нет — строка «Материалы» не рисуется вовсе
    expect(screen.queryByText("Материалы:")).toBeNull();
  });

  it("показывает «и ещё N», когда названий больше, чем помещается", async () => {
    const many = { ...week, counts: { questions: 10, tests: 0, materials: 0 }, items: { questions: week.items.questions, tests: [], materials: [] } };
    getContentChangelog.mockResolvedValue({ ok: true, data: { weeks: [many] } });
    render(<ContentChangelog weeks={4} />);
    expect(await screen.findByText(/и ещё 8/)).toBeInTheDocument();
  });

  it("пустые недели — честное сообщение", async () => {
    getContentChangelog.mockResolvedValue({ ok: true, data: { weeks: [{ ...week, counts: { questions: 0, tests: 0, materials: 0 }, items: { questions: [], tests: [], materials: [] } }] } });
    render(<ContentChangelog />);
    await waitFor(() => expect(screen.getByText(/новых опубликованных вопросов, тестов и материалов не было/)).toBeInTheDocument());
  });

  it("сбой API — сообщение, а не вечная загрузка", async () => {
    getContentChangelog.mockResolvedValue({ ok: false });
    render(<ContentChangelog />);
    await waitFor(() => expect(screen.getByText(/Сводка по контенту сейчас недоступна/)).toBeInTheDocument());
  });
});
