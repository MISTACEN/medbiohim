/**
 * Удобства мобильного экрана звонка — `docs/VOICE-CALL-MOBILE.md`.
 *
 * Режим, разрешение и запись объявлены движком (`call/engine/types.ts`), но
 * экран читает их терпимо: в тестах и в старой сборке движка полей может не
 * быть. Два поля контракт пока не описывает — `voiceRu` (есть ли русский
 * голос) и `cancelTurn` (отменить запись без отправки). Они читаются
 * опционально.
 *
 * TODO(engine): отмена записи уже есть внутри (`recordTurn.cancel()`), но в
 * `VoiceCall` не отдана — просим `cancelTurn()`, иначе «Отменить» в
 * `CallScreen` вынужденно зовёт `stopTurn` и реплика всё-таки уходит на
 * распознавание. `voiceRu` — убрать, когда движок начнёт его отдавать.
 */
import type { CallMode, VoiceCall } from "@/components/tutor/call/engine/types";

export type { CallMode, MicPermission } from "@/components/tutor/call/engine/types";

/** Поля, которых пока нет в контракте движка. */
export type VoiceCallExtras = {
  /** Есть ли русский голос в speechSynthesis — движок знает это точно. */
  voiceRu?: boolean;
  /** Отменить запись без отправки. TODO(engine): пока не реализовано. */
  cancelTurn?: () => void;
};

/** Лимит одной реплики в record-режиме (docs/VOICE-CALL-MOBILE.md). */
export const RECORD_LIMIT_S = 30;

/** Единственное место приведения: экран работает и без новых полей движка. */
export function callExtras(call: VoiceCall): VoiceCall & VoiceCallExtras {
  return call as VoiceCall & VoiceCallExtras;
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
