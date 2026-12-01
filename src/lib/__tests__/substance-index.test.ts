import { describe, expect, it } from "vitest";

import { SUBSTANCES, findSubstances, hasSubstances } from "@/lib/chemistry/substanceIndex";

const names = (text: string) => findSubstances(text).map((hit) => hit.name);

describe("словарь веществ", () => {
  it("содержит не меньше 40 записей с корректными полями", () => {
    expect(SUBSTANCES.length).toBeGreaterThanOrEqual(40);
    const seen = new Set<string>();
    for (const substance of SUBSTANCES) {
      expect(substance.name.trim().length).toBeGreaterThan(2);
      expect(Array.isArray(substance.synonyms)).toBe(true);
      expect(substance.smiles.trim().length).toBeGreaterThan(0);
      expect(substance.formula).toMatch(/^([A-Z][a-z]?\d*)+$/);
      expect(seen.has(substance.name)).toBe(false);
      seen.add(substance.name);
    }
  });

  it("включает обязательные вещества курса", () => {
    for (const required of [
      "глицериновый альдегид",
      "бутендиовая кислота",
      "глицерин",
      "уксусный альдегид",
      "этиленгликоль",
      "формальдегид",
      "ацетон",
      "ацетофенон",
      "этанол",
      "метанол",
      "фенол",
      "анилин",
      "бензол",
      "толуол",
      "нафталин",
      "уксусная кислота",
      "муравьиная кислота",
      "бензойная кислота",
      "щавелевая кислота",
      "малоновая кислота",
      "янтарная кислота",
      "винная кислота",
      "молочная кислота",
      "яблочная кислота",
      "лимонная кислота",
      "этилен",
      "ацетилен",
      "пропен",
      "бутин-2",
      "циклогексан",
      "метилциклопропан",
      "хлороформ",
      "хлорэтан",
      "бромэтан",
      "диметиламин",
      "триметиламин",
      "мочевина",
      "ацетамид",
      "этилацетат",
      "метилформиат",
      "нитробензол",
      "п-нитрофенол",
      "п-толуидин",
      "пиридин",
      "пиррол",
      "фуран",
      "тиофен",
      "глюкоза",
      "фруктоза",
      "сахароза",
      "аланин",
      "глицин",
    ]) {
      expect(SUBSTANCES.some((substance) => substance.name === required), required).toBe(true);
    }
  });

  it("SMILES записаны латиницей и со сбалансированными скобками", () => {
    for (const substance of SUBSTANCES) {
      expect(substance.smiles, substance.name).toMatch(/^[A-Za-z0-9@+\-\[\]()=#$/\\%.]+$/);
      let depth = 0;
      for (const char of substance.smiles) {
        if (char === "(") depth += 1;
        if (char === ")") depth -= 1;
        expect(depth, `${substance.name}: ${substance.smiles}`).toBeGreaterThanOrEqual(0);
      }
      expect(depth, `${substance.name}: ${substance.smiles}`).toBe(0);
    }
  });

  it("разные вещества не делят одно каноническое название", () => {
    const formulas = new Map(SUBSTANCES.map((s) => [s.name, s.formula]));
    expect(formulas.get("фенол")).toBe("C6H6O");
    expect(formulas.get("глицерин")).toBe("C3H8O3");
  });
});

describe("поиск веществ в тексте", () => {
  it("находит название в именительном падеже", () => {
    const hits = findSubstances("Назовите продукт реакции фенола с бромной водой");
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ name: "фенол", smiles: "Oc1ccccc1", formula: "C6H6O" });
  });

  it("возвращает диапазоны в исходном тексте", () => {
    const text = "Окисление этанола";
    const [hit] = findSubstances(text);
    expect(text.slice(hit.start, hit.end)).toBe("этанола");
  });

  it("самое длинное название выигрывает у короткого", () => {
    const hits = findSubstances("глицериновый альдегид и глицерин");
    expect(hits.map((hit) => hit.name)).toEqual(["глицериновый альдегид", "глицерин"]);
  });

  it("понимает падежные формы", () => {
    expect(names("восстановление глицеринового альдегида")).toEqual(["глицериновый альдегид"]);
    expect(names("растворимость глицерина в воде")).toEqual(["глицерин"]);
    expect(names("окисление уксусного альдегида")).toEqual(["уксусный альдегид"]);
    expect(names("свойства бутендиовой кислоты")).toEqual(["бутендиовая кислота"]);
  });

  it("не путает мужские и женские формы названий", () => {
    expect(names("окисление уксусного альдегида")).toEqual(["уксусный альдегид"]);
    expect(names("свойства уксусной кислоты")).toEqual(["уксусная кислота"]);
    // «уксусный ангидрид» — не кислота и не альдегид: чип не должен врать.
    expect(names("уксусный ангидрид")).toEqual([]);
    expect(names("бензойного альдегида")).toEqual(["бензальдегид"]);
    expect(names("бензойной кислоты")).toEqual(["бензойная кислота"]);
  });

  it("находит названия в реальных формулировках банка", () => {
    expect(names("Свойство, позволяющее экспериментально различить L- и D-глицериновый альдегид:")).toEqual([
      "глицериновый альдегид",
    ]);
    expect(
      names("Приведите примеры конфигурационных π-диастереомеров бутен-2-диовой кислоты."),
    ).toEqual(["бутендиовая кислота"]);
    expect(
      names("Установите соответствие. Вещество: 1) ацетон; 2) этилацетат."),
    ).toEqual(["ацетон", "этилацетат"]);
  });

  it("не находит вещество внутри другого слова", () => {
    expect(names("нитробензол и фенолфталеин")).toEqual(["нитробензол"]);
    expect(names("фенолфталеин")).toEqual([]);
    expect(names("метанол")).toEqual(["метанол"]);
  });

  it("различает изомеры и соседние гомологи", () => {
    expect(names("малеиновая кислота")).toEqual(["бутендиовая кислота"]);
    expect(names("фумаровая кислота")).toEqual(["фумаровая кислота"]);
    expect(names("этанол и этан")).toEqual(["этанол", "этан"]);
    expect(names("бутин-2")).toEqual(["бутин-2"]);
  });

  it("находит несколько веществ в одном вопросе", () => {
    const hits = findSubstances("Окисление этанола до уксусного альдегида и далее до уксусной кислоты");
    expect(hits.map((hit) => hit.name)).toEqual(["этанол", "уксусный альдегид", "уксусная кислота"]);
  });

  it("различает кислоты с общим словом «кислота»", () => {
    expect(names("малоновая и янтарная кислоты")).toEqual(["малоновая кислота", "янтарная кислота"]);
    expect(names("щавелевая кислота")).toEqual(["щавелевая кислота"]);
  });

  it("понимает формы с дефисом", () => {
    expect(names("получение п-нитрофенола")).toEqual(["п-нитрофенол"]);
    expect(names("п-толуидин")).toEqual(["п-толуидин"]);
  });

  it("игнорирует регистр и ё", () => {
    expect(names("ЭТАНОЛ")).toEqual(["этанол"]);
    expect(names("трёхатомный глицерин")).toEqual(["глицерин"]);
  });

  it("возвращает пустой список для текста без веществ", () => {
    expect(findSubstances("")).toEqual([]);
    expect(findSubstances("Сколько сигналов в спектре ЯМР?")).toEqual([]);
    expect(hasSubstances("Сколько сигналов в спектре ЯМР?")).toBe(false);
    expect(hasSubstances("этанол")).toBe(true);
  });

  it("не выдаёт обрывки слов за вещества", () => {
    expect(names("кислотный остаток")).toEqual([]);
    expect(names("бензольное кольцо")).toEqual([]);
  });

  it("находит конденсированные формулы из задания на сопряжение", () => {
    const names = (text: string) => findSubstances(text).map((item) => item.name);
    expect(names("CH₂=CH–OCH₃")).toEqual(["винилметиловый эфир"]);
    expect(names("CH3OCH2-CH2OH")).toEqual(["2-метоксиэтанол"]);
    expect(names("CH₃–CH₂–NH₂")).toEqual(["этиламин"]);
    expect(names("CH₂=CH–COOH")).toEqual(["акриловая кислота"]);
    expect(names("CH₃–CO–CH₂–COOH")).toEqual(["ацетоуксусная кислота"]);
  });
});
