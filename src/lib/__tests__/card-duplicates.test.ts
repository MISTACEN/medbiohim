import { describe, expect, it } from "vitest";

import {
  findDuplicateCards,
  findSameQuestionGroups,
  findSelfDuplicateImages,
  normalizeImageKey,
  pickCanonical,
  questionSignature,
  shortImageKey,
} from "@/shared/diagnosticum/card-duplicates";

/** П. 33: дубли карточек — одна и та же картинка под разными id и источниками. */
describe("normalizeImageKey", () => {
  it("сводит абсолютную ссылку и путь статики к одному ключу", () => {
    const absolute = normalizeImageKey(
      "https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/ct-elastic-cartilage/shot-01.jpg",
    );
    const relative = normalizeImageKey("/library/lectures/gistologiya/Preparaty-Bonus/ct-elastic-cartilage/shot-01.jpg");
    expect(absolute).toBe("library/lectures/gistologiya/preparaty-bonus/ct-elastic-cartilage/shot-01.jpg");
    expect(relative).toBe(absolute);
  });

  it("убирает query, якорь, ./ и двойные слэши, %20 = пробел", () => {
    expect(normalizeImageKey("./5_Фотографии%20препаратов//Кровь.jpg?v=2#top")).toBe("5_фотографии препаратов/кровь.jpg");
    expect(normalizeImageKey("  \\library\\a\\b.jpg  ")).toBe("library/a/b.jpg");
  });

  it("пустое и нестроковое — пустой ключ", () => {
    expect(normalizeImageKey(null)).toBe("");
    expect(normalizeImageKey(undefined)).toBe("");
    expect(normalizeImageKey("   ")).toBe("");
  });
});

describe("pickCanonical", () => {
  it("обычная карточка важнее заведённой через редактор, даже если она позже", () => {
    const id = pickCanonical([
      { id: "feed-admin-3e09528693ef", createdAt: "2026-11-29T05:49:11Z" },
      { id: "feed-prep-bonus-ct-elastic-cartilage-01", createdAt: "2026-11-25T10:00:00Z" },
    ]);
    expect(id).toBe("feed-prep-bonus-ct-elastic-cartilage-01");
  });

  it("среди равных побеждает более ранняя, затем меньший id", () => {
    expect(
      pickCanonical([
        { id: "feed-prep-b", createdAt: "2026-11-26T00:00:00Z" },
        { id: "feed-prep-a", createdAt: "2026-11-25T00:00:00Z" },
      ]),
    ).toBe("feed-prep-a");
    expect(
      pickCanonical([
        { id: "feed-prep-z", createdAt: "2026-11-25T00:00:00Z" },
        { id: "feed-prep-a", createdAt: "2026-11-25T00:00:00Z" },
      ]),
    ).toBe("feed-prep-a");
    expect(pickCanonical([{ id: "feed-prep-only" }])).toBe("feed-prep-only");
    expect(pickCanonical([])).toBe("");
  });
});

describe("findDuplicateCards", () => {
  const cards = [
    { id: "feed-prep-bonus-ct-elastic-cartilage-01", image: "/library/lectures/gistologiya/preparaty-bonus/ct-elastic-cartilage/shot-01.jpg", createdAt: "2026-11-25T10:00:00Z" },
    { id: "feed-admin-3e09528693ef", image: "https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/ct-elastic-cartilage/shot-01.jpg", createdAt: "2026-11-29T05:49:11Z" },
    { id: "feed-prep-unique", image: "/content/histology/5_Фотографии препаратов/Кровь.jpg", createdAt: "2026-11-25T10:00:00Z" },
    { id: "feed-prep-no-image", image: "", createdAt: "2026-11-25T10:00:00Z" },
    { id: "feed-prep-no-image-2", image: null, createdAt: "2026-11-25T10:00:00Z" },
  ];

  it("находит группу «бонус-карточка + карточка редактора» и не трогает пустые снимки", () => {
    const groups = findDuplicateCards(cards);
    expect(groups).toHaveLength(1);
    expect(groups[0].canonicalId).toBe("feed-prep-bonus-ct-elastic-cartilage-01");
    expect(groups[0].duplicateIds).toEqual(["feed-admin-3e09528693ef"]);
    expect(groups[0].cardIds).toEqual(["feed-admin-3e09528693ef", "feed-prep-bonus-ct-elastic-cartilage-01"]);
    expect(groups[0].image).toBe("library/lectures/gistologiya/preparaty-bonus/ct-elastic-cartilage/shot-01.jpg");
  });

  it("уникальные карточки дублями не считаются", () => {
    expect(findDuplicateCards([cards[2], cards[3]])).toEqual([]);
    expect(findDuplicateCards([])).toEqual([]);
  });

  it("три карточки на один файл — один канон и два дубля", () => {
    const same = "/library/a.jpg";
    const groups = findDuplicateCards([
      { id: "feed-prep-1", image: same },
      { id: "feed-prep-2", image: `https://medbiohim.vercel.app${same}` },
      { id: "feed-admin-1", image: same },
    ]);
    expect(groups[0].canonicalId).toBe("feed-prep-1");
    expect(groups[0].duplicateIds).toEqual(["feed-admin-1", "feed-prep-2"]);
  });
});

