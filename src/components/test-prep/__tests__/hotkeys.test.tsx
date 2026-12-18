import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PreparationRunner } from "@/components/test-prep/PreparationRunner";
import { useTestHotkeys } from "@/components/test-prep/useTestHotkeys";
import { questionView } from "@/components/test-prep/view";
import type { PreparationController } from "@/components/test-prep/usePreparation";

/**
 * Клавиатура раннера: 1–5 выбирает вариант, Enter отвечает/листает, S
 * пропускает вопрос, R открывает и закрывает разбор кафедры.
 *
 * Цифра не должна попадать в поле ответа, а Enter — уводить с вопроса, пока
 * студент печатает; R и S в экзамене запрещены так же, как и подсказки.
 * Поэтому тесты нажимают клавиши на реальном экране, а не дергают обработчик
 * напрямую.
 */

const closedQuestion = {
  id: "q1",
  text: "Выберите один вариант",
  is_closed: true,
  options: [
    { key: "А", label: "Первый" },
    { key: "Б", label: "Второй" },
    { key: "В", label: "Третий" },
  ],
  answer: "А",
  explanation: "Разбор кафедры: подходит первый вариант, остальные — другие классы.",
};

const openQuestion = {
  id: "q2",
  text: "Опишите механизм",
  is_closed: false,
  answer_kind: "short",
  options: [],
};

function makePage(overrides: Partial<Record<string, unknown>> = {}) {
  const questions = [overrides.q ?? closedQuestion];
  const page = {
    id: "test-1",
    router: {},
    dialog: null,
    meta: null,
    session: null,
    user: null,
    authLoading: false,
    questions,
    q: questions[0],
    idx: 0,
    answers: {},
    checked: {},
    checking: {},
    grading: {},
    stats: null,
    marked: {},
    ai: null,
    loading: false,
    error: "",
    mode: "count",
    limit: 10,
    fullPass: false,
    topicGroups: [],
    topicAt: null,
    bankProgress: null,
    experience: "prepare",
    returnHref: "",
    attemptId: "",
    remainingSec: null,
    timeExpired: false,
    subjectSlugForAi: "",
    hintsUsed: {},
    selfBusy: {},
    setIdx: vi.fn(),
    setMarked: vi.fn(),
    setLimit: vi.fn(),
    setError: vi.fn(),
    setAnswers: vi.fn(),
    setGrading: vi.fn(),
    answer: vi.fn(),
    next: vi.fn(),
    finish: vi.fn(),
    exit: vi.fn(),
    startExperience: vi.fn(),
    toggleOption: vi.fn(),
    retryGrading: vi.fn(),
    selfAssess: vi.fn(),
    markHintsUsed: vi.fn(),
    ...overrides,
  };
  return page as unknown as PreparationController;
}

/** Ключ варианта, который выберет цифра 2: порядок показа задаёт `questionView`. */
function expectedKey(page: PreparationController) {
  const view = questionView({
    q: page.q,
    questions: page.questions,
    idx: page.idx,
    answers: page.answers,
    grading: page.grading,
    checked: page.checked,
    checking: page.checking,
    experience: page.experience,
  });
  return view.displayEntries[1].key;
}

describe("горячие клавиши: выбор варианта цифрой", () => {
  it("цифра 2 выбирает второй вариант текущего вопроса", () => {
    const page = makePage();
    render(<PreparationRunner page={page} />);

    fireEvent.keyDown(document.body, { key: "2" });

    expect(page.toggleOption).toHaveBeenCalledTimes(1);
    expect(page.toggleOption).toHaveBeenCalledWith(page.q, false, expectedKey(page));
  });

  it("цифра больше числа вариантов ничего не делает", () => {
    const page = makePage();
    render(<PreparationRunner page={page} />);

    fireEvent.keyDown(document.body, { key: "5" });

    expect(page.toggleOption).not.toHaveBeenCalled();
  });

  it("не срабатывает в поле ответа и в поиске", () => {
    const page = makePage({ q: openQuestion });
    render(<PreparationRunner page={page} />);

    const field = screen.getByPlaceholderText(/Введите свой ответ/) as HTMLTextAreaElement;
    fireEvent.keyDown(field, { key: "1" });

    expect(page.toggleOption).not.toHaveBeenCalled();
  });
});

