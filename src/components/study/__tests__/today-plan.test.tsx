import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TodayPlan } from "@/components/study/TodayPlan";
import {
  buildStudyPlanRows,
  reasonForQuestion,
  type StudyMastery,
} from "@/lib/study/mastery-plan";

/**
 * «План отработки» на /study — не список «что учить», а трек исправления:
 * строка = слабое место из последнего полного теста, с причиной и действием.
 * Данные приходят из GET /progress/mastery, поэтому в тестах отдаём их пропом:
 * компонент не ходит в сеть.
 */
function mastery(patch: Partial<StudyMastery> = {}): StudyMastery {
  return {
    source_kind: "full_test",
    since: "2026-12-04T10:00:00.000Z",
    subject: { id: "s-1", slug: "histology", name: "Гистология" },
    source_test: { id: "test-1", title: "Полный тест", percent: 72, questions: 40 },
    topics: [],
    queue: [],
    ...patch,
  };
}

describe("TodayPlan: строки трека отработки", () => {
  it("сортирует по числу ошибок, а не по порядку тем", () => {
    const data = mastery({
      queue: [
        { question_id: "q-1", prompt: "Эпителий", wrong: 1, streak: 0, days_since: 2 },
        { question_id: "q-2", prompt: "Тромбоциты", wrong: 5, streak: 0, days_since: 9 },
        { question_id: "q-3", prompt: "Синапс", wrong: 2, streak: 0, days_since: 12 },
      ],
    });
    render(<TodayPlan mastery={data} />);

    const text = document.body.textContent || "";
    // Первой идёт тема с пятью ошибками, последней — с одной.
    expect(text.indexOf("Тромбоциты")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("Тромбоциты")).toBeLessThan(text.indexOf("Синапс"));
    expect(text.indexOf("Синапс")).toBeLessThan(text.indexOf("Эпителий"));
  });

  it("объясняет причину: «ошибся 5 раз → отработка»", () => {
    render(<TodayPlan mastery={mastery({ queue: [{ question_id: "q-1", prompt: "Тромбоциты", wrong: 5, streak: 0 }] })} />);
    expect(screen.getByText("ошибся 5 раз → отработка")).toBeInTheDocument();
  });

  it("показывает незавершённую серию верных", () => {
    render(<TodayPlan mastery={mastery({ queue: [{ question_id: "q-1", prompt: "Синапс", wrong: 2, streak: 1 }] })} />);
    expect(screen.getByText("ошибся 2 раза, серия 1 из 2 → отработка")).toBeInTheDocument();
  });

  it("не выдумывает ошибку, если вопрос ещё не отвечен", () => {
    expect(reasonForQuestion({ wrong: 0, streak: 0 })).toBe("не отвечен после полного теста → отработка");
  });

  it("показывает уровень освоения вопроса из статистики очереди (У-800)", () => {
    render(
      <TodayPlan
        mastery={mastery({ queue: [{ question_id: "q-1", prompt: "Тромбоциты", wrong: 1, correct: 3, streak: 3 }] })}
      />,
    );
    const pill = screen.getByTestId("level-pill");
    expect(pill.textContent).toContain("Уровень: воспроизведение");
    expect(pill.textContent).toContain("→ свободный ответ");
    expect(pill.getAttribute("title")).toBe("3 верных подряд — можно без вариантов");
  });

  it("уровень без верных ответов — узнавание, а не выдуманное владение", () => {
    render(<TodayPlan mastery={mastery({ queue: [{ question_id: "q-1", prompt: "Тромбоциты", wrong: 5, streak: 0 }] })} />);
    expect(screen.getByTestId("level-pill").textContent).toContain("Уровень: узнавание");
  });
});

describe("TodayPlan: действие по типу места", () => {
  it("вопрос с темой ведёт на тест по теме", () => {
    render(<TodayPlan mastery={mastery({ queue: [{ question_id: "q-1", prompt: "Тромбоциты", wrong: 3, streak: 0, topic_id: "topic-9" }] })} />);
    const link = screen.getByRole("link", { name: /Отработать: Тромбоциты/ });
    expect(link).toHaveAttribute("href", "/subjects/histology?tab=tests&topic=topic-9&start=1");
  });

  it("вопрос без темы ведёт на тесты предмета", () => {
    render(<TodayPlan mastery={mastery({ queue: [{ question_id: "q-1", prompt: "Тромбоциты", wrong: 3, streak: 0 }] })} />);
    const link = screen.getByRole("link", { name: /Прогнать тест: Тромбоциты/ });
    expect(link).toHaveAttribute("href", "/subjects/histology?tab=tests");
  });

  it("без предмета ведёт в общий список тестов", () => {
    render(<TodayPlan mastery={mastery({ subject: null, queue: [{ question_id: "q-1", prompt: "Тромбоциты", wrong: 3, streak: 0, topic_id: "topic-9" }] })} />);
    const link = screen.getByRole("link", { name: /К тестам: Тромбоциты/ });
    expect(link).toHaveAttribute("href", "/tests");
  });
});

describe("TodayPlan: fallback без полного теста", () => {
  it("одна честная строка «Пройди полный тест по предмету»", () => {
    render(<TodayPlan mastery={{ source_kind: "none", queue: [], topics: [] }} />);
    expect(screen.getByText("Пройди полный тест по предмету")).toBeInTheDocument();
    expect(screen.getByText("он покажет, что чинить")).toBeInTheDocument();
    expect(screen.getByText("полного теста ещё не было")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /К тестам: Пройди полный тест/ })).toHaveAttribute("href", "/tests");
    // Слабых мест нет — выдуманных строк тоже.
    expect(screen.queryAllByRole("listitem")).toHaveLength(1);
  });

  it("неполная попытка не выдаётся за полный тест", () => {
    const rows = buildStudyPlanRows({ source_kind: "latest_attempt", queue: [], topics: [] });
    expect(rows.fallback).toBe(true);
    expect(rows.open[0].reason).toContain("не полной");
  });
});

describe("TodayPlan: закрытые места", () => {
  it("полный тест без слабых мест — «закрыто», а не «пройди тест заново»", () => {
    render(
      <TodayPlan
        mastery={mastery({
          source_kind: "full_test",
          source_test: { id: "test-1", title: "Полный тест", percent: 90, questions: 40 },
          queue: [],
          topics: [],
        })}
      />,
    );
    expect(screen.getByText("тест пройден на 90% → закрыто ✓")).toBeInTheDocument();
    expect(screen.queryByText("Пройди полный тест по предмету")).not.toBeInTheDocument();
  });

  it("место с серией верных уходит в «Закрыто ✓», а не в план", () => {
    render(
      <TodayPlan
        mastery={mastery({
          source_kind: "full_test",
          queue: [],
          topics: [{ topic_id: "topic-3", title: "Нервная ткань", closed: 2, questions_in_source: 5 }],
        })}
      />,
    );
    expect(screen.getByText(/Закрыто ✓ · 1/)).toBeInTheDocument();
    expect(screen.getByText("закрыто 2 из 5 вопросов ✓")).toBeInTheDocument();
    expect(screen.queryByText("Пройди полный тест по предмету")).not.toBeInTheDocument();
  });
});
