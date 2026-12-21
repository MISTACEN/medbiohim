import { describe, expect, it } from "vitest";

import {
  appendHighlightParam,
  highlightTerms,
  readHighlightQuery,
  splitHighlightParts,
} from "@/lib/search-highlight";

/**
 * У-813: подсветка совпадений в результатах поиска и глубоких ссылках.
 * Чистые функции разбора запроса и нарезки строки на диапазоны.
 */
describe("У-813: search-highlight — разбор запроса", () => {
  it("highlight важнее старого q, пустой запрос — пустая строка", () => {
    expect(readHighlightQuery(new URLSearchParams("highlight=кровь&q=сердце"))).toBe("кровь");
    expect(readHighlightQuery(new URLSearchParams("q=сердце"))).toBe("сердце");
    expect(readHighlightQuery(new URLSearchParams(""))).toBe("");
    expect(readHighlightQuery(null)).toBe("");
  });

  it("управляющие символы заменяются пробелами, длинный запрос обрезается", () => {
    expect(readHighlightQuery(new URLSearchParams("highlight=a%00b%1Fc"))).toBe("a b c");
    expect(readHighlightQuery(new URLSearchParams(`highlight=${"я".repeat(300)}`))).toHaveLength(120);
  });

  it("слова запроса: уникальные, длиннее одного символа, ё → е, длинные первыми", () => {
    expect(highlightTerms("Кровь кровь, Ёж! я")).toEqual(["кровь", "еж"]);
  });
});

describe("У-813: search-highlight — диапазоны совпадений", () => {
  it("несколько слов подсвечиваются отдельными кусками, текст не теряется", () => {
    const parts = splitHighlightParts("Кровь переносит кислород, кровь защищает", "кровь кислород");
    expect(parts.filter((part) => part.hit).map((part) => part.text)).toEqual([
      "Кровь",
      "кислород",
      "кровь",
    ]);
    expect(parts.map((part) => part.text).join("")).toBe(
      "Кровь переносит кислород, кровь защищает",
    );
  });

  it("регистр не важен, ё и е считаются одной буквой", () => {
    const parts = splitHighlightParts("Свёртывание КРОВИ", "крови свёртывание");
    expect(parts.filter((part) => part.hit).map((part) => part.text)).toEqual([
      "Свёртывание",
      "КРОВИ",
    ]);
  });

  it("пересекающиеся совпадения сливаются в один диапазон", () => {
    const parts = splitHighlightParts("кровь", "кровь ров");
    expect(parts).toEqual([{ text: "кровь", hit: true }]);
  });

  it("спецсимволы регулярных выражений ищутся как обычный текст", () => {
    const parts = splitHighlightParts("Реакция c++ (a) [b] и a+b", "c++ (a) [b]");
    expect(parts.map((part) => part.text).join("")).toBe("Реакция c++ (a) [b] и a+b");
    expect(parts.filter((part) => part.hit).map((part) => part.text)).toEqual(["c++ (a) [b]"]);
  });

  it("пустой запрос и пустой текст — подсветки нет", () => {
    expect(splitHighlightParts("Кровь", "")).toEqual([{ text: "Кровь", hit: false }]);
    expect(splitHighlightParts("", "кровь")).toEqual([]);
    expect(splitHighlightParts("Кровь", "   ")).toEqual([{ text: "Кровь", hit: false }]);
  });

  it("односимвольные слова и короткие запросы не подсвечиваются", () => {
    expect(splitHighlightParts("Кровь и сердце", "и")).toEqual([
      { text: "Кровь и сердце", hit: false },
    ]);
  });
});

describe("У-813: search-highlight — ссылка результата", () => {
  it("добавляет highlight с сохранением параметров и якоря", () => {
    expect(appendHighlightParam("/lectures/1", "кровь мазок")).toBe(
      "/lectures/1?highlight=%D0%BA%D1%80%D0%BE%D0%B2%D1%8C%20%D0%BC%D0%B0%D0%B7%D0%BE%D0%BA",
    );
    expect(appendHighlightParam("/practice?question=q-1#answer", "кровь")).toBe(
      "/practice?question=q-1&highlight=%D0%BA%D1%80%D0%BE%D0%B2%D1%8C#answer",
    );
  });

  it("пустой запрос ссылку не меняет, существующий highlight не дублируется", () => {
    expect(appendHighlightParam("/lectures/1", "  ")).toBe("/lectures/1");
    expect(appendHighlightParam("/lectures/1?highlight=x", "кровь")).toBe("/lectures/1?highlight=x");
  });
});
