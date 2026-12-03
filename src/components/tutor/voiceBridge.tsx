"use client";

import type { ReactElement } from "react";

/**
 * Единственное место, где страница тьютора касается голосового звонка
 * (контракт — docs/VOICE-CALL.md: «Контракт движка» и «Контракт экрана»).
 *
 * Движок (`call/engine/useVoiceCall`) и экран (`call/ui/CallScreen`) пишутся
 * отдельной задачей, поэтому здесь стоят их типы-контракты и приведение к ним:
 * тьютор не зависит от внутренностей звонка, а когда модули появятся — правки
 * нужны только в этом файле (снять @ts-ignore и приведения).
 */

// TODO(voice-call): снять @ts-ignore, когда появятся
// src/components/call/engine/useVoiceCall.ts и src/components/call/ui/CallScreen.tsx.
// @ts-ignore -- модуль движка звонка появится отдельной задачей (docs/VOICE-CALL.md)
import { useVoiceCall as useVoiceCallImpl } from "@/components/call/engine/useVoiceCall";
// @ts-ignore -- модуль экрана звонка появится отдельной задачей (docs/VOICE-CALL.md)
import { CallScreen as CallScreenImpl } from "@/components/call/ui/CallScreen";

/** Состояния звонка: idle → connecting → listening ⇄ thinking → speaking. */
export type CallStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "error"
  | "unsupported";

/** Одна реплика звонка: сказал студент или прочитал тьютор. */
export type CallTurn = { id: string; role: "user" | "assistant"; text: string; at: number };

/** То, что возвращает useVoiceCall (docs/VOICE-CALL.md). */
export type VoiceCall = {
  supported: boolean;
  status: CallStatus;
  turns: CallTurn[];
  /** Промежуточный текст распознавания, пока студент говорит. */
  interim: string;
  muted: boolean;
  /** Длительность звонка в секундах. */
  seconds: number;
  error: string | null;
  start(): void;
  stop(): void;
  toggleMute(): void;
  interrupt(): void;
};

export type VoiceCallOptions = {
  /** Текст реплики → текст ответа тьютора. */
  onUtterance: (text: string) => Promise<string>;
  lang?: string;
  silenceMs?: number;
};

export type CallScreenProps = {
  call: VoiceCall;
  title?: string;
  hint?: string;
  onClose: () => void;
};

export const useVoiceCall = useVoiceCallImpl as unknown as (
  options: VoiceCallOptions,
) => VoiceCall;

export const CallScreen = CallScreenImpl as unknown as (
  props: CallScreenProps,
) => ReactElement | null;
