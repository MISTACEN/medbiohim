import { describe, expect, it } from "vitest";
import { findLatinTerms, latinHintText } from "@/lib/latin";
import { LATIN_GLOSSARY } from "@/data/latin-glossary";

describe("findLatinTerms — подсказки по латинским терминам", () => {
  it("находит термин в любом регистре и отдаёт значение", () => {
    const hits = findLatinTerms("Hepar расположен в правом подреберье, рядом с ren");
    expect(hits.map((h) => h.form)).toEqual(["Hepar", "ren"]);
    expect(hits[0].entry.meaning).toBe("печень");
    expect(hits[1].entry.meaning).toBe("почка");
    expect(latinHintText(hits[0].entry)).toBe("лат. hepar, hepatis — печень");
  });

  it("находит косвенные формы из словаря (cordis, sanguinis, ossis)", () => {
    const hits = findLatinTerms("tonus cordis; состав sanguinis; cortex ossis");
    expect(hits.map((h) => h.form)).toEqual(["cordis", "sanguinis", "ossis"]);
    expect(hits.map((h) => h.entry.meaning)).toEqual(["сердце", "кровь", "кость (род. п. — ossis)"]);
  });

  it("не цепляет русские слова и латинские слова целиком длиннее (heparin)", () => {
    expect(findLatinTerms("Кровь и печень — русские слова")).toEqual([]);
    expect(findLatinTerms("heparin")).toEqual([]);
    expect(findLatinTerms("")).toEqual([]);
  });

  it("у каждого термина словаря есть словарная форма и значение", () => {
    for (const entry of LATIN_GLOSSARY) {
      expect(entry.latin.trim().length).toBeGreaterThan(1);
      expect(entry.meaning.trim().length).toBeGreaterThan(1);
    }
  });
});
