import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  answerErrorDrill,
  createErrorDrill,
  drillAnswerCorrect,
  drillCurrentId,
  drillStreak,
  errorDrillSummary,
  weakQuestionIds,
} from "@/components/test-prep/error-drill";
import { ErrorDrill } from "@/components/test-prep/ErrorDrill";

/**
 * «Отработка ошибок»: серия верных подряд, закрытие вопроса и возврат вопроса
 * при ошибке. Тесты держат ровно три обещания режима — иначе он превращается в
 * обычный повтор, где вопрос «прошёл» с первого раза.
 */

const choice = (id: string, correctLabel = "правильный ответ") => ({
  id,
  is_closed: true,
  text: `Вопрос ${id}`,
  options: [
    { key: "A", label: "вариант-ошибка", correct: false },
    { key: "B", label: correctLabel, correct: true },
    { key: "C", label: "третий вариант", correct: false },
  ],
});

const graded = { answers: { q1: '["B"]', q2: '["B"]', q3: '["B"]' } };

describe("weakQuestionIds: что попадает в отработку", () => {
  it("берёт неверные и частичные, пропускает верные и без ответа", () => {
    const questions = [choice("q1"), choice("q2"), choice("q3"), choice("q4"), choice("q5")];
    const ids = weakQuestionIds(questions, graded.answers, {
      q1: { is_correct: true },
      q2: { is_correct: false },
      q3: { is_correct: false, score: 0.5 },
      q4: { is_correct: true },
      // q5 отвечен, но вердикта нет (проверка не дошла) — не ошибка.
      q5: undefined,
    });
    expect(ids).toEqual(["q2", "q3"]);
  });

  it("не берёт вопрос без эталона: локально проверить нечем", () => {
    const open = { id: "o1", is_closed: false, text: "Назовите", answer: "" };
    const closedNoKey = { id: "c1", is_closed: true, text: "?", options: ["а", "б"] };
    const ids = weakQuestionIds([open, closedNoKey], { o1: "что-то", c1: '["A"]' }, {
      o1: { is_correct: false },
      c1: { is_correct: false },
    });
    expect(ids).toEqual([]);
  });
});

describe("серия верных подряд", () => {
  it("вопрос уходит из очереди только после третьего верного подряд", () => {
    let state = createErrorDrill(["q1", "q2"]);
    expect(state.requiredStreak).toBe(3);

    state = answerErrorDrill(state, true);
    expect(state.queue).toEqual(["q2", "q1"]);
    expect(drillStreak(state, "q1")).toBe(1);
    expect(state.closed).toEqual([]);

    state = answerErrorDrill(state, true); // q2
    state = answerErrorDrill(state, true); // q1 → 2
    expect(state.queue).toEqual(["q2", "q1"]);
    expect(drillStreak(state, "q1")).toBe(2);

    state = answerErrorDrill(state, true); // q2 → 2
    state = answerErrorDrill(state, true); // q1 → 3, закрыт
    expect(state.closed).toEqual(["q1"]);
    expect(state.queue).toEqual(["q2"]);

    const summary = errorDrillSummary(state);
    expect(summary).toMatchObject({ total: 2, closed: 1, open: 1, answers: 5 });
  });

  it("ошибка сбрасывает серию и возвращает вопрос в конец очереди", () => {
    let state = createErrorDrill(["q1", "q2"]);
    state = answerErrorDrill(state, true); // q1: 1
    state = answerErrorDrill(state, true); // q2: 1
    state = answerErrorDrill(state, true); // q1: 2
    expect(drillStreak(state, "q1")).toBe(2);

    state = answerErrorDrill(state, false); // q2: ошибка → 0
    expect(drillStreak(state, "q2")).toBe(0);
    expect(state.queue).toEqual(["q1", "q2"]);
    expect(drillCurrentId(state)).toBe("q1");

    // Серия q1 не тронута ошибкой чужого вопроса.
    expect(drillStreak(state, "q1")).toBe(2);
  });

  it("считает круги: полный проход по открытым вопросам", () => {
    let state = createErrorDrill(["q1", "q2", "q3"]);
    expect(state.rounds).toBe(0);
    for (let i = 0; i < 3; i += 1) state = answerErrorDrill(state, true);
    expect(state.rounds).toBe(1);
    for (let i = 0; i < 3; i += 1) state = answerErrorDrill(state, true);
    expect(state.rounds).toBe(2);
  });

  it("настраиваемая серия: 2 верных подряд закрывают вопрос", () => {
    let state = createErrorDrill(["q1"], { requiredStreak: 2 });
    state = answerErrorDrill(state, true);
    expect(state.queue).toEqual(["q1"]);
    state = answerErrorDrill(state, true);
    expect(state.queue).toEqual([]);
    expect(state.closed).toEqual(["q1"]);
  });
});

