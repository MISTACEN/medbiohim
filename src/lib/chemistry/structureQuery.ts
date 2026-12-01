/**
 * Разбор записи о веществе в одну модель для рабочего стола структур.
 *
 * Три входа (SMILES, брутто-формула, название) ведут к одному результату:
 * `ChemicalMolecule` для вкладок 2D/3D/VSEPR/проекций/карточки плюс исходный
 * `ChemStructure` (состав, синонимы, ИЮПАК) для карточки. Логика вынесена из
 * компонентов, чтобы её можно было покрыть тестом и не держать две копии:
 * раньше разбор жил и в `StructureStudio`, и в `ChemistryWorkbench`.
 */
import { chemResolve, chemStructure, type ChemStructure } from "@/lib/features-api";
import type { ChemicalMolecule } from "@/lib/chemistry/types";
import { findRuSubstance } from "@/lib/chemistry/ruNames";

export type StructureInputMode = "smiles" | "formula" | "name";

export type StructureLookup = {
  molecule: ChemicalMolecule;
  /** Состав, синонимы и ИЮПАК: их знает только сервер. */
  details: ChemStructure | null;
};

export type StructureLookupResult =
  | { ok: true; value: StructureLookup }
  | { ok: false; error: string };

const NOT_FOUND = "Не удалось разобрать запись. Проверьте SMILES или брутто-формулу.";
const UNKNOWN_NAME = "Вещество не найдено. Попробуйте другое название или введите SMILES.";
const SERVICE_DOWN = "Сервис недоступен, попробуйте позже.";

function cidOf(value: string | number | null | undefined): number | undefined {
  if (value == null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Ответ `/chemistry/structure` → модель молекулы для вкладок. */
export function moleculeFromStructure(structure: ChemStructure): ChemicalMolecule {
  const pubchem = structure.pubchem ?? null;
  const name = pubchem?.name || pubchem?.iupacName || structure.formula;
  return {
    name,
    formula: structure.formula || undefined,
    molecularWeight: structure.mass ?? undefined,
    cid: cidOf(pubchem?.cid),
    canonicalSmiles: structure.kind === "smiles" ? structure.input : undefined,
    isomericSmiles: pubchem?.isomericSmiles || (structure.kind === "smiles" ? structure.input : undefined),
    provenance: {
      source: pubchem ? "pubchem" : "local",
      label: pubchem ? "PubChem" : "локальный расчёт формулы",
      sourceId: pubchem?.cid != null ? String(pubchem.cid) : undefined,
      sourceUrl: pubchem?.url ?? undefined,
    },
  };
}

/**
 * Название → молекула. `/chemistry/resolve` отдаёт уже найденное вещество,
 * `/chemistry/structure` добирает формулу, массу, состав и синонимы по SMILES.
 * Русский словарь кафедры проверяем первым: «уксусная кислота» и «этанол»
 * находятся мгновенно и без сети, PubChem остаётся для остальных названий.
 */
async function lookupByName(value: string): Promise<StructureLookupResult> {
  const local = findRuSubstance(value);
  if (local) {
    // Словарь уже дал структуру: сервер нужен только для массы и состава,
    // поэтому его сбой не отменяет найденное вещество.
    let structure: ChemStructure | null = null;
    try {
      const details = await chemStructure({ smiles: local.smiles });
      if (details.ok) structure = details.data;
    } catch {
      structure = null;
    }
    return {
      ok: true,
      value: {
        details: structure,
        molecule: {
          name: local.name,
          formula: local.formula || structure?.formula || undefined,
          molecularWeight: structure?.mass ?? undefined,
          canonicalSmiles: local.smiles,
          isomericSmiles: local.smiles,
          provenance: { source: "local", label: "Словарь кафедры", sourceId: local.name },
        },
      },
    };
  }

  const resolved = await chemResolve(value);
  const raw = resolved.ok ? resolved.data?.molecule : null;
  if (!raw) return { ok: false, error: UNKNOWN_NAME };

  const smiles = String(raw.isomericSmiles || raw.canonicalSmiles || "");
  const details = smiles ? await chemStructure({ smiles }) : null;
  const structure = details?.ok ? details.data : null;

  return {
    ok: true,
    value: {
      details: structure,
      molecule: {
        name: raw.name || value,
        formula: raw.formula || structure?.formula || undefined,
        molecularWeight: raw.molecularWeight ?? structure?.mass ?? undefined,
        cid: cidOf(raw.cid) ?? cidOf(structure?.pubchem?.cid),
        canonicalSmiles: raw.canonicalSmiles || smiles || undefined,
        isomericSmiles: raw.isomericSmiles || smiles || undefined,
        image2dUrl: raw.image2dUrl,
        provenance: { source: "pubchem", label: "PubChem" },
      },
    },
  };
}

/** Единая точка входа: SMILES, брутто-формула или название → молекула. */
export async function lookupStructure({
  mode,
  value,
}: {
  mode: StructureInputMode;
  value: string;
}): Promise<StructureLookupResult> {
  const term = value.trim();
  if (!term) return { ok: false, error: "Введите запись: SMILES, формулу или название." };

  try {
    if (mode === "name") return await lookupByName(term);

    const response =
      mode === "formula" ? await chemStructure({ formula: term }) : await chemStructure({ smiles: term });
    if (!response.ok || !response.data) return { ok: false, error: NOT_FOUND };

    const structure = response.data;
    return {
      ok: true,
      value: {
        molecule: {
          ...moleculeFromStructure(structure),
          isomericSmiles: structure.pubchem?.isomericSmiles || structure.input,
        },
        details: structure,
      },
    };
  } catch {
    return { ok: false, error: SERVICE_DOWN };
  }
}
