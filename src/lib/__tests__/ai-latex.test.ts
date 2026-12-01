import { describe, expect, it } from "vitest";
import { latexToText } from "@/lib/chemistry/aiLatex";

describe("LaTeX в ответах ИИ", () => {
  it("превращает схему сопряжения в читаемую строку", () => {
    const raw = String.raw`\[ \text{Ar–C≡N} \;\rightleftharpoons\; \text{Ar}+=C=N- \]`;
    const out = latexToText(raw);
    expect(out).not.toContain("\\");
    expect(out).not.toContain("text{");
    expect(out).toContain("⇌");
    expect(out).toContain("Ar–C≡N");
    expect(out).toContain("⁺");
    expect(out).toContain("⁻");
  });

  it("снимает обёртки $…$ и \(…\)", () => {
    expect(latexToText(String.raw`энергия $\Delta H$ реакции`)).toContain("Δ H");
    expect(latexToText(String.raw`угол \(\alpha\)`)).toContain("α");
  });

  it("дроби и корни", () => {
    expect(latexToText(String.raw`\frac{a}{b}`)).toBe("(a)/(b)");
    expect(latexToText(String.raw`\sqrt{2}`)).toBe("√(2)");
  });

  it("не трогает обычный markdown", () => {
    const text = "**Ключ верен.**\n- пункт\n- ещё пункт";
    expect(latexToText(text)).toBe(text);
  });

  it("убирает неизвестные команды, оставляя смысл", () => {
    expect(latexToText(String.raw`\unknowncmd{Ar}`)).toContain("Ar");
  });
});
