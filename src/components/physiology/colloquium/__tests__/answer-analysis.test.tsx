import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import AnswerAnalysis from "../AnswerAnalysis";
import type { GradeResult, Question } from "../types";

const QUESTION: Question = {
  id: 1,
  kind: "question",
  topic: "membrane",
  title: "Потенциал действия",
  question: "Потенциал действия",
  answer: [
    "## Коротко",
    "Потенциал действия — быстрое колебание мембранного потенциала клетки.",
    "",
    "## Что это",
    "Мембрана не пропускает крупные гидрофильные молекулы.",
    "",
    "## Механизм",
    "1) Натриевые каналы открываются, натрий входит в клетку.",
    "2) Калиевые каналы открываются, калий выходит из клетки.",
    "",
    "## Цифры",
    "- Потенциал покоя минус 90 мВ, пик потенциала действия плюс 30 мВ.",
  ].join("\n"),
  simple: "Коротко о потенциале действия.",
  keyPoints: [
    "Мембрана не пропускает крупные гидрофильные молекулы",
    "Калиевые каналы открываются, калий выходит из клетки",
  ],
  traps: ["Путают реполяризацию с гиперполяризацией: выход калия возвращает заряд."],
  source: "membrane.md · Занятие 1 · Вопрос 1",
  lectures: ["lec-7f9d0be106de460f"],
};

function grade(overrides: Partial<GradeResult> = {}): GradeResult {
  return {
    verdict: "partial",
    score: 50,
    keyPoints: [
      { text: QUESTION.keyPoints[0], hit: true, quote: "мембрана не пропускает молекулы" },
      { text: QUESTION.keyPoints[1], hit: false, quote: "" },
    ],
    missed: [QUESTION.keyPoints[1]],
    hint: "Добавьте шаги механизма",
    feedback: "Часть тезисов раскрыта",
    source: "local",
    ...overrides,
  };
}

describe("AnswerAnalysis: разбор устного ответа по содержанию", () => {
  it("показывает блоки эталона, шаги механизма и уточняющий вопрос", () => {
    render(
      <AnswerAnalysis
        question={QUESTION}
        transcript="Мембрана не пропускает крупные гидрофильные молекулы. Калий выходит из клетки."
        result={grade()}
      />,
    );
    expect(screen.getByTestId("answer-analysis")).toBeInTheDocument();
    expect(screen.getAllByTestId("oral-block-hit").length).toBeGreaterThan(0);
    expect(screen.getAllByTestId("oral-block-miss").length).toBeGreaterThan(0);
    const steps = screen.getByTestId("oral-steps");
    expect(steps).toHaveTextContent("Шаги механизма:");
    expect(steps).toHaveTextContent(/из 2/);
  });

  it("ловит противоречие по отрицанию, которое не видно по ключевым словам", () => {
    render(
      <AnswerAnalysis
        question={QUESTION}
        transcript="Мембрана пропускает крупные гидрофильные молекулы."
        result={grade({ missed: [], keyPoints: [], verdict: "pass", score: 100 })}
      />,
    );
    const errors = screen.getByTestId("content-errors");
    expect(errors).toHaveTextContent("Противоречие с эталоном");
    expect(errors).toHaveTextContent("Мембрана не пропускает крупные гидрофильные молекулы");
  });

  it("показывает расхождение чисел с единицами", () => {
    render(
      <AnswerAnalysis
        question={QUESTION}
        transcript="Потенциал покоя минус 80 мВ."
        result={grade({ missed: [], keyPoints: [], verdict: "pass", score: 100 })}
      />,
    );
    expect(screen.getByTestId("content-errors")).toHaveTextContent("Числа с единицей «мв» расходятся");
  });

  it("без смысловых ошибок пишет, что расхождений не найдено", () => {
    render(
      <AnswerAnalysis
        question={QUESTION}
        transcript="Мембрана не пропускает крупные гидрофильные молекулы."
        result={grade({ missed: [], keyPoints: [], verdict: "pass", score: 100 })}
      />,
    );
    expect(screen.getByTestId("content-ok")).toHaveTextContent("не найдено");
    expect(screen.queryByTestId("missing-breakdown")).toBeNull();
  });

  it("разбирает пропущенный тезис: блок эталона, фраза, ловушка и действие", () => {
    render(
      <AnswerAnalysis
        question={QUESTION}
        transcript="Мембрана не пропускает крупные гидрофильные молекулы."
        result={grade()}
      />,
    );
    const breakdown = screen.getByTestId("missing-breakdown");
    expect(breakdown).toHaveTextContent("Калиевые каналы открываются, калий выходит из клетки");
    expect(breakdown).toHaveTextContent("Блок эталона: «Механизм»");
    expect(breakdown).toHaveTextContent("В эталоне: «");
    expect(breakdown).toHaveTextContent("шаги механизма по порядку");
    expect(screen.getByTestId("missing-next-step")).toHaveTextContent("Закройте один пропуск");
  });
});
