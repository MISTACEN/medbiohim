import { describe, expect, it } from "vitest";
import { buildExplainPrompt } from "@/components/tests/ExplainWithAi";

describe("промпт разбора ошибки", () => {
  it("для вопроса с рисунками просит объяснить признаки, а не «посмотреть»", () => {
    const prompt = buildExplainPrompt({
      question: "Наиболее напряжённая конформация ментола. Варианты 1–5 — рисунки",
      chosen: "3",
      correct: "4",
      subjectName: "Органическая химия",
      review: false,
      optionsAreImages: true,
      referenceKind: "option",
    });
    expect(prompt).toContain("рисунки");
    expect(prompt).toContain("не должен делать вид, что видишь");
    expect(prompt).toContain("1,3-диаксиальные");
    expect(prompt).toContain("Что требует вопрос");
    expect(prompt).toContain("Как проверить себя");
    expect(prompt).toContain("Ответ в ключе: 4");
  });

  it("для текстовых вариантов перечисляет их списком", () => {
    const prompt = buildExplainPrompt({
      question: "Какой заместитель ориентирует в мета?",
      chosen: "OH",
      correct: "NO₂",
      review: false,
      options: ["OH", "NO₂", "CH₃"],
    });
    expect(prompt).toContain("1. OH");
    expect(prompt).toContain("3. CH₃");
    expect(prompt).not.toContain("не должен делать вид");
  });

  it("режим «не понял вопрос» не выдаёт готовый ответ", () => {
    const prompt = buildExplainPrompt({
      question: "Число стереоизомеров ментола",
      review: false,
      clarify: true,
      options: ["2", "4", "8"],
    });
    expect(prompt.toLowerCase()).toContain("не называй правильный вариант");
    expect(prompt).not.toContain("Ответ в ключе");
  });

  it("в режиме «не понял вопрос» рисунки называются, а не висят пустыми", () => {
    const prompt = buildExplainPrompt({
      question: "Наиболее напряжённая конформация ментола. Варианты 1–5 — рисунки",
      review: false,
      clarify: true,
      options: ["", "", "", "", ""],
      optionsAreImages: true,
    });
    expect(prompt).toContain("1. рисунок");
    expect(prompt).toContain("5. рисунок");
  });

  it("требует различать π,π и p,π и разбирать задания на соответствие таблицей", () => {
    const prompt = buildExplainPrompt({
      question: "Установите соответствие. Вид сопряжения: p,π-",
      chosen: "А-2, Б-1",
      correct: "А-3",
      review: false,
      options: ["CH₂=CH-OCH₃", "CH₃-CH₂-NH₂", "CH₂=CH-COOH"],
    });
    expect(prompt).toContain("π,π — две π-связи через одну σ-связь");
    expect(prompt).toContain("енольной форме");
    expect(prompt).toContain("задание на соответствие");
    expect(prompt).toContain("буква варианта → номер/тип");
  });

  it("−M объясняет поляризацией π-связи и низкой π*, а не неподелённой парой", () => {
    const prompt = buildExplainPrompt({
      question: "Какой заместитель проявляет −M-эффект сильнее?",
      chosen: "–NH₂",
      correct: "–C≡N",
      review: false,
      options: ["–NH₂", "–C≡N", "–CH₃"],
    });
    expect(prompt).toContain("π*-орбиталь");
    expect(prompt).toContain("поляризац");
    expect(prompt).toContain("sp-орбитали");
    expect(prompt).toContain("Ar⁺=C=N⁻");
    // Запрет на химически неверную формулировку идёт вместе с отрицанием,
    // а не утверждением: «принимает неподелённая пара» — только под «не пиши».
    expect(prompt).toMatch(/Не пиши[\s\S]{0,160}принимает неподелённая пара/);
    // +M оставляем как есть: там пара действительно в p-орбитали кольца.
    expect(prompt).toContain("p-орбитали параллельно π-системе кольца");
    expect(prompt).toContain("p,π — неподелённая пара O/N/S рядом с π-связью");
  });
});
