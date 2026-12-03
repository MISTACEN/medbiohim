import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { HistologyQuestionCard } from "@/components/trainers/HistologyQuestionCard";

/**
 * Режим «Подписи (выбор)»: select на каждую метку, эталон — только после
 * ответа, ручной ввод не сломан.
 */

const ImageBox = ({ id }: { id: string; variant?: string }) => (
  <div data-testid="image" data-id={id} />
);

function answer(over: Record<string, unknown> = {}) {
  return {
    id: "a1",
    question_id: "q1",
    user_answer: null as string | null,
    is_correct: null as boolean | null,
    is_skipped: false,
    options: [] as { id: string; label: string; correct?: boolean }[],
    question_snapshot: {
      mode_set: "electronogram",
      preparation: {
        name: "Электронограмма",
        captions: ["А – альвеола", "1. капилляр"],
      },
      question: { prompt: "Что изображено?" },
    },
    ...over,
  };
}

const renderCard = (over: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  render(
    <HistologyQuestionCard
      a={answer(over) as never}
      i={0}
      total={1}
      labelMode="labels"
      contentType="electronogram"
      ImageBox={ImageBox}
      onAnswer={vi.fn()}
      {...extra}
    />,
  );

describe("карточка: «Подписи (выбор)»", () => {
  it("рисует select на каждую метку и не показывает эталон до ответа", () => {
    renderCard();

    const letter = screen.getByLabelText("Что обозначено буквой А");
    const num = screen.getByLabelText("Что обозначено цифрой 1");
    expect(letter.tagName).toBe("SELECT");
    expect(num.tagName).toBe("SELECT");
    expect(screen.queryByText("Подписи (эталон)")).toBeNull();

    // Варианты — настоящие подписи этой же легенды.
    const options = Array.from(letter.querySelectorAll("option")).map((o) => o.textContent);
    expect(options).toContain("альвеола");
    expect(options).toContain("капилляр");
  });

  it("отправляет выбранные подписи и показывает эталон после ответа", () => {
    const onAnswer = vi.fn();
    const { rerender } = renderCard({}, { onAnswer });

    fireEvent.change(screen.getByLabelText("Что обозначено буквой А"), {
      target: { value: "альвеола" },
    });
    fireEvent.change(screen.getByLabelText("Что обозначено цифрой 1"), {
      target: { value: "капилляр" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ответить" }));
    expect(onAnswer).toHaveBeenCalledWith("А — альвеола\n1. капилляр");

    rerender(
      <HistologyQuestionCard
        a={
          answer({
            user_answer: "А — альвеола\n1. эритроцит",
            is_correct: false,
          }) as never
        }
        i={0}
        total={1}
        labelMode="labels"
        contentType="electronogram"
        ImageBox={ImageBox}
        onAnswer={onAnswer}
      />,
    );

    expect(screen.getByText("Подписи (эталон)")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "А – альвеола",
      "1. капилляр",
    ]);
    // Подсветка по слоту: первая метка верна, вторая — нет.
    expect(screen.getByLabelText("верно")).toBeInTheDocument();
    expect(screen.getByLabelText("неверно")).toBeInTheDocument();
    expect(screen.getAllByRole("combobox").every((el) => el.hasAttribute("disabled"))).toBe(true);
  });

  it("при одной подписи режим не строится — полей выбора нет", () => {
    renderCard({
      question_snapshot: {
        mode_set: "electronogram",
        preparation: { name: "ЭМ", captions: ["А – альвеола"] },
        question: { prompt: "Что изображено?" },
      },
    });
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
  });

  it("ручной режим остаётся прежним: поля ввода, без select", () => {
    render(
      <HistologyQuestionCard
        a={
          answer({
            question_snapshot: {
              mode_set: "electronogram",
              preparation: {
                name: "ЭМ",
                caption_slots: [{ key: "А", kind: "letter", label: "А" }],
              },
              question: { prompt: "Что изображено?" },
            },
          }) as never
        }
        i={0}
        total={1}
        labelMode="manual"
        contentType="electronogram"
        ImageBox={ImageBox}
        onAnswer={vi.fn()}
      />,
    );

    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
    expect(screen.getByPlaceholderText("подпись…")).toBeInTheDocument();
    expect(screen.queryByText("Подписи (эталон)")).toBeNull();
  });
});
