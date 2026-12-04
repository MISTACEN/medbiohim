import type { OralQuestionId, OralVerdict } from "./types";

/**
 * Прогресс устного прогона — в том же хранилище, что и галочки коллоквиума:
 * карта `colloquium:<subject>:progress:v2`, запись `question:<id>`.
 * Физиология совпадает с UI коллоквиума байт в байт, поэтому голосовые
 * ответы отмечают те же галочки. В БД попытки не пишутся: это тренировка.
 */

export type OralProgressVerdict = "pass" | "partial" | "fail";
export type OralProgressEntry = { verdict: OralProgressVerdict; attempts: number; at: number };
export type OralProgressMap = Record<string, OralProgressEntry>;

export function oralProgressKey(subject: string): string {
  return `colloquium:${String(subject || "physiology")}:progress:v2`;
}

/** Ключ единицы внутри карты — как `entryKey("question", id)` в коллоквиуме. */
export function oralEntryKey(id: OralQuestionId): string {
  return `question:${id}`;
}

export function progressVerdict(verdict: OralVerdict): OralProgressVerdict | null {
  if (verdict === "correct") return "pass";
  if (verdict === "partial") return "partial";
  if (verdict === "incorrect") return "fail";
  return null;
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readOralProgress(subject: string): OralProgressMap {
  try {
    const raw = storage()?.getItem(oralProgressKey(subject));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: OralProgressMap = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const entry = value as Record<string, unknown>;
      if (entry.verdict !== "pass" && entry.verdict !== "partial" && entry.verdict !== "fail") continue;
      out[key] = {
        verdict: entry.verdict,
        attempts: Math.max(1, Number(entry.attempts) || 1),
        at: Number(entry.at) || 0,
      };
    }
    return out;
  } catch {
    return {};
  }
}

/** Записать вердикт, накопив попытки. Ошибки хранилища не всплывают. */
export function recordOralProgress(
  subject: string,
  id: OralQuestionId,
  verdict: OralProgressVerdict,
  at = Date.now(),
): void {
  try {
    const store = storage();
    if (!store) return;
    const map = readOralProgress(subject);
    const key = oralEntryKey(id);
    map[key] = { verdict, attempts: (map[key]?.attempts ?? 0) + 1, at };
    store.setItem(oralProgressKey(subject), JSON.stringify(map));
  } catch {
    /* приватный режим или переполнение — прогресс просто не сохранится */
  }
}
