import { readFileSync } from "node:fs";
import { join } from "node:path";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StudyAiCards } from "@/components/study/StudyAiCards";

/**
 * B-201 (У-226): на телефоне ИИ-карточки `/study` обрезались.
 * Тест держит три вещи: одна колонка до lg, `min-w-0` у слотов (иначе
 * длинный ответ растягивает колонку шире экрана) и перенос слов в ответах.
 */

const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), "utf8");

describe("StudyAiCards", () => {
  it("обе карточки на месте, сетка одна колонка до lg", () => {
    render(
      <StudyAiCards exam={<p>Агент к экзамену</p>} assistant={<p>Спросить ассистента</p>} />,
    );

    const exam = screen.getByText("Агент к экзамену");
    const assistant = screen.getByText("Спросить ассистента");
    expect(exam).toBeInTheDocument();
    expect(assistant).toBeInTheDocument();

    const grid = exam.closest("div.grid") as HTMLElement;
    expect(grid.className).toContain("grid-cols-1");
    expect(grid.className).toContain("lg:grid-cols-2");
    expect(grid.className).toContain("min-w-0");
  });

  it("у каждого слота min-w-0 — длинный ответ не растягивает колонку", () => {
    render(<StudyAiCards exam={<p>Агент</p>} assistant={<p>Ассистент</p>} />);
    expect(screen.getByText("Агент").parentElement?.className).toContain("min-w-0");
    expect(screen.getByText("Ассистент").parentElement?.className).toContain("min-w-0");
  });

  it("страница использует обёртку, а не старую сетку без min-w-0", () => {
    const page = read("src", "app", "study", "page.tsx");
    expect(page).toContain("<StudyAiCards exam={hub.ready ? <ExamAgentLazy /> : null} assistant={<StudyAssistantLazy />} />");
    expect(page).not.toContain("grid gap-5 lg:grid-cols-2 lg:items-start");
  });

  it("ответы ИИ переносят длинные слова", () => {
    const assistant = read("src", "components", "study", "StudyAssistant.tsx");
    expect(assistant).toMatch(/whitespace-pre-wrap break-words/);
    const exam = read("src", "components", "study", "ExamAgent.tsx");
    expect(exam).toMatch(/whitespace-pre-line break-words/);
  });
});
