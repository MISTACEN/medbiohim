import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  RAW_TOKENS,
  SERVICE_TOKEN_NAMES,
  displayName,
  isHiddenToken,
  isRawToken,
  normalizeToken,
} from "@/lib/displayNames";

/**
 * У-316: словарь названий. Студент не видит `preparation`, `unclassified`,
 * `supabase` и `histology` как есть — только русские названия (или ничего).
 */
describe("словарь названий (У-316)", () => {
  it("каждый сырой ключ переведён и никогда не возвращается как есть", () => {
    for (const token of RAW_TOKENS) {
      const shown = displayName(token);
      expect(shown).not.toBe(token);
      expect(shown).not.toMatch(new RegExp(`\\b${token}\\b`, "i"));
    }
  });

  it("известные ключи — по-русски", () => {
    expect(displayName("preparation")).toBe("Подготовка");
    expect(displayName("unclassified")).toBe("Без раздела");
    expect(displayName("histology")).toBe("Гистология");
  });

  it("служебный провайдер supabase не показывается вовсе", () => {
    expect(displayName("supabase")).toBe("");
    expect(isHiddenToken("supabase")).toBe(true);
    expect(isHiddenToken("Supabase")).toBe(true);
    expect(isHiddenToken("preparation")).toBe(false);
  });

  it("регистр и пробелы не ломают словарь", () => {
    expect(displayName("PreParation")).toBe("Подготовка");
    expect(displayName("  UNCLASSIFIED  ")).toBe("Без раздела");
    expect(normalizeToken("Preparation Card")).toBe("preparation_card");
  });

  it("неизвестное значение остаётся собой, пустое — пустым", () => {
    expect(displayName("Цитология и эмбриология")).toBe("Цитология и эмбриология");
    expect(displayName("organic_chemistry")).toBe("organic_chemistry");
    expect(displayName("")).toBe("");
    expect(displayName(null)).toBe("");
    expect(displayName(undefined)).toBe("");
  });

  it("в словаре нет дыр: каждый RAW_TOKENS описан", () => {
    for (const token of RAW_TOKENS) {
      expect(Object.keys(SERVICE_TOKEN_NAMES)).toContain(token);
      expect(isRawToken(token)).toBe(true);
    }
    expect(isRawToken("unknown")).toBe(false);
  });

  it("крошки берут названия из общего словаря, а не из своей копии", () => {
    const source = readFileSync(join(process.cwd(), "src", "components", "layout", "Breadcrumbs.tsx"), "utf8");
    expect(source).toMatch(/from "@\/lib\/displayNames"/);
    // Локальной копии `preparation: "…"` в крошках больше нет — один источник.
    expect(source).not.toMatch(/\bpreparation:\s*"/);
  });
});
