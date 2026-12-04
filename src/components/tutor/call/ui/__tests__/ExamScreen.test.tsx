import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import type { ExamController, ExamVerdict } from "../exam";
import {
  FEEDBACK_LIMIT,
  clampBySentences,
  examSummary,
  phaseView,
  questionProgress,
  verdictView,
} from "../exam";
import { ExamScreen } from "../ExamScreen";

function makeExam(overrides: Partial<ExamController> = {}): ExamController {
  return {
    question: {
      number: 3,
      total: 21,
      text: "Что такое реверберация возбуждения?",
      section: "ЦНС",
    },
    phase: "asking",
    mode: "stream",
    turns: [],
    verdict: null,
    feedback: null,
    hintText: null,
    interim: "",
    recording: false,
    answered: false,
    results: [],
    done: false,
    answer: vi.fn(),
    next: vi.fn(),
    repeat: vi.fn(),
    hint: vi.fn(),
    stop: vi.fn(),
    restart: vi.fn(),
    ...overrides,
  };
}

function renderExam(exam: ExamController, onClose = vi.fn()) {
  return { exam, onClose, ...render(<ExamScreen exam={exam} onClose={onClose} hint="Коллоквиум · ЦНС" />) };
}

function result(number: number, verdict: ExamVerdict) {
  return { number, question: "Вопрос " + number, verdict };
}

describe("ExamScreen: статусы", () => {
  it.each([
    ["asking", "Читаю вопрос"],
    ["listening", "Слушаю"],
    ["checking", "Проверяю"],
    ["speaking", "Говорю"],
  ] as const)("фаза %s подписана словами", (phase, label) => {
    renderExam(makeExam({ phase }));
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(label);
    expect(status).toHaveAttribute("aria-live", "polite");
  });

  it("каждая фаза отдаёт свой тон", () => {
    expect(phaseView("listening").tone).toBe("ok");
    expect(phaseView("checking").tone).toBe("pending");
    expect(phaseView("asking").tone).toBe("info");
    expect(phaseView("speaking").tone).toBe("info");
  });

  it("в stream-режиме слушание показано индикатором, а не кнопкой ответа", () => {
    renderExam(makeExam({ mode: "stream", phase: "listening" }));
    expect(screen.getByTestId("exam-listening")).toHaveTextContent("Слушаю непрерывно");
    expect(screen.queryByTestId("exam-answer")).toBeNull();
  });

  it("в record-режиме есть главная кнопка «Ответить» и она зовёт answer", () => {
    const exam = makeExam({ mode: "record" });
    renderExam(exam);
    const answer = screen.getByTestId("exam-answer");
    expect(answer).toHaveAccessibleName("Ответить");
    fireEvent.click(answer);
    expect(exam.answer).toHaveBeenCalledTimes(1);
  });
});

describe("ExamScreen: карточка вопроса", () => {
  it("показывает номер вопроса", () => {
    renderExam(makeExam());
    expect(screen.getByTestId("exam-progress")).toHaveTextContent("Вопрос 3 из 21");
    expect(screen.getByTestId("exam-question")).toHaveTextContent("реверберация возбуждения");
  });

  it("длинный вопрос режется и раскрывается кнопкой", () => {
    const exam = makeExam({
      question: { number: 1, total: 21, text: "Длинный вопрос. ".repeat(40) },
    });
    renderExam(exam);
    const text = screen.getByTestId("exam-question");
    expect(text.className).toContain("line-clamp-6");

    const toggle = screen.getByTestId("exam-toggle-question");
    expect(toggle).toHaveTextContent("Показать полностью");
    fireEvent.click(toggle);
    expect(screen.getByTestId("exam-question").className).not.toContain("line-clamp-6");
    expect(screen.getByTestId("exam-toggle-question")).toHaveTextContent("Свернуть");
  });

  it("короткий вопрос не предлагает раскрытие", () => {
    renderExam(makeExam());
    expect(screen.queryByTestId("exam-toggle-question")).toBeNull();
  });
});

describe("ExamScreen: вердикт", () => {
  it.each([
    ["correct", "Верно", "ok", "--status-ok-fg"],
    ["partial", "Почти", "warn", "--status-warn-fg"],
    ["incorrect", "Неверно", "critical", "--status-critical-fg"],
  ] as const)("вердикт %s показан словом «%s» и своим цветом", (verdict, label, tone, token) => {
    renderExam(makeExam({ phase: "speaking", verdict }));
    const badge = screen.getByTestId("exam-verdict");
    expect(badge).toHaveTextContent(label);
    expect(badge).toHaveAttribute("data-verdict", verdict);
    expect(badge).toHaveAttribute("data-tone", tone);
    expect(badge.className).toContain(token);
  });

  it("без вердикта бейджа нет", () => {
    renderExam(makeExam({ verdict: null }));
    expect(screen.queryByTestId("exam-verdict")).toBeNull();
  });

  it("сбой проверки — не «неверно», а нейтральное «Не расслышал»", () => {
    renderExam(makeExam({ verdict: "unsure" }));
    const badge = screen.getByTestId("exam-verdict");
    expect(badge).toHaveTextContent("Не расслышал");
    expect(badge).toHaveAttribute("data-tone", "neutral");
    expect(verdictView("bogus" as ExamVerdict)).toBeNull();
  });
});

