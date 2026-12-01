/**
 * Что карточка вещества знает поверх `ChemicalMolecule`: класс соединения,
 * функциональные группы, эффекты заместителей и места в курсе.
 *
 * Типы и вывод данных живут отдельно от разметки: `MoleculeCard` показывает,
 * `MoleculeCardPrint` печатает, а правило «откуда берётся класс» проверяется
 * тестом без рендера.
 *
 * Ничего не выдумываем: класс берётся из `extras` (его считает родитель) или из
 * словаря кафедры `ruNames` по точному SMILES/названию. Функциональные группы и
 * эффекты для класса — типичные для него (таблица `CLASS_PROFILES`), поэтому в
 * карточке рядом стоит пометка об источнике. Если ни того, ни другого нет —
 * «не определено», а не догадка по названию.
 */
import type { ChemicalMolecule } from "@/lib/chemistry/types";
import { RU_SUBSTANCES, findRuSubstance, type RuSubstance } from "@/lib/chemistry/ruNames";

/** Куда ведёт место в курсе: лекция, задание, тест или лабораторная. */
export type StructureCoursePlace = {
  label: string;
  /** Ссылка на лекцию/задание; без неё место показывается тегом. */
  href?: string;
  kind?: "lecture" | "assignment" | "test" | "lab";
};

/** Что добавить к карточке поверх `ChemicalMolecule`: считает родитель. */
export type StructurePanelExtras = {
  atoms?: Record<string, number>;
  synonyms?: string[];
  iupacName?: string | null;
  /** Класс соединения: «спирты», «карбоновые кислоты». Без него — словарь кафедры. */
  compoundClass?: string | null;
  /** Функциональные группы готовыми подписями — если их знает источник. */
  functionalGroups?: string[];
  /** Ключи эффектов заместителей для `EffectChips` (`effectByKey` из `effects.ts`). */
  effectKeys?: string[];
  /**
   * Где вещество встречается в курсе: лекции, задания, тесты, лабораторные.
   * Тип продублирован полем, чтобы родителю хватало одного `StructurePanelExtras`.
   */
  coursePlaces?: Array<{
    label: string;
    href?: string;
    kind?: "lecture" | "assignment" | "test" | "lab";
  }>;
};

/** Откуда взят класс соединения. */
export type MoleculeProfileSource = "extras" | "dictionary";

export type MoleculeProfile = {
  className: string | null;
  classSource: MoleculeProfileSource | null;
  functionalGroups: string[];
  effects: string[];
  places: StructureCoursePlace[];
  /** Класс известен, а группы и эффекты — типичные для класса, не из записи. */
  derivedFromClass: boolean;
  /** Оговорка к классу: например, что у алканов функциональной группы нет. */
  classNote: string | null;
};

type ClassProfile = { groups: string[]; effects: string[]; note?: string };

/**
 * Класс из словаря кафедры → типичные функциональные группы и ключи эффектов.
 *
 * Это не распознавание структуры по SMILES, а соответствие «класс → его
 * группа»: спирт всегда даёт −OH, альдегид — −CHO. Ключи эффектов проверяет
 * `effectByKey`, поэтому опечатка в таблице ловится тестом.
 */
const CLASS_PROFILES: Record<string, ClassProfile> = {
  алканы: { groups: [], effects: [], note: "Функциональной группы нет: только σ-связи C–C и C–H." },
  алкены: { groups: ["C=C (двойная связь)"], effects: [] },
  алкины: { groups: ["C≡C (тройная связь)"], effects: [] },
  арены: { groups: ["ароматическое кольцо"], effects: [] },
  диены: { groups: ["C=C–C=C (сопряжённые двойные)"], effects: [] },
  галогенопроизводные: {
    groups: ["Hal (галоген)"],
    effects: [],
    note: "Сила −I зависит от галогена: F > Cl > Br > I.",
  },
  спирты: { groups: ["−OH (гидроксильная)"], effects: ["oh"] },
  фенолы: { groups: ["−OH при ароматическом кольце"], effects: ["oh"] },
  "простые эфиры": { groups: ["−O− (эфирный кислород)"], effects: ["or"] },
  альдегиды: { groups: ["−CHO (альдегидная)"], effects: ["cho"] },
  кетоны: { groups: ["C=O (кетонная)"], effects: ["carbonyl"] },
  "карбоновые кислоты": { groups: ["−COOH (карбоксильная)"], effects: ["cooh"] },
  "сложные эфиры": { groups: ["−COOR (сложноэфирная)"], effects: ["coor"] },
  амины: { groups: ["−NH₂ (аминогруппа)"], effects: ["nh2"] },
  аминокислоты: { groups: ["−NH₂ (аминогруппа)", "−COOH (карбоксильная)"], effects: ["nh2", "cooh"] },
  углеводы: { groups: ["−OH (несколько гидроксилов)", "C=O / полуацеталь"], effects: ["oh"] },
  гетероциклы: {
    groups: ["гетероцикл (N, O или S в кольце)"],
    effects: [],
    note: "Эффекты зависят от конкретного гетероатома и его окружения.",
  },
};

function normalizeClass(value: string): string {
  return value.trim().toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ");
}

const BY_SMILES = new Map<string, RuSubstance>(
  RU_SUBSTANCES.map((substance) => [substance.smiles.trim(), substance]),
);

/**
 * Запись словаря кафедры для молекулы: сначала точный SMILES, потом точное
 * название. Частичное совпадение по названию не годится — «этан» не должен
 * получить класс этанола.
 */
export function dictionarySubstance(molecule: ChemicalMolecule): RuSubstance | null {
  for (const smiles of [molecule.isomericSmiles, molecule.canonicalSmiles]) {
    const key = smiles?.trim();
    const found = key ? BY_SMILES.get(key) : undefined;
    if (found) return found;
  }
  const byName = molecule.name ? findRuSubstance(molecule.name) : null;
  return byName?.matchType === "exact" ? byName : null;
}

/** Класс и производные от него данные для карточки. */
export function resolveMoleculeProfile(
  molecule: ChemicalMolecule,
  extras?: StructurePanelExtras,
): MoleculeProfile {
  const declared = extras?.compoundClass?.trim() || null;
  const substance = dictionarySubstance(molecule);
  const dictionaryClass = substance?.group?.trim() || null;
  const className = declared ?? dictionaryClass;
  const classSource: MoleculeProfileSource | null = declared
    ? "extras"
    : className
      ? "dictionary"
      : null;

  const profile = className ? CLASS_PROFILES[normalizeClass(className)] : undefined;
  const declaredGroups = (extras?.functionalGroups ?? []).map((group) => group.trim()).filter(Boolean);
  const declaredEffects = (extras?.effectKeys ?? []).filter(Boolean);

  return {
    className,
    classSource,
    functionalGroups: declaredGroups.length > 0 ? declaredGroups : (profile?.groups ?? []),
    effects: declaredEffects.length > 0 ? declaredEffects : (profile?.effects ?? []),
    places: (extras?.coursePlaces ?? []).filter((place) => place.label.trim().length > 0),
    derivedFromClass:
      Boolean(profile) && declaredGroups.length === 0 && declaredEffects.length === 0,
    classNote: profile?.note ?? null,
  };
}
