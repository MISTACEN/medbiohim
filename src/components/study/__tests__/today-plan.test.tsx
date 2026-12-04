import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgendaItem } from "@/lib/study/agenda";

const aiChatMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/features-api", () => ({ aiChat: aiChatMock }));

import { TodayPlan, normalizeInlineMarkdown, parsePlan, renderInlinePlan } from "@/components/study/TodayPlan";

/**
 * B-162: ИИ-план на /study выводился markdown-разметкой — в карточке было
 * видно «**Отработка цитологии к КР (просрочено)**». Пункт должен оставаться
 * обычным текстом с одним выделением, без решёток и обратных кавычек.
 */
describe("parsePlan", () => {
  it("срезает нумерацию, заголовки и обратные кавычки, жирный оставляет", () => {
    const plan = parsePlan("1. **Отработка цитологии к КР** — пройти тест\n## План\n- `srs`: собрать карточки");
    expect(plan).toEqual(["**Отработка цитологии к КР** — пройти тест", "`srs`: собрать карточки".replace(/`/g, "")]);
  });

  it("выбрасывает служебные вступления", () => {
    expect(parsePlan("План на сегодня:\nИтог: всё готово\n1. Прочитать тему")).toEqual(["Прочитать тему"]);
  });
});

describe("renderInlinePlan", () => {
  it("жирный фрагмент становится strong, звёздочек в тексте нет", () => {
    render(<p>{renderInlinePlan("**Отработка** цитологии к КР")}</p>);
    expect(screen.getByText("Отработка").tagName).toBe("STRONG");
    expect(document.body.textContent).not.toContain("**");
  });
});
describe("parsePlan: остатки markdown (B-162)", () => {
  it("жирный в начале строки не теряет звёздочку", () => {
    // Раньше маркер списка `*` съедал первую звёздочку и в карточке было
    // «*Отработка цитологии**».
    expect(parsePlan("**Отработка цитологии к КР** — пройти тест")).toEqual([
      "**Отработка цитологии к КР** — пройти тест",
    ]);
  });

  it("срезает курсив, подчёркивания, ссылки и цитаты", () => {
    expect(parsePlan("> *важно*: __прочитать__ [тему](https://example.org)")).toEqual([
      "важно: **прочитать** тему",
    ]);
  });

  it("тройные маркеры сводит к одному жирному", () => {
    expect(parsePlan("***оба*** пункта")).toEqual(["**оба** пункта"]);
  });

  it("не оставляет одиночных звёздочек и подчёркиваний", () => {
    const [line] = parsePlan("Строка с *одиночным* и __двойным__ маркером и `кодом`");
    // Парные **…** остаются намеренно (их рисует renderInlinePlan), одиночных быть не должно.
    expect(line.replace(/\*\*/g, "")).not.toMatch(/[*_`]/);
    expect(normalizeInlineMarkdown("a_b_c")).toBe("abc");
  });
});

describe("renderInlinePlan: в DOM нет markdown", () => {
  it("звёздочки и подчёркивания не видны как текст", () => {
    const { container } = render(<p>{renderInlinePlan(normalizeInlineMarkdown("**Жирный** и *курсив*, __ещё__"))}</p>);
    expect(container.textContent).not.toMatch(/[*_`]/);
    expect(container.querySelector("strong")?.textContent).toBe("Жирный");
  });
});

/**
 * Ленивая генерация: открытие /study не должно отправлять POST /ai/chat.
 * План берётся из кэша за сегодня; иначе показывается детерминированный
 * фолбэк по срокам, а ИИ вызывается только кнопкой и сохраняется на день.
 */
const agenda: AgendaItem[] = [
  {
    id: "hw-1",
    kind: "homework",
    label: "ДЗ",
    title: "Сдать протокол",
    subject: "Гистология",
    date: "2026-12-04",
    time: null,
    urgent: true,
  },
];

beforeEach(() => {
  localStorage.clear();
  aiChatMock.mockReset();
});

describe("TodayPlan: ленивая генерация", () => {
  it("на монтировании не зовёт /ai/chat и показывает план по срокам", async () => {
    render(<TodayPlan agenda={agenda} />);

    expect(screen.getByRole("button", { name: /Собрать план на день/ })).toBeInTheDocument();
    expect(screen.getByText(/Сдать протокол/)).toBeInTheDocument();

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(aiChatMock).not.toHaveBeenCalled();
  });

  it("генерация только по кнопке, результат кэшируется и не повторяется", async () => {
    aiChatMock.mockResolvedValue({
      ok: true,
      data: { message: { role: "assistant", content: "1. Прочитать тему\n2. Пройти тест" } },
    });

    const first = render(<TodayPlan agenda={agenda} />);
    fireEvent.click(screen.getByRole("button", { name: /Собрать план на день/ }));

    await waitFor(() => expect(screen.getByText("Прочитать тему")).toBeInTheDocument());
    expect(aiChatMock).toHaveBeenCalledTimes(1);
    expect(Object.keys(localStorage).some((key) => key.startsWith("study.ai.day.v1:"))).toBe(true);

    first.unmount();
    render(<TodayPlan agenda={agenda} />);
    expect(screen.getByText("Прочитать тему")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(aiChatMock).toHaveBeenCalledTimes(1);
  });

  it("фолбэк появляется, когда лента догрузилась после монтирования", async () => {
    const { rerender } = render(<TodayPlan agenda={[]} />);
    expect(screen.queryByText(/Сдать протокол/)).not.toBeInTheDocument();

    rerender(<TodayPlan agenda={agenda} />);

    expect(screen.getByText(/Сдать протокол/)).toBeInTheDocument();
    expect(aiChatMock).not.toHaveBeenCalled();
  });

  it("ошибка ИИ оставляет фолбэк и не пишет кэш", async () => {
    aiChatMock.mockResolvedValue({ ok: false, error: { code: "UPSTREAM", message: "ИИ недоступен" } });

    render(<TodayPlan agenda={agenda} />);
    fireEvent.click(screen.getByRole("button", { name: /Собрать план на день/ }));

    await waitFor(() => expect(screen.getByText("ИИ недоступен")).toBeInTheDocument());
    expect(screen.getByText(/Сдать протокол/)).toBeInTheDocument();
    expect(Object.keys(localStorage).some((key) => key.startsWith("study.ai.day.v1:"))).toBe(false);
  });
});