describe("горячие клавиши: Enter", () => {
  it("подтверждает выбранный ответ в тренировке", () => {
    const page = makePage({ answers: { q1: JSON.stringify(["Б"]) } });
    render(<PreparationRunner page={page} />);

    fireEvent.keyDown(document.body, { key: "Enter" });

    expect(page.answer).toHaveBeenCalledTimes(1);
    expect(page.answer).toHaveBeenCalledWith(JSON.stringify(["Б"]));
    expect(page.next).not.toHaveBeenCalled();
  });

  it("после проверки листает дальше", () => {
    const page = makePage({ checked: { q1: true }, answers: { q1: JSON.stringify(["А"]) } });
    render(<PreparationRunner page={page} />);

    fireEvent.keyDown(document.body, { key: "Enter" });

    expect(page.next).toHaveBeenCalledTimes(1);
    expect(page.answer).not.toHaveBeenCalled();
  });

  it("не отправляет ответ и не листает, пока фокус в textarea", () => {
    const page = makePage({ q: openQuestion, answers: { q2: "половина ответа" } });
    render(<PreparationRunner page={page} />);

    const field = screen.getByPlaceholderText(/Введите свой ответ/) as HTMLTextAreaElement;
    field.focus();
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    field.dispatchEvent(event);

    expect(page.answer).not.toHaveBeenCalled();
    expect(page.next).not.toHaveBeenCalled();
    // Enter остаётся вводу: обработчик не перехватил событие.
    expect(event.defaultPrevented).toBe(false);
  });
});

describe("горячие клавиши: разбор (R)", () => {
  it("в тренировке R сворачивает и возвращает разбор", () => {
    const page = makePage({ checked: { q1: true } });
    render(<PreparationRunner page={page} />);

    expect(screen.getByTestId("explanation-panel")).toBeInTheDocument();

    fireEvent.keyDown(document.body, { key: "r" });
    expect(screen.queryByTestId("explanation-panel")).toBeNull();

    fireEvent.keyDown(document.body, { key: "R" });
    expect(screen.getByTestId("explanation-panel")).toBeInTheDocument();
  });

  it("в экзамене R не открывает разбор", () => {
    const page = makePage({ experience: "exam", checked: { q1: true } });
    render(<PreparationRunner page={page} />);

    expect(screen.queryByTestId("explanation-panel")).toBeNull();
    expect(screen.queryByTestId("explanation-toggle")).toBeNull();

    const event = new KeyboardEvent("keydown", { key: "r", bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);

    expect(screen.queryByTestId("explanation-panel")).toBeNull();
    expect(screen.queryByTestId("explanation-toggle")).toBeNull();
    // Клавиша не обработана — экзамен её не перехватывает.
    expect(event.defaultPrevented).toBe(false);
  });
});

describe("горячие клавиши: пропуск (S)", () => {
  it("в тренировке S листает дальше, как кнопка «Пропустить»", () => {
    const page = makePage();
    render(<PreparationRunner page={page} />);

    fireEvent.keyDown(document.body, { key: "s" });

    expect(page.next).toHaveBeenCalledTimes(1);
    expect(page.answer).not.toHaveBeenCalled();
  });

  it("«ы» в русской раскладке пропускает так же, как S", () => {
    const page = makePage();
    render(<PreparationRunner page={page} />);

    fireEvent.keyDown(document.body, { key: "ы" });

    expect(page.next).toHaveBeenCalledTimes(1);
  });

  it("не срабатывает в поле ответа", () => {
    const page = makePage({ q: openQuestion });
    render(<PreparationRunner page={page} />);

    const field = screen.getByPlaceholderText(/Введите свой ответ/) as HTMLTextAreaElement;
    fireEvent.keyDown(field, { key: "s" });

    expect(page.next).not.toHaveBeenCalled();
  });

  it("в экзамене не пропускает вопрос и не перехватывает клавишу", () => {
    const page = makePage({ experience: "exam" });
    render(<PreparationRunner page={page} />);

    const event = new KeyboardEvent("keydown", { key: "s", bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);

    expect(page.next).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("после проверки ответа S уже не пропускает", () => {
    const page = makePage({ checked: { q1: true } });
    render(<PreparationRunner page={page} />);

    fireEvent.keyDown(document.body, { key: "s" });

    expect(page.next).not.toHaveBeenCalled();
  });

  it("без onSkip клавиша остаётся браузеру", () => {
    renderHook(() => useTestHotkeys({ onSkip: undefined }));

    const event = new KeyboardEvent("keydown", { key: "s", bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });
});

describe("подсказка по клавиатуре", () => {
  it("в тренировке перечисляет все четыре клавиши", () => {
    render(<PreparationRunner page={makePage()} />);
    expect(screen.getByTestId("hotkey-hints").textContent).toBe("1–5 выбор · Enter дальше · S пропустить · R разбор");
  });

  it("в экзамене не обещает разбор и пропуск", () => {
    render(<PreparationRunner page={makePage({ experience: "exam" })} />);
    expect(screen.getByTestId("hotkey-hints").textContent).toBe("1–5 выбор · Enter дальше");
  });
});
