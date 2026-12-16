import { describe, expect, it } from "vitest";
import {
  KIND_LABELS, availableFormats, filterLibraryItems, kindOf, searchAndFilter,
  sortLibraryItems, type LibraryFilterItem,
} from "../libraryFilters";

/** стр. 89 — поиск и фильтрация: фильтры сужают, сортировка детерминирована. */

function item(patch: Partial<LibraryFilterItem> = {}): LibraryFilterItem {
  return {
    title: "Методичка",
    subject: "Физиология",
    subjectSlug: "physiology",
    type: "Word · методичка",
    extension: "docx",
    ...patch,
  };
}

const LIBRARY: LibraryFilterItem[] = [
  item({ title: "Физиология ЦНС", type: "Word · практические работы", extension: "doc" }),
  item({ title: "Агаджанян Н.А. Основы физиологии человека, том 1", type: "PDF · учебник", extension: "pdf" }),
  item({ title: "Атлас микропрепаратов", subject: "Гистология", subjectSlug: "histology", type: "Атлас", extension: "pdf" }),
  item({ title: "Лекция: сердце", subject: "Физиология", subjectSlug: "physiology", type: "Презентация", extension: "pptx" }),
  item({ title: "Прочий конспект", subject: "Биология", subjectSlug: "biology", type: "Заметки", extension: "txt" }),
];

describe("kindOf", () => {
  it("определяет вид по названию и подписи", () => {
    expect(kindOf({ title: "Физиология ЦНС", type: "Word · практические работы" })).toBe("manual");
    expect(kindOf({ title: "Агаджанян, том 1", type: "PDF · учебник" })).toBe("textbook");
    expect(kindOf({ title: "Атлас микропрепаратов" })).toBe("atlas");
    expect(kindOf({ title: "Лекция: сердце", type: "Презентация" })).toBe("lecture");
    expect(kindOf({ title: "Что-то иное", type: "" })).toBe("other");
  });

  it("сокращение «метод.» попадает в тот же вид, что и «методичка»", () => {
    expect(kindOf({ title: "Физиология крови", type: "Word · метод. указания" })).toBe("manual");
  });
});

describe("availableFormats", () => {
  it("собирает уникальные расширения без точки, отсортированные", () => {
    expect(availableFormats(LIBRARY)).toEqual(["doc", "pdf", "pptx", "txt"]);
    expect(availableFormats([{ title: "x", extension: ".PDF" }])).toEqual(["pdf"]);
    expect(availableFormats([{ title: "без расширения" }])).toEqual([]);
  });
});

describe("filterLibraryItems", () => {
  it("пустые фильтры ничего не исключают", () => {
    expect(filterLibraryItems(LIBRARY, {})).toHaveLength(LIBRARY.length);
    expect(filterLibraryItems(LIBRARY, null)).toHaveLength(LIBRARY.length);
  });

  it("фильтр по предмету работает и по slug, и по названию, и по корню", () => {
    expect(filterLibraryItems(LIBRARY, { subject: "histology" }).map((i) => i.title)).toEqual(["Атлас микропрепаратов"]);
    expect(filterLibraryItems(LIBRARY, { subject: "физиология" })).toHaveLength(3);
    expect(filterLibraryItems(LIBRARY, { subject: "физиологии" })).toHaveLength(3);
    // Короткий ввод, который не является префиксом предмета, ничего не находит.
    expect(filterLibraryItems(LIBRARY, { subject: "физ" })).toHaveLength(0);
  });

  it("фильтр по виду материала: методички и учебники отдельно", () => {
    expect(filterLibraryItems(LIBRARY, { kinds: ["manual"] }).map((i) => i.title)).toEqual([
      "Физиология ЦНС",
    ]);
    expect(filterLibraryItems(LIBRARY, { kinds: ["textbook", "atlas"] }).map((i) => i.title)).toEqual([
      "Агаджанян Н.А. Основы физиологии человека, том 1",
      "Атлас микропрепаратов",
    ]);
  });

  it("фильтр по формату", () => {
    expect(filterLibraryItems(LIBRARY, { formats: ["pdf"] }).map((i) => i.title)).toEqual([
      "Агаджанян Н.А. Основы физиологии человека, том 1",
      "Атлас микропрепаратов",
    ]);
    // Карточка без расширения под фильтр формата не попадает.
    expect(filterLibraryItems([{ title: "Без формата" }], { formats: ["pdf"] })).toHaveLength(0);
  });

  it("фильтры пересекаются (И, а не ИЛИ)", () => {
    expect(filterLibraryItems(LIBRARY, { subject: "physiology", formats: ["pdf"] }).map((i) => i.title)).toEqual([
      "Агаджанян Н.А. Основы физиологии человека, том 1",
    ]);
  });

  it("KIND_LABELS — по-русски, для интерфейса", () => {
    expect(KIND_LABELS.manual).toBe("Методички и пособия");
  });
});

describe("sortLibraryItems", () => {
  const dated = [
    { title: "Второй", addedAt: "2026-12-02T10:00:00.000Z" },
    { title: "Третий", addedAt: "2026-12-03T10:00:00.000Z" },
    { title: "Первый", addedAt: "2026-12-01T10:00:00.000Z" },
    { title: "Без даты", addedAt: null },
  ];

  it("relevance сохраняет порядок (его задаёт поиск)", () => {
    expect(sortLibraryItems(dated, "relevance").map((i) => i.title)).toEqual(["Второй", "Третий", "Первый", "Без даты"]);
    expect(sortLibraryItems(dated, null).map((i) => i.title)).toEqual(["Второй", "Третий", "Первый", "Без даты"]);
  });

  it("по названию — по-русски", () => {
    expect(sortLibraryItems(dated, "title").map((i) => i.title)).toEqual(["Без даты", "Второй", "Первый", "Третий"]);
  });

  it("новые сверху, карточки без даты — в конце", () => {
    const newest = sortLibraryItems(dated, "newest").map((i) => i.title);
    expect(newest[0]).toBe("Третий");
    expect(newest[newest.length - 1]).toBe("Без даты");
    expect(sortLibraryItems(dated, "oldest")[0].title).toBe("Первый");
  });
});

describe("searchAndFilter", () => {
  it("фильтры, потом сортировка — один вызов", () => {
    const result = searchAndFilter(LIBRARY, { subject: "physiology" }, "title");
    expect(result.map((i) => i.title)).toEqual([
      "Агаджанян Н.А. Основы физиологии человека, том 1",
      "Лекция: сердце",
      "Физиология ЦНС",
    ]);
  });
});
