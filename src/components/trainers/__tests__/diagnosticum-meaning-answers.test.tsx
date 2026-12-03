import { describe, expect, it } from "vitest";

import { acceptedAnswerNames, captionAliases, sharesStem } from "../../../../workers/api/src/routes/diagnosticum/answer-aliases";
import { compareAnswer } from "../../../../workers/api/src/routes/diagnosticum/grading-text";
import { buildQuestion } from "../../../../workers/api/src/routes/diagnosticum/model";
import { judgeTextAnswers } from "../../../../workers/api/src/routes/diagnosticum/text-answers";
import type { CardRow, GuideRow } from "../../../../workers/api/src/routes/diagnosticum/types";

/**
 * B-128: «Ответ по смыслу».
 *
 * Эталон препарата может быть названием структуры («Жировые включения»), а
 * студент отвечает уровнем ткани («Жировая ткань»). Это тот же объект на
 * снимке, и ответ не должен получать 0 с формулировкой «назван другой объект».
 */

const guide: GuideRow = {
  key: "adipose-tissue",
  name: "Жировые включения",
  section: "Общая гистология",
  system: "Соединительная ткань",
  organ: "Печень",
  tissue: "Жировая ткань",
  structures: ["adipose-droplets", "nucleus"],
  features: ["Оптически пустые вакуоли"],
};

const card: CardRow = {
  id: "card-adipose",
  mode_set: "preparation",
  preparation: {
    name: "Жировая ткань",
    imagePath: "histology/adipose.jpg",
    captions: [
      "Окраска: гематоксилин, эозин",
      "А – жировые включения",
      "Крупные капли жира в цитоплазме гепатоцитов",
    ],
  },
};

const structureTitles = { "adipose-droplets": "Жировые включения", nucleus: "Ядро" };

describe("синонимы названия препарата (B-128)", () => {
  it("принимает ткань/название карточки, но не чужое «Ядро»", () => {
    const accept = acceptedAnswerNames({
      primary: guide.name,
      card,
      guide,
      structures: Object.values(structureTitles),
    });
    expect(accept).toContain("Жировая ткань");
    expect(accept).not.toContain("Ядро");
    expect(accept).not.toContain("Жировые включения");
  });

  it("вытаскивает подписи из легенды и отбрасывает служебные строки", () => {
    const captions = captionAliases(card.preparation?.captions);
    expect(captions).toContain("жировые включения");
    expect(captions.some((line) => /Окраска/i.test(line))).toBe(false);
    expect(sharesStem("жировая ткань", "жировые включения")).toBe(true);
  });

  it("ткань гида даёт синоним, даже если карточка названа иначе", () => {
    const otherCard: CardRow = {
      id: "card-2",
      mode_set: "preparation",
      preparation: { name: "Гистологический срез", imagePath: "histology/liver.jpg", captions: [] },
    };
    const accept = acceptedAnswerNames({ primary: guide.name, card: otherCard, guide });
    expect(accept).toContain("Жировая ткань");
    expect(accept).not.toContain("Печень");
  });

  it("«Жировая ткань» зачитывается как ответ про жировые включения", () => {
    const accept = acceptedAnswerNames({ primary: guide.name, card, guide });
    const grade = compareAnswer("Жировая ткань", [guide.name, ...accept]);
    expect(grade.verdict).toBe("correct");
  });

  it("названный другой объект так и называется в разборе", () => {
    const grade = compareAnswer("Гиалиновый хрящ", ["Жировые включения"], ["Гиалиновый хрящ", "Хорда"]);
    expect(grade.verdict).toBe("incorrect");
    expect(grade.reason).toContain("другой объект");
    expect(grade.reason).toContain("Гиалиновый хрящ");
  });

  it("сборка задания кладёт синонимы в ключ, но не в варианты", () => {
    const built = buildQuestion({
      guide,
      guides: [guide],
      cards: [card],
      card,
      mode: "identify",
      structureTitles,
      random: () => 0.5,
    });
    expect(built).not.toBeNull();
    const key = built!.answers.parts.preparation;
    expect(key.accept).toContain("Жировая ткань");
    const labels = built!.question.parts[0].options.map((option) => option.label);
    expect(labels).not.toContain("Жировая ткань");
    expect(labels).toContain("Жировые включения");
  });
});

describe("проверка свободного ответа целиком (B-128)", () => {
  const question = {
    prompt: "Разбор препарата: определи его.",
    image_card_id: "card-adipose",
    parts: [
      {
        id: "preparation" as const,
        kind: "single" as const,
        title: "Что это за препарат?",
        options: [
          { id: "a1", label: "Жировые включения" },
          { id: "a2", label: "Гиалиновый хрящ" },
          { id: "a3", label: "Хорда" },
        ],
      },
    ],
  };
  const answers = {
    parts: {
      preparation: {
        correct: ["a1"],
        accept: ["Жировая ткань"],
        explanation: "",
      },
    },
  };

  it("«Жировая ткань» зачитывается и не уходит в ИИ", async () => {
    const result = await judgeTextAnswers({
      question,
      answers,
      submittedText: { preparation: "Жировая ткань" },
      env: {},
    });
    expect(result.verdicts.preparation).toBe(true);
    expect(result.outcomes.preparation.verdict).toBe("correct");
    expect(result.outcomes.preparation.target).toBe("Жировые включения");
    expect(result.debug.preparation).toBeUndefined();
  });

  it("названный другой объект получает отказ с явной причиной", async () => {
    const result = await judgeTextAnswers({
      question,
      answers,
      submittedText: { preparation: "Гиалиновый хрящ" },
      env: {},
    });
    expect(result.verdicts.preparation).toBe(false);
    expect(result.outcomes.preparation.reason).toContain("другой объект");
    expect(result.outcomes.preparation.reason).toContain("Гиалиновый хрящ");
  });
});