describe("findSelfDuplicateImages", () => {
  it("доп. снимок, совпавший с основным, находится и не повторяется", () => {
    const key = "library/lectures/gistologiya/preparaty-bonus/ct-elastic-cartilage/shot-01.jpg";
    const dupes = findSelfDuplicateImages({
      id: "feed-admin-1",
      image: `https://medbiohim.vercel.app/${key}`,
      extraImages: [`https://medbiohim.vercel.app/${key}`, key, "/library/other.jpg"],
    });
    expect(dupes).toEqual([key]);
  });

  it("свой снимок отличен от основного — пусто", () => {
    expect(findSelfDuplicateImages({ id: "c", image: "/library/a.jpg", extraImages: ["/library/b.jpg"] })).toEqual([]);
    expect(findSelfDuplicateImages({ id: "c", image: "", extraImages: ["/library/a.jpg"] })).toEqual([]);
  });
});

describe("questionSignature / findSameQuestionGroups", () => {
  const question = {
    prompt: "Какой препарат изображён на фотографии?",
    options: [
      { id: "a", label: "Кровь мазок", correct: true },
      { id: "b", label: "Тонкая кишка", correct: false },
    ],
  };

  it("порядок ключей в jsonb не меняет сигнатуру", () => {
    const reordered = {
      options: [
        { correct: true, id: "a", label: "Кровь мазок" },
        { label: "Тонкая кишка", id: "b", correct: false },
      ],
      prompt: "Какой препарат изображён на фотографии?",
    };
    expect(questionSignature(question)).toBe(questionSignature(reordered));
    expect(questionSignature(question)).toContain("Какой препарат изображён на фотографии?");
  });

  it("одинаковый вопрос с разными снимками — группа, но не тот же снимок", () => {
    const groups = findSameQuestionGroups([
      { id: "feed-prep-1", image: "/library/a.jpg", question },
      { id: "feed-prep-2", image: "/library/b.jpg", question: { ...question } },
      { id: "feed-prep-3", image: "/library/c.jpg", question: { prompt: "Другой вопрос", options: [] } },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].cardIds).toEqual(["feed-prep-1", "feed-prep-2"]);
    expect(groups[0].sameImage).toBe(false);
  });

  it("один и тот же вопрос и один снимок — sameImage", () => {
    const groups = findSameQuestionGroups([
      { id: "feed-prep-1", image: "/library/a.jpg", question },
      { id: "feed-prep-2", image: "https://medbiohim.vercel.app/library/a.jpg", question },
    ]);
    expect(groups[0].sameImage).toBe(true);
  });

  it("без вопроса — пусто", () => {
    expect(findSameQuestionGroups([{ id: "a" }, { id: "b" }])).toEqual([]);
  });
});

describe("shortImageKey", () => {
  it("укорачивает общие префиксы для отчёта", () => {
    expect(shortImageKey("library/lectures/gistologiya/preparaty-bonus/ct-elastic-cartilage/shot-01.jpg")).toBe(
      "bonus/ct-elastic-cartilage/shot-01.jpg",
    );
    expect(shortImageKey("content/histology/5_Фотографии препаратов/Кровь.jpg")).toBe("content/5_Фотографии препаратов/Кровь.jpg");
  });
});
