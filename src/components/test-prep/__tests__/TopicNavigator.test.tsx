import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TopicNavigator } from "@/components/test-prep/TopicNavigator";
import type { PreparationController } from "@/components/test-prep/usePreparation";
import { groupQuestionsByTopic, topicPosition } from "@/lib/question-topics";

const questions = [
  { id: "q1", topic_title: "Строение атома" },
  { id: "q2", topic_title: "Строение атома" },
  { id: "q3", topic_title: "Химическая связь" },
];

function page(overrides: Partial<Record<string, unknown>> = {}) {
  const groups = groupQuestionsByTopic(questions);
  const idx = Number(overrides.idx ?? 0);
  return {
    questions,
    topicGroups: groups,
    topicAt: topicPosition(groups, idx),
    idx,
    setIdx: vi.fn(),
    checked: {},
    ...overrides,
  } as unknown as PreparationController;
}

describe("TopicNavigator: темы вместо сетки из сотен номеров", () => {
  it("показывает текущую тему и прогресс по вопросам", () => {
    render(<TopicNavigator page={page()} />);
    expect(screen.getByText("Тема 1 из 2")).toBeInTheDocument();
    expect(screen.getByText(/0 из 3 отвечено/)).toBeInTheDocument();
    expect(screen.getByText("1. Строение атома")).toBeInTheDocument();
    expect(screen.getByText("2. Химическая связь")).toBeInTheDocument();
  });

  it("клик по теме ведёт к первому неотвеченному вопросу темы", () => {
    const setIdx = vi.fn();
    render(<TopicNavigator page={page({ setIdx, checked: { q1: true } })} />);

    fireEvent.click(screen.getByText("1. Строение атома"));
    expect(setIdx).toHaveBeenCalledWith(1);
  });

  it("раскрывает вопросы темы и переходит по номеру", () => {
    const setIdx = vi.fn();
    render(<TopicNavigator page={page({ setIdx })} />);

    // Текущая тема раскрыта сразу: номера её вопросов видны.
    expect(screen.getByRole("button", { name: "Вопрос 1" })).toBeInTheDocument();

    // Вторая тема свёрнута — раскрываем шевроном.
    fireEvent.click(screen.getByRole("button", { name: /Показать вопросы темы «Химическая связь»/ }));
    fireEvent.click(screen.getByRole("button", { name: "Вопрос 3" }));
    expect(setIdx).toHaveBeenCalledWith(2);
  });

  it("отвеченные вопросы помечены в раскрытой теме", () => {
    render(<TopicNavigator page={page({ checked: { q1: true, q2: true } })} />);
    expect(screen.getByRole("button", { name: "Вопрос 1 (отвечен)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Вопрос 2 (отвечен)" })).toBeInTheDocument();
  });
});
