import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { OralRubricCard } from "@/components/test-prep/OralRubricCard";

const REFERENCE =
  "Деполяризация мембраны запускает потенциал действия. Поэтому затем открываются калиевые каналы. " +
  "В конце наступает реполяризация мембраны.";

describe("карточка «Рубрика устного ответа»", () => {
  it("частичный ответ: тезисы с галочками и пропусками, полнота и уточняющий вопрос", () => {
    render(
      <OralRubricCard
        answer="Деполяризация мембраны запускает потенциал действия. Затем открываются калиевые каналы."
        reference={REFERENCE}
        topic="потенциалом действия"
      />,
    );

    expect(screen.getByTestId("oral-rubric")).toBeInTheDocument();
    expect(screen.getByTestId("oral-rubric-coverage")).toHaveTextContent(/67%/);
    expect(screen.getAllByTestId("oral-rubric-point-hit")).toHaveLength(2);
    expect(screen.getAllByTestId("oral-rubric-point-miss")).toHaveLength(1);
    expect(screen.getByText(/не прозвучало/i)).toBeInTheDocument();
    expect(screen.getByTestId("oral-rubric-links")).toHaveTextContent("1 из 1");
    expect(screen.getByTestId("oral-rubric-follow-up")).toHaveTextContent(
      "Вы не упомянули: В конце наступает реполяризация мембраны. Как это связано с потенциалом действия?",
    );
  });

  it("полный ответ: полнота 100%, пропусков и уточняющего вопроса нет", () => {
    render(
      <OralRubricCard
        answer="Сначала деполяризация мембраны запускает потенциал действия. Поэтому затем открываются калиевые каналы. В конце наступает реполяризация мембраны."
        reference={REFERENCE}
        topic="потенциалом действия"
      />,
    );

    expect(screen.getByTestId("oral-rubric-coverage")).toHaveTextContent(/100%/);
    expect(screen.queryByTestId("oral-rubric-point-miss")).not.toBeInTheDocument();
    expect(screen.queryByTestId("oral-rubric-follow-up")).not.toBeInTheDocument();
    expect(screen.getByTestId("oral-rubric-links")).toHaveTextContent("1 из 1");
  });

  it("пустой ответ: полнота 0% и вопрос по первому тезису", () => {
    render(<OralRubricCard answer="" reference={REFERENCE} topic="потенциалом действия" />);

    expect(screen.getByTestId("oral-rubric-coverage")).toHaveTextContent(/0%/);
    expect(screen.getByTestId("oral-rubric-follow-up")).toHaveTextContent(
      "Вы не упомянули: Деполяризация мембраны запускает потенциал действия. Как это связано с потенциалом действия?",
    );
  });

  it("без тезисов в эталоне карточка не рисуется", () => {
    const { container } = render(<OralRubricCard answer="ответ" reference="   " />);
    expect(container).toBeEmptyDOMElement();
  });
});
