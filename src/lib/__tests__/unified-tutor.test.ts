import { describe, expect, it } from "vitest";

import {
  LEGACY_SURFACE_ALIASES,
  TUTOR_CONTEXT_LIMIT,
  TUTOR_MODE_TEMPERATURE,
  buildUnifiedTutorTurn,
  normalizeTutorMode,
  normalizeTutorSurface,
  tutorSourcePolicy,
} from "@/shared/ai/unified-tutor";

describe("normalizeTutorSurface: старые входы → единые поверхности", () => {
  it("узнаёт канонические поверхности", () => {
    expect(normalizeTutorSurface("question")).toBe("question");
    expect(normalizeTutorSurface("lecture")).toBe("lecture");
    expect(normalizeTutorSurface("test")).toBe("test");
    expect(normalizeTutorSurface("library")).toBe("library");
    expect(normalizeTutorSurface("study")).toBe("study");
    expect(normalizeTutorSurface("free")).toBe("free");
  });

  it("переводит старые имена входов", () => {
    expect(normalizeTutorSurface("explain")).toBe("question");
    expect(normalizeTutorSurface("breakdown")).toBe("question");
    expect(normalizeTutorSurface("mistake")).toBe("test");
    expect(normalizeTutorSurface("oral-check")).toBe("test");
    expect(normalizeTutorSurface("preset")).toBe("lecture");
    expect(normalizeTutorSurface("chat")).toBe("free");
    expect(normalizeTutorSurface("assistant")).toBe("study");
  });

  it("неизвестное значение даёт fallback", () => {
    expect(normalizeTutorSurface("нечто")).toBe("free");
    expect(normalizeTutorSurface(undefined)).toBe("free");
    expect(normalizeTutorSurface("нечто", "question")).toBe("question");
  });

  it("в таблице алиасов нет неканонических значений", () => {
    for (const value of Object.values(LEGACY_SURFACE_ALIASES)) {
      expect(["question", "lecture", "test", "library", "study", "free"]).toContain(value);
    }
  });
});

describe("normalizeTutorMode", () => {
  it("только fast включает быстрый режим, остальное — precise", () => {
    expect(normalizeTutorMode("fast")).toBe("fast");
    expect(normalizeTutorMode(" FAST ")).toBe("fast");
    expect(normalizeTutorMode("precise")).toBe("precise");
    expect(normalizeTutorMode(undefined)).toBe("precise");
  });

  it("температура зависит от режима", () => {
    expect(TUTOR_MODE_TEMPERATURE.precise).toBeLessThan(TUTOR_MODE_TEMPERATURE.fast);
  });
});

describe("tutorSourcePolicy: мало материалов → поиск в интернете", () => {
  it("0 или 1 материал — поиск разрешён и нужно предупредить", () => {
    expect(tutorSourcePolicy(0)).toEqual({ priority: "course", allowWebSearch: true, warnMissingMaterials: true });
    expect(tutorSourcePolicy(1).allowWebSearch).toBe(true);
  });

  it("два и больше материалов — интернет не нужен", () => {
    expect(tutorSourcePolicy(2)).toEqual({ priority: "course", allowWebSearch: false, warnMissingMaterials: false });
    expect(tutorSourcePolicy(10).allowWebSearch).toBe(false);
  });

  it("неизвестное число материалов не включает поиск само по себе", () => {
    expect(tutorSourcePolicy(undefined).allowWebSearch).toBe(false);
    expect(tutorSourcePolicy(null).allowWebSearch).toBe(false);
  });
});

describe("buildUnifiedTutorTurn: разбор тестового вопроса", () => {
  const turn = buildUnifiedTutorTurn({
    legacy: "mistake",
    mode: "precise",
    subjectSlug: " Physiology ",
    subjectName: "Физиология",
    topicKey: "3.4",
    topicTitle: "Кровь",
    lectureTitle: "Форменные элементы крови",
    questionId: "q-42",
    questionText: "Что такое осмотический гемолиз?",
    options: ["Разрушение эритроцитов в гипотоническом растворе", "Свёртывание крови", "Фагоцитоз"],
    studentAnswer: "Свёртывание крови",
    correctAnswer: "Разрушение эритроцитов в гипотоническом растворе",
    explanation: "В гипотоническом растворе вода входит в эритроцит, и он разрывается.",
    materialsCount: 3,
  });

  it("поверхность и метаданные нормализованы", () => {
    expect(turn.surface).toBe("test");
    expect(turn.surfaceLabel).toBe("Разбор теста");
    expect(turn.mode).toBe("precise");
    expect(turn.temperature).toBe(TUTOR_MODE_TEMPERATURE.precise);
    expect(turn.meta).toEqual({ surface: "test", topicKey: "3.4", questionId: "q-42" });
  });

  it("контекст предмета, темы и вопроса попал в сообщение", () => {
    expect(turn.userMessage).toContain("Предмет: Физиология.");
    expect(turn.userMessage).toContain("Тема: Кровь (3.4).");
    expect(turn.userMessage).toContain("Лекция: «Форменные элементы крови».");
    expect(turn.userMessage).toContain("Вопрос: Что такое осмотический гемолиз?");
    expect(turn.userMessage).toContain("1) Разрушение эритроцитов в гипотоническом растворе");
    expect(turn.userMessage).toContain("Ответ студента: Свёртывание крови");
    expect(turn.userMessage).toContain("Правильный ответ: Разрушение эритроцитов в гипотоническом растворе");
    expect(turn.userMessage).toContain("Пояснение кафедры: В гипотоническом растворе");
    expect(turn.userMessage).toContain("Объясни, почему мой ответ неверен или верен");
  });

  it("область поиска — предмет, запрос — текст вопроса", () => {
    expect(turn.retrieval.scope).toBe("subject");
    expect(turn.retrieval.subjectSlug).toBe("physiology");
    expect(turn.retrieval.query).toBe("Что такое осмотический гемолиз?");
  });

  it("системный промпт несёт общие правила и правило теста", () => {
    expect(turn.systemPrompt).toContain("единый ИИ-репетитор");
    expect(turn.systemPrompt).toContain("Приоритет источников: материалы курса и методички");
    expect(turn.systemPrompt).toContain("в квадратных скобках [N]");
    expect(turn.systemPrompt).toContain("Разбери тестовый вопрос");
    expect(turn.systemPrompt).toContain("Текущий предмет: physiology.");
    expect(turn.systemPrompt).not.toContain("Материалов курса по этому вопросу мало");
  });

  it("материалов достаточно — поиск в интернете не включён", () => {
    expect(turn.sources.allowWebSearch).toBe(false);
  });
});

