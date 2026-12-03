import type { Verdict } from "./types";

/**
 * Черновики и прогресс коллоквиума в localStorage.
 *
 * Ключи включают вид единицы (`question` / `task`): у вопросов и задач свои
 * нумерации, и без вида id=1 вопроса затирал бы id=1 задачи.
 * Пространство имён — по предмету, чтобы следующий коллоквиум не смешивался
 * с физиологией.
 */

const NAMESPACE = "colloquium";
export const PROGRESS_KEY = `${NAMESPACE}:physiology:progress:v2`;
/** Старый ключ: читаем один раз, чтобы не потерять прогресс после обновления. */
const LEGACY_PROGRESS_KEY = "physiology-colloquium:progress:v1";

export type ProgressEntry = { verdict: Verdict; attempts: number; at: number };
export type ProgressMap = Record<string, ProgressEntry>;

export function entryKey(kind: "question" | "task", id: number): string {
  return `${kind}:${id}`;
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function draftKey(kind: "question" | "task", id: number): string {
  return `${NAMESPACE}:physiology:draft:${entryKey(kind, id)}`;
}

export function readDraft(kind: "question" | "task", id: number): string {
  try {
    return storage()?.getItem(draftKey(kind, id)) ?? "";
  } catch {
    return "";
  }
}

export function writeDraft(kind: "question" | "task", id: number, value: string): void {
  try {
    const store = storage();
    if (!store) return;
    if (value) store.setItem(draftKey(kind, id), value);
    else store.removeItem(draftKey(kind, id));
  } catch {
    /* приватный режим или переполнение — молча продолжаем без сохранения */
  }
}

function parseProgress(rawText: string | null, legacy: boolean): ProgressMap {
  if (!rawText) return {};
  const parsed: unknown = JSON.parse(rawText);
  if (!parsed || typeof parsed !== "object") return {};
  const out: ProgressMap = {};
  for (const [rawKey, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const entry = value as Record<string, unknown>;
    const verdict = entry.verdict;
    if (verdict !== "pass" && verdict !== "partial" && verdict !== "fail") continue;
    // Старый формат хранил только id — это были вопросы.
    const key = legacy && !rawKey.includes(":") ? entryKey("question", Number(rawKey)) : rawKey;
    out[key] = { verdict, attempts: Number(entry.attempts) || 1, at: Number(entry.at) || 0 };
  }
  return out;
}

export function readProgress(): ProgressMap {
  try {
    const store = storage();
    if (!store) return {};
    const fresh = store.getItem(PROGRESS_KEY);
    if (fresh) return parseProgress(fresh, false);
    return parseProgress(store.getItem(LEGACY_PROGRESS_KEY), true);
  } catch {
    return {};
  }
}

export function writeProgress(map: ProgressMap): void {
  try {
    storage()?.setItem(PROGRESS_KEY, JSON.stringify(map));
  } catch {
    /* без сохранения прогресс просто не переживёт перезагрузку */
  }
}
