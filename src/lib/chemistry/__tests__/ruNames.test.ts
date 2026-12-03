import { describe, expect, it } from "vitest";

import { RU_SUBSTANCES, findRuSubstance, normalizeRuName } from "@/lib/chemistry/ruNames";

/** Названия из программы кафедры: обязаны находиться локально, без сети. */
const PROGRAM_NAMES = [
  "глюкоза",
  "уксусная кислота",
  "этанол",
  "ацетилсалициловая кислота",
  "бензол",
  "фенол",
  "толуол",
  "анилин",
  "глицин",
  "сахароза",
  "фруктоза",
  "метан",
  "этилен",
  "ацетилен",
  "формальдегид",
  "ацетон",
  "нитробензол",
];

/** Короткая форма для чтения: возвращает найденное название или падает. */
function nameOf(query: string): string | null {
  return findRuSubstance(query)?.name ?? null;
}

describe("normalizeRuName", () => {
  it("приводит регистр и ё к е", () => {
    expect(normalizeRuName("Ёлка")).toBe("елка");
    expect(normalizeRuName("ФЕНОЛ")).toBe("фенол");
  });

  it("превращает дефисы и пунктуацию в одиночный пробел", () => {
    expect(normalizeRuName("цис-транс-бут-2-ен")).toBe("цис транс бут 2 ен");
    expect(normalizeRuName("2-метилпропан-1-ол")).toBe("2 метилпропан 1 ол");
    expect(normalizeRuName("  уксусная   кислота  ")).toBe("уксусная кислота");
    expect(normalizeRuName("уксусная\tкислота\n")).toBe("уксусная кислота");
  });

  it("заменяет латинские двойники кириллицей", () => {
    // латинская a внутри кириллического слова
    expect(normalizeRuName("этaнол")).toBe("этанол");
    // латинские e и o
    expect(normalizeRuName("фeнoл")).toBe("фенол");
    expect(normalizeRuName("мeтaн")).toBe("метан");
    // латинские c, x, y, k, m, t, h, p
    expect(normalizeRuName("caxap")).toBe("сахар");
  });

  it("склеивает ё из «е + U+0308»", () => {
    // macOS присылает ё разложенной: «е» + комбинирующая диакритика.
    expect(normalizeRuName("тре\u0308онин")).toBe("треонин");
    expect(normalizeRuName("тре\u0308онин")).toBe(normalizeRuName("трёонин"));
  });

  it("возвращает пустую строку для пустого и не-строкового ввода", () => {
    expect(normalizeRuName("")).toBe("");
    expect(normalizeRuName("   ")).toBe("");
    expect(normalizeRuName("— - —")).toBe("");
    // @ts-expect-error защита от значения не того типа
    expect(normalizeRuName(null)).toBe("");
  });
});

describe("покрытие программы кафедры", () => {
  it.each(PROGRAM_NAMES)("находит «%s»", (name) => {
    const hit = findRuSubstance(name);
    if (!hit) throw new Error(`вещество «${name}» отсутствует в словаре`);
    expect(hit.name).toBe(name);
    expect(hit.smiles.trim()).not.toBe("");
    expect(hit.formula).toMatch(/^[A-Z][A-Za-z0-9]*$/);
  });

  it("терпит регистр и лишние пробелы в запросе", () => {
    expect(nameOf("  УКСУСНАЯ   КИСЛОТА ")).toBe("уксусная кислота");
  });

  it("находит ё-вариант написания", () => {
    expect(nameOf("трёонин")).toBe("треонин");
  });

  it("находит запрос с латинскими двойниками", () => {
    expect(nameOf("этaнол")).toBe("этанол");
    expect(nameOf("фeнoл")).toBe("фенол");
  });
});

describe("findRuSubstance: точное, синоним, частичное", () => {
  it("точное совпадение по названию", () => {
    const hit = findRuSubstance("этанол");
    if (!hit) throw new Error("этанол не найден");
    expect(hit.matchType).toBe("exact");
    expect(hit.smiles).toBe("CCO");
    expect(hit.matched).toBe("этанол");
  });

  it("точное совпадение по синониму", () => {
    const hit = findRuSubstance("аспирин");
    if (!hit) throw new Error("аспирин не найден");
    expect(hit.name).toBe("ацетилсалициловая кислота");
    expect(hit.matchType).toBe("exact");
    expect(hit.matched).toBe("аспирин");
  });

  it("частичное совпадение по началу названия", () => {
    expect(nameOf("уксусная")).toBe("уксусная кислота");
    expect(nameOf("ацетилсалициловая")).toBe("ацетилсалициловая кислота");
    expect(nameOf("бензойная")).toBe("бензойная кислота");
    expect(nameOf("муравьиная")).toBe("муравьиная кислота");
  });

  it("дефисное название находится и с дефисом, и без", () => {
    expect(nameOf("бут-2-ен")).toBe("бут-2-ен");
    expect(nameOf("бут 2 ен")).toBe("бут-2-ен");
  });
});

describe("частичный поиск не даёт ложных совпадений", () => {
  it("«этан» не находит «этанол»", () => {
    const hit = findRuSubstance("этан");
    if (!hit) throw new Error("этан не найден");
    expect(hit.name).toBe("этан");
    expect(hit.matchType).toBe("exact");
  });

  it("«этанол» не подменяется «этаном»", () => {
    expect(nameOf("этанол")).toBe("этанол");
  });

  it("«бензол» не находит «бензойную кислоту»", () => {
    expect(nameOf("бензол")).toBe("бензол");
    expect(nameOf("бензойная кислота")).toBe("бензойная кислота");
  });

  it("обрезки слов не срабатывают", () => {
    expect(findRuSubstance("нитро")).toBeNull();
    expect(findRuSubstance("этил")).toBeNull();
    expect(findRuSubstance("уксус")).toBeNull();
    expect(findRuSubstance("этанолплюс")).toBeNull();
  });
});

describe("пустой ввод", () => {
  it("не находит ничего", () => {
    expect(findRuSubstance("")).toBeNull();
    expect(findRuSubstance("   ")).toBeNull();
    expect(findRuSubstance("— - —")).toBeNull();
  });
});

describe("словарь", () => {
  it("не содержит дублей названий", () => {
    const names = RU_SUBSTANCES.map((substance) => substance.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("у каждой записи есть SMILES и брутто-формула", () => {
    for (const substance of RU_SUBSTANCES) {
      expect(substance.smiles.trim(), substance.name).not.toBe("");
      expect(substance.formula.trim(), substance.name).not.toBe("");
    }
  });

  it("каждое название находит само себя", () => {
    for (const substance of RU_SUBSTANCES) {
      const hit = findRuSubstance(substance.name);
      if (!hit) throw new Error(`«${substance.name}» не находится собственным названием`);
      expect(hit.matchType).toBe("exact");
      expect(hit.smiles, substance.name).toBe(substance.smiles);
    }
  });

  it("содержит не меньше 131 записи", () => {
    expect(RU_SUBSTANCES.length).toBeGreaterThanOrEqual(131);
  });
});
