import { describe, expect, it } from "vitest";

import type { KnowledgeResult } from "../index";
import { buildContextBlock, citationsOf, CONTEXT_LIMIT, kindLabel } from "../index";

function hit(index: number, overrides: Partial<KnowledgeResult> = {}): KnowledgeResult {
  return {
    id: `lec:cns#${index}`,
    text: `Фрагмент ${index}. `.repeat(60).trim(),
    source: {
      kind: "lecture",
      title: "ЦНС · лекция 2",
      file: "lectures/physiology/cns-02.md",
      anchor: `#${index}`,
      url: `/subjects/physiology?tab=lectures&lecture=cns-02#${index}`,
    },
    score: 1,
    ...overrides,
  };
}

describe("buildContextBlock()", () => {
  it("укладывается в 3000 знаков даже на длинных фрагментах", () => {
    const results = Array.from({ length: 8 }, (_, index) => hit(index + 1));
    const block = buildContextBlock(results);

    expect(block.length).toBeLessThanOrEqual(CONTEXT_LIMIT);
    expect(block.startsWith("Материалы сайта")).toBe(true);
    expect(block).toContain("[1]");
    expect(block).toContain("ЦНС · лекция 2");
    expect(block).toContain("/subjects/physiology?tab=lectures&lecture=cns-02#1");
    // обрезанный хвост помечаем, чтобы не выглядело как конец мысли
    expect(block.endsWith("…")).toBe(true);
  });

  it("нумерует фрагменты по порядку и сохраняет ссылку каждого", () => {
    const results = [hit(1), hit(2), hit(3)];
    const block = buildContextBlock(results);

    expect(block).toContain("[1]");
    expect(block).toContain("[2]");
    expect(block).toContain("[3]");
    expect(block).toContain("cns-02#2");
    expect(block).toContain("cns-02#3");
    expect(block.length).toBeLessThanOrEqual(CONTEXT_LIMIT);
  });

  it("без результатов — пустая строка (тьютор скажет, что материалов нет)", () => {
    expect(buildContextBlock([])).toBe("");
  });

  it("не раздувается сверх лимита при крошечном лимите", () => {
    const block = buildContextBlock([hit(1), hit(2)], 120);
    expect(block.length).toBeLessThanOrEqual(120);
  });
});

describe("citationsOf()", () => {
  it("схлопывает фрагменты одной лекции в один чип", () => {
    const citations = citationsOf([hit(1), hit(2), hit(3)]);

    expect(citations).toHaveLength(1);
    expect(citations[0]).toMatchObject({
      label: "Лекция",
      title: "ЦНС · лекция 2",
      url: "/subjects/physiology?tab=lectures&lecture=cns-02#1",
      kind: "lecture",
    });
  });

  it("разные источники дают разные чипы, порядок — как в выдаче", () => {
    const colloquium = hit(1, {
      id: "col:q7",
      source: {
        kind: "colloquium",
        title: "Коллоквиум: физиология ЦНС",
        file: "physiology-explanations/cns.md",
        anchor: "#q7",
        url: "/materials/colloquium?q=7",
      },
    });
    const guide = hit(2, {
      id: "guide:intro",
      source: {
        kind: "guide",
        title: "Методичка по ЭКГ",
        file: "guide-ecg.md",
        url: "/library/guide-ecg",
      },
    });

    const citations = citationsOf([colloquium, hit(3), guide]);

    expect(citations.map((item) => item.label)).toEqual(["Коллоквиум", "Лекция", "Методичка"]);
    expect(citations.map((item) => item.id)).toEqual(["col:q7", "lec:cns#3", "guide:intro"]);
  });

  it("неизвестный вид источника не ломает чип", () => {
    expect(kindLabel("unknown")).toBe("Материал");
    expect(kindLabel(undefined)).toBe("Материал");
    expect(citationsOf([])).toEqual([]);
  });
});
