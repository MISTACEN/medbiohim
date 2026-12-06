/**
 * Ф4-01: черновик ответа на задание — переживает перезагрузку страницы.
 *
 * Хранилище — только браузер (localStorage): серверный черновик не нужен,
 * ответы на практику не оцениваются сервером, а терять введённую формулу и
 * полчаса рисования структуры из-за F5 нельзя. Ключ — по id задания, поэтому
 * у каждого вопроса свой черновик, а новый seed не смешивает ответы.
 */

import type { LatticeBond } from "@/lib/chem-lattice";

export const DRAFT_VERSION = 1;
export const DRAFT_KEY_PREFIX = "medbiohim:chem-draft:v1:";

export type ChemicalAnswerDraft = {
  version: number;
  formula: string;
  /** Снимок рисунка структуры: атомы и связи решётки. */
  structure: { atoms: Record<string, string>; bonds: LatticeBond[] };
  /** Числовой ответ — та же строка, что уходит в проверку расчёта. */
  calculation: string;
  /** Когда черновик сохранён (мс): в интерфейсе видно, что он не «сейчас». */
  savedAt: number;
};

export function draftKey(questionId: string): string {
  return DRAFT_KEY_PREFIX + String(questionId || "unknown");
}

function storage(): Storage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    // Приватный режим/запрет cookies: черновик не работает, но задание — да.
    return null;
  }
}

function emptyDraft(): ChemicalAnswerDraft {
  return { version: DRAFT_VERSION, formula: "", structure: { atoms: {}, bonds: [] }, calculation: "", savedAt: 0 };
}

/** Разбор без исключений: битый JSON и чужая версия — «черновика нет». */
export function parseDraft(raw: string | null): ChemicalAnswerDraft | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ChemicalAnswerDraft>;
    if (!parsed || parsed.version !== DRAFT_VERSION) return null;
    const atoms = parsed.structure?.atoms;
    const bonds = parsed.structure?.bonds;
    return {
      version: DRAFT_VERSION,
      formula: typeof parsed.formula === "string" ? parsed.formula : "",
      structure: {
        atoms: atoms && typeof atoms === "object" ? { ...atoms } : {},
        bonds: Array.isArray(bonds)
          ? bonds
              .filter((bond): bond is LatticeBond => Boolean(bond) && typeof bond.a === "string" && typeof bond.b === "string")
              .map((bond) => ({ a: bond.a, b: bond.b, order: Number(bond.order) || 1 }))
          : [],
      },
      calculation: typeof parsed.calculation === "string" ? parsed.calculation : "",
      savedAt: Number(parsed.savedAt) || 0,
    };
  } catch {
    return null;
  }
}

export function readDraft(questionId: string): ChemicalAnswerDraft | null {
  const store = storage();
  if (!store) return null;
  try {
    return parseDraft(store.getItem(draftKey(questionId)));
  } catch {
    return null;
  }
}

export function hasDraftContent(draft: ChemicalAnswerDraft | null): boolean {
  if (!draft) return false;
  return Boolean(
    draft.formula.trim() ||
      draft.calculation.trim() ||
      Object.keys(draft.structure.atoms).length ||
      draft.structure.bonds.length,
  );
}

export function writeDraft(questionId: string, draft: Omit<ChemicalAnswerDraft, "version" | "savedAt"> & { savedAt?: number }): void {
  const store = storage();
  if (!store) return;
  const payload: ChemicalAnswerDraft = {
    version: DRAFT_VERSION,
    formula: draft.formula,
    structure: { atoms: draft.structure.atoms, bonds: draft.structure.bonds },
    calculation: draft.calculation,
    savedAt: draft.savedAt ?? Date.now(),
  };
  try {
    store.setItem(draftKey(questionId), JSON.stringify(payload));
  } catch {
    // Квота закончилась — черновик не критичен, задание продолжается.
  }
}

export function clearDraft(questionId: string): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(draftKey(questionId));
  } catch {
    // ignore
  }
}

export { emptyDraft };
