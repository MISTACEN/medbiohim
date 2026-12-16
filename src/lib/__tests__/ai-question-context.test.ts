import { describe, expect, it } from "vitest";

import {
  TUTOR_CONTEXT_LIMITS,
  buildTutorContext,
  normalizeSubjectSlug,
  withTutorContext,
} from "@/lib/ai/question-context";

describe("контекст предмета, темы и вопроса для ИИ (стр. 106)", () => {
  it("складывает предмет, тему и вопрос в один блок", () => {
    const context = buildTutorContext({
      subject: { name: "Гистология", slug: "histology" },
      topic: { id: "t-1", title: "Нервная ткань" },
      question: { id: "q-1", text: "Чем астроцит отличается от олигодендроцита?" },
    });
    expect(context.hasContext).toBe(true);
    expect(context.subjectSlug).toBe("histology");
    expect(context.block).toBe(
      [
        "Контекст вопроса:",
        "Предмет: Гистология (histology)",
        "Тема: Нервная ткань",
        "Вопрос: Чем астроцит отличается от олигодендроцита?",
      ].join("\n"),
    );
  });

  it("пустые части опускаются, а не дают «Вопрос:» без вопроса", () => {
    const context = buildTutorContext({ subject: { name: "Физиология" }, question: { text: "   " } });
    expect(context.block).toBe("Контекст вопроса:\nПредмет: Физиология");
    expect(context.subjectSlug).toBeNull();
    // Только слаг — тоже предмет.
    expect(buildTutorContext({ subject: { slug: "chemistry" } }).block).toBe("Контекст вопроса:\nПредмет: chemistry");
  });

  it("без данных контекста нет: пустой блок и hasContext = false", () => {
    expect(buildTutorContext(null)).toEqual({ block: "", subjectSlug: null, hasContext: false });
    expect(buildTutorContext(undefined).block).toBe("");
    expect(buildTutorContext({ subject: { name: "  " }, topic: { title: "" }, question: { text: "\n" } }).hasContext).toBe(false);
  });

  it("длинные вопрос и тема обрезаются по пределам", () => {
    const longQuestion = "а".repeat(TUTOR_CONTEXT_LIMITS.question + 500);
    const context = buildTutorContext({ question: { text: longQuestion }, topic: { title: "б".repeat(500) } });
    const questionLine = context.block.split("\n").find((line) => line.startsWith("Вопрос: ")) || "";
    const topicLine = context.block.split("\n").find((line) => line.startsWith("Тема: ")) || "";
    expect(questionLine.length).toBe("Вопрос: ".length + TUTOR_CONTEXT_LIMITS.question);
    expect(questionLine.endsWith("…")).toBe(true);
    expect(topicLine.length).toBe("Тема: ".length + TUTOR_CONTEXT_LIMITS.topic);
    expect(topicLine.endsWith("…")).toBe(true);
  });

  it("пробелы и переносы строк схлопываются", () => {
    const context = buildTutorContext({ question: { text: "  Первая строка\n\n  вторая\tстрока  " } });
    expect(context.block).toBe("Контекст вопроса:\nВопрос: Первая строка вторая строка");
  });

  it("слаг предмета нормализуется, мусор отбрасывается", () => {
    expect(normalizeSubjectSlug("  Histology ")).toBe("histology");
    expect(normalizeSubjectSlug("Medical Chemistry")).toBe("medical-chemistry");
    expect(normalizeSubjectSlug("patho__physiology!!")).toBe("patho__physiology");
    expect(normalizeSubjectSlug("!!!")).toBeNull();
    expect(normalizeSubjectSlug(null)).toBeNull();
    expect(normalizeSubjectSlug("x".repeat(200))?.length).toBe(80);
  });

  it("withTutorContext ставит блок перед сообщением и не трогает пустое", () => {
    const context = buildTutorContext({ subject: { name: "Гистология", slug: "histology" } });
    expect(withTutorContext(context, "  Объясни, почему  ")).toBe("Контекст вопроса:\nПредмет: Гистология (histology)\n\nОбъясни, почему");
    expect(withTutorContext(context, "   ")).toBe("");
    expect(withTutorContext(buildTutorContext(null), "Привет")).toBe("Привет");
  });

  it("один и тот же вход даёт один и тот же промпт (кэш не ломается)", () => {
    const input = { subject: { name: "Химия", slug: "chemistry" }, topic: { title: "Гидролиз солей" }, question: { text: "Почему Na₂CO₃ даёт щелочную среду?" } };
    expect(buildTutorContext(input).block).toBe(buildTutorContext({ ...input }).block);
  });
});
