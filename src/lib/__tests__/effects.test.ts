import { describe, expect, it } from "vitest";
import {
  EFFECT_ENTRIES,
  effectByKey,
  effectRole,
  effectSigns,
  explainEffect,
  splitEffectTokens,
  parseEffectToken,
  normalizeEffectKey,
} from "@/lib/chemistry/effects";

describe("таблица электронных эффектов", () => {
  it("id уникальны", () => {
    const ids = EFFECT_ENTRIES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("роль выводится из знаков, а не хранится отдельно", () => {
    expect(effectRole(effectByKey("no2")!)).toBe("acceptor");
    expect(effectRole(effectByKey("ch3")!)).toBe("donor");
    expect(effectRole(effectByKey("oh")!)).toBe("mixed");
    expect(effectRole(effectByKey("br")!)).toBe("mixed");
    expect(effectRole(effectByKey("ccl3")!)).toBe("acceptor");
  });

  it("у каждой записи есть объяснение", () => {
    for (const entry of EFFECT_ENTRIES) {
      expect(entry.note.length).toBeGreaterThan(20);
      expect(entry.examples.length).toBeGreaterThan(0);
    }
  });
});

describe("поиск по ключу", () => {
  it("находит запись по id, по формуле группы и по псевдониму", () => {
    expect(effectByKey("no2")?.id).toBe("no2");
    expect(effectByKey("NO₂")?.id).toBe("no2");
    expect(effectByKey("−CH₃")?.id).toBe("ch3");
    expect(effectByKey("Hal")?.id).toBe("cl");
    expect(effectByKey("C(CH₃)₃")?.id).toBe("tbu");
    expect(effectByKey("O⁻")?.id ?? effectByKey("o-minus")?.id).toBe("o-minus");
    expect(effectByKey("нет-такого")).toBeUndefined();
  });

  it("нормализация не зависит от регистра и подстрочных цифр", () => {
    expect(normalizeEffectKey("−NO₂")).toBe("no2");
    expect(normalizeEffectKey(" CH3 ")).toBe("ch3");
  });

  it("подпись показывает оба знака", () => {
    expect(effectSigns(effectByKey("no2")!)).toBe("−I, −M");
    expect(effectSigns(effectByKey("ch3")!)).toBe("+I, +M");
    expect(effectSigns(effectByKey("ccl3")!)).toBe("−I");
  });
});

describe("объяснение для разбора", () => {
  it("карбонил объясняет «против Марковникова»", () => {
    const text = explainEffect("carbonyl")!;
    expect(text).toContain("против правила Марковникова");
    expect(text).toContain("акцептор");
  });

  it("нитрогруппа объясняет мета-ориентацию", () => {
    expect(explainEffect("no2")).toContain("мета");
    expect(explainEffect("нет-такого")).toBeNull();
  });
});

describe("разметка {{eff:…}}", () => {
  it("режет текст на куски", () => {
    const chunks = splitEffectTokens("Акцептор {{eff:no2}} обедняет кольцо");
    expect(chunks.map((c) => c.kind)).toEqual(["text", "effect", "text"]);
    expect(chunks[1]).toEqual({ kind: "effect", key: "no2" });
  });

  it("понимает пробелы и не трогает обычный текст", () => {
    expect(parseEffectToken("{{ eff : NO2 }}")).toBe("NO2");
    expect(splitEffectTokens("без разметки")).toEqual([{ kind: "text", value: "без разметки" }]);
  });

  it("все токены в механизмах указывают на существующие записи", async () => {
    const { mechanismCatalog } = await import("@/lib/chemistry/mechanism");
    const missing: string[] = [];
    for (const mech of mechanismCatalog) {
      for (const step of mech.steps) {
        for (const ref of step.effects ?? []) {
          if (!effectByKey(ref.key)) missing.push(`${mech.id}/${step.id}: ${ref.key}`);
        }
        for (const field of [step.description, step.note]) {
          if (!field) continue;
          for (const chunk of splitEffectTokens(field)) {
            if (chunk.kind === "effect" && !effectByKey(chunk.key)) {
              missing.push(`${mech.id}/${step.id}: {{${chunk.key}}}`);
            }
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
