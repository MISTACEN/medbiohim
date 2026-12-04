import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { CHAIN, COMPONENTS, CONTRIBUTION, TECH_QUIZ } from "../content";

/**
 * Страница «Как устроен сайт» рассказывает о внутренностях — значит, тест
 * обязан следить, чтобы туда не попали секреты и приватные адреса, а цепочка
 * запроса шла в правильном порядке.
 */
describe("tech: содержание страницы", () => {
  it("цепочка идёт от браузера к базе и не пустая", () => {
    expect(CHAIN.length).toBeGreaterThanOrEqual(4);
    expect(CHAIN[0].title.toLowerCase()).toContain("браузер");
    expect(CHAIN[CHAIN.length - 1].text.toLowerCase()).toContain("postgres");
    for (const step of CHAIN) expect(step.text.trim().length).toBeGreaterThan(20);
  });

  it("правила называют серверную проверку прав и источник истины", () => {
    const text = COMPONENTS.map((c) => `${c.title} ${c.text}`).join(" ").toLowerCase();
    expect(text).toContain("сервер");
    expect(text).toContain("источник истины");
  });

  it("нет ключей, токенов и приватных адресов", () => {
    const text = JSON.stringify([CHAIN, COMPONENTS, CONTRIBUTION]);
    expect(text).not.toMatch(/AIza[0-9A-Za-z_-]{10,}|sk-[A-Za-z0-9]{10,}|eyJ[A-Za-z0-9_-]{10,}/);
    expect(text).not.toMatch(/supabase\.co|workers\.dev|vercel\.app/i);
    expect(text).not.toMatch(/DB_URL|SERVICE_KEY|SECRET/);
  });

  it("советы по помощи не обещают лишнего", () => {
    expect(CONTRIBUTION.length).toBeGreaterThanOrEqual(3);
    for (const item of CONTRIBUTION) expect(item.trim().length).toBeGreaterThan(20);
  });
});

/** Нормализация текста для сверки цитат: пробелы и регистр не важны. */
function flatten(text: string): string {
  return text.replace(/\s+/g, " ").toLowerCase();
}

/**
 * Мини-тест технической страницы: где живёт база и кто проверяет права.
 * Вопросы не должны знать больше, чем написано студенту: каждая цитата
 * сверяется с текстом страницы.
 */
describe("tech: мини-тест на странице", () => {
  const pageSource = readFileSync(path.join(process.cwd(), "src/app/tech/page.tsx"), "utf8");
  const contentSource = readFileSync(
    path.join(process.cwd(), "src/components/tech/content.ts"),
    "utf8",
  );

  it("на странице есть вопросы, у каждого один верный вариант", () => {
    expect(TECH_QUIZ.length).toBeGreaterThanOrEqual(2);
    expect(TECH_QUIZ.length).toBeLessThanOrEqual(3);

    for (const question of TECH_QUIZ) {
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
    for (const question of TECH_QUIZ) {
      expect(haystack).toContain(flatten(question.source));
    }
  });

  it("страница рендерит InlineQuiz и передаёт ему вопросы", () => {
    expect(pageSource).toContain("InlineQuiz");
    expect(pageSource).toContain("questions={TECH_QUIZ}");
  });
});
