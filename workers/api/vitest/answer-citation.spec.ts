import { describe, expect, it } from "vitest";

/**
 * Цитата проверяющего: принимается только то, что дословно есть в источнике.
 *
 * Это защита от самого правдоподобного класса ошибок ИИ — выдуманной цитаты.
 * Проверка на глаз («похоже на правду») не работает: модель пишет красиво.
 */
import { attachCitation, findCitation, normalizeForMatch } from "../src/lib/answer-citation";

const REFERENCE =
  "Гликолиз протекает в цитоплазме, потому что все его ферменты растворимы и не связаны с мембранами. " +
  "Итог гликолиза — две молекулы АТФ и две молекулы пирувата на одну молекулу глюкозы.";

describe("цитата проверяющего", () => {
  it("дословный фрагмент источника принимается", () => {
    const got = findCitation(REFERENCE, "все его ферменты растворимы и не связаны с мембранами");
    expect(got?.quote).toContain("ферменты растворимы");
    expect(got?.at).toBeGreaterThan(0);
  });

  it("выдуманная цитата не принимается, даже если звучит по теме", () => {
    expect(findCitation(REFERENCE, "гликолиз идёт в матриксе митохондрии, где работают ферменты дыхательной цепи")).toBeNull();
  });

  it("регистр, ё/е и кавычки не мешают", () => {
    const ref = "Показатель «СОЭ» повышается при воспалении, ёмкость буфера падает.";
    expect(findCitation(ref, 'показатель «соэ» повышается при воспалении')).not.toBeNull();
  });

  it("склейка двух мест через многоточие проверяется по самому длинному куску", () => {
    const got = findCitation(REFERENCE, "Итог гликолиза — две молекулы АТФ и две молекулы пирувата… как и в цикле Кребса");
    expect(got?.quote).toContain("Итог гликолиза");
  });

  it("короткая цитата не принимается: «клетка» есть в любом тексте", () => {
    expect(findCitation(REFERENCE, "в цитоплазме")).toBeNull();
  });

  it("пересказ своими словами не принимается", () => {
    expect(findCitation(REFERENCE, "потому что ферменты там растворены и не привязаны к мембране")).toBeNull();
  });

  it("пустой источник или пустая цитата — цитаты нет", () => {
    expect(findCitation("", "все его ферменты растворимы и не связаны с мембранами")).toBeNull();
    expect(findCitation(REFERENCE, "   ")).toBeNull();
    expect(findCitation(null, null)).toBeNull();
  });

  it("вердикт остаётся без цитаты, если источника нет", () => {
    const verdict = attachCitation({ verdict: "key", why: "ключ согласуется с эталоном", quote: REFERENCE.slice(0, 60) }, "");
    expect(verdict).toMatchObject({ verdict: "key" });
    expect(verdict.citation).toBeNull();
    expect("quote" in verdict).toBe(false);
  });

  it("вердикт сохраняется вместе с найденной цитатой", () => {
    const verdict = attachCitation(
      { verdict: "user", why: "ключ ошибается", quote: "Итог гликолиза — две молекулы АТФ и две молекулы пирувата на одну молекулу глюкозы." },
      REFERENCE,
    );
    expect(verdict).toMatchObject({ verdict: "user", why: "ключ ошибается" });
    expect(verdict.citation?.quote).toContain("две молекулы АТФ");
  });

  it("нормализация не теряет кириллицу и схлопывает переносы", () => {
    expect(normalizeForMatch("А\n\n Б   В")).toBe("а б в");
    expect(normalizeForMatch("ЁЖИК — «ЁЖ»")).toBe("ежик - еж");
  });
});
