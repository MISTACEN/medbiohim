import type { ChemicalMolecule } from "./types";
import { findRuSubstance } from "./ruNames.ts";

/**
 * Ответ Worker'а `/chemistry/resolve` приходит в общем конверте
 * `{ok, data:{molecule}, requestId}` (см. `workers/api/src/lib/response.ts`),
 * а ошибка — в `{ok:false, error:{code,message}}`. Ранние обработчики отдавали
 * «плоское» `{molecule}` / `{error}`, поэтому принимаем оба вида.
 */
export type ChemistryResolvePayload = {
  ok?: boolean;
  data?: { molecule?: ChemicalMolecule | null } | null;
  molecule?: ChemicalMolecule | null;
  error?: unknown;
};

export type ChemistryResolveResult =
  | { ok: true; molecule: ChemicalMolecule }
  | { ok: false; message: string };

export function readChemistryResolve(httpOk: boolean, payload: unknown): ChemistryResolveResult {
  const body = (payload ?? {}) as ChemistryResolvePayload;
  if (typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "Пустой ответ сервиса структур" };
  }
  const molecule = body.data?.molecule ?? body.molecule ?? null;
  if (!httpOk || body.ok === false || !molecule || typeof molecule !== "object") {
    const message = errorMessage(body.error);
    if (message) return { ok: false, message };
    return { ok: false, message: httpOk ? "Вещество не найдено" : "Сервис структур недоступен" };
  }
  return { ok: true, molecule };
}

/**
 * Локальный шаг резолвера: русское название из словаря кафедры превращаем
 * в молекулу с SMILES, чтобы не ходить в PubChem там, где ответ уже известен.
 */
export function localMoleculeFromRuName(query: string): ChemicalMolecule | null {
  const hit = findRuSubstance(query);
  if (!hit) return null;
  return {
    name: hit.name,
    formula: hit.formula,
    isomericSmiles: hit.smiles,
    canonicalSmiles: hit.smiles,
    provenance: {
      source: "local",
      sourceId: hit.name,
      label: `Словарь кафедры: ${hit.name}`,
    },
  };
}

function errorMessage(error: unknown): string {
  if (typeof error === "string") return error.trim();
  if (error && typeof error === "object") {
    const { message, code } = error as { message?: unknown; code?: unknown };
    if (typeof message === "string" && message.trim()) return message.trim();
    if (typeof code === "string" && code.trim()) return code.trim();
  }
  return "";
}
