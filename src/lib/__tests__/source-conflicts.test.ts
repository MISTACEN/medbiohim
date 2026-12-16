import { describe, expect, it } from "vitest";

import {
  AUTHORITY_WEIGHT,
  compareSources,
  formatConflictContext,
  normalizeStatement,
  resolveConflicts,
  type SourceStatement,
} from "@/shared/ai/source-conflicts";

const course = (statement: string, sourceId = "lec-1"): SourceStatement => ({
  sourceId,
  title: "Лекция «Кровь»",
  authority: "course",
  topic: "гемолиз",
  statement,
});

const methodical = (statement: string, sourceId = "method-1"): SourceStatement => ({
  sourceId,
  title: "Методичка «Кровь и эндокринная система»",
  authority: "methodical",
  topic: "гемолиз",
  statement,
});

const library = (statement: string, sourceId = "lib-1"): SourceStatement => ({
  sourceId,
  title: "Агаджанян. Основы физиологии человека",
  authority: "library",
  topic: "гемолиз",
  statement,
});

const web = (statement: string, sourceId = "web-1"): SourceStatement => ({
  sourceId,
  title: "pubmed.ncbi.nlm.nih.gov",
  authority: "web",
  topic: "гемолиз",
  statement,
});

describe("normalizeStatement", () => {
  it("сводит регистр, «ё», пунктуацию и пробелы", () => {
    expect(normalizeStatement("  Гемолиз — разрушение эритроцитов! ")).toBe("гемолиз разрушение эритроцитов");
    expect(normalizeStatement("ГЕМОЛИЗ, разрушение эритроцитов")).toBe("гемолиз разрушение эритроцитов");
    expect(normalizeStatement("Гемолиз — разрушение эритроцитов")).toBe(normalizeStatement("гемолиз разрушение эритроцитов"));
  });
});

describe("resolveConflicts: приоритет курса", () => {
  it("курс против библиотеки: обе позиции сохранены, приоритет у курса, интернет не нужен", () => {
    const result = resolveConflicts([
      course("Осмотический гемолиз наступает в гипотоническом растворе"),
      library("Гемолиз происходит только при механическом повреждении"),
    ]);

    expect(result.conflict).toBe(true);
    expect(result.positions).toHaveLength(2);
    expect(result.priority?.statement).toBe("Осмотический гемолиз наступает в гипотоническом растворе");
    expect(result.priority?.sources[0].authority).toBe("course");
    expect(result.priority?.isCourse).toBe(true);
    expect(result.needsWebSearch).toBe(false);
    // все позиции остаются в списке, проигравшая не выбрасывается
    expect(result.positions.map((position) => position.statement)).toContain(
      "Гемолиз происходит только при механическом повреждении",
    );
  });

  it("методичка против библиотеки: приоритет у методички", () => {
    const result = resolveConflicts([
      library("Норма гемоглобина у мужчин 130–160 г/л"),
      methodical("Норма гемоглобина у мужчин 132–164 г/л"),
    ]);

    expect(result.conflict).toBe(true);
    expect(result.priority?.statement).toBe("Норма гемоглобина у мужчин 132–164 г/л");
    expect(result.priority?.sources[0].authority).toBe("methodical");
    expect(result.needsWebSearch).toBe(false);
  });

  it("равный вес спорящих (библиотека против библиотеки): приоритета нет, нужен поиск в интернете", () => {
    const result = resolveConflicts([
      library("Скорость СОЭ в норме 2–10 мм/ч", "lib-1"),
      library("Скорость СОЭ в норме 5–15 мм/ч", "lib-2"),
    ]);

    expect(result.conflict).toBe(true);
    expect(result.priority).toBeNull();
    expect(result.needsWebSearch).toBe(true);
    expect(result.positions).toHaveLength(2);
  });

  it("один источник — мало материалов, нужен поиск в интернете", () => {
    const result = resolveConflicts([course("Гемолиз — разрушение эритроцитов")]);

    expect(result.conflict).toBe(false);
    expect(result.priority?.statement).toBe("Гемолиз — разрушение эритроцитов");
    expect(result.needsWebSearch).toBe(true);
  });

  it("пустой список: позиций нет, поиск в интернете нужен", () => {
    const result = resolveConflicts([]);
    expect(result.positions).toEqual([]);
    expect(result.priority).toBeNull();
    expect(result.conflict).toBe(false);
    expect(result.needsWebSearch).toBe(true);
  });

  it("одинаковые по смыслу формулировки склеиваются и не считаются спором", () => {
    const result = resolveConflicts([
      course("Гемолиз — разрушение эритроцитов", "lec-1"),
      methodical("гемолиз разрушение эритроцитов!", "method-1"),
    ]);

    expect(result.conflict).toBe(false);
    expect(result.positions).toHaveLength(1);
    expect(result.positions[0].sources).toHaveLength(2);
    expect(result.priority?.statement).toBe("Гемолиз — разрушение эритроцитов");
    expect(result.needsWebSearch).toBe(false);
  });

  it("повтор одного источника не создаёт фальшивый спор", () => {
    const result = resolveConflicts([
      course("Гемолиз — разрушение эритроцитов", "lec-1"),
      course("Гемолиз — разрушение эритроцитов", "lec-1"),
    ]);

    expect(result.positions).toHaveLength(1);
    expect(result.positions[0].sources).toHaveLength(1);
    expect(result.conflict).toBe(false);
    expect(result.needsWebSearch).toBe(true);
  });

  it("только интернет и библиотека: материалов курса нет — нужен поиск", () => {
    const result = resolveConflicts([
      library("Норма тромбоцитов 150–400 × 10⁹/л"),
      web("Норма тромбоцитов 150–400 × 10⁹/л"),
    ]);

    expect(result.conflict).toBe(false);
    expect(result.priority?.sources[0].authority).toBe("library");
    expect(result.needsWebSearch).toBe(true);
  });

  it("вес источника можно переопределить (новая методичка кафедры)", () => {
    const result = resolveConflicts([
      { ...course("Старая позиция", "lec-1"), weight: 20 },
      { ...library("Новая позиция", "lib-1"), weight: 80 },
    ]);

    expect(result.priority?.statement).toBe("Новая позиция");
    expect(result.priority?.sources[0].authority).toBe("library");
  });

  it("пустые формулировки игнорируются", () => {
    const result = resolveConflicts([
      { sourceId: "x", authority: "course", topic: "т", statement: "   " },
      { sourceId: "", authority: "course", topic: "т", statement: "Текст" },
    ]);
    expect(result.positions).toEqual([]);
    expect(result.needsWebSearch).toBe(true);
  });

  it("веса властей заданы и убывают от курса к интернету", () => {
    expect(AUTHORITY_WEIGHT.course).toBeGreaterThan(AUTHORITY_WEIGHT.methodical);
    expect(AUTHORITY_WEIGHT.methodical).toBeGreaterThan(AUTHORITY_WEIGHT.library);
    expect(AUTHORITY_WEIGHT.library).toBeGreaterThan(AUTHORITY_WEIGHT.web);
  });
});