describe("ExamScreen: кнопки", () => {
  it("«Повторить вопрос» зовёт repeat", () => {
    const exam = makeExam();
    renderExam(exam);
    fireEvent.click(screen.getByTestId("exam-repeat"));
    expect(exam.repeat).toHaveBeenCalledTimes(1);
  });

  it("«Подсказка» зовёт hint", () => {
    const exam = makeExam();
    renderExam(exam);
    fireEvent.click(screen.getByTestId("exam-hint"));
    expect(exam.hint).toHaveBeenCalledTimes(1);
  });

  it("«Завершить» зовёт stop", () => {
    const exam = makeExam();
    renderExam(exam);
    fireEvent.click(screen.getByTestId("exam-stop"));
    expect(exam.stop).toHaveBeenCalledTimes(1);
  });

  it("«Дальше» зовёт next, но доступна только после вердикта", () => {
    const pending = makeExam({ verdict: null });
    const { unmount } = render(<ExamScreen exam={pending} onClose={vi.fn()} />);
    expect(screen.getByTestId("exam-next")).toBeDisabled();
    expect(pending.next).not.toHaveBeenCalled();
    unmount();

    const exam = makeExam({ verdict: "correct" });
    renderExam(exam);
    const next = screen.getByTestId("exam-next");
    expect(next).toBeEnabled();
    fireEvent.click(next);
    expect(exam.next).toHaveBeenCalledTimes(1);
  });

  it("все кнопки не ниже 44 px", () => {
    renderExam(makeExam({ verdict: "correct" }));
    for (const testId of ["exam-next", "exam-repeat", "exam-hint", "exam-stop", "exam-listening"]) {
      expect(screen.getByTestId(testId).className).toContain("min-h-[44px]");
    }
  });

  it("кнопка подсказки показывает текст, когда движок его отдал", () => {
    renderExam(makeExam({ hintText: "реверберация" }));
    expect(screen.getByTestId("exam-hint-text")).toHaveTextContent("реверберация");
  });
});

describe("ExamScreen: лента", () => {
  it("подписывает реплики только двумя ролями", () => {
    renderExam(makeExam({
      turns: [
        { id: "1", role: "examiner", text: "Вопрос третий. Что такое реверберация?" },
        { id: "2", role: "student", text: "Циркуляция сигнала по кольцу нейронов." },
      ],
    }));
    expect(screen.getByRole("log")).toHaveTextContent("Экзаменатор");
    expect(screen.getByRole("log")).toHaveTextContent("Вы");
  });

  it("длинная обратная связь режется по предложениям в пределах 180 знаков", () => {
    const long = "Верно, но не хватает главного: циркуляция по кольцу нейронов поддерживает сигнал. ".repeat(6);
    renderExam(makeExam({ turns: [{ id: "1", role: "examiner", text: long }] }));
    const shown = screen.getByRole("log").querySelectorAll("p")[0].textContent ?? "";
    expect(shown.length).toBeLessThanOrEqual(FEEDBACK_LIMIT);
    expect(shown.endsWith(".")).toBe(true);
  });
});

