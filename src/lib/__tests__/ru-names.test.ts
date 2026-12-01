import { describe, expect, it } from "vitest";

import { RU_SUBSTANCES, findRuSubstance, normalizeRuName } from "@/lib/chemistry/ruNames";
import { localMoleculeFromRuName, readChemistryResolve } from "@/lib/chemistry/resolve";

describe("нормализация русского названия", () => {
  it("убирает регистр, лишние пробелы и знаки", () => {
    expect(normalizeRuName("  Уксусная   КИСЛОТА  ")).toBe("уксусная кислота");
    expect(normalizeRuName("п-крезол")).toBe("п крезол");
    expect(normalizeRuName("2-метилпропан-1-ол")).toBe("2 метилпропан 1 ол");
  });

  it("заменяет ё на е", () => {
    expect(normalizeRuName("Четырёххлористый углерод")).toBe("четыреххлористый углерод");
  });

  it("пустой ввод даёт пустую строку", () => {
    expect(normalizeRuName("   ")).toBe("");
    expect(normalizeRuName("?!")).toBe("");
  });
});

describe("поиск веществ по русскому названию", () => {
  it("находит уксусную кислоту точно", () => {
    const hit = findRuSubstance("уксусная кислота");
    expect(hit).not.toBeNull();
    expect(hit!.name).toBe("уксусная кислота");
    expect(hit!.smiles).toBe("CC(=O)O");
    expect(hit!.formula).toBe("C2H4O2");
    expect(hit!.matchType).toBe("exact");
  });

  it("не зависит от регистра", () => {
    expect(findRuSubstance("УКСУСНАЯ КИСЛОТА")?.smiles).toBe("CC(=O)O");
    expect(findRuSubstance("Этанол")?.smiles).toBe("CCO");
  });

  it("находит по систематическому синониму и возвращает каноническое название", () => {
    const hit = findRuSubstance("этановая кислота");
    expect(hit?.name).toBe("уксусная кислота");
    expect(hit?.matched).toBe("этановая кислота");
    expect(hit?.matchType).toBe("exact");
  });

  it("находит аспирин и глюкозу", () => {
    const aspirin = findRuSubstance("ацетилсалициловая кислота");
    expect(aspirin?.formula).toBe("C9H8O4");
    expect(aspirin?.smiles).toContain("c1ccccc1");

    expect(findRuSubstance("аспирин")?.name).toBe("ацетилсалициловая кислота");
    expect(findRuSubstance("глюкоза")?.formula).toBe("C6H12O6");
  });

  it("понимает ё и латинские сокращения в синонимах", () => {
    expect(findRuSubstance("четырёххлористый углерод")?.name).toBe("тетрахлорметан");
    expect(findRuSubstance("МТБЭ")?.name).toBe("метил-трет-бутиловый эфир");
  });

  it("находит по началу названия, усечённому по целым словам", () => {
    const hit = findRuSubstance("ацетилсалициловая");
    expect(hit?.name).toBe("ацетилсалициловая кислота");
    expect(hit?.matchType).toBe("partial");
    expect(hit?.matched).toBe("ацетилсалициловая кислота");
  });

  it("не путает уксусную кислоту с уксусным альдегидом", () => {
    expect(findRuSubstance("уксусная")?.name).toBe("уксусная кислота");
    expect(findRuSubstance("уксусный")?.name).toBe("уксусный альдегид");
  });

  it("этан не находит этанол", () => {
    const hit = findRuSubstance("этан");
    expect(hit?.name).toBe("этан");
    expect(hit?.name).not.toBe("этанол");

    expect(findRuSubstance("этанол")?.name).toBe("этанол");
    expect(findRuSubstance("этанов")).toBeNull();
  });

  it("не находит выдуманные и пустые запросы", () => {
    expect(findRuSubstance("")).toBeNull();
    expect(findRuSubstance("   ")).toBeNull();
    expect(findRuSubstance("полиэтиленфталат")).toBeNull();
  });
});

describe("словарь веществ", () => {
  it("содержит не меньше 60 записей с уникальными названиями", () => {
    expect(RU_SUBSTANCES.length).toBeGreaterThanOrEqual(60);
    const names = RU_SUBSTANCES.map((item) => item.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("покрывает разделы программы кафедры", () => {
    const groups = new Set(RU_SUBSTANCES.map((item) => item.group));
    for (const group of ["спирты", "карбоновые кислоты", "углеводы", "аминокислоты", "арены", "амины", "галогенопроизводные"]) {
      expect(groups, `нет раздела ${group}`).toContain(group);
    }
  });

  it("у каждой записи заполнены SMILES и брутто-формула", () => {
    for (const item of RU_SUBSTANCES) {
      expect(item.name.trim(), "пустое название").not.toBe("");
      expect(item.smiles.trim(), `пустой SMILES у ${item.name}`).not.toBe("");
      expect(item.formula, `нет формулы у ${item.name}`).toMatch(/^([A-Z][a-z]?\d*)+$/);
      expect(findRuSubstance(item.name)?.smiles, `не находится ${item.name}`).toBe(item.smiles);
    }
  });
});

describe("локальный шаг резолвера", () => {
  it("отдаёт молекулу из словаря до запроса в PubChem", () => {
    const molecule = localMoleculeFromRuName("уксусная кислота");
    expect(molecule?.name).toBe("уксусная кислота");
    expect(molecule?.isomericSmiles).toBe("CC(=O)O");
    expect(molecule?.formula).toBe("C2H4O2");
    expect(molecule?.provenance.source).toBe("local");
  });

  it("для незнакомого названия возвращает null и пропускает к PubChem", () => {
    expect(localMoleculeFromRuName("полиэтиленфталат")).toBeNull();
  });

  it("молекула из словаря проходит конверт резолвера", () => {
    const molecule = localMoleculeFromRuName("этанол");
    expect(molecule).not.toBeNull();
    const result = readChemistryResolve(true, { ok: true, data: { molecule } });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.molecule.formula).toBe("C2H6O");
  });
});
