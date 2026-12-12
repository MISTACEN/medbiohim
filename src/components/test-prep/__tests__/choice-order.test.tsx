import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ChoiceAnswer } from "@/components/test-prep/ChoiceAnswer";

/**
 * Вопрос «Укажите ряд в порядке увеличения…»: без подсказки студент видит
 * чекбоксы и не понимает, что порядок нажатий и есть ответ.
 */
function build(options: { key: string; label: string }[], requiresOrder: boolean, selected: string[]) {
  const q = {
    id: "q-1",
    type: "mcq",
    text: "Укажите ряд соединений в порядке увеличения основности:",
    options,
    requires_order: requiresOrder,
    is_closed: true,
  } as any;
  const view = {
    options,
    displayEntries: options.map((option, index) => ({ option, key: option.key, index })),
    correctOptionKeys: new Set<string>(),
    isMulti: requiresOrder,
    isOrdering: requiresOrder,
    selectedOptionKeys: selected,
    revealAnswers: false,
    partial: false,
    isChecking: false,
  } as any;
  const page = {
    q,
    checked: {},
    experience: "prepare",
    answer: () => {},
    toggleOption: () => {},
  } as any;
  return { page, view };
}

const options = [
  { key: "1", label: "этанамин" },
  { key: "2", label: "этилен" },
  { key: "3", label: "этанол" },
];

describe("вопрос на упорядочивание", () => {
  it("объясняет, как отвечать, и показывает выбранный ряд", () => {
    const { page, view } = build(options, true, ["2", "3", "1"]);
    render(<ChoiceAnswer page={page} view={view} />);
    expect(screen.getByText(/Расставьте по порядку/)).toBeTruthy();
    expect(screen.getByText(/Ваш ряд/)).toBeTruthy();
    expect(screen.getByText(/этилен → этанол → этанамин/)).toBeTruthy();
  });

  it("без requires_order подсказки нет — это обычный выбор варианта", () => {
    const { page, view } = build(options, false, ["2"]);
    render(<ChoiceAnswer page={page} view={view} />);
    expect(screen.queryByText(/Расставьте по порядку/)).toBeNull();
  });

  it("сброс порядка очищает выбор, не отправляя пустой ответ", () => {
    const calls: string[] = [];
    const { page, view } = build(options, true, ["2", "3"]);
    page.toggleOption = (_q: unknown, _multi: boolean, key: string) => calls.push(key);
    render(<ChoiceAnswer page={page} view={view} />);
    screen.getByText("Сбросить порядок").click();
    expect(calls).toEqual(["2", "3"]);
  });

  it("кнопка проверки ждёт весь ряд: порядок из двух вариантов не отправить", () => {
    const { page, view } = build(options, true, ["2", "3"]);
    const { rerender } = render(<ChoiceAnswer page={page} view={view} />);
    const partialButton = screen.getByRole("button", { name: "Проверить порядок" }) as HTMLButtonElement;
    expect(partialButton.disabled).toBe(true);

    const full = build(options, true, ["2", "3", "1"]);
    rerender(<ChoiceAnswer page={full.page} view={full.view} />);
    const readyButton = screen.getByRole("button", { name: "Проверить порядок" }) as HTMLButtonElement;
    expect(readyButton.disabled).toBe(false);
  });
});