describe("ExamScreen: финальный экран", () => {
  const results = [
    ...Array.from({ length: 12 }, (_, index) => result(index + 1, "correct")),
    result(13, "incorrect"),
    result(14, "partial"),
    result(15, "unsure"),
  ];

  it("считает верно и показывает неверные номера", () => {
    renderExam(makeExam({ done: true, results, question: { number: 15, total: 15, text: "Итог" } }));
    expect(screen.getByTestId("exam-summary")).toHaveTextContent("Готово: 12 из 15 верно");
    const wrong = screen.getByTestId("exam-wrong-list");
    expect(wrong).toHaveTextContent("Вопрос 13");
    expect(wrong).toHaveTextContent("Вопрос 14");
    expect(wrong).toHaveTextContent("Вопрос 15");
    expect(wrong).not.toHaveTextContent("Вопрос 12");
  });

  it("«Пройти ещё раз» зовёт restart, «Вернуться к вопросам» — onClose", () => {
    const exam = makeExam({ done: true, results });
    const onClose = vi.fn();
    render(<ExamScreen exam={exam} onClose={onClose} />);
    fireEvent.click(screen.getByTestId("exam-restart"));
    expect(exam.restart).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("exam-back"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("без ошибок список не рисуется", () => {
    const exam = makeExam({ done: true, results: [result(1, "correct")], question: { number: 1, total: 1, text: "Итог" } });
    renderExam(exam);
    expect(screen.getByTestId("exam-summary")).toHaveTextContent("Готово: 1 из 1 верно");
    expect(screen.queryByTestId("exam-wrong-list")).toBeNull();
  });
});

describe("ExamScreen: a11y", () => {
  it("закрывается по Escape", () => {
    const onClose = vi.fn();
    render(<ExamScreen exam={makeExam()} onClose={onClose} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("диалог назван заголовком и связан с подзаголовком", () => {
    render(<ExamScreen exam={makeExam()} onClose={vi.fn()} hint="Коллоквиум · ЦНС" />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAccessibleName("Экзаменатор");
    expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
  });
});

describe("ExamScreen: совместимость с `useOralExam`", () => {
  const engine = (overrides: Record<string, unknown> = {}) => ({
    state: "listening" as const,
    current: { id: "q3", text: "Что такое реверберация возбуждения?", section: "ЦНС" },
    index: 2,
    total: 21,
    history: [],
    interim: "",
    mode: "stream" as const,
    recording: false,
    start: vi.fn(),
    next: vi.fn(),
    repeat: vi.fn(),
    hint: vi.fn(),
    stop: vi.fn(),
    startTurn: vi.fn(async () => {}),
    stopTurn: vi.fn(),
    ...overrides,
  });

  it("читает current/index/total и показывает номер вопроса", () => {
    render(<ExamScreen exam={engine()} onClose={vi.fn()} />);
    expect(screen.getByTestId("exam-progress")).toHaveTextContent("Вопрос 3 из 21");
    expect(screen.getByTestId("exam-question")).toHaveTextContent("реверберация возбуждения");
    expect(screen.getByRole("status")).toHaveTextContent("Слушаю");
    expect(screen.queryByTestId("exam-answer")).toBeNull();
  });

  it("state=done собирает итог из history", () => {
    const history = Array.from({ length: 15 }, (_, index) => ({
      id: "q" + (index + 1),
      verdict: index < 12 ? "correct" : "incorrect",
      feedback: "",
    }));
    render(<ExamScreen exam={engine({ state: "done", total: 15, history })} onClose={vi.fn()} />);
    expect(screen.getByTestId("exam-summary")).toHaveTextContent("Готово: 12 из 15 верно");
    expect(screen.getByTestId("exam-wrong-list")).toHaveTextContent("Вопрос 13");
  });

  it("record-режим берёт startTurn/stopTurn движка", () => {
    const stopTurn = vi.fn();
    render(<ExamScreen exam={engine({ mode: "record", recording: true, stopTurn })} onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("exam-answer"));
    expect(stopTurn).toHaveBeenCalledTimes(1);
  });
});

describe("exam.ts: хелперы", () => {
  it("clampBySentences не режет посреди предложения", () => {
    const text = "Первое предложение короткое. Второе предложение тоже короткое. " + "Третье очень длинное ".repeat(20);
    const clamped = clampBySentences(text);
    expect(clamped.length).toBeLessThanOrEqual(FEEDBACK_LIMIT);
    expect(clamped.endsWith(".")).toBe(true);
    expect(clampBySentences("Коротко.")).toBe("Коротко.");
    expect(clampBySentences("")).toBe("");
  });

  it("clampBySentences режет по слову, если первое предложение длиннее лимита", () => {
    const clamped = clampBySentences("слово ".repeat(100).trim(), 40);
    expect(clamped.length).toBeLessThanOrEqual(40);
    expect(clamped.endsWith("…")).toBe(true);
  });

  it("examSummary считает только correct", () => {
    const summary = examSummary([result(1, "correct"), result(2, "partial"), result(3, "unsure")], 3);
    expect(summary.correct).toBe(1);
    expect(summary.total).toBe(3);
    expect(summary.wrong.map((item) => item.number)).toEqual([2, 3]);
    expect(summary.text).toBe("Готово: 1 из 3 верно");
  });

  it("examSummary не занижает total относительно числа ответов", () => {
    expect(examSummary([result(1, "correct"), result(2, "correct")], 0).total).toBe(2);
    expect(examSummary(null, 15).text).toBe("Готово: 0 из 15 верно");
  });

  it("questionProgress защищён от нулей", () => {
    expect(questionProgress({ number: 3, total: 21 })).toBe("Вопрос 3 из 21");
    expect(questionProgress({ number: 0, total: 0 })).toBe("Вопрос 1 из 1");
    expect(questionProgress({ number: 30, total: 21 })).toBe("Вопрос 21 из 21");
  });
});
