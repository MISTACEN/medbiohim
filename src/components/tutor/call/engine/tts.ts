"use client";

/**
 * Чтение ответа тьютора: голоса грузятся асинхронно, длинную фразу Android
 * обрывает, поэтому текст режется на предложения ≤180 знаков и читается
 * очередью строго по порядку (`docs/VOICE-CALL-MOBILE.md`, п. 2–3).
 */

import { pickRussianVoice } from "./speech";

export const MAX_UTTERANCE_CHARS = 180;
export const VOICES_TIMEOUT_MS = 2000;

/**
 * Синтез недоступен или сорвался: студент всё равно видит ответ текстом в
 * ленте, но экран обязан это назвать — иначе тишина выглядит как «тьютор молчит».
 */
export const TTS_FALLBACK_MESSAGE =
  "Озвучка недоступна — ответ показан текстом.";

/** Минимум, который нужен от `SpeechSynthesisUtterance` (в jsdom его нет). */
export type UtteranceLike = {
  lang: string;
  rate: number;
  voice: SpeechSynthesisVoice | null;
  onend: ((...args: never[]) => void) | null;
  onerror: ((...args: never[]) => void) | null;
};

export type SpeakerDeps = {
  synth: SpeechSynthesis | null;
  /** Язык берём в момент чтения: его можно поменять между репликами. */
  lang: () => string;
  createUtterance: (text: string) => UtteranceLike | null;
  /** true — начали читать, false — очередь опустела или чтение отменили. */
  onSpeakingChange: (speaking: boolean) => void;
  /**
   * Движок сообщает, что браузер отклонил utterance (`onerror`): очередь
   * продолжается, но студент должен понимать, почему читает не всё.
   */
  onSpeechError?: () => void;
};

export type Speaker = {
  /** Поставить текст в очередь; false — читать нечем (нет синтеза или текста). */
  speak(text: string): boolean;
  cancel(): void;
  isSpeaking(): boolean;
};

/**
 * Режем текст на куски ≤ `max`: сначала по границам предложений, длинное
 * предложение — по запятым/двоеточиям, затем по словам. Порядок сохраняется.
 */
export function splitForSpeech(text: string, max = MAX_UTTERANCE_CHARS): string[] {
  const normalized = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return [];

  const sentences: string[] = [];
  const boundary = /[.!?…]+(?=\s|$)/g;
  let start = 0;
  let match: RegExpExecArray | null = boundary.exec(normalized);
  while (match !== null) {
    const end = match.index + match[0].length;
    sentences.push(normalized.slice(start, end).trim());
    start = end;
    match = boundary.exec(normalized);
  }
  if (start < normalized.length) sentences.push(normalized.slice(start).trim());

  const chunks: string[] = [];
  for (const sentence of sentences) {
    if (sentence) chunks.push(...splitLongSentence(sentence, max));
  }
  return chunks;
}

function splitLongSentence(sentence: string, max: number): string[] {
  if (sentence.length <= max) return [sentence];
  const parts: string[] = [];
  let rest = sentence;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const punctuation = Math.max(
      window.lastIndexOf(", "),
      window.lastIndexOf("; "),
      window.lastIndexOf(": "),
      window.lastIndexOf(" — "),
    );
    const wordBreak = window.lastIndexOf(" ");
    const cut = punctuation > max / 2 ? punctuation + 1 : wordBreak;
    const at = cut > 0 ? cut : max;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);
  return parts.filter(Boolean);
}

export function createSpeaker(deps: SpeakerDeps): Speaker {
  const queue: string[] = [];
  let seq = 0;
  let speaking = false;
  let busy = false;
  /** undefined — голос ещё не выбирали, null — русского нет, читаем системным. */
  let voice: SpeechSynthesisVoice | null | undefined;
  let voicesTimer: ReturnType<typeof setTimeout> | null = null;
  let voicesListener: (() => void) | null = null;

  const clearVoicesWait = () => {
    if (voicesTimer !== null) {
      clearTimeout(voicesTimer);
      voicesTimer = null;
    }
    if (voicesListener) {
      try {
        deps.synth?.removeEventListener?.("voiceschanged", voicesListener);
      } catch {
        /* событие не поддерживается */
      }
      voicesListener = null;
    }
  };

  const pick = (): SpeechSynthesisVoice | null =>
    pickRussianVoice(deps.synth?.getVoices?.() ?? [], deps.lang());

  /** Готов ли голос: пока список пуст, ждём voiceschanged не дольше 2 с. */
  const resolveVoice = (): { voice: SpeechSynthesisVoice | null; ready: boolean } => {
    if (voice !== undefined) return { voice, ready: true };
    const synth = deps.synth;
    if (!synth || typeof synth.getVoices !== "function") {
      voice = null;
      return { voice, ready: true };
    }
    const found = pick();
    if (found) {
      voice = found;
      return { voice, ready: true };
    }
    if (!voicesListener) {
      const adopt = () => {
        clearVoicesWait();
        voice = pick();
        pump();
      };
      voicesListener = adopt;
      try {
        synth.addEventListener?.("voiceschanged", adopt);
      } catch {
        /* событие не поддерживается */
      }
      voicesTimer = setTimeout(() => {
        clearVoicesWait();
        voice = pick();
        pump();
      }, VOICES_TIMEOUT_MS);
    }
    return { voice: null, ready: false };
  };

  function pump(): void {
    if (busy) return;
    const next = queue[0];
    const synth = deps.synth;
    const stop = () => {
      if (!speaking) return;
      speaking = false;
      deps.onSpeakingChange(false);
    };
    if (next === undefined) {
      stop();
      return;
    }
    if (!synth) {
      queue.length = 0;
      stop();
      return;
    }
    const resolved = resolveVoice();
    if (!resolved.ready) return;

    queue.shift();
    const utterance = deps.createUtterance(next);
    if (!utterance) {
      pump();
      return;
    }
    utterance.lang = deps.lang();
    utterance.rate = 1;
    utterance.voice = resolved.voice;

    const mySeq = seq;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      busy = false;
      if (mySeq !== seq) return;
      pump();
    };
    utterance.onend = finish;
    utterance.onerror = () => {
      // Синтез сорвался на этой фразе — сообщаем движку, но очередь не рвём.
      deps.onSpeechError?.();
      finish();
    };

    busy = true;
    if (!speaking) {
      speaking = true;
      deps.onSpeakingChange(true);
    }
    try {
      synth.speak(utterance as SpeechSynthesisUtterance);
    } catch {
      finish();
    }
  }

  return {
    speak(text: string) {
      const chunks = splitForSpeech(text);
      if (!chunks.length || !deps.synth) return false;
      queue.push(...chunks);
      pump();
      return true;
    },
    cancel() {
      seq += 1;
      queue.length = 0;
      busy = false;
      clearVoicesWait();
      const wasSpeaking = speaking;
      speaking = false;
      try {
        deps.synth?.cancel?.();
      } catch {
        /* старый браузер */
      }
      if (wasSpeaking) deps.onSpeakingChange(false);
    },
    isSpeaking: () => speaking,
  };
}
