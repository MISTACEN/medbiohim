import { describe, expect, it } from "vitest";

import {
  answerKey,
  formatSummary,
  normalizeStem,
  optionsList,
  sourceNumbers,
  textSimilarity,
  topicId,
  verifyBankAgainstSource,
  verifyTransferredQuestion,
  type SourceUnit,
  type TransferredQuestion,
} from "@/lib/chemistry/source-check";

describe("нормализация для сверки с оригиналом", () => {
  it("убирает markdown-артефакты оцифровки и приводит химию к ASCII", () => {
    const cleaned = normalizeStem("Название структуры в соединении ``` COOH-CH=C(COOH)-CH₂-COOH ``` ---");
    expect(cleaned).toBe("название структуры в соединении cooh ch c cooh ch2 cooh");
  });

  it("извлекает тему и номера, включая диапазоны", () => {
    expect(topicId("Тема 1.1. Классификация, номенклатура")).toBe("1.1");
    expect(topicId("3.13 Конденсированные гетероциклы")).toBe("3.13");
    expect(sourceNumbers({ numbers: [6, "7"] })).toEqual(["6", "7"]);
    expect(sourceNumbers({ numbers: ["10-12"] })).toEqual(["10", "11", "12"]);
  });

  it("считает сходство текстов по словам и понимает варианты/ответы", () => {
    expect(textSimilarity("Реакция серебряного зеркала альдегида", "Реакция серебряного зеркала альдегида")).toBe(1);
    expect(textSimilarity("Реакция серебряного зеркала альдегида", "Окисление спиртов оксидом меди")).toBeLessThan(0.4);
    expect(optionsList(["А. карбоновая кислота", "Б. амин"])).toEqual(["карбоновая кислота", "амин"]);
    expect(answerKey(" 3. ")).toBe("3");
    expect(answerKey(["А", "В"])).toBe("а|в");
    // Запятая и точка в номере, пробелы и дефисы не делают ключ другим.
    expect(answerKey("7-фенилгептен-2- диин-2,6")).toBe(answerKey("7-фенилгептен-2-диин-2.6"));
  });
});

describe("сверка одного вопроса с оригиналом", () => {
  const source: SourceUnit = {
    topic: "Тема 1.1. Классификация, номенклатура органических соединений",
    numbers: [1],
    text: "Название родоначальной структуры в соединении ``` COOH-CH=C(COOH)-CH₂-COOH ``` ---",
    options: ["бутен-2", "бутан", "пентан", "пентен-2", "гексан"],
    answer: "3",
  };
  const transferred: TransferredQuestion = {
    theme: "1.1",
    number: 1,
    stem: "Название родоначальной структуры в соединении COOH-CH=C(COOH)-CH2-COOH",
    options: ["бутен-2", "бутан", "пентан", "пентен-2", "гексан"],
    answer: "3",
  };

  it("засчитывает совпадение, несмотря на индексы и markdown", () => {
    const check = verifyTransferredQuestion(transferred, source);
    expect(check.status).toBe("match");
    expect(check.similarity).toBe(1);
    expect(check.differences).toEqual([]);
  });

  it("находит расхождение текста задания", () => {
    const check = verifyTransferredQuestion({ ...transferred, stem: "Сколько атомов углерода в бензольном кольце?" }, source);
    expect(check.status).toBe("stem-differs");
    expect(check.differences[0]).toMatch(/Текст задания расходится с оригиналом/);
  });

  it("находит расхождение вариантов и ключа ответа", () => {
    const options = verifyTransferredQuestion({ ...transferred, options: ["бутен-2", "бутан", "пентан"] }, source);
    expect(options.status).toBe("options-differ");
    expect(options.differences.join(" ")).toMatch(/нет вариантов оригинала: «пентин-2», «гексан»|нет вариантов оригинала/);

    const answer = verifyTransferredQuestion({ ...transferred, answer: "4" }, source);
    expect(answer.status).toBe("answer-differs");
    expect(answer.differences.join(" ")).toMatch(/Ключ ответа: в оригинале «3», перенесено «4»/);
  });

  it("отмечает отсутствие задания в оригинале", () => {
    const check = verifyTransferredQuestion(transferred, null);
    expect(check.status).toBe("missing-in-source");
    expect(check.similarity).toBe(0);
  });
});

describe("сверка банка с оригиналом", () => {
  const source: SourceUnit[] = [
    {
      topic: "Тема 1.1. Классификация",
      numbers: [1],
      text: "Название родоначальной структуры в соединении COOH-CH=C(COOH)-CH2-COOH",
      options: ["бутен-2", "бутан", "пентан", "пентен-2", "гексан"],
      answer: "3",
    },
    {
      topic: "Тема 1.1. Классификация",
      numbers: [2],
      text: "Второе задание про ароматичность бензольного кольца",
      options: ["верно", "неверно"],
      answer: "1",
    },
    {
      topic: "Тема 1.1. Классификация",
      numbers: [3],
      text: "Третье задание оригинала, которого нет на сайте",
      options: ["а", "б"],
      answer: "1",
    },
  ];
  const transferred: TransferredQuestion[] = [
    {
      theme: "1.1",
      number: 1,
      stem: "Название родоначальной структуры в соединении COOH-CH=C(COOH)-CH2-COOH",
      options: ["бутен-2", "бутан", "пентан", "пентен-2", "гексан"],
      answer: "3",
    },
    {
      theme: "1.1",
      number: 2,
      stem: "Совсем другой текст задания, его нет в оригинале",
      options: ["да", "нет"],
      answer: "1",
    },
    {
      theme: "1.1",
      number: 9,
      stem: "Перенесли лишний вопрос",
      options: ["а", "б"],
      answer: "1",
    },
  ];

  it("сводит итоги по статусам, проблемам и неперенесённым заданиям", () => {
    const summary = verifyBankAgainstSource(transferred, source);
    expect(summary.total).toBe(3);
    expect(summary.matched).toBe(1);
    expect(summary.counts.match).toBe(1);
    expect(summary.counts["missing-in-source"]).toBe(1);
    expect(summary.counts["stem-differs"]).toBe(1);
    expect(summary.problems.map((item) => `${item.topic}#${item.number}:${item.status}`)).toEqual([
      "1.1#2:stem-differs",
      "1.1#9:missing-in-source",
    ]);
    expect(summary.sourceOnly).toContain("1.1#3");
    expect(summary.sourceOnly).not.toContain("1.1#2");
    expect(summary.sourceOnly.length).toBe(summary.sourceOnlyCount);
    const text = formatSummary(summary);
    expect(text).toMatch(/Перенесено вопросов: 3/);
    expect(text).toMatch(/Нет в оригинале: 1/);
    expect(text).toMatch(/Текст расходится: 1/);
  });

  it("строгий порог повышает число расхождений, мягкий — снижает", () => {
    const strict = verifyBankAgainstSource(transferred, source, { threshold: 0.99 });
    const soft = verifyBankAgainstSource(transferred, source, { threshold: 0.3 });
    expect(strict.matched).toBeLessThanOrEqual(soft.matched);
    expect(strict.counts["stem-differs"]).toBeGreaterThanOrEqual(soft.counts["stem-differs"]);
  });
});
