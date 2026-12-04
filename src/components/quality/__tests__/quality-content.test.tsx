import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { FLOW, PRINCIPLES, QUALITY_QUIZ, REPORT } from "../content";

/**
 * Страница про качество обещает конкретный процесс. Тест держит три вещи:
 * эталон берётся из методички, пустой ответ честнее догадки, жалоба имеет
 * понятный путь.
 */
describe("quality: содержание страницы", () => {
  it("путь вопроса заканчивается проверкой на сайте", () => {
    expect(FLOW.length).toBeGreaterThanOrEqual(4);
    expect(FLOW.map((s) => s.title.toLowerCase()).join(" ")).toContain("методичк");
    expect(FLOW[FLOW.length - 1].text.toLowerCase()).toContain("сайт");
  });

  it("правила говорят про эталон и честный пустой ответ", () => {
    const text = PRINCIPLES.map((p) => `${p.title} ${p.text}`).join(" ").toLowerCase();
    expect(text).toContain("эталон");
    expect(text).toContain("пусто");
    expect(text).toContain("догадк");
  });

  it("жалоба описана по шагам и без внутренних путей", () => {
    expect(REPORT.length).toBeGreaterThanOrEqual(3);
    const text = JSON.stringify([FLOW, PRINCIPLES, REPORT]);
    expect(text).toContain("Жалоба на ошибку");
    expect(text).not.toMatch(/docs\/|src\/|supabase\.co|workers\.dev/i);
  });
});

/** Нормализация текста для сверки цитат: пробелы и регистр не важны. */
function flatten(text: string): string {
  return text.replace(/\s+/g, " ").toLowerCase();
}

/**
 * Мини-тест страницы качества: вопросы про эталон, пустое поле и жалобу.
 * Цитата каждого вопроса сверяется с текстом страницы, поэтому «нет эталона»
 * нельзя переписать в удобную, но неверную формулировку.
 */
describe("quality: мини-тест на странице", () => {
  const pageSource = readFileSync(path.join(process.cwd(), "src/app/quality/page.tsx"), "utf8");
  const contentSource = readFileSync(
    path.join(process.cwd(), "src/components/quality/content.ts"),
    "utf8",
  );

  it("на странице есть вопросы, у каждого один верный вариант", () => {
    expect(QUALITY_QUIZ.length).toBeGreaterThanOrEqual(2);
    expect(QUALITY_QUIZ.length).toBeLessThanOrEqual(3);

    for (const question of QUALITY_QUIZ) {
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
    for (const question of QUALITY_QUIZ) {
      expect(haystack).toContain(flatten(question.source));
    }
  });

  it("страница рендерит InlineQuiz и передаёт ему вопросы", () => {
    expect(pageSource).toContain("InlineQuiz");
    expect(pageSource).toContain("questions={QUALITY_QUIZ}");
  });
});
