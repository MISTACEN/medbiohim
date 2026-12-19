import { describe, expect, it } from "vitest";

import { labsWord, pluralRu, sessionsWord } from "@/lib/plural";

describe("pluralRu (P-36)", () => {
  it("базовые формы: 1/2/5", () => {
    expect(pluralRu(1, ["занятие", "занятия", "занятий"])).toBe("занятие");
    expect(pluralRu(2, ["занятие", "занятия", "занятий"])).toBe("занятия");
    expect(pluralRu(5, ["занятие", "занятия", "занятий"])).toBe("занятий");
  });

  it("исключения 11–14 и хвост 21", () => {
    expect(pluralRu(11, ["занятие", "занятия", "занятий"])).toBe("занятий");
    expect(pluralRu(14, ["занятие", "занятия", "занятий"])).toBe("занятий");
    expect(pluralRu(21, ["занятие", "занятия", "занятий"])).toBe("занятие");
    expect(pluralRu(101, ["занятие", "занятия", "занятий"])).toBe("занятие");
  });

  it("готовые слова: sessionsWord и labsWord", () => {
    expect(sessionsWord(1)).toBe("занятие");
    expect(sessionsWord(3)).toBe("занятия");
    expect(sessionsWord(12)).toBe("занятий");
    expect(labsWord(1)).toBe("опыт");
    expect(labsWord(2)).toBe("опыта");
    expect(labsWord(12)).toBe("опытов");
  });

  it("У-116: после «до» родительный падеж — «до 1 попытки», не «до 1 попыток»", () => {
    const attemptsWord = (count: number) => pluralRu(count, ["попытки", "попыток", "попыток"]);
    expect(attemptsWord(1)).toBe("попытки");
    expect(attemptsWord(2)).toBe("попыток");
    expect(attemptsWord(5)).toBe("попыток");
    expect(attemptsWord(11)).toBe("попыток");
    expect(attemptsWord(21)).toBe("попытки");
  });
});
