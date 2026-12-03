import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import AnswerBody, { parseAnswer } from "../AnswerBody";

/**
 * Эталонный ответ должен читаться блоками: заголовок, пункты, абзацы.
 * Простыня без разметки — главная жалоба к разделу, поэтому парсер закреплён
 * тестом, а не «на глаз».
 */
describe("AnswerBody", () => {
  it("заголовки, пункты и абзацы разбираются по видам", () => {
    const blocks = parseAnswer("## Коротко\nМембрана — бислой.\n- липиды\n1) белки\n\nАбзац.");
    expect(blocks.map((block) => block.kind)).toEqual(["heading", "paragraph", "item", "item", "paragraph", "paragraph"]);
    expect(blocks[0].text).toBe("Коротко");
    expect(blocks[2].text).toBe("липиды");
  });

  it("жирный акцент превращается в strong, а не остаётся звёздочками", () => {
    render(<AnswerBody text={"## Цифры\nТолщина **7–10 нм** у мембраны."} />);
    expect(screen.getByText("Цифры")).toBeTruthy();
    expect(screen.getByText("7–10 нм").tagName).toBe("STRONG");
    expect(screen.queryByText(/\*\*/)).toBeNull();
  });

  it("переносы строк сохраняются, пустые строки не схлопывают блоки", () => {
    render(<AnswerBody text={"Первая строка\n\n- пункт"} />);
    expect(screen.getByText("Первая строка")).toBeTruthy();
    expect(screen.getByText("пункт")).toBeTruthy();
  });

  it("простой текст без разметки остаётся читаемым абзацем", () => {
    render(<AnswerBody text="Просто ответ без разметки." />);
    expect(screen.getByText("Просто ответ без разметки.")).toBeTruthy();
  });
});
