import { describe, expect, it } from "vitest";

import { buildImageCoverage, draftInsertRows } from "@/shared/diagnosticum/image-coverage";

/** П. 32: покрытие препаратов снимками и черновик дополнительных снимков. */
describe("buildImageCoverage", () => {
  const cards = [
    { id: "feed-prep-1", name: "Кровь мазок", image: "content/a.jpg", createdAt: "2026-11-25T10:00:00Z" },
    { id: "feed-prep-2", name: "кровь  мазок", image: "content/b.jpg", createdAt: "2026-11-25T11:00:00Z" },
    { id: "feed-prep-3", name: "Кровь мазок", image: "content/c.jpg", createdAt: "2026-11-25T12:00:00Z" },
    { id: "feed-prep-4", name: "Почка", image: "content/d.jpg", createdAt: "2026-11-25T10:00:00Z" },
  ];

  it("группирует по нормализованному названию и выбирает канон", () => {
    const { preparations } = buildImageCoverage(cards);
    const blood = preparations.find((item) => item.key === "кровь-мазок");
    expect(blood).toBeDefined();
    expect(blood?.cardIds).toEqual(["feed-prep-1", "feed-prep-2", "feed-prep-3"]);
    expect(blood?.canonicalId).toBe("feed-prep-1");
    expect(blood?.images).toEqual(["content/a.jpg", "content/b.jpg", "content/c.jpg"]);
  });

  it("канону предлагаются снимки одноимённых карточек, нумерация продолжает его снимки", () => {
    const { preparations } = buildImageCoverage(cards);
    const blood = preparations.find((item) => item.key === "кровь-мазок");
    expect(blood?.draft).toEqual([
      { card_id: "feed-prep-1", image: "content/b.jpg", caption: "кровь  мазок", sort_order: 1, from_card_id: "feed-prep-2" },
      { card_id: "feed-prep-1", image: "content/c.jpg", caption: "Кровь мазок", sort_order: 2, from_card_id: "feed-prep-3" },
    ]);
  });

  it("одиночный препарат черновика не даёт", () => {
    const { preparations } = buildImageCoverage(cards);
    const kidney = preparations.find((item) => item.key === "почка");
    expect(kidney?.draft).toEqual([]);
    expect(kidney?.images).toEqual(["content/d.jpg"]);
  });

  it("снимок, который у канона уже есть в доп. снимках, второй раз не предлагается", () => {
    const { preparations } = buildImageCoverage([
      { id: "feed-prep-1", name: "Почка", image: "content/a.jpg", extraImages: ["content/b.jpg"] },
      { id: "feed-prep-2", name: "Почка", image: "content/b.jpg" },
      { id: "feed-prep-3", name: "Почка", image: "content/c.jpg" },
    ]);
    expect(preparations[0].draft.map((row) => row.image)).toEqual(["content/c.jpg"]);
    // У канона уже два снимка (основной + дополнительный) — новый получает sort_order 2.
    expect(preparations[0].draft[0].sort_order).toBe(2);
  });

  it("сводка считает карточки, препараты, одиночные снимки и черновик", () => {
    const { summary } = buildImageCoverage([
      ...cards,
      { id: "feed-prep-5", name: "Почка", image: "content/e.jpg", extraImages: ["content/f.jpg"] },
    ]);
    expect(summary.cards).toBe(5);
    expect(summary.preparations).toBe(2);
    expect(summary.cardsWithExtra).toBe(1);
    expect(summary.singleImageCards).toBe(4);
    // Черновик есть у обеих групп: у «Кровь мазок» 2 снимка-брата, у «Почки» — 1
    // (основной снимок второй карточки; её доп. снимок в черновик не идёт).
    expect(summary.groupsWithDraft).toBe(2);
    expect(summary.draftRows).toBe(3);
    expect(summary.distinctImages).toBe(6);
  });

  it("карточка без названия попадает в группу «без-названия», а не теряется", () => {
    const { preparations } = buildImageCoverage([
      { id: "feed-prep-x", name: "   ", image: "content/x.jpg" },
      { id: "feed-prep-y", name: "", image: "content/y.jpg" },
    ]);
    const group = preparations.find((item) => item.key === "без-названия");
    expect(group?.cardIds).toEqual(["feed-prep-x", "feed-prep-y"]);
    expect(group?.draft).toHaveLength(1);
  });

  it("пустой список — пустая сводка", () => {
    const { preparations, summary } = buildImageCoverage([]);
    expect(preparations).toEqual([]);
    expect(summary.cards).toBe(0);
    expect(summary.draftRows).toBe(0);
  });
});

describe("draftInsertRows", () => {
  it("отдаёт строки черновика без служебных полей", () => {
    const coverage = buildImageCoverage([
      { id: "feed-prep-1", name: "Кровь мазок", image: "content/a.jpg" },
      { id: "feed-prep-2", name: "Кровь мазок", image: "content/b.jpg" },
    ]);
    expect(draftInsertRows(coverage)).toEqual([
      { card_id: "feed-prep-1", sort_order: 1, caption: "Кровь мазок", source_image: "content/b.jpg" },
    ]);
  });
});
