import { describe, expect, it } from "vitest";

import {
  findZoneAt,
  gradeGraphicTask,
  validateGraphicTask,
  zoneContains,
  type GraphicTask,
} from "@/lib/chemistry/graphic-zones";

const ZONES = [
  { id: "a", label: "Колба", shape: "rect" as const, x: 10, y: 10, w: 20, h: 20 },
  { id: "b", label: "Холодильник", shape: "rect" as const, x: 50, y: 50, w: 30, h: 30 },
  { id: "c", label: "Точка эквивалентности", shape: "ellipse" as const, x: 70, y: 10, w: 20, h: 20 },
];

function task(overrides: Partial<GraphicTask> = {}): GraphicTask {
  return {
    figure: "img/m1-p045-t37.png",
    zones: ZONES,
    correctZoneIds: ["b"],
    ...overrides,
  };
}

describe("валидация графического задания", () => {
  it("принимает корректное задание", () => {
    const result = validateGraphicTask(task());
    expect(result.ok).toBe(true);
    expect(result.problems).toEqual([]);
  });

  it("находит выход за границы, пустые размеры и неизвестную правильную область", () => {
    const broken = validateGraphicTask({
      figure: "",
      zones: [
        { id: "a", x: -5, y: 10, w: 0, h: 20 },
        { id: "a", x: 10, y: 10, w: 20, h: 20 },
      ],
      correctZoneIds: ["z"],
    });
    expect(broken.ok).toBe(false);
    expect(broken.problems.join(" ")).toMatch(/Не указан рисунок/);
    expect(broken.problems.join(" ")).toMatch(/повторяется/);
    expect(broken.problems.join(" ")).toMatch(/неположительный размер/);
    expect(broken.problems.join(" ")).toMatch(/Правильная область «z» отсутствует/);
  });

  it("предупреждает о пересечении правильных областей, но не запрещает его", () => {
    const warned = validateGraphicTask(
      task({
        zones: [
          { id: "a", x: 10, y: 10, w: 30, h: 30 },
          { id: "b", x: 20, y: 20, w: 30, h: 30 },
        ],
        correctZoneIds: ["a", "b"],
        multiple: true,
      }),
    );
    expect(warned.ok).toBe(true);
    expect(warned.warnings.join(" ")).toMatch(/пересекаются/);
  });

  it("запрещает несколько правильных областей в одиночном задании и порядок без множественного выбора", () => {
    expect(validateGraphicTask(task({ correctZoneIds: ["a", "b"] })).problems.join(" ")).toMatch(
      /только одна область/,
    );
    expect(validateGraphicTask(task({ orderMatters: true })).problems.join(" ")).toMatch(/Порядок имеет смысл/);
  });
});

describe("геометрия областей", () => {
  it("проверяет прямоугольник и эллипс с допуском", () => {
    expect(zoneContains(ZONES[0], { x: 15, y: 15 })).toBe(true);
    expect(zoneContains(ZONES[0], { x: 31, y: 15 })).toBe(false);
    expect(zoneContains(ZONES[0], { x: 31, y: 15 }, 2)).toBe(true);
    expect(zoneContains(ZONES[2], { x: 80, y: 20 })).toBe(true);
    expect(zoneContains(ZONES[2], { x: 71, y: 11 })).toBe(false);
  });

  it("выбирает самую маленькую область, если точки пересекаются", () => {
    const nested: GraphicTask = {
      figure: "fig",
      zones: [
        { id: "big", x: 0, y: 0, w: 80, h: 80 },
        { id: "small", x: 20, y: 20, w: 20, h: 20 },
      ],
      correctZoneIds: ["small"],
    };
    expect(findZoneAt(nested, { x: 30, y: 30 })?.id).toBe("small");
    expect(findZoneAt(nested, { x: 70, y: 70 })?.id).toBe("big");
    expect(findZoneAt(nested, { x: 95, y: 95 })).toBeNull();
  });
});

describe("проверка клика по рисунку", () => {
  it("засчитывает одиночный клик в правильную область", () => {
    const grade = gradeGraphicTask(task(), { x: 60, y: 60 });
    expect(grade.correct).toBe(true);
    expect(grade.hits).toBe(1);
    expect(grade.percent).toBe(100);
    expect(grade.clicks[0]).toMatchObject({ zoneId: "b", expectedId: "b", ok: true });
    expect(grade.feedback).toMatch(/Область выбрана верно/);
  });

  it("объясняет промах: какая область нажата и какая нужна", () => {
    const grade = gradeGraphicTask(task(), { x: 15, y: 15 });
    expect(grade.correct).toBe(false);
    expect(grade.hits).toBe(0);
    expect(grade.misses).toBe(1);
    expect(grade.clicks[0].message).toBe(
      "Клик попал в «Колба», а нужна область «Холодильник».",
    );
  });

  it("штрафует лишний клик и клик мимо рисунка как ошибки", () => {
    const extra = gradeGraphicTask(task(), [
      { x: 60, y: 60 },
      { x: 15, y: 15 },
    ]);
    expect(extra.correct).toBe(false);
    expect(extra.hits).toBe(1);
    expect(extra.extra).toBe(1);
    expect(extra.percent).toBe(50);
    expect(extra.feedback).toMatch(/Лишний клик/);

    const miss = gradeGraphicTask(task(), { x: 200, y: 200 });
    expect(miss.correct).toBe(false);
    expect(miss.clicks[0].zoneId).toBeNull();
    expect(miss.clicks[0].message).toMatch(/не попал ни в одну область/);
  });

  it("засчитывает несколько областей в любом порядке и штрафует за лишние", () => {
    const multi = task({ correctZoneIds: ["a", "b"], multiple: true });
    const good = gradeGraphicTask(multi, [
      { x: 60, y: 60 },
      { x: 15, y: 15 },
    ]);
    expect(good.correct).toBe(true);
    expect(good.hits).toBe(2);
    expect(good.percent).toBe(100);

    const incomplete = gradeGraphicTask(multi, [{ x: 60, y: 60 }]);
    expect(incomplete.correct).toBe(false);
    expect(incomplete.hits).toBe(1);
    expect(incomplete.misses).toBe(1);
    expect(incomplete.feedback).toMatch(/Верно областей: 1 из 2/);

    const duplicate = gradeGraphicTask(multi, [
      { x: 60, y: 60 },
      { x: 65, y: 65 },
      { x: 15, y: 15 },
    ]);
    expect(duplicate.correct).toBe(false);
    expect(duplicate.extra).toBe(1);
    expect(duplicate.clicks[1].message).toMatch(/отмечена повторно/);
  });

  it("в задании с порядком сравнивает клики по позициям", () => {
    const ordered = task({ correctZoneIds: ["a", "b"], multiple: true, orderMatters: true });
    expect(
      gradeGraphicTask(ordered, [
        { x: 15, y: 15 },
        { x: 60, y: 60 },
      ]).correct,
    ).toBe(true);

    const reversed = gradeGraphicTask(ordered, [
      { x: 60, y: 60 },
      { x: 15, y: 15 },
    ]);
    expect(reversed.correct).toBe(false);
    expect(reversed.hits).toBe(0);
    expect(reversed.clicks[0].message).toMatch(/Шаг 1: здесь нужна область «Колба»/);
  });
});
