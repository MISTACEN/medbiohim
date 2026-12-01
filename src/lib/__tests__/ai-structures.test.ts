import { describe, expect, it } from "vitest";
import { extractSmilesTokens, looksLikeSmiles } from "@/lib/chemistry/aiStructures";

describe("структуры в ответе ИИ", () => {
  it("вытаскивает токены и убирает их из текста", () => {
    const { text, tokens } = extractSmilesTokens(
      "У кислоты два хиральных центра.\n[smiles:OC(=O)C(Cl)C(O)C(=O)O|3-хлор-2-гидроксибутандиовая кислота]\nВывод: 4 стереоизомера.",
    );
    expect(tokens).toHaveLength(1);
    expect(tokens[0].smiles).toBe("OC(=O)C(Cl)C(O)C(=O)O");
    expect(tokens[0].label).toContain("3-хлор");
    expect(text).not.toContain("[smiles:");
    expect(text).toContain("4 стереоизомера");
  });

  it("не дублирует одинаковые SMILES и ограничивает список", () => {
    const same = "[smiles:CCO] дважды [smiles:CCO]";
    expect(extractSmilesTokens(same).tokens).toHaveLength(1);
    const many = Array.from({ length: 9 }, (_, i) => `[smiles:C${"C".repeat(i)}O]`).join(" ");
    expect(extractSmilesTokens(many).tokens.length).toBeLessThanOrEqual(6);
  });

  it("не трогает обычный текст и чужие скобки", () => {
    const { text, tokens } = extractSmilesTokens("Ответ: [N] сноска, [chem:photo.png] картинка");
    expect(tokens).toHaveLength(0);
    expect(text).toContain("[chem:photo.png]");
  });

  it("проверка «похоже на SMILES»", () => {
    expect(looksLikeSmiles("CC(=O)O")).toBe(true);
    expect(looksLikeSmiles("OC(=O)C(Cl)C(O)C(=O)O")).toBe(true);
    expect(looksLikeSmiles("уксусная кислота")).toBe(false);
    expect(looksLikeSmiles("")).toBe(false);
  });
});
