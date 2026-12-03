/**
 * Контракт движка голосового звонка — `docs/VOICE-CALL.md`, раздел
 * «Контракт движка».
 *
 * Здесь только типы: реализация живёт в `useVoiceCall` (отдельный агент).
 * Экран звонка (`../ui/CallScreen`) получает готовый объект `VoiceCall`
 * пропсом и не знает, как устроены SpeechRecognition и speechSynthesis.
 */

export type CallStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "error"
  | "unsupported";

export type CallTurnRole = "user" | "assistant";

export type CallTurn = {
  id: string;
  role: CallTurnRole;
  text: string;
  at: number;
};

/** Опции `useVoiceCall`. */
export type VoiceCallOptions = {
  /** Отправить реплику тьютору и вернуть текст ответа. */
  onUtterance: (text: string) => Promise<string>;
  /** Язык распознавания и синтеза, по умолчанию «ru-RU». */
  lang?: string;
  /** Пауза, после которой реплика считается законченной, мс. */
  silenceMs?: number;
};

/** Возвращаемое значение `useVoiceCall`. */
export type VoiceCall = {
  supported: boolean;
  status: CallStatus;
  turns: CallTurn[];
  /** Промежуточное распознавание: то, что студент ещё не договорил. */
  interim: string;
  muted: boolean;
  /** Длительность звонка в секундах. */
  seconds: number;
  error: string | null;
  start(): void;
  stop(): void;
  toggleMute(): void;
  /** Остановить чтение ответа и слушать дальше (barge-in). */
  interrupt(): void;
};