describe("drillAnswerCorrect: локальная проверка по раскрытому эталону", () => {
  it("закрытый вопрос сравнивает выбор с флагами вариантов", () => {
    const question = choice("q1");
    expect(drillAnswerCorrect(question, '["B"]')).toBe(true);
    expect(drillAnswerCorrect(question, '["A"]')).toBe(false);
    expect(drillAnswerCorrect(question, "")).toBe(false);
  });

  it("открытый ответ сверяется с эталоном без регистра и лишних знаков", () => {
    const question = { id: "o1", is_closed: false, answer: "Верный ответ: Цис-транс-изомерия" };
    expect(drillAnswerCorrect(question, "цис транс изомерия")).toBe(true);
    expect(drillAnswerCorrect(question, "оптическая изомерия")).toBe(false);
  });
});

/** Клик по варианту по его подписи: буква-бейдж стоит в той же строке. */
function pickOption(text: string) {
  const input = screen
    .getAllByRole("radio")
    .concat(screen.queryAllByRole("checkbox"))
    .find((element) => element.closest("label")?.textContent?.includes(text));
  if (!input) throw new Error(`вариант "${text}" не найден`);
  fireEvent.click(input);
}

function answerChoice(label: string) {
  pickOption(label);
  fireEvent.click(screen.getByRole("button", { name: "Проверить" }));
}

function next() {
  fireEvent.click(screen.getByRole("button", { name: "Дальше" }));
}

describe("Экран отработки", () => {
  it("показывает серию и закрывает вопрос после трёх верных подряд", () => {
    const onProgress = vi.fn();
    render(<ErrorDrill questions={[choice("q1")]} onExit={() => undefined} onProgress={onProgress} />);

    expect(screen.getByText(/закрыто 0 из 1/)).toBeInTheDocument();
    expect(screen.getByText(/Вопрос 1 · серия 0\/3/)).toBeInTheDocument();

    for (let i = 0; i < 2; i += 1) {
      answerChoice("правильный ответ");
      expect(screen.getByText("Верно")).toBeInTheDocument();
      next();
      expect(screen.getByText(new RegExp(`Вопрос 1 · серия ${i + 1}/3`))).toBeInTheDocument();
    }

    answerChoice("правильный ответ");
    next();
    // Один вопрос, три верных подряд — это три полных прохода по нему.
    expect(screen.getByText("Отработка завершена: 1 вопрос, 3 круга")).toBeInTheDocument();
    expect(onProgress).toHaveBeenCalledWith({ closed: 1, total: 1 });
  });

  it("после ошибки вопрос возвращается в очередь, а не закрывается", () => {
    render(<ErrorDrill questions={[choice("q1"), choice("q2")]} onExit={() => undefined} />);

    pickOption("вариант-ошибка");
    fireEvent.click(screen.getByRole("button", { name: "Проверить" }));
    expect(screen.getByText("Ошибка — серия сброшена")).toBeInTheDocument();
    next();

    // q1 ушёл в конец: следующий — q2, и счётчик закрытых не вырос.
    expect(screen.getByText(/Вопрос 2 · серия 0\/3/)).toBeInTheDocument();
    expect(screen.getByText(/закрыто 0 из 2/)).toBeInTheDocument();

    answerChoice("правильный ответ");
    next();
    expect(screen.getByText(/Вопрос 1 · серия 0\/3/)).toBeInTheDocument();
  });

  it("после закрытия всех вопросов предлагает проверочный прогон", () => {
    const onProgress = vi.fn();
    render(<ErrorDrill questions={[choice("q1")]} onExit={() => undefined} onProgress={onProgress} />);
    for (let i = 0; i < 3; i += 1) {
      answerChoice("правильный ответ");
      next();
    }
    fireEvent.click(screen.getByRole("button", { name: "Проверить: пройти тест по слабым местам" }));
    expect(screen.getByText("Проверка по слабым местам")).toBeInTheDocument();

    answerChoice("правильный ответ");
    fireEvent.click(screen.getByRole("button", { name: "Дальше" }));
    expect(screen.getByText("Проверка: 1 из 1 верно")).toBeInTheDocument();
    // Итог проверки тоже уходит в прогресс — второй раз, уже по её счёту.
    expect(onProgress).toHaveBeenLastCalledWith({ closed: 1, total: 1 });
  });
});
