import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/components/tests/ExplainWithAi", () => ({ ExplainWithAi: () => null }));
vi.mock("@/components/physiology/PracticeBodyBlock", () => ({
  default: ({ text }: { text: string }) => <p>{text}</p>,
}));

import { SocraticHints } from "@/components/tests/SocraticHints";
import TestRunner from "@/components/physiology/TestRunner";

const question = {
  number: 1,
  text: "Какой гормон снижает уровень глюкозы крови?",
  options: ["Глюкагон", "Инсулин", "Кортизол"],
};

describe("SocraticHints: два шага, потом разбор", () => {
  it("открывает подсказки только по одной и не больше двух", () => {
    render(<SocraticHints question={question} checked={false} />);

    expect(screen.queryByTestId("socratic-hint-1")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Подсказка/ }));
    expect(screen.getByTestId("socratic-hint-1")).toBeTruthy();
    expect(screen.queryByTestId("socratic-hint-2")).toBeNull();
    expect(screen.getByText(/Открыто: 1 из 2/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Подсказка 2 из 2/ }));
    expect(screen.getByTestId("socratic-hint-2")).toBeTruthy();
    expect(screen.getByText(/Открыто: 2 из 2/)).toBeTruthy();

    // Третьей подсказки нет: кнопка исчезает.
    expect(screen.queryByRole("button", { name: /Подсказка/ })).toBeNull();
    expect(screen.getByTestId("socratic-breakdown-locked")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Разбор$/ })).toBeNull();
  });

  it("не раскрывает эталон и разбор до проверки ответа", () => {
    const { container } = render(
      <SocraticHints question={question} checked={false} breakdown={<p>Секретный эталон</p>} />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Подсказка/ }));
    fireEvent.click(screen.getByRole("button", { name: /Подсказка 2 из 2/ }));

    expect(container.textContent).not.toContain("Секретный эталон");
    expect(container.textContent).not.toContain("Инсулин");
    expect(screen.queryByRole("button", { name: /^Разбор$/ })).toBeNull();
  });

  it("после двух подсказок и проверки открывает разбор по кнопке", () => {
    const { rerender } = render(
      <SocraticHints question={question} checked={false} breakdown={<p>Секретный эталон</p>} />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Подсказка/ }));
    fireEvent.click(screen.getByRole("button", { name: /Подсказка 2 из 2/ }));

    rerender(<SocraticHints question={question} checked breakdown={<p>Секретный эталон</p>} />);

    const breakdownButton = screen.getByRole("button", { name: /^Разбор$/ });
    expect(screen.queryByText("Секретный эталон")).toBeNull();

    fireEvent.click(breakdownButton);
    expect(screen.getByText("Секретный эталон")).toBeTruthy();
  });
});

describe("TestRunner: Socratic-подсказки встроены", () => {
  const group = {
    title: "Банк",
    questions: [
      {
        number: 1,
        text: "Какой гормон снижает уровень глюкозы крови?",
        options: ["Глюкагон", "Инсулин", "Кортизол"],
        answer: "2",
        explanation: "Инсулин снижает глюкозу крови.",
      },
    ],
  };

  it("показывает подсказку до проверки и скрывает её после проверки", () => {
    render(<TestRunner group={group} onExit={() => {}} />);

    expect(screen.getByTestId("socratic-hints")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Подсказка/ }));
    expect(screen.getByTestId("socratic-hint-1")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Инсулин снижает глюкозу крови.");

    fireEvent.click(screen.getByText("Инсулин"));
    fireEvent.click(screen.getByRole("button", { name: /Проверить/ }));

    expect(screen.queryByTestId("socratic-hints")).toBeNull();
    expect(document.body.textContent).toContain("Инсулин снижает глюкозу крови.");
  });
});
