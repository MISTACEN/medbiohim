import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { normalizeInlineMarkdown, parsePlan, renderInlinePlan } from "@/components/study/TodayPlan";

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
