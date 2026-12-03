import type { Verdict } from "./types";

/** Автосохранение черновика и прогресса отработки в localStorage. */

const DRAFT_PREFIX = "physiology-colloquium:draft:";
export const PROGRESS_KEY = "physiology-colloquium:progress:v1";

export type ProgressEntry = { verdict: Verdict; attempts: number; at: number };
export type ProgressMap = Record<string, ProgressEntry>;

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function draftKey(id: number): string {
  return DRAFT_PREFIX + id;
}

export function readDraft(id: number): string {
  try {
    return storage()?.getItem(draftKey(id)) ?? "";
  } catch {
    return "";
  }
}

export function writeDraft(id: number, value: string): void {
  try {
    const store = storage();
    if (!store) return;
    if (value) store.setItem(draftKey(id), value);
    else store.removeItem(draftKey(id));
  } catch {
    /* приватный режим или переполнение — молча продолжаем без сохранения */
  }
}

export function readProgress(): ProgressMap {
  try {
    const rawText = storage()?.getItem(PROGRESS_KEY);
    if (!rawText) return {};
    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object") return {};
    const out: ProgressMap = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const entry = value as Record<string, unknown>;
      const verdict = entry.verdict;
      if (verdict !== "pass" && verdict !== "partial" && verdict !== "fail") continue;
      out[id] = {
        verdict,
        attempts: Number(entry.attempts) || 1,
        at: Number(entry.at) || 0,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function writeProgress(map: ProgressMap): void {
  try {
    storage()?.setItem(PROGRESS_KEY, JSON.stringify(map));
  } catch {
    /* без сохранения прогресс живёт до перезагрузки */
  }
}

export function clearProgress(): void {
  try {
    storage()?.removeItem(PROGRESS_KEY);
  } catch {
    /* noop */
  }
}
