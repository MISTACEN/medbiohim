import { describe, expect, it } from "vitest";

import { CAPTION_MARK_LIMIT, toCaptionMarks } from "@/shared/diagnosticum/caption-marks";

/**
 * П. 30: подписи структур на снимке. Точки из `caption_points` превращаются в
 * маркеры с процентами; мусор отбрасывается, номера сквозные 1…N.
 */
describe("toCaptionMarks", () => {
  it("переводит доли в проценты и нумерует по порядку", () => {
    const marks = toCaptionMarks([
      { caption_text: "Ядро", x: 0.25, y: 0.5 },
      { caption_text: "Цитоплазма", x: 1, y: 0 },
    ]);
    expect(marks).toEqual([
      { index: 1, text: "Ядро", x: 0.25, y: 0.5, left: "25%", top: "50%" },
      { index: 2, text: "Цитоплазма", x: 1, y: 0, left: "100%", top: "0%" },
    ]);
  });

  it("принимает координаты строкой и с запятой (PostgREST numeric)", () => {
    const marks = toCaptionMarks([{ caption_text: "Ядро", x: "0,125", y: "0.5" }]);
    expect(marks).toHaveLength(1);
    expect(marks[0].left).toBe("12.5%");
    expect(marks[0].top).toBe("50%");
  });

  it("отбрасывает пустой текст, координаты вне 0–1 и нечисла", () => {
    const marks = toCaptionMarks([
      { caption_text: "  ", x: 0.1, y: 0.1 },
      { caption_text: "Мимо", x: 1.2, y: 0.1 },
      { caption_text: "Минус", x: 0.1, y: -0.01 },
      { caption_text: "NaN", x: "abc", y: 0.2 },
      { caption_text: null, x: 0.1, y: 0.1 },
      null,
      "строка",
      { caption_text: "Годно", x: 0.3, y: 0.7 },
    ]);
    expect(marks.map((mark) => mark.text)).toEqual(["Годно"]);
    expect(marks[0].index).toBe(1);
  });

  it("повтор текста остаётся один раз — первый по порядку", () => {
    const marks = toCaptionMarks([
      { caption_text: "Ядро", x: 0.1, y: 0.1 },
      { caption_text: "Ядро", x: 0.9, y: 0.9 },
      { caption_text: "Ядро ", x: 0.5, y: 0.5 },
      { caption_text: "Мембрана", x: 0.6, y: 0.2 },
    ]);
    expect(marks.map((mark) => [mark.index, mark.text, mark.x])).toEqual([
      [1, "Ядро", 0.1],
      [2, "Мембрана", 0.6],
    ]);
  });

  it("слишком длинный текст подписи не показывается", () => {
    const long = "я".repeat(201);
    const marks = toCaptionMarks([
      { caption_text: long, x: 0.1, y: 0.1 },
      { caption_text: "я".repeat(200), x: 0.2, y: 0.2 },
    ]);
    expect(marks.map((mark) => mark.text.length)).toEqual([200]);
  });

  it("не массив — пусто (таблица ещё не создана, ответ пустой)", () => {
    expect(toCaptionMarks(null)).toEqual([]);
    expect(toCaptionMarks(undefined)).toEqual([]);
    expect(toCaptionMarks({ points: [] })).toEqual([]);
  });

  it("держит предел маркеров и не нумерует лишние", () => {
    const many = Array.from({ length: CAPTION_MARK_LIMIT + 5 }, (_, i) => ({
      caption_text: `Структура ${i + 1}`,
      x: 0.5,
      y: 0.5,
    }));
    const marks = toCaptionMarks(many);
    expect(marks).toHaveLength(CAPTION_MARK_LIMIT);
    expect(marks[marks.length - 1].index).toBe(CAPTION_MARK_LIMIT);
  });
});
