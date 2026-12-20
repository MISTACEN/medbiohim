import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PreparationRunner } from "@/components/test-prep/PreparationRunner";
import type { PreparationController } from "@/components/test-prep/usePreparation";

/**
 * У-080: рисунок в разборе (`questions.explanation`, движок AnswerVerdict).
 *
 * Рисунок ключа нужен там, где эталон — картинка (3.1:48–50, проекции
 * Ньюмена): в `media` его прикрепить нельзя, `media` показывается вместе с
 * условием и раскрывает ответ. Поэтому `![подпись](адрес)` в тексте разбора
 * рендерится картинкой, а без такой строки разбор выглядит как раньше.
 */

const explanationWithImage =
  "В ключе ответ дан рисунком — проекции Ньюмена для заданий 48–50.\n" +
  "![Ответы к заданиям 48–50](library/chem-methodichka/m1-p115-otv48.webp)\n" +
  "В каждой строке своя проекционная формула.";

function makePage(explanation: string | null) {
  const question = {
    id: "q1",
    text: "Нарисуйте проекционную формулу скошенной конформации бутана.",
    is_closed: true,
    options: [
      { key: "А", label: "Первый" },
      { key: "Б", label: "Второй" },
    ],
    answer: "А",
    explanation,
  };
  const questions = [question];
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
    answers: { q1: JSON.stringify(["А"]) },
    checked: { q1: true },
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
  };
  return page as unknown as PreparationController;
}

describe("У-080: рисунок в разборе", () => {
  it("`![подпись](адрес)` в explanation рендерится картинкой из библиотеки", () => {
    render(<PreparationRunner page={makePage(explanationWithImage)} />);

    const panel = screen.getByTestId("explanation-panel");
    const figure = screen.getByTestId("explanation-figure");
    expect(panel.contains(figure)).toBe(true);

    const img = screen.getByAltText("Ответы к заданиям 48–50") as HTMLImageElement;
    // next/image собирает srcset через оптимизатор, но путь картинки в адресе сохраняется.
    expect(img.getAttribute("src")).toContain("m1-p115-otv48.webp");
    expect(img.getAttribute("src")).not.toContain("javascript:");
    // Подпись — в figcaption, текст до и после картинки остался на месте.
    expect(figure.textContent).toContain("Ответы к заданиям 48–50");
    expect(panel.textContent).toContain("В ключе ответ дан рисунком");
    expect(panel.textContent).toContain("В каждой строке своя проекционная формула.");
    // Сырой markdown-строки в разборе не видно.
    expect(panel.textContent).not.toContain("![");
  });

  it("разбор без картинки рендерится как раньше: текстом, без рисунка", () => {
    render(<PreparationRunner page={makePage("Проекция Ньюмена: связи под углом 60°.")} />);

    const panel = screen.getByTestId("explanation-panel");
    expect(panel.textContent).toContain("Проекция Ньюмена");
    expect(screen.queryByTestId("explanation-figure")).toBeNull();
    expect(panel.querySelector("img")).toBeNull();
  });

  it("недопустимый адрес картинки не превращается в img (XSS/чужой хост)", () => {
    for (const bad of [
      "![x](javascript:alert(1))",
      "![x](https://evil.example/x.png)",
      "![x](//evil.example/x.png)",
      "![x](/library/../../.env)",
      "![x](data:image/svg+xml;base64,AAAA)",
    ]) {
      const { container, unmount } = render(
        <PreparationRunner page={makePage(`Ключ: ${bad}`)} />,
      );
      expect(container.querySelector("img"), bad).toBeNull();
      expect(screen.queryByTestId("explanation-figure")).toBeNull();
      // Строка остаётся видимым текстом, а не исчезает вместе с куском разбора.
      expect(screen.getByTestId("explanation-panel").textContent).toContain(bad);
      unmount();
    }
  });
});
