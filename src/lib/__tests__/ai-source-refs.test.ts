import { describe, expect, it } from "vitest";

import {
  authorityOfRefKind,
  buildSourceList,
  extractCitationNumbers,
  findPseudoTags,
  formatSourceRef,
  sanitizeAnswerCitations,
  sourceKindLabel,
  toSourceRefKind,
  validateAnswerSources,
  type AiSourceRef,
} from "@/shared/ai/source-refs";

const refs: AiSourceRef[] = [
  { n: 1, kind: "lecture", title: "Физиология форменных элементов крови", url: "/lectures/blood", id: "lec-1" },
  { n: 2, kind: "methodical", title: "Методичка «Кровь и эндокринная система»", url: "/library/physiology/krov-endokrin.doc" },
  { n: 3, kind: "library", title: "Агаджанян. Основы физиологии человека, том 1" },
];

describe("типы ссылок", () => {
  it("канонизирует типы из индекса и базы", () => {
    expect(toSourceRefKind("lectures")).toBe("lecture");
    expect(toSourceRefKind("portal-lecture")).toBe("lecture");
    expect(toSourceRefKind("guide")).toBe("methodical");
    expect(toSourceRefKind("portal")).toBe("methodical");
    expect(toSourceRefKind("textbook")).toBe("library");
    expect(toSourceRefKind("pdf")).toBe("library");
    expect(toSourceRefKind("external")).toBe("web");
    expect(toSourceRefKind("explanation")).toBe("colloquium");
    expect(toSourceRefKind("нечто")).toBe("other");
    expect(toSourceRefKind(undefined)).toBe("other");
  });

  it("даёт русские подписи типов", () => {
    expect(sourceKindLabel("lecture")).toBe("Лекция");
    expect(sourceKindLabel("methodical")).toBe("Методичка");
    expect(sourceKindLabel("library")).toBe("Библиотека");
    expect(sourceKindLabel("web")).toBe("Интернет");
    expect(sourceKindLabel("unknown-kind")).toBe("Источник");
  });

  it("переводит тип ссылки в authority для приоритета источников", () => {
    expect(authorityOfRefKind("lecture")).toBe("course");
    expect(authorityOfRefKind("methodical")).toBe("course");
    expect(authorityOfRefKind("colloquium")).toBe("course");
    expect(authorityOfRefKind("library")).toBe("library");
    expect(authorityOfRefKind("web")).toBe("web");
    expect(authorityOfRefKind("other")).toBe("library");
  });
});

describe("формат списка источников", () => {
  it("печатает номер, тип, название и ссылку", () => {
    expect(formatSourceRef(refs[0])).toBe(
      "[1] (Лекция) Физиология форменных элементов крови — /lectures/blood",
    );
    expect(formatSourceRef(refs[2])).toBe("[3] (Библиотека) Агаджанян. Основы физиологии человека, том 1");
  });

  it("пустое название заменяется понятной подписью", () => {
    expect(formatSourceRef({ n: 4, kind: "web", title: "  " })).toBe("[4] (Интернет) источник без названия");
  });

  it("собирает список и отбрасывает строки без номера или названия", () => {
    const list = buildSourceList([
      refs[0],
      { n: 0, kind: "lecture", title: "Без номера" },
      { n: 5, kind: "web", title: "   " },
      refs[1],
    ]);
    expect(list).toBe(
      "Источники:\n[1] (Лекция) Физиология форменных элементов крови — /lectures/blood\n" +
        "[2] (Методичка) Методичка «Кровь и эндокринная система» — /library/physiology/krov-endokrin.doc",
    );
  });

  it("без источников список пустой", () => {
    expect(buildSourceList([])).toBe("");
    expect(buildSourceList(null)).toBe("");
  });
});

describe("извлечение сносок", () => {
  it("находит номера по порядку появления и без повторов", () => {
    const text = "Гемолиз [2] — разрушение эритроцитов [1]. Осмотический [2] и механический [3].";
    expect(extractCitationNumbers(text)).toEqual([2, 1, 3]);
  });

  it("не считает ссылкой скобки-слова и обычный текст в скобках", () => {
    expect(extractCitationNumbers("Как сказано в [Soi] и [см. выше], гемолиз [1]")).toEqual([1]);
  });

  it("извлекает скобки-слова отдельно", () => {
    expect(findPseudoTags("Ответ [Soi] и ещё [Skel], но [1] — ссылка")).toEqual(["[Soi]", "[Skel]"]);
    expect(findPseudoTags("Обычный текст без сносок")).toEqual([]);
  });
});

describe("валидатор ответа", () => {
  it("корректный ответ: все сноски есть в списке, скобок-слов нет", () => {
    const result = validateAnswerSources(
      "Гемолиз — разрушение эритроцитов [1]. Осмотический гемолиз идёт в гипотоническом растворе [2].",
      refs,
    );
    expect(result.ok).toBe(true);
    expect(result.cited).toEqual([1, 2]);
    expect(result.missing).toEqual([]);
    expect(result.pseudoTags).toEqual([]);
    expect(result.unused).toEqual([3]);
    expect(result.problems).toEqual([]);
  });

  it("выдуманный номер ловит ошибку", () => {
    const result = validateAnswerSources("Норма тромбоцитов 150–400 [7].", refs);
    expect(result.ok).toBe(false);
    expect(result.missing).toEqual([7]);
    expect(result.problems.join(" ")).toContain("[7]");
  });

  it("скобки-слова — ошибка формата", () => {
    const result = validateAnswerSources("Гемолиз [Soi] — разрушение эритроцитов [1].", refs);
    expect(result.ok).toBe(false);
    expect(result.pseudoTags).toEqual(["[Soi]"]);
    expect(result.problems.join(" ")).toContain("Скобки-слова");
  });

  it("ответ без единой сноски при непустом списке — предупреждение", () => {
    const result = validateAnswerSources("Гемолиз — разрушение эритроцитов.", refs);
    expect(result.ok).toBe(true);
    expect(result.cited).toEqual([]);
    expect(result.unused).toEqual([1, 2, 3]);
    expect(result.problems).toContain("В ответе нет ни одной сноски на источники.");
  });

  it("без источников валидатор не жалуется на отсутствие сносок, но ловит номера", () => {
    const none = validateAnswerSources("Ответ по общим знаниям.", []);
    expect(none.ok).toBe(true);
    expect(none.problems).toEqual([]);

    const invented = validateAnswerSources("Ответ со ссылкой [1].", []);
    expect(invented.ok).toBe(false);
    expect(invented.missing).toEqual([1]);
  });
});

describe("очистка ответа", () => {
  it("убирает скобки-слова, но оставляет валидные сноски и текст в скобках", () => {
    const cleaned = sanitizeAnswerCitations("Гемолиз [Soi] — разрушение эритроцитов [1] (см. выше).", refs);
    expect(cleaned).toBe("Гемолиз — разрушение эритроцитов [1] (см. выше).");
  });

  it("с dropUnknown убирает номера без источника, валидные оставляет", () => {
    const cleaned = sanitizeAnswerCitations("Гемолиз [1] и миф [9].", refs, { dropUnknown: true });
    expect(cleaned).toBe("Гемолиз [1] и миф.");
  });

  it("без dropUnknown выдуманный номер остаётся для валидатора", () => {
    const cleaned = sanitizeAnswerCitations("Гемолиз [1] и миф [9].", refs);
    expect(cleaned).toBe("Гемолиз [1] и миф [9].");
  });
});
