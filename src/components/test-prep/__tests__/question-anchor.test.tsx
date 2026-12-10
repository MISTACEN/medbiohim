import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  QUESTION_ANCHOR_OFFSET,
  questionScrollTarget,
  scrollToQuestionAnchor,
  useQuestionAnchor,
} from "@/components/test-prep/question-anchor";

/**
 * Переход между вопросами на телефоне.
 *
 * Замер 390×844 на проде: после тапа «Следующий» страница оставалась на
 * scrollY 392, и строка «Вопрос 3 из 10» нового вопроса оказывалась на 32–72 px
 * — под липкой шапкой прохождения (8–68 px). Студент видел середину карточки.
 *
 * jsdom не считает геометрию: getBoundingClientRect возвращает нули. Поэтому
 * проверяем ровно то, что поддаётся проверке — арифметику цели прокрутки и то,
 * что эффект её применяет при смене вопроса. Сама геометрия (шапка 8–68,
 * карточка 32–72, scrollY 392) замерена в браузере и записана в отчёте.
 */

function Probe({ id }: { id: string }) {
  useQuestionAnchor(id);
  return <div data-question-anchor="" />;
}

describe("question-anchor: цель прокрутки", () => {
  it("начало вопроса уже под шапкой — не двигаем страницу", () => {
    // Карточка на 429 px при прокрутке 0: верх карточки ниже шапки.
    expect(questionScrollTarget(429, 0)).toBeNull();
    expect(questionScrollTarget(QUESTION_ANCHOR_OFFSET, 0)).toBeNull();
  });

  it("карточка ушла под шапку — поднимаем ровно на перекрытие", () => {
    // Замер: cardTop 32, scrollY 392 → 392 - (76 - 32) = 348.
    expect(questionScrollTarget(32, 392)).toBe(348);
    expect(questionScrollTarget(-176, 600)).toBe(348);
  });

  it("выше начала страницы не уходим", () => {
    expect(questionScrollTarget(0, 0)).toBe(0);
    expect(questionScrollTarget(60, 10)).toBe(0);
  });

  it("нечисловая геометрия — прокрутки нет", () => {
    expect(questionScrollTarget(Number.NaN, 100)).toBeNull();
    expect(questionScrollTarget(10, Number.NaN)).toBeNull();
  });
});

describe("question-anchor: прокрутка по DOM", () => {
  const originalRect = HTMLElement.prototype.getBoundingClientRect;
  let scrollSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    HTMLElement.prototype.getBoundingClientRect = () =>
      ({ top: 32, bottom: 775, left: 0, right: 366, width: 366, height: 743, x: 0, y: 32, toJSON: () => ({}) }) as DOMRect;
    Object.defineProperty(window, "scrollY", { value: 392, writable: true, configurable: true });
    scrollSpy = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  });

  afterEach(() => {
    HTMLElement.prototype.getBoundingClientRect = originalRect;
    scrollSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it("scrollToQuestionAnchor ставит начало вопроса под шапку", () => {
    const card = document.createElement("div");
    card.setAttribute("data-question-anchor", "");
    document.body.appendChild(card);

    scrollToQuestionAnchor();

    expect(scrollSpy).toHaveBeenCalledWith({ top: 348, behavior: "instant" });
    card.remove();
  });

  it("карточка без вёрстки (нулевая высота) не двигает страницу", () => {
    HTMLElement.prototype.getBoundingClientRect = () =>
      ({ top: 32, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    const card = document.createElement("div");
    card.setAttribute("data-question-anchor", "");
    document.body.appendChild(card);

    scrollToQuestionAnchor();

    expect(scrollSpy).not.toHaveBeenCalled();
    card.remove();
  });

  it("нет карточки в DOM — тихо выходим, без исключения", () => {
    expect(() => scrollToQuestionAnchor("[data-missing-anchor]")).not.toThrow();
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  it("хук срабатывает на смену вопроса", () => {
    const { rerender } = render(<Probe id="q-1" />);
    expect(scrollSpy).toHaveBeenCalledTimes(1);
    expect(scrollSpy).toHaveBeenLastCalledWith({ top: 348, behavior: "instant" });

    rerender(<Probe id="q-2" />);
    expect(scrollSpy).toHaveBeenCalledTimes(2);
  });
});