describe("buildUnifiedTutorTurn: единые правила для остальных поверхностей", () => {
  it("мало материалов — предупреждение и интернет в промпте", () => {
    const turn = buildUnifiedTutorTurn({
      surface: "question",
      subjectSlug: "biochemistry",
      question: "Что такое гликолиз?",
      materialsCount: 0,
    });
    expect(turn.sources.allowWebSearch).toBe(true);
    expect(turn.systemPrompt).toContain("Материалов курса по этому вопросу мало");
    expect(turn.userMessage).toContain("Вопрос студента: Что такое гликолиз?");
  });

  it("учебный ассистент: срез состояния, без материалов и интернета", () => {
    const turn = buildUnifiedTutorTurn({
      legacy: "study",
      contextScope: "study",
      subjectSlug: "physiology",
      materialsCount: 0,
    });
    expect(turn.surface).toBe("study");
    expect(turn.retrieval.scope).toBe("study");
    expect(turn.retrieval.subjectSlug).toBeNull();
    expect(turn.sources.allowWebSearch).toBe(false);
    expect(turn.sources.warnMissingMaterials).toBe(false);
    expect(turn.systemPrompt).toContain("срез учебного состояния");
    expect(turn.userMessage).toContain("что делать сегодня");
  });

  it("без предмета материалы курса не ищутся", () => {
    const turn = buildUnifiedTutorTurn({ legacy: "chat", question: "Привет" });
    expect(turn.surface).toBe("free");
    expect(turn.retrieval.scope).toBe("none");
    expect(turn.retrieval.subjectSlug).toBeNull();
    expect(turn.userMessage).toContain("Вопрос студента: Привет");
  });

  it("лекция: тема и фрагмент в сообщении, инструкция экзамена", () => {
    const turn = buildUnifiedTutorTurn({
      legacy: "preset",
      subjectSlug: "physiology",
      lectureTitle: "Пищеварение",
      excerpt: "Пепсин расщепляет белки в кислой среде.",
    });
    expect(turn.surface).toBe("lecture");
    expect(turn.userMessage).toContain("Лекция: «Пищеварение».");
    expect(turn.userMessage).toContain("Фрагмент материала: Пепсин расщепляет белки в кислой среде.");
    expect(turn.systemPrompt).toContain("Объясни тему лекции");
  });

  it("библиотека: инструкция ссылаться на методички и библиотеку", () => {
    const turn = buildUnifiedTutorTurn({ surface: "library", subjectSlug: "physiology", question: "Гемолиз" });
    expect(turn.systemPrompt).toContain("методичках и библиотеке");
    expect(turn.retrieval.query).toBe("Гемолиз");
  });

  it("быстрый режим меняет температуру, но не правила", () => {
    const precise = buildUnifiedTutorTurn({ surface: "free", mode: "precise", question: "X" });
    const fast = buildUnifiedTutorTurn({ surface: "free", mode: "fast", question: "X" });
    expect(fast.temperature).toBe(TUTOR_MODE_TEMPERATURE.fast);
    expect(fast.temperature).toBeGreaterThan(precise.temperature);
    expect(fast.systemPrompt).toBe(precise.systemPrompt);
    expect(fast.userMessage).toBe(precise.userMessage);
  });

  it("длинный контекст обрезается по бюджету", () => {
    const turn = buildUnifiedTutorTurn({
      surface: "question",
      questionText: "гемолиз ".repeat(1000),
      question: "Что это?",
    });
    expect(turn.userMessage.length).toBeLessThanOrEqual(TUTOR_CONTEXT_LIMIT);
    expect(turn.userMessage.endsWith("…")).toBe(true);
  });

  it("вопрос без текста и темы не оставляет пустой промпт", () => {
    const turn = buildUnifiedTutorTurn({ surface: "lecture" });
    expect(turn.userMessage).toContain("Тема: текущая тема.");
    expect(turn.userMessage.length).toBeGreaterThan(0);
  });
});
