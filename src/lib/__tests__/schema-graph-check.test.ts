import { describe, expect, it } from "vitest";

import { checkSchema, type SchemaEdge } from "@/lib/schema-graph-check";

const expected: SchemaEdge[] = [
  { from: "Альдегид", to: "Кислота", kind: "arrow" },
  { from: "Окислитель", to: "Альдегид", kind: "plus" },
  { from: "Восстановитель", to: "Альдегид", kind: "minus" },
];

describe("checkSchema: полное совпадение", () => {
  it("все связи на месте — score 1, списки пустые", () => {
    const result = checkSchema(expected, expected);
    expect(result.missing).toEqual([]);
    expect(result.wrongDirection).toEqual([]);
    expect(result.wrongKind).toEqual([]);
    expect(result.extra).toEqual([]);
    expect(result.score).toBe(1);
  });

  it("нормализация id: регистр и пробелы не влияют", () => {
    const answer: SchemaEdge[] = [
      { from: " альдегид ", to: "КИСЛОТА", kind: "arrow" },
      { from: "окислитель", to: "Альдегид", kind: "plus" },
      { from: "Восстановитель", to: "альдегид", kind: "minus" },
    ];
    expect(checkSchema(answer, expected).score).toBe(1);
  });

  it("kind не указан ни там, ни там — совпадение", () => {
    const expected2: SchemaEdge[] = [{ from: "a", to: "b" }];
    expect(checkSchema([{ from: "A", to: "B" }], expected2).score).toBe(1);
  });
});

describe("checkSchema: направление перевёрнуто → wrongDirection", () => {
  it("обратная стрелка — not missing, а wrongDirection", () => {
    const answer: SchemaEdge[] = [{ from: "Кислота", to: "Альдегид", kind: "arrow" }];
    const result = checkSchema(answer, [expected[0]]);
    expect(result.wrongDirection).toHaveLength(1);
    expect(result.wrongDirection[0]).toMatchObject({
      from: "кислота",
      to: "альдегид",
      expected: { from: "альдегид", to: "кислота", kind: "arrow" },
    });
    expect(result.missing).toEqual([]);
    expect(result.score).toBe(0);
  });
});

describe("checkSchema: плюс вместо минуса → wrongKind", () => {
  it("знак отношения не тот — wrongKind, не missing", () => {
    const answer: SchemaEdge[] = [
      { from: "Восстановитель", to: "Альдегид", kind: "plus" },
    ];
    const result = checkSchema(answer, [expected[2]]);
    expect(result.wrongKind).toHaveLength(1);
    expect(result.wrongKind[0]).toMatchObject({ kind: "plus", expectedKind: "minus" });
    expect(result.score).toBe(0);
  });
});

describe("checkSchema: лишняя связь → extra", () => {
  it("связь, которой нет в эталоне, попадает в extra", () => {
    const answer: SchemaEdge[] = [
      ...expected,
      { from: "Кислота", to: "Спирт", kind: "arrow" },
    ];
    const result = checkSchema(answer, expected);
    expect(result.extra).toHaveLength(1);
    expect(result.extra[0]).toMatchObject({ from: "кислота", to: "спирт", kind: "arrow" });
    expect(result.score).toBe(1);
  });

  it("лишняя связь, совпадающая с эталоном в обратную сторону, не double-counted", () => {
    const answer: SchemaEdge[] = [
      ...expected,
      { from: "Кислота", to: "Альдегид", kind: "arrow" },
    ];
    const result = checkSchema(answer, expected);
    expect(result.extra).toEqual([]);
    expect(result.wrongDirection).toEqual([]);
    expect(result.score).toBe(1);
  });
});

describe("checkSchema: пустой ответ и границы", () => {
  it("пустой ответ при непустом эталоне — score 0, всё в missing", () => {
    const result = checkSchema([], expected);
    expect(result.missing).toHaveLength(3);
    expect(result.score).toBe(0);
  });

  it("пустой эталон и пустой ответ — осмысленный score", () => {
    const result = checkSchema([], []);
    expect(result.score).toBe(1);
    expect(result.missing).toEqual([]);
  });

  it("частичный ответ — доля найденных связей", () => {
    const result = checkSchema([expected[0]], expected);
    expect(result.score).toBeCloseTo(1 / 3, 5);
    expect(result.missing.map((m) => m.from)).toEqual(["окислитель", "восстановитель"]);
  });

  it("самопетля в эталоне не превращается в wrongDirection", () => {
    const result = checkSchema([{ from: "a", to: "a" }], [{ from: "A", to: "a" }]);
    expect(result.score).toBe(1);
    expect(result.wrongDirection).toEqual([]);
  });

  it("битые рёбра без from/to отбрасываются", () => {
    const result = checkSchema(
      [{ from: "", to: "b" }, { from: "a", to: "b" }],
      [{ from: "a", to: "b" }],
    );
    expect(result.score).toBe(1);
  });
});