describe("compareSources: сопоставление противоречащих источников (задача 110)", () => {
  const sources: SourceStatement[] = [
    { ...course("СОЭ в норме 2–10 мм/ч", "lec-1"), topic: "СОЭ" },
    { ...library("СОЭ в норме 2–15 мм/ч", "lib-1"), topic: "СОЭ" },
    { ...methodical("Гемолиз — разрушение эритроцитов", "method-1"), topic: "гемолиз" },
    { ...library("Гемолиз — разрушение эритроцитов", "lib-2"), topic: "гемолиз" },
    { ...web("Норма гемоглобина 120–140 г/л", "web-1"), topic: "гемоглобин" },
  ];

  it("группирует по темам и находит спор", () => {
    const comparison = compareSources(sources);

    expect(comparison.topics).toHaveLength(3);
    expect(comparison.conflictTopics).toContain("СОЭ");
    expect(comparison.conflictTopics).not.toContain("гемолиз");
    expect(comparison.conflictTopics).not.toContain("гемоглобин");
  });

  it("тема с одним источником (интернет) помечается как «мало материалов»", () => {
    const comparison = compareSources(sources);
    const hemoglobin = comparison.topics.find((topic) => topic.topic === "гемоглобин");

    expect(hemoglobin?.conflict).toBe(false);
    expect(hemoglobin?.needsWebSearch).toBe(true);
    expect(comparison.needsWebSearchTopics).toContain("гемоглобин");
  });

  it("темы со спором идут первыми, порядок тем стабилен", () => {
    const comparison = compareSources(sources);
    expect(comparison.topics[0].conflict).toBe(true);
    expect(comparison.topics[0].topic).toBe("СОЭ");
  });

  it("спор решается приоритетом курса: у темы СОЭ приоритет — лекция", () => {
    const comparison = compareSources(sources);
    const soe = comparison.topics.find((topic) => topic.topic === "СОЭ");
    expect(soe?.priority?.statement).toBe("СОЭ в норме 2–10 мм/ч");
    expect(soe?.needsWebSearch).toBe(false);
  });

  it("без темы все утверждения попадают в одну общую тему", () => {
    const comparison = compareSources([
      { sourceId: "a", authority: "course", statement: "Позиция А" },
      { sourceId: "b", authority: "library", statement: "Позиция Б" },
    ]);
    expect(comparison.topics).toHaveLength(1);
    expect(comparison.topics[0].topic).toBe("");
    expect(comparison.conflictTopics).toEqual(["общая тема"]);
  });

  it("пустой ввод — пустое сравнение", () => {
    expect(compareSources([])).toEqual({ topics: [], conflictTopics: [], needsWebSearchTopics: [] });
  });
});

describe("formatConflictContext: текст для system-prompt", () => {
  it("показывает обе позиции, источники и приоритет курса", () => {
    const comparison = compareSources([
      { ...course("СОЭ в норме 2–10 мм/ч", "lec-1"), topic: "СОЭ" },
      { ...library("СОЭ в норме 2–15 мм/ч", "lib-1"), topic: "СОЭ" },
    ]);
    const text = formatConflictContext(comparison);

    expect(text).toContain("Тема: СОЭ.");
    expect(text).toContain("СОЭ в норме 2–10 мм/ч — (материалы курса «Лекция «Кровь»»)");
    expect(text).toContain("СОЭ в норме 2–15 мм/ч — (библиотека «Агаджанян. Основы физиологии человека»");
    expect(text).toContain("Приоритет (курс): «СОЭ в норме 2–10 мм/ч».");
    expect(text).toContain("покажи студенту обе");
  });

  it("при равном весе пишет, что приоритет не определён, и предлагает интернет", () => {
    const comparison = compareSources([
      library("Норма А", "lib-1"),
      library("Норма Б", "lib-2"),
    ]);
    const text = formatConflictContext(comparison);

    expect(text).toContain("Приоритет не определён");
    expect(text).toContain("Материалов мало: сообщи об этом и предложи поиск в интернете.");
  });

  it("когда спорить не о чем и материалов достаточно — пустая строка", () => {
    const comparison = compareSources([
      course("Гемолиз — разрушение эритроцитов", "lec-1"),
      methodical("Гемолиз — разрушение эритроцитов", "method-1"),
    ]);
    expect(formatConflictContext(comparison)).toBe("");
  });
});
