import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { parsePlan, renderInlinePlan } from "@/components/study/TodayPlan";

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
