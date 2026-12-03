"use client";

/**
 * Тонкая обёртка над Web Speech API для движка звонка: конструктор
 * `SpeechRecognition`, `speechSynthesis` и выбор русского голоса.
 *
 * Здесь нет React и нет состояния — только браузерные API, которые в jsdom
 * отсутствуют и потому легко подменяются в тестах.
 */

export type RecognitionResult = { isFinal: boolean; 0?: { transcript?: string } };

export type RecognitionResultEvent = {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
};

export type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

export type RecognitionCtor = new () => Recognition;

function recognitionScope():
  | { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  | null {
  if (typeof window === "undefined") return null;
  return window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
}

/** Конструктор SpeechRecognition или null, если браузер не умеет (Firefox/Safari). */
export function getRecognitionCtor(): RecognitionCtor | null {
  const scope = recognitionScope();
  if (!scope) return null;
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function synthScope(): SpeechSynthesis | null {
  if (typeof window === "undefined") return null;
  return (window as Window & { speechSynthesis?: SpeechSynthesis }).speechSynthesis ?? null;
}

const normalizeLang = (value: unknown) => String(value ?? "").replace("_", "-").toLowerCase();

/** Первый русский голос: точное совпадение ru-RU, затем ru, затем любой ru-*. */
export function pickRussianVoice(
  voices: SpeechSynthesisVoice[],
  lang: string,
): SpeechSynthesisVoice | null {
  const target = normalizeLang(lang);
  const base = target.split("-")[0];
  const safe = voices.filter((voice) => voice && typeof voice.lang === "string");
  return (
    safe.find((voice) => normalizeLang(voice.lang) === target) ??
    safe.find((voice) => normalizeLang(voice.lang) === base) ??
    safe.find((voice) => normalizeLang(voice.lang).startsWith(`${base}-`)) ??
    null
  );
}

/** Схлопнуть пробелы: распознавание возвращает их как придётся. */
export const clean = (value: string) => value.replace(/\s+/g, " ").trim();
