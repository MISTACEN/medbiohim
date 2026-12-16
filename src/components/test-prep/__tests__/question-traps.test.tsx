import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

/** У-781: «Ловушки» — частые неверные ответы по вопросу. */
const load = vi.fn();
vi.mock("@/lib/api/question-traps", () => ({
  getQuestionTraps: (...args: unknown[]) => load(...args),
}));

import { QuestionTraps } from "@/components/test-prep/QuestionTraps";

const QUESTION_ID = "33333333-3333-4333-8333-333333333333";

function payload(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    data: {
      question_id: QUESTION_ID,
      answered: 10,
      wrong_total: 5,
      enough: true,
      traps: [
        { option_index: 1, option_key: "Б", option_label: "Аппарат Гольджи", answer_text: "Аппарат Гольджи", wrong_count: 3, share: 0.3 },
        { option_index: 2, option_key: "В", option_label: "Лизосома", answer_text: "Лизосома", wrong_count: 2, share: 0.2 },
      ],
      ...overrides,
    },
  };
}

describe("QuestionTraps", () => {
  beforeEach(() => {
    load.mockReset();
  });

  it("показывает топ неверных вариантов с долей и полоской", async () => {
    load.mockResolvedValue(payload());
    render(<QuestionTraps questionId={QUESTION_ID} />);

    expect(await screen.findByText("Ловушки")).toBeTruthy();
    expect(load).toHaveBeenCalledWith(QUESTION_ID);
    await waitFor(() => expect(screen.getAllByTestId("question-traps-item")).toHaveLength(2));

    expect(screen.getByText("Аппарат Гольджи")).toBeTruthy();
    expect(screen.getByText("Лизосома")).toBeTruthy();
    expect(screen.getByText("Так отвечали 30% студентов · неверно 3 из 10")).toBeTruthy();
    expect(screen.getByText("Так отвечали 20% студентов · неверно 2 из 10")).toBeTruthy();

    const bars = screen.getAllByTestId("question-traps-bar") as HTMLElement[];
    expect(bars[0].style.width).toBe("30%");
    expect(bars[1].style.width).toBe("20%");
  });

  it("при enough=false пишет «Пока мало данных» и не рисует список", async () => {
    load.mockResolvedValue(payload({ answered: 3, wrong_total: 2, enough: false, traps: [] }));
    render(<QuestionTraps questionId={QUESTION_ID} />);

    expect(await screen.findByTestId("question-traps-empty")).toHaveProperty("textContent", "Пока мало данных");
    expect(screen.queryAllByTestId("question-traps-item")).toHaveLength(0);
  });

  it("если запрос не удался или данных нет — блок не показывается", async () => {
    load.mockResolvedValue({ ok: false, error: { code: "UPSTREAM", message: "нет" } });
    const { container } = render(<QuestionTraps questionId={QUESTION_ID} />);
    await waitFor(() => expect(load).toHaveBeenCalled());
    expect(container.querySelector('[data-testid="question-traps"]')).toBeNull();
  });

  it("доля вне 0..1 не ломает полоску", async () => {
    load.mockResolvedValue(payload({
      traps: [{ option_index: null, option_key: null, option_label: null, answer_text: "Свободный ответ", wrong_count: 7, share: 1.4 }],
    }));
    render(<QuestionTraps questionId={QUESTION_ID} />);

    await waitFor(() => expect(screen.getAllByTestId("question-traps-item")).toHaveLength(1));
    const bar = screen.getByTestId("question-traps-bar") as HTMLElement;
    expect(bar.style.width).toBe("100%");
    expect(screen.getByText("Свободный ответ")).toBeTruthy();
  });
});
