import { describe, expect, it } from "vitest";

import { isMultiChoiceQuestion, questionAllowsMultiple } from "@/components/test-prep/answers";

/**
 * ANSWER-FLAGS-LEAK-2026-12-05: сервер больше не отдаёт `correct` до ответа,
 * поэтому мультивыбор определяется по метаданным вопроса (`multi`, `type`,
 * `allow_multiple`), а не по числу верных вариантов в options.
 */

describe("мультивыбор без флагов correct", () => {
  it("явный multi:true включает чекбоксы", () => {
    expect(questionAllowsMultiple({ id: "q", multi: true, options: [{ key: "А", label: "раз" }] })).toBe(true);
  });

  it("тип вопроса multi/multiple включает чекбоксы", () => {
    for (const type of ["multi", "multiple", "multi_choice", "multi-choice", "multi_select", "MULTI"]) {
      expect(questionAllowsMultiple({ id: "q", type, options: [] })).toBe(true);
    }
  });

  it("allow_multiple остаётся рабочей подсказкой", () => {
    expect(questionAllowsMultiple({ id: "q", allow_multiple: true, options: [] })).toBe(true);
  });

  it("обычный вопрос — одиночный выбор", () => {
    expect(questionAllowsMultiple({ id: "q", type: "mcq", options: [{ key: "А", label: "раз" }, { key: "Б", label: "два" }] })).toBe(false);
    expect(questionAllowsMultiple({ id: "q", type: "single", multi: false, allow_multiple: false, options: [] })).toBe(false);
  });

  it("options с correct сами по себе НЕ делают вопрос мультивыбором", () => {
    // Ровно этот эвристический признак и был утечкой: клиент считал верные
    // варианты по флагу, который сервер присылал до ответа.
    const leaked = {
      id: "q",
      type: "mcq",
      options: [
        { key: "А", label: "раз", correct: true },
        { key: "Б", label: "два", correct: true },
      ],
    };
    expect(questionAllowsMultiple(leaked)).toBe(false);
    expect(isMultiChoiceQuestion(leaked)).toBe(false);
  });

  it("после проверки несколько верных ключей — тоже мультивыбор", () => {
    const q = { id: "q", type: "mcq", options: [{ key: "А", label: "раз" }, { key: "Б", label: "два" }] };
    expect(isMultiChoiceQuestion(q, { is_correct: false, correct_keys: ["А", "Б"] })).toBe(true);
    expect(isMultiChoiceQuestion(q, { is_correct: true, correct_keys: ["А"] })).toBe(false);
  });

  it("payload попытки (без correct, с multi) распознаётся до ответа", () => {
    const attemptQuestion = {
      id: "q-multi",
      text: "Выберите все подходящие",
      multi: true,
      options: [{ key: "А", label: "раз" }, { key: "Б", label: "два" }],
    };
    expect(isMultiChoiceQuestion(attemptQuestion)).toBe(true);
    const single = { id: "q-single", text: "Выберите один", multi: false, options: [{ key: "А", label: "раз" }] };
    expect(isMultiChoiceQuestion(single)).toBe(false);
  });
});
