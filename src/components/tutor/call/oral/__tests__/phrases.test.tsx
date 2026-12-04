import { describe, expect, it } from "vitest";

import {
  RETRY_PHRASE,
  VERDICT_LEAD,
  clipSentences,
  firstKeyTerm,
  normalizeVerdict,
  questionSpeech,
  resultSpeech,
} from "../phrases";

describe("firstKeyTerm", () => {
  const reference =
    "Реверберация возбуждения — это циркуляция сигнала по кольцу нейронов, которая поддерживает возбуждение после прекращения стимула.";

  it("берёт первый термин до тире, а не весь эталон", () => {
    expect(firstKeyTerm(reference)).toBe("Реверберация возбуждения");
    expect(reference).toContain("циркуляция");
    expect(firstKeyTerm(reference)).not.toContain("циркуляция");
  });

  it("обрезает длинную первую фразу по запятой и шести словам", () => {
    const term = firstKeyTerm(
      "Очень длинное определение из многих слов, которое нельзя читать целиком",
    );
    expect(term.split(/\s+/).length).toBeLessThanOrEqual(6);
    expect(term.length).toBeLessThan(
      "Очень длинное определение из многих слов, которое нельзя читать целиком".length,
    );
  });

  it("пустой эталон не даёт подсказки", () => {
    expect(firstKeyTerm("   ")).toBe("");
  });
});

describe("resultSpeech", () => {
  it("начинает с вердикта и оставляет не больше двух предложений разбора", () => {
    const spoken = resultSpeech(
      {
        verdict: "partial",
        feedback: "Первое предложение. Второе предложение. Третье лишнее.",
      },
      "Эталон",
    );
    expect(spoken.startsWith(VERDICT_LEAD.partial)).toBe(true);
    expect(spoken).toContain("Первое предложение.");
    expect(spoken).toContain("Второе предложение.");
    expect(spoken).not.toContain("Третье лишнее.");
  });

  it("без разбора читает короткий эталон", () => {
    const spoken = resultSpeech({ verdict: "correct" }, "Короткий эталон. Второй. Третий.");
    expect(spoken).toBe("Верно. Короткий эталон. Второй.");
  });

  it("неизвестный вердикт считается unsure", () => {
    expect(normalizeVerdict("banana")).toBe("unsure");
    expect(normalizeVerdict("correct")).toBe("correct");
  });
});

describe("мелочи", () => {
  it("вопрос нумеруется с единицы", () => {
    expect(questionSpeech("Что такое ПП?", 0)).toBe("Вопрос 1: Что такое ПП?");
  });

  it("фраза повтора задана дословно", () => {
    expect(RETRY_PHRASE).toBe("Не расслышал проверку, повторим");
  });

  it("clipSentences схлопывает пробелы", () => {
    expect(clipSentences("  Первое.\n Второе.  ", 1)).toBe("Первое.");
  });
});
