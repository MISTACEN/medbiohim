import { describe, expect, it } from "vitest";

import {
  LEGEND_MIN_SLOTS,
  legendLines,
  parseLabelAnswer,
  parseLegend,
  slotAnswerLine,
  slotCorrect,
  slotTitle,
  visibleCaptionLines,
} from "@/components/trainers/labels/legend";

/**
 * Легенда приходит из кафедральных docx: «А - », «Б-  », «1. », «2) ».
 * Парсер не должен ни терять настоящие подписи, ни принимать служебные строки
 * препаратов за метки.
 */
describe("легенда «Подписи (выбор)»", () => {
  it("понимает все встречающиеся форматы маркеров", () => {
    const slots = parseLegend([
      "А - межальвеолярная перегородка",
      "Б-  альвеолоцит",
      "В. эндотелиоцит",
      "1. просвет капилляра",
      "2) эритроцит",
      "3 – базальная мембрана",
    ]);
    expect(slots.map((slot) => slot.key)).toEqual(["А", "Б", "В", "1", "2", "3"]);
    expect(slots.map((slot) => slot.kind)).toEqual([
      "letter",
      "letter",
      "letter",
      "num",
      "num",
      "num",
    ]);
    expect(slots[1].text).toBe("альвеолоцит");
    expect(slots[3].text).toBe("просвет капилляра");
  });

  it("отсекает служебное, пустое, повторы ключей и список без маркеров", () => {
    expect(
      parseLegend([
        "Окраска: гематоксилин, эозин",
        "Дополнительный снимок",
        "",
        "А – альвеола",
        "А – повтор",
        "просто структура",
        "ещё структура",
      ]),
    ).toEqual([{ key: "А", kind: "letter", text: "альвеола" }]);
    expect(parseLegend(undefined)).toEqual([]);
  });

  it("строки эталона фильтруют служебное и повторы", () => {
    expect(
      visibleCaptionLines([
        "Окраска: гематоксилин",
        "Дополнительный снимок",
        "",
        "Альвеола",
        "Альвеола",
      ]),
    ).toEqual(["Альвеола"]);
    expect(visibleCaptionLines(undefined)).toEqual([]);
  });

  it("строит подпись поля и строки эталона", () => {
    const [letter, num] = parseLegend(["А – альвеола", "1. капилляр"]);
    expect(slotTitle(letter)).toBe("Что обозначено буквой А");
    expect(slotTitle(num)).toBe("Что обозначено цифрой 1");
    expect(slotAnswerLine(letter, "альвеола")).toBe("А — альвеола");
    expect(slotAnswerLine(num, "капилляр")).toBe("1. капилляр");
    expect(legendLines([letter, num])).toEqual(["А — альвеола", "1. капилляр"]);
    expect(LEGEND_MIN_SLOTS).toBe(2);
  });

  it("разбирает отправленный ответ и сверяет слот без регистра и «ё»", () => {
    expect(parseLabelAnswer("А — альвеола\n1. капилляр")).toEqual({
      А: "альвеола",
      1: "капилляр",
    });
    const [slot] = parseLegend(["А – Межальвеолярная перегородка"]);
    expect(slotCorrect(slot, "межальвеолярная перегородка")).toBe(true);
    expect(slotCorrect(slot, "Межальвеолярная перегородка!")).toBe(true);
    expect(slotCorrect(slot, "альвеола")).toBe(false);
    expect(slotCorrect(slot, "")).toBe(false);
  });
});
