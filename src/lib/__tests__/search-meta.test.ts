import { describe, expect, it } from "vitest";

import { searchMetaLabel, TYPE_LABEL } from "@/components/search/model";

/**
 * B-011: в метаданных результата Worker отдаёт внутренние ключи. В карточке
 * поиска не должно быть «unclassified» и «preparation» — только название
 * раздела или предмета.
 */
describe("searchMetaLabel", () => {
  it("прячет служебные метки поиска", () => {
    expect(searchMetaLabel("preparation")).toBe("");
    expect(searchMetaLabel("identify")).toBe("");
    expect(searchMetaLabel("mbh")).toBe("");
  });

  it("объясняет «unclassified» по-русски", () => {
    expect(searchMetaLabel("unclassified")).toBe("Без раздела");
    expect(searchMetaLabel("UNCLASSIFIED")).toBe("Без раздела");
  });

  it("оставляет нормальные названия как есть", () => {
    expect(searchMetaLabel("Гистология")).toBe("Гистология");
    expect(searchMetaLabel("Цитология и эмбриология")).toBe("Цитология и эмбриология");
  });

  it("разворачивает слаг предмета в название", () => {
    expect(searchMetaLabel("organic_chemistry")).toBe("Органическая химия");
    expect(searchMetaLabel("histology")).toBe("Гистология, цитология");
  });

  it("для пустого значения ничего не выводит", () => {
    expect(searchMetaLabel("")).toBe("");
    expect(searchMetaLabel(null)).toBe("");
    expect(searchMetaLabel(undefined)).toBe("");
  });

  it("подписи типов не содержат служебных ключей", () => {
    for (const label of Object.values(TYPE_LABEL)) {
      expect(label).not.toMatch(/^[a-z_]+$/);
    }
  });
});
