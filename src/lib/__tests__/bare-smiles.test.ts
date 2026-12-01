import { describe, expect, it } from "vitest";
import { findBareSmiles, looksLikeStructure } from "@/lib/chemistry/aiStructures";

const ANSWER = `Phenol (правильный ответ): c1ccc(cc1)O
Benzonitrile (ваш вариант): c1ccc(cc1)C#N
Benzoic acid: c1ccc(cc1)C(=O)O
Iodobenzene: c1ccc(cc1)I
Benzaldehyde: c1ccc(cc1)C=O`;

describe("SMILES без разметки", () => {
  it("находит строки «Название: SMILES» и делает подписи", () => {
    const { tokens } = findBareSmiles(ANSWER);
    expect(tokens).toHaveLength(5);
    expect(tokens[0].smiles).toBe("c1ccc(cc1)O");
    expect(tokens[0].label).toBe("Phenol");
    expect(tokens[1].label).toBe("Benzonitrile");
  });

  it("убирает из подписи пометку «(правильный ответ)»", () => {
    const { tokens } = findBareSmiles("Phenol (правильный ответ): c1ccc(cc1)O");
    expect(tokens[0].label).toBe("Phenol");
  });

  it("не трогает обычный текст и слова", () => {
    const plain = "Ключ верен. Бензонитрил — это C6H5CN по названию.";
    const { tokens, text } = findBareSmiles(plain);
    expect(tokens).toHaveLength(0);
    expect(text).toBe(plain);
  });

  it("проверка «похоже на SMILES»", () => {
    expect(looksLikeStructure("c1ccc(cc1)O")).toBe(true);
    expect(looksLikeStructure("C1=CC=CC=C1")).toBe(true);
    expect(looksLikeStructure("Benzonitrile")).toBe(false);
    expect(looksLikeStructure("правильный")).toBe(false);
    expect(looksLikeStructure("Ph")).toBe(false);
  });

  it("строки с открытым списком остаются в тексте", () => {
    const { text, tokens } = findBareSmiles("Сравнение:\n- фенол: c1ccc(cc1)O\n- бензол: c1ccccc1");
    expect(tokens.map((token) => token.smiles)).toEqual(["c1ccc(cc1)O", "c1ccccc1"]);
    expect(text).toContain("Сравнение");
  });
});
