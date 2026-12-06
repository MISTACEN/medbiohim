/**
 * Удобства мобильного экрана звонка — `docs/VOICE-CALL-MOBILE.md`.
 *
 * Режим, разрешение, запись и русский голос объявлены движком
 * (`call/engine/types.ts`), поэтому экран читает их напрямую: промежуточного
 * «extras»-каста больше нет. Здесь остались только помощники представления:
 * лимит реплики, нормализация режима и подпись режима.
 *
 * `voiceRu` необязателен в контракте: список голосов в браузере может прийти
 * позже старта звонка. Экран в этом случае проверяет голоса сам
 * (`useRussianVoice`), а слово движка важнее.
 */
import type { CallMode, VoiceCall } from "@/components/tutor/call/engine/types";

export type { CallMode, MicPermission } from "@/components/tutor/call/engine/types";

/** Лимит одной реплики в record-режиме (docs/VOICE-CALL-MOBILE.md). */
export const RECORD_LIMIT_S = 30;

/** Идёт ли запись реплики: только в record-режиме и по слову движка. */
export function isRecording(call: VoiceCall): boolean {
  return callMode(call) === "record" && Boolean(call.recording);
}

/** Режим по умолчанию — stream: так экран ведёт себя без поля `mode`. */
export function callMode(call: { mode?: CallMode }): CallMode {
  return call.mode === "record" ? "record" : "stream";
}

/**
 * Пометка режима под статусом. Без неё студент не понимает, почему тьютор
 * отвечает не после каждой фразы, а только после нажатия.
 */
export function modeNote(mode: CallMode): string {
  return mode === "record" ? "Нажмите и говорите" : "Слушаю непрерывно";
}
