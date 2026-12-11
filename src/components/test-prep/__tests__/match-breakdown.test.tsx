import { describe, expect, it } from "vitest";
import { buildMatchPairs, normalizeMatchPart } from "@/components/test-prep/match-breakdown";

describe("разбор соответствий по парам", () => {
  it("помечает верные и неверные пары отдельно", () => {
    const pairs = buildMatchPairs("Мотивация|Речь|Память", JSON.stringify(["Речь", "Речь", "Память"]), [
      "А. функция",
      "Б. функция",
      "В. функция",
    ]);
    expect(pairs).toHaveLength(3);
    expect(pairs?.map((p) => p.ok)).toEqual([false, true, true]);
    expect(pairs?.[1].given).toBe("Речь");
    expect(pairs?.[1].expected).toBe("Речь");
  });

  it("без эталона разбора нет: «неверно» показывать не на чем", () => {
    expect(buildMatchPairs("", JSON.stringify(["Речь"]), ["А"])).toBeNull();
  });

  it("понимает пустые пары и разную запись эталона", () => {
    const pairs = buildMatchPairs("A|B", JSON.stringify(["", "B"]), ["1", "2"]);
    expect(pairs?.map((p) => p.ok)).toEqual([false, true]);
    expect(pairs?.[0].given).toBe("");
  });

  it("нормализация не даёт разнице регистра и ё решать судьбу пары", () => {
    expect(normalizeMatchPart("  Ёж  —  ЁЖ ")).toBe(normalizeMatchPart("еж - еж"));
  });
});
