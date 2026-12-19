import { describe, expect, it } from "vitest";

import { importTypeIsOpen, normalizeQuestion, type SourceMeta } from "@/components/university/import/model";
import { resolveQuestionType } from "@/lib/question-types";

/**
 * У-520b: импорт из Bridge читает написания типов через реестр
 * `@/lib/question-types`. Легаси `conformity`/`sequence` больше не строки
 * в локальном списке — они разрешаются в `matching`/`ordering`.
 */

const SOURCE: SourceMeta = {
  system: "test.fesmu.ru",
  url: "http://test.fesmu.ru:8080/",
  test_title: "Проба",
  collected_at: "2026-12-20T00:00:00.000Z",
};

function normalize(type: string, options: string[] = [], answer = "Ответ") {
  return normalizeQuestion({ type, text: "Вопрос", options, answer }, SOURCE, "Проба");
}

describe("импорт университета: типы вопросов (У-520b)", () => {
  it("написания открытых типов сохраняются открытыми", () => {
    for (const type of ["open", "text", "number", "sequence", "matching", "conformity"]) {
      expect(importTypeIsOpen(type), type).toBe(true);
    }
  });

  it("conformity разрешается реестром как соответствие, а не строкой в модели", () => {
    expect(resolveQuestionType("conformity")?.id).toBe("matching");
    expect(resolveQuestionType("sequence")?.id).toBe("ordering");
    expect(importTypeIsOpen("seq-nope")).toBe(false);
  });

  it("conformity без вариантов даёт открытый вопрос с эталоном-текстом", () => {
    const question = normalize("conformity", [], "Мотивация|Речь|Память");
    expect("error" in question).toBe(false);
    if ("error" in question) return;
    expect(question.type).toBe("open");
    expect(question.answer).toBe("Мотивация|Речь|Память");
    expect(question.options).toEqual([]);
  });

  it("закрытый тип с вариантами по-прежнему даёт mcq и проверяет варианты", () => {
    const question = normalize("single", ["Альфа", "Бета"], "1");
    expect("error" in question).toBe(false);
    if ("error" in question) return;
    expect(question.type).toBe("mcq");
    expect(question.correctCount).toBe(1);
    expect(question.answer).toBe("Альфа");

    const broken = normalize("mcq", ["Альфа"], "1");
    expect(broken).toEqual({ error: "Для закрытого вопроса нужно минимум два варианта" });
  });

  it("неизвестный тип без вариантов и с эталоном считается открытым", () => {
    const question = normalize("nope", [], "Осмос");
    expect("error" in question).toBe(false);
    if ("error" in question) return;
    expect(question.type).toBe("open");
  });
});
