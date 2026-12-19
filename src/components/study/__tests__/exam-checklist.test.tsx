import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

/**
 * «Чек-лист перед зачётом» (У-755): ближайшая аттестация с готовностью,
 * пункты из слабых тем и тем события, локальные отметки и пустое состояние.
 * Отметка не ходит на сервер — чек-лист разовый.
 */

const apiMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => ({
  api: (...args: unknown[]) => apiMock(...args),
}));

// next/link в jsdom не рендерит href без роутера — подменяем обычной ссылкой.
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import {
  ExamChecklist,
  EXAM_CHECKLIST_API,
  formatDay,
  type ExamChecklistData,
} from "@/components/study/ExamChecklist";

const ok = (data: unknown) => ({ ok: true as const, data, requestId: "test" });

function payload(overrides: Partial<ExamChecklistData> = {}): ExamChecklistData {
  return {
    date: "2026-12-19",
    generated_by: "rules",
    weak_topics: [
      { topic_id: "t1", topic_name: "Митохондрии", subject_id: "s1", subject_name: "Гистология", subject_slug: "histology", percent: 30 },
      { topic_id: "t4", topic_name: "Синусы", subject_id: "s2", subject_name: "Физиология", subject_slug: "physiology", percent: 20 },
    ],
    nearest_event: {
      id: "e1",
      date: "2026-12-22",
      start_time: "09:00",
      event_kind: "credit",
      kind_label: "зачёт",
      subject_id: "s1",
      subject_name: "Гистология",
      subject_slug: "histology",
      days_left: 3,
      mastery_pct: 57,
      topics: [
        { topic_id: "t1", title: "Митохондрии", mastery_pct: 30 },
        { topic_id: "t2", title: "Эпителий", mastery_pct: 55 },
        { topic_id: "t3", title: "Кровь", mastery_pct: 85 },
      ],
    },
    items: [
      {
        id: "event-topic:t1",
        kind: "event_topic",
        text: "Разобрать тему «Митохондрии» — готовность 30%",
        priority: "high",
        topic_id: "t1",
        subject_id: "s1",
        subject_name: "Гистология",
        href: "/subjects/histology?tab=plan",
      },
      {
        id: "event-test:e1",
        kind: "event_test",
        text: "Прогнать пробный тест по предмету «Гистология» перед аттестацией 22.12.2026",
        priority: "high",
        topic_id: null,
        subject_id: "s1",
        subject_name: "Гистология",
        href: "/tests",
      },
      {
        id: "weak-topic:t4",
        kind: "weak_topic",
        text: "Подтянуть тему «Синусы» (Физиология) — прогресс 20%",
        priority: "normal",
        topic_id: "t4",
        subject_id: "s2",
        subject_name: "Физиология",
        href: "/subjects/physiology?tab=plan",
      },
    ],
    total: 3,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ExamChecklist", () => {
  it("показывает ближайшую аттестацию, готовность и пункты чек-листа", async () => {
    apiMock.mockResolvedValue(ok(payload()));
    render(<ExamChecklist />);

    expect(
      await screen.findByText("Ближайшая аттестация: зачёт по предмету «Гистология» — 22.12.2026 (через 3 дня) · готовность 57%"),
    ).toBeInTheDocument();
    expect(screen.getByText("Тем в аттестации: 3 · ниже 70 %: 2")).toBeInTheDocument();
    expect(screen.getByText("Разобрать тему «Митохондрии» — готовность 30%")).toBeInTheDocument();
    expect(screen.getByText("Прогнать пробный тест по предмету «Гистология» перед аттестацией 22.12.2026")).toBeInTheDocument();
    expect(screen.getByText("Подтянуть тему «Синусы» (Физиология) — прогресс 20%")).toBeInTheDocument();
    expect(screen.getByText("Готово: 0 из 3. Отметки не сохраняются — чек-лист разовый.")).toBeInTheDocument();
    expect(apiMock).toHaveBeenCalledWith(EXAM_CHECKLIST_API);

    // Ссылка ведёт в план предмета события, пробный тест — на /tests.
    expect(screen.getByRole("link", { name: /Открыть: Разобрать тему «Митохондрии»/ })).toHaveAttribute(
      "href",
      "/subjects/histology?tab=plan",
    );
    const links = screen.getAllByRole("link");
    expect(links.some((link) => link.getAttribute("href") === "/tests")).toBe(true);

    // «важно» — только у срочных пунктов (готовность < 40 % или событие ≤ 7 дней).
    expect(screen.getAllByText("важно")).toHaveLength(2);
    expect(screen.getByText("0 из 3")).toBeInTheDocument();
  });

  it("отметка пункта меняет счётчики и не ходит на сервер", async () => {
    apiMock.mockResolvedValue(ok(payload()));
    render(<ExamChecklist />);

    const first = await screen.findByRole("button", { name: /Разобрать тему «Митохондрии»/ });
    expect(first).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(first);

    await waitFor(() => expect(first).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByText("Готово: 1 из 3. Отметки не сохраняются — чек-лист разовый.")).toBeInTheDocument();
    expect(screen.getByText("1 из 3")).toBeInTheDocument();
    expect(apiMock).toHaveBeenCalledTimes(1);

    fireEvent.click(first);
    await waitFor(() => expect(first).toHaveAttribute("aria-pressed", "false"));
    expect(screen.getByText("Готово: 0 из 3. Отметки не сохраняются — чек-лист разовый.")).toBeInTheDocument();
  });

  it("без аттестации и без слабых тем показывает пустой чек-лист", async () => {
    apiMock.mockResolvedValue(ok(payload({ nearest_event: null, weak_topics: [], items: [], total: 0 })));
    render(<ExamChecklist />);

    expect(await screen.findByText("Аттестаций впереди нет — собрано по слабым темам.")).toBeInTheDocument();
    expect(screen.getByText("Слабых тем и аттестаций впереди нет — чек-лист пуст.")).toBeInTheDocument();
    expect(screen.queryByText(/Готово:/)).not.toBeInTheDocument();
  });

  it("не печатает «готовность null%», если готовность не измерена", async () => {
    const base = payload();
    apiMock.mockResolvedValue(
      ok(payload({
        nearest_event: { ...base.nearest_event!, mastery_pct: null, topics: [] },
        items: [],
        total: 0,
      })),
    );
    render(<ExamChecklist />);

    const line = await screen.findByText("Ближайшая аттестация: зачёт по предмету «Гистология» — 22.12.2026 (через 3 дня)");
    expect(line).toBeInTheDocument();
    expect(screen.queryByText(/готовность/i)).not.toBeInTheDocument();
  });

  it("ошибка загрузки: текст и кнопка «Повторить» перезапрашивает чек-лист", async () => {
    apiMock
      .mockResolvedValueOnce({
        ok: false as const,
        error: { code: "CHECKLIST_ERROR", message: "Не удалось собрать чек-лист перед зачётом", status: 503 },
        requestId: "test",
      })
      .mockResolvedValueOnce(ok(payload()));
    render(<ExamChecklist />);

    expect(await screen.findByText("Не удалось собрать чек-лист перед зачётом")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));

    expect(await screen.findByText("Разобрать тему «Митохондрии» — готовность 30%")).toBeInTheDocument();
    expect(apiMock).toHaveBeenCalledTimes(2);
  });

  it("formatDay: ISO-дата в русском виде, мусор — как есть", () => {
    expect(formatDay("2026-12-22")).toBe("22.12.2026");
    expect(formatDay("2026-12-22T09:00:00Z")).toBe("22.12.2026");
    expect(formatDay("")).toBe("");
  });
});
