import { describe, expect, it } from "vitest";
import { questionView } from "@/components/test-prep/view";

/**
 * Задание-ряд («213») не должно получать статус «частично верно»: засчитывается
 * только весь порядок. Раньше ряд считался мультивыбором, и ответ из двух
 * веществ из трёх сервер и клиент показывали как частичный.
 */
const options = [
  { key: "1", label: "фенол" },
  { key: "2", label: "пикрит" },
  { key: "3", label: "п-нитрофенол" },
];

function build(requiresOrder: boolean, answer: string, score: number) {
  const q = {
    id: "q-order",
    type: "mcq",
    text: "Укажите ряд соединений в порядке увеличения кислотности",
    options,
    answer: requiresOrder ? "132" : "",
    requires_order: requiresOrder,
    is_closed: true,
  } as any;
  return questionView({
    q,
    questions: [q],
    idx: 0,
    answers: { "q-order": answer },
    grading: { "q-order": { is_correct: false, score, correct_keys: ["1", "3", "2"] } },
    checked: { "q-order": true },
    checking: {},
    experience: "prepare",
  });
}

describe("вердикт задания-ряда", () => {
  it("неполный ряд — не «частично верно»", () => {
    const view = build(true, JSON.stringify(["3"]), 0.33);
    expect(view.isOrdering).toBe(true);
    expect(view.partial).toBe(false);
    expect(view.correct).toBe(false);
  });

  it("мультивыбор с частью верных вариантов по-прежнему частичный", () => {
    const view = build(false, JSON.stringify(["1"]), 0.5);
    expect(view.isOrdering).toBe(false);
    expect(view.partial).toBe(true);
  });

  it("ряд из всех вариантов отмечается как ряд для подсказок", () => {
    const view = build(true, JSON.stringify(["1", "3", "2"]), 1);
    expect(view.isOrdering).toBe(true);
    expect(view.selectedOptionKeys).toEqual(["1", "3", "2"]);
  });
});
