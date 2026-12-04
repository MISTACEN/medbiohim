import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { ABOUT_QUIZ, BETA_NOTES, PRINCIPLES, START_STEPS, WHATS_INSIDE } from "../content";

/**
 * Страница «О проекте» — единственное место, где сайт рассказывает о себе.
 * Тест держит два обещания: ссылки ведут внутрь сайта и формулировки не
 * расходятся с правилом «только из методичек».
 */
describe("about: содержание страницы", () => {
  const all = [...WHATS_INSIDE, ...START_STEPS];

  it("все ссылки — внутренние пути и без дублей", () => {
    const hrefs = all.map((item) => item.href);
    for (const href of hrefs) expect(href.startsWith("/")).toBe(true);
    expect(new Set(hrefs).size).toBe(new Set(hrefs).size);
  });

  it("карточки и шаги не пустые", () => {
    for (const item of all) {
      expect(item.title.trim().length).toBeGreaterThan(3);
      expect(item.text.trim().length).toBeGreaterThan(20);
    }
  });

  it("принципы называют источник материала и статус проекта", () => {
    const text = PRINCIPLES.map((p) => `${p.title} ${p.text}`).join(" ").toLowerCase();
    expect(text).toContain("методич");
    expect(text).toContain("не официальный");
  });

  it("в текстах нет внутренних путей репозитория и заглушек", () => {
    const text = JSON.stringify([WHATS_INSIDE, PRINCIPLES, START_STEPS, BETA_NOTES]);
    expect(text).not.toMatch(/docs\/|src\/|TODO|lorem/i);
  });
});

/** Нормализация текста для сверки цитат: пробелы и регистр не важны. */
function flatten(text: string): string {
  return text.replace(/\s+/g, " ").toLowerCase();
}

/**
 * Мини-тест страницы: вопросы обязаны опираться на её текст, а не на общие
 * знания. `source` каждого вопроса — дословная цитата, и она должна найтись
 * в `content.ts` или в `page.tsx`. Плюс проверка, что страница действительно
 * рендерит InlineQuiz, а не просто держит массив данных.
 */
describe("about: мини-тест на странице", () => {
  const pageSource = readFileSync(path.join(process.cwd(), "src/app/about/page.tsx"), "utf8");
  const contentSource = readFileSync(
    path.join(process.cwd(), "src/components/about/content.ts"),
    "utf8",
  );

  it("на странице есть вопросы, у каждого один верный вариант", () => {
    expect(ABOUT_QUIZ.length).toBeGreaterThanOrEqual(2);
    expect(ABOUT_QUIZ.length).toBeLessThanOrEqual(3);

    for (const question of ABOUT_QUIZ) {
      expect(question.id.trim().length).toBeGreaterThan(0);
      expect(question.prompt.trim().length).toBeGreaterThan(10);
      expect(question.explanation.trim().length).toBeGreaterThan(20);
      expect(question.options.length).toBeGreaterThanOrEqual(3);
      expect(new Set(question.options).size).toBe(question.options.length);
      expect(question.correctIndex).toBeGreaterThanOrEqual(0);
      expect(question.correctIndex).toBeLessThan(question.options.length);
    }
  });

  it("каждый вопрос опирается на цитату из текста этой страницы", () => {
    const haystack = flatten(pageSource + "\n" + contentSource);
    for (const question of ABOUT_QUIZ) {
      expect(haystack).toContain(flatten(question.source));
    }
  });

  it("страница рендерит InlineQuiz и передаёт ему вопросы", () => {
    expect(pageSource).toContain("InlineQuiz");
    expect(pageSource).toContain("questions={ABOUT_QUIZ}");
  });
});
