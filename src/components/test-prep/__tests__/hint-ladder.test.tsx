import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { HintLadder } from "@/components/test-prep/HintLadder";
import { buildHintLadderPlan } from "@/components/test-prep/hint-ladder";
import { questionView } from "@/components/test-prep/view";

const BREAKDOWN = [
  "## Что требует задание",
  "Найти заместитель, который ориентирует в мета-положение.",
  "",
  "## Что нужно знать",
  "Ориентанты I рода направляют в орто/пара, II рода — в мета.",
  "",
  "## Решение по шагам",
  "1. Смотрим электронный эффект заместителя.",
  "2. Сверяем положение с правилом ориентации.",
  "",
  "## Почему не другие варианты",
  "OH — ориентант I рода, CH₃ — тоже.",
  "",
  "## Типичная ошибка",
  "Путать −I и −M: у NO₂ работают оба.",
  "",
  "## Источник",
  "Травень, т. 1, гл. 5",
].join("\n");

describe("лестница подсказок: разбор на шаги", () => {
  it("находит четыре шага в полном разборе и отделяет хвост", () => {
    const plan = buildHintLadderPlan(BREAKDOWN);
    expect(plan.mode).toBe("steps");
    if (plan.mode !== "steps") return;
    expect(plan.steps.map((step) => step.id)).toEqual([
      "question",
      "knowledge",
      "solution",
      "alternatives",
    ]);
    expect(plan.steps[0].title).toBe("Что требует вопрос");
    expect(plan.rest).toContain("Типичная ошибка");
  });

  it("раскрывает шаги по одному и считает открытые подсказки", async () => {
    const onHintUsed = vi.fn();
    render(<HintLadder content={BREAKDOWN} onHintUsed={onHintUsed} />);

    expect(screen.getByTestId("hint-count").textContent).toContain("0 из 4");
    expect(screen.queryByTestId("hint-body-1")).toBeNull();
    expect(screen.getByTestId("hint-step-1").textContent).toContain("Что требует вопрос");
    expect(screen.queryByTestId("hint-step-2")).toBeNull();

    fireEvent.click(screen.getByTestId("hint-step-1"));
    await waitFor(() => expect(screen.getByTestId("hint-body-1").textContent).toContain("мета-положение"));
    expect(screen.queryByTestId("hint-step-1")).toBeNull();
    expect(screen.getByTestId("hint-step-2").textContent).toContain("Что нужно знать");
    expect(onHintUsed).toHaveBeenLastCalledWith(1);

    fireEvent.click(screen.getByTestId("hint-step-2"));
    await waitFor(() => expect(screen.getByTestId("hint-body-2").textContent).toContain("Ориентанты I рода"));
    expect(screen.getByTestId("hint-count").textContent).toContain("2 из 4");
    expect(onHintUsed).toHaveBeenLastCalledWith(2);

    fireEvent.click(screen.getByTestId("hint-step-3"));
    await waitFor(() => expect(screen.getByTestId("hint-step-4")).toBeTruthy());
    fireEvent.click(screen.getByTestId("hint-step-4"));
    await waitFor(() => expect(screen.getByTestId("hint-body-4").textContent).toContain("ориентант I рода"));
    expect(screen.queryByTestId("hint-step-4")).toBeNull();
    expect(screen.getByTestId("hint-count").textContent).toContain("4 из 4");
    // Хвост разбора не притворяется пятой подсказкой.
    expect(screen.getByText(/Дополнительно/)).toBeTruthy();
  });

  it("восстанавливает открытые шаги из прогресса hints_used", () => {
    render(<HintLadder content={BREAKDOWN} hintsUsed={2} />);
    expect(screen.getByTestId("hint-body-1")).toBeTruthy();
    expect(screen.getByTestId("hint-body-2")).toBeTruthy();
    expect(screen.queryByTestId("hint-body-3")).toBeNull();
    expect(screen.getByTestId("hint-step-3").textContent).toContain("Решение по шагам");
  });

  it("загружает разбор по первому шагу, если текста ещё нет", async () => {
    const onLoad = vi.fn(async () => BREAKDOWN);
    render(<HintLadder onLoad={onLoad} />);
    expect(screen.getByTestId("hint-fallback").textContent).toContain("Разбор по шагам");

    fireEvent.click(screen.getByTestId("hint-fallback"));
    await waitFor(() => expect(screen.getByTestId("hint-body-1")).toBeTruthy());
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("hint-step-2")).toBeTruthy();
  });
});

describe("лестница подсказок: фолбэк без разделов", () => {
  it("показывает одну кнопку «Показать разбор» и весь текст", async () => {
    const onHintUsed = vi.fn();
    render(<HintLadder content="Свободный разбор без заголовков и шагов." onHintUsed={onHintUsed} />);

    expect(screen.queryByTestId("hint-step-1")).toBeNull();
    const button = screen.getByTestId("hint-fallback");
    expect(button.textContent).toContain("Показать разбор");
    expect(screen.queryByTestId("hint-whole-body")).toBeNull();

    fireEvent.click(button);
    await waitFor(() => expect(screen.getByTestId("hint-whole-body").textContent).toContain("без заголовков"));
    expect(onHintUsed).toHaveBeenCalledWith(1);
  });

  it("короткий разбор с одним разделом тоже не притворяется лестницей", () => {
    const plan = buildHintLadderPlan("**Что требует вопрос** — найти ответ.\n\nДальше просто текст.");
    expect(plan.mode).toBe("whole");
  });
});

describe("подсказки не меняют вердикт", () => {
  const q = {
    id: "q1",
    is_closed: true,
    options: [
      { key: "A", label: "A", correct: true },
      { key: "B", label: "B" },
    ],
    answer: "A",
  };

  function view(grading: Record<string, unknown>) {
    return questionView({
      q,
      questions: [q],
      idx: 0,
      answers: { q1: "A" },
      grading,
      checked: { q1: true },
      checking: {},
      experience: "prepare",
    });
  }

  it("hints_used не превращает ошибку в верный ответ и наоборот", () => {
    expect(view({ q1: { is_correct: false, hints_used: 4 } }).correct).toBe(false);
    expect(view({ q1: { is_correct: true, hints_used: 4 } }).correct).toBe(true);
    // Счётчик подсказок не попадает ни в score, ни в частичный вердикт.
    expect(view({ q1: { is_correct: false, hints_used: 4 } }).partial).toBe(false);
  });

  it("самопроверка длинного ответа остаётся ожиданием выбора, а не ошибкой", () => {
    const openQuestion = {
      id: "q-long",
      text: "Опишите фазы потенциала действия",
      is_closed: false,
      answer_kind: "extended",
      options: [],
    };
    const openView = questionView({
      q: openQuestion,
      questions: [openQuestion],
      idx: 0,
      answers: { "q-long": "своими словами" },
      grading: {
        "q-long": {
          is_correct: null,
          score: null,
          grading_status: "pending",
          grading_source: "self_check",
          answer_kind: "extended",
          answer_display: "Деполяризация, реполяризация, гиперполяризация.",
          hints_used: 3,
        },
      },
      checked: { "q-long": true },
      checking: {},
      experience: "prepare",
    });

    expect(openView.selfCheck).toBe(true);
    expect(openView.unresolved).toBe(false);
    expect(openView.correct).toBe(false);
  });
});
