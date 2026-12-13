import { describe, expect, it } from "vitest";

import { buildVariantHtml } from "@/lib/tests/variant-export";

/**
 * Вариант для печати (механика №6): задания без эталона + лист ответов.
 * Тест держит главное свойство — эталона в документе нет, даже если вопросы
 * пришли из банка, где правильные варианты уже помечены.
 */
describe("buildVariantHtml", () => {
  const questions = [
    {
      id: "q1",
      text: "На макроциты приходится",
      options: [
        { key: "A", label: "75% всех эритроцитов", correct: false },
        { key: "B", label: "12,5 % эритроцитов", correct: true },
      ],
      answer: "12,5 % эритроцитов",
      explanation: "Макроциты — 12,5 %",
    },
    { id: "q2", text: "Открытый вопрос без вариантов", options: [] },
    { id: "q3", text: "Что изображено?", options: [{ key: "A", label: "Митохондрия" }], media: [{ url: "/x.webp", label: "Электронограмма" }] },
  ];

  it("печатает задания с вариантами и без эталона", () => {
    const html = buildVariantHtml({ title: "Вариант 1", subject: "Гистология", questions });
    expect(html).toContain("Вариант 1");
    expect(html).toContain("Гистология");
    expect(html).toContain("1.");
    expect(html).toContain("На макроциты приходится");
    expect(html).toContain("A) 75% всех эритроцитов");
    expect(html).toContain("Ответ: ___");
    expect(html).toContain("рисунок: Электронограмма");
    // Эталон и объяснение не должны попасть в документ ни в каком виде.
    expect(html).not.toContain("12,5 % эритроцитов</strong>");
    expect(html).not.toContain("Макроциты — 12,5 %");
    expect(html).not.toContain("correct");
  });

  it("лист ответов нумерует все задания", () => {
    const html = buildVariantHtml({ title: "Вариант 2", questions });
    expect(html).toContain("Лист ответов");
    for (const number of ["1", "2", "3"]) {
      expect(html).toContain(`<td>${number}</td>`);
    }
  });

  it("пустой список заданий не роняет сборку", () => {
    const html = buildVariantHtml({ title: "Пустой", questions: [] });
    expect(html).toContain("Пустой");
    expect(html).toContain("Лист ответов");
  });
});
