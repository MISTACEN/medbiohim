import { describe, expect, it } from "vitest";

import {
  METHODICAL_DEFAULT_LIMIT,
  buildMethodicalBlock,
  methodicalDocKind,
  methodicalQueryTokens,
  selectMethodicalSources,
  type MethodicalDoc,
} from "@/shared/ai/methodical-sources";

const docs: MethodicalDoc[] = [
  {
    id: "m1",
    title: "Методичка «Физиология крови»",
    kind: "methodical",
    subjectSlug: "physiology",
    text: "Механизм гемолиза эритроцитов: осмотический гемолиз идёт в гипотоническом растворе. Механическая прочность мембраны снижается при старении.",
    url: "/library/physiology/krov-endokrin.doc",
  },
  {
    id: "l1",
    title: "Агаджанян. Основы физиологии человека",
    kind: "textbook",
    subjectSlug: "physiology",
    text: "Гемолиз эритроцитов описан в главе о крови; механизм осмотического гемолиза связан с притоком воды в клетку.",
  },
  {
    id: "x1",
    title: "Методичка «Пищеварение»",
    kind: "methodical",
    subjectSlug: "physiology",
    text: "Желудочный сок содержит соляную кислоту и пепсин; переваривание белка начинается в желудке.",
  },
  {
    id: "h1",
    title: "Гистология крови",
    kind: "methodical",
    subjectSlug: "histology",
    text: "Механизм гемолиза эритроцитов рассматривается на препаратах мазка крови.",
  },
];

describe("methodicalQueryTokens", () => {
  it("приводит падежи к основам и выкидывает служебные слова", () => {
    expect(methodicalQueryTokens("Объясни, пожалуйста, механизм гемолиза эритроцитов?")).toEqual([
      "механизм",
      "гемолиз",
      "эритроцит",
    ]);
  });

  it("пустой запрос или только служебные слова дают пустой список", () => {
    expect(methodicalQueryTokens("")).toEqual([]);
    expect(methodicalQueryTokens("что это такое и как это работает")).toEqual([]);
  });
});

describe("methodicalDocKind", () => {
  it("различает методичку, учебник библиотеки и лекцию", () => {
    expect(methodicalDocKind("methodical")).toEqual({ kind: "methodical", label: "Методичка", authority: "methodical" });
    expect(methodicalDocKind("guide")).toEqual({ kind: "methodical", label: "Методичка", authority: "methodical" });
    expect(methodicalDocKind("textbook")).toEqual({ kind: "library", label: "Учебник", authority: "library" });
    expect(methodicalDocKind("pdf")).toEqual({ kind: "library", label: "Библиотека", authority: "library" });
    expect(methodicalDocKind("lecture")).toEqual({ kind: "lecture", label: "Лекция", authority: "course" });
  });

  it("неизвестный текстовый материал кафедры считает методичкой", () => {
    expect(methodicalDocKind("").kind).toBe("methodical");
    expect(methodicalDocKind("какой-то-тип").authority).toBe("methodical");
  });
});

describe("selectMethodicalSources", () => {
  const query = "Объясни механизм гемолиза эритроцитов";

  it("находит релевантные методичку и учебник, отсекая чужое и чужие предметы", () => {
    const hits = selectMethodicalSources({ docs, query, subjectSlug: "physiology" });
    const ids = hits.map((hit) => hit.id).sort();

    expect(ids).toEqual(["l1", "m1"]);
    expect(ids).not.toContain("x1"); // не по теме
    expect(ids).not.toContain("h1"); // другой предмет
  });

  it("выдаёт тип, подпись и authority каждому источнику", () => {
    const hits = selectMethodicalSources({ docs, query, subjectSlug: "physiology" });
    const methodical = hits.find((hit) => hit.id === "m1");
    const library = hits.find((hit) => hit.id === "l1");

    expect(methodical).toMatchObject({
      kind: "methodical",
      kindLabel: "Методичка",
      authority: "methodical",
      url: "/library/physiology/krov-endokrin.doc",
    });
    expect(library).toMatchObject({ kind: "library", kindLabel: "Учебник", authority: "library", url: null });
  });

  it("нумерация сносок сквозная с единицы", () => {
    const many = selectMethodicalSources({ docs, query, subjectSlug: "physiology", limit: 2 });
    expect(many.map((hit) => hit.n)).toEqual([1, 2]);
  });

  it("limit ограничивает число источников", () => {
    const one = selectMethodicalSources({ docs, query, subjectSlug: "physiology", limit: 1 });
    expect(one).toHaveLength(1);
  });

  it("без subjectSlug ищет по всем предметам", () => {
    const ids = selectMethodicalSources({ docs, query }).map((hit) => hit.id).sort();
    expect(ids).toEqual(["h1", "l1", "m1"]);
  });

  it("нерелевантный запрос не возвращает источников", () => {
    expect(selectMethodicalSources({ docs, query: "космические корабли и планеты", subjectSlug: "physiology" })).toEqual([]);
  });

  it("пустой запрос, пустой текст и пустой список — без результатов", () => {
    expect(selectMethodicalSources({ docs, query: "" })).toEqual([]);
    expect(selectMethodicalSources({ docs: [{ id: "e", title: "Пусто", text: "  " }], query })).toEqual([]);
    expect(selectMethodicalSources({ docs: [], query })).toEqual([]);
  });

  it("длинный текст обрезается вокруг совпадения с многоточием", () => {
    const long: MethodicalDoc = {
      id: "long",
      title: "Длинная методичка",
      kind: "methodical",
      text: `Вступление. ${"гемолиз ".repeat(150)}`,
    };
    const hits = selectMethodicalSources({ docs: [long], query: "гемолиз", limit: 1 });
    expect(hits).toHaveLength(1);
    expect(hits[0].excerpt.length).toBeLessThanOrEqual(601);
    expect(hits[0].excerpt.endsWith("…")).toBe(true);
  });

  it("по умолчанию берёт не больше трёх источников", () => {
    expect(METHODICAL_DEFAULT_LIMIT).toBe(3);
  });
});

describe("buildMethodicalBlock: блок для system-prompt", () => {
  const hits = selectMethodicalSources({ docs, query: "механизм гемолиза эритроцитов", subjectSlug: "physiology" });

  it("нумерует фрагменты и требует сноску [N] цифрой", () => {
    const block = buildMethodicalBlock(hits);
    expect(block).toContain("[1]");
    expect(block).toContain("[2]");
    expect(block).toMatch(/Методичка «Методичка «Физиология крови»»|Методичка «Методичка/);
    expect(block).toContain("после каждого утверждения из фрагмента");
    expect(block).toContain("только цифра, без слов");
    expect(block).toContain("не выдумывай ссылку");
  });

  it("пустой список даёт пустой блок", () => {
    expect(buildMethodicalBlock([])).toBe("");
    expect(buildMethodicalBlock(null as unknown as [])).toBe("");
  });
});
