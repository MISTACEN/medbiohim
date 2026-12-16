import { describe, expect, it } from "vitest";

import {
  TOPIC_EXPLAIN_SECTIONS,
  buildTopicExplainPrompt,
  hasTopicExplain,
  parseTopicExplain,
  pickExplainDepth,
} from "@/lib/ai/topic-explain";

const SAMPLE = [
  "## Суть",
  "Гемостаз — это остановка кровотечения за счёт сосудисто-тромбоцитарных и коагуляционных механизмов.",
  "",
  "## По шагам",
  "1. Спазм сосуда — рефлекторное сужение.",
  "2) Адгезия тромбоцитов к коллагену.",
  "- Агрегация тромбоцитов (основной механизм первичного гемостаза).",
  "",
  "## Аналогия",
  "Как заклеить дырку в шланге: сначала пробка, потом заплатка.",
  "",
  "## Типичные ошибки",
  "- Путают первичный и вторичный гемостаз.",
  "• Забывают про противосвёртывающую систему.",
  "",
  "## Самопроверка",
  "1. Что образуется при активации тромбина? (фибрин)",
  "2. Что будет при дефиците фактора VIII? (гемофилия A)",
].join("\n");

describe("объяснение сложных тем (стр. 111)", () => {
  it("промпт содержит тему, предмет и все разделы с заголовками", () => {
    const prompt = buildTopicExplainPrompt({ subject: "Физиология", topic: "Гемостаз" });
    expect(prompt).toContain("Объясни тему «Гемостаз» по предмету «Физиология»");
    for (const section of TOPIC_EXPLAIN_SECTIONS) {
      expect(prompt).toContain(`## ${section.heading}`);
      expect(prompt).toContain(section.hint);
    }
    expect(prompt).toContain("Без LaTeX");
  });

  it("без темы промпта нет: пустая строка", () => {
    expect(buildTopicExplainPrompt({ topic: "   " })).toBe("");
    expect(buildTopicExplainPrompt(null)).toBe("");
  });

  it("глубина выбирается по статистике темы", () => {
    expect(pickExplainDepth({ failRate: 0.7, attempts: 10 })).toBe("deep");
    expect(pickExplainDepth({ failRate: 0.5, attempts: 3 })).toBe("deep");
    // Мало попыток — подробный разбор рано.
    expect(pickExplainDepth({ failRate: 0.6, attempts: 2 })).toBe("standard");
    expect(pickExplainDepth({ failRate: 0.3, attempts: 8 })).toBe("standard");
    expect(pickExplainDepth({ failRate: 0.1, attempts: 8 })).toBe("base");
    expect(pickExplainDepth({ failRate: 0, attempts: 0 })).toBe("standard");
    expect(pickExplainDepth(null)).toBe("standard");
    expect(buildTopicExplainPrompt({ topic: "Гемостаз", level: "deep" })).toContain("подробно, для разбора после ошибок на тесте");
  });

  it("слабые места и источники курса попадают в промпт, лишние обрезаются", () => {
    const prompt = buildTopicExplainPrompt({
      topic: "Гемостаз",
      weakPoints: ["путают первичный и вторичный гемостаз", " ", "не знают факторы свёртывания"],
      sources: [{ title: "Методичка по физиологии", section: "Занятие 4" }, { title: "" }, { title: "Лекция 2" }],
    });
    expect(prompt).toContain("В первую очередь разбери, где путаются: путают первичный и вторичный гемостаз; не знают факторы свёртывания");
    expect(prompt).toContain("Опирайся на источники курса: Методичка по физиологии (Занятие 4); Лекция 2");
  });

  it("без источников промпт прямо запрещает их придумывать", () => {
    const prompt = buildTopicExplainPrompt({ topic: "Гемостаз", sources: [{ title: "  " }] });
    expect(prompt).toContain("не придумывай авторов, издания, страницы и проценты");
    expect(prompt).not.toContain("Опирайся на источники курса");
  });

  it("ответ модели разбирается на разделы: суть, шаги, аналогия, ошибки, самопроверка", () => {
    const explain = parseTopicExplain(SAMPLE);
    expect(explain.summary).toBe("Гемостаз — это остановка кровотечения за счёт сосудисто-тромбоцитарных и коагуляционных механизмов.");
    expect(explain.steps).toEqual([
      "Спазм сосуда — рефлекторное сужение.",
      "Адгезия тромбоцитов к коллагену.",
      "Агрегация тромбоцитов (основной механизм первичного гемостаза).",
    ]);
    expect(explain.analogy).toBe("Как заклеить дырку в шланге: сначала пробка, потом заплатка.");
    expect(explain.mistakes).toEqual(["Путают первичный и вторичный гемостаз.", "Забывают про противосвёртывающую систему."]);
    expect(explain.selfCheck).toEqual([
      "Что образуется при активации тромбина? (фибрин)",
      "Что будет при дефиците фактора VIII? (гемофилия A)",
    ]);
    expect(hasTopicExplain(explain)).toBe(true);
  });

  it("заголовки-синонимы и жирные заголовки тоже понимаются", () => {
    const explain = parseTopicExplain(["**Проверь себя**", "1. Вопрос?", "", "### Частые ошибки", "— одна ошибка"].join("\n"));
    expect(explain.selfCheck).toEqual(["Вопрос?"]);
    expect(explain.mistakes).toEqual(["одна ошибка"]);
    expect(explain.summary).toBe("");
  });

  it("неизвестные разделы отбрасываются, а ответ без заголовков не теряется", () => {
    const withNoise = parseTopicExplain("## Суть\nКоротко.\n\n## Что-то своё\nЭто не показываем.\n\n## По шагам\n1. Шаг.");
    expect(withNoise.summary).toBe("Коротко.");
    expect(withNoise.steps).toEqual(["Шаг."]);
    expect(JSON.stringify(withNoise)).not.toContain("не показываем");

    const plain = parseTopicExplain("Просто текст без заголовков про гемостаз.");
    expect(plain.summary).toBe("Просто текст без заголовков про гемостаз.");
    expect(plain.steps).toEqual([]);
  });

  it("пустой ответ даёт пустой каркас, hasTopicExplain = false", () => {
    for (const empty of [parseTopicExplain(""), parseTopicExplain(null), parseTopicExplain(undefined), parseTopicExplain("## Суть\n## По шагам\n")]) {
      expect(hasTopicExplain(empty)).toBe(false);
    }
    expect(hasTopicExplain(null)).toBe(false);
  });

  it("шаги нумеруются заново по порядку, а не по номеру из ответа", () => {
    const explain = parseTopicExplain("## По шагам\n3. Третий.\n1. Первый.\n10) Десятый.");
    expect(explain.steps).toEqual(["Третий.", "Первый.", "Десятый."]);
  });
});
