import { describe, expect, it } from "vitest";

import { questionView } from "@/components/test-prep/view";

/**
 * У-520: вид вопроса в прохождении теста определяет реестр
 * `@/lib/question-types`, а не локальные списки типов в `view.ts`.
 */
function viewOf(q: Record<string, unknown>) {
  return questionView({
    q,
    questions: [q],
    idx: 0,
    answers: {},
    grading: {},
    checked: {},
    checking: {},
    experience: "prepare",
  });
}

describe("questionView: типы вопросов через @/lib/question-types", () => {
  const options = [{ key: "А", label: "раз" }, { key: "Б", label: "два" }];

  it.each(["match", "matching"])("«%s» — соответствие, а не открытый вопрос", (type) => {
    const view = viewOf({ id: "q1", type, options });
    expect(view.isMatch).toBe(true);
    expect(view.isOpen).toBe(false);
  });

  it.each(["cloze", "fill_blanks", "fill-blanks"])("«%s» — пропуски", (type) => {
    expect(viewOf({ id: "q2", type, answer: "а|б" }).isCloze).toBe(true);
  });

  it.each(["open", "theory", "problem", "practical", "case", "ticket", "short_answer"])(
    "«%s» — открытый ответ (тот же набор, что у сервера)",
    (type) => {
      expect(viewOf({ id: "q3", type, options }).isOpen).toBe(true);
    },
  );

  it("закрытый выбор с вариантами остаётся закрытым", () => {
    expect(viewOf({ id: "q4", type: "mcq", options }).isOpen).toBe(false);
  });

  it("is_closed с сервера главнее типа", () => {
    expect(viewOf({ id: "q5", type: "open", options, is_closed: true }).isOpen).toBe(false);
  });
});
