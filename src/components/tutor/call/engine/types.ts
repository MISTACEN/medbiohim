/**
 * Контракт движка голосового звонка — `docs/VOICE-CALL.md` и
 * `docs/VOICE-CALL-MOBILE.md` (раздел «Контракт расширения движка»).
 *
 * Здесь только типы: реализация живёт в `useVoiceCall`.
 * Экран звонка (`../ui/CallScreen`) получает готовый объект `VoiceCall`
 * пропсом и не знает, как устроены SpeechRecognition, MediaRecorder и
 * speechSynthesis.
 */

export type CallStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "error"
  | "unsupported";

/**
 * `stream` — непрерывное распознавание через SpeechRecognition (Chrome/Edge/
 * Android). `record` — запись по кнопке и распознавание на сервере там, где
 * SpeechRecognition нет (iOS Safari, Firefox).
 */
export type CallMode = "stream" | "record";

/** Разрешение на микрофон: `unknown` — ещё не спрашивали. */
export type MicPermission = "unknown" | "granted" | "denied";

export type CallTurnRole = "user" | "assistant";

export type CallTurn = {
  id: string;
  role: CallTurnRole;
  text: string;
  at: number;
};

/** Тело запроса к `POST /api/v1/ai/transcribe`; сеть делает вызывающий код. */
export type TranscribeInput = {
  audioBase64: string;
  mime: string;
  durationMs: number;
};

/** Опции `useVoiceCall`. */
export type VoiceCallOptions = {
  /** Отправить реплику тьютору и вернуть текст ответа. */
  onUtterance: (text: string) => Promise<string>;
  /**
   * Распознать записанную реплику (record-режим). Движок сам сеть не трогает:
   * интегратор ходит в `/api/v1/ai/transcribe` и возвращает текст. Без колбека
   * record-режим недоступен.
   */
  onTranscribe?: (input: TranscribeInput) => Promise<string>;
  /** Язык распознавания и синтеза, по умолчанию «ru-RU». */
  lang?: string;
  /** Пауза, после которой реплика считается законченной, мс. */
  silenceMs?: number;
};

/** Возвращаемое значение `useVoiceCall`. */
export type VoiceCall = {
  supported: boolean;
  /** Режим, выбранный при старте: по наличию SpeechRecognition. */
  mode: CallMode;
  status: CallStatus;
  turns: CallTurn[];
  /** Промежуточное распознавание: то, что студент ещё не договорил. */
  interim: string;
  muted: boolean;
  /** Длительность звонка в секундах. */
  seconds: number;
  error: string | null;
  /** Идёт запись реплики (только record-режим). */
  recording: boolean;
  permission: MicPermission;
  /**
   * Есть ли в системе русский голос синтеза. Движок знает это точнее экрана;
   * `undefined` — список голосов ещё не пришёл (экран проверит сам).
   */
  voiceRu?: boolean;
  start(): void;
  stop(): void;
  toggleMute(): void;
  /** Остановить чтение ответа и слушать дальше (barge-in). */
  interrupt(): void;
  /** Начать запись реплики (record-режим, лимит 30 с). */
  startTurn(): Promise<void>;
  /** Отменить запись, ничего не отправляя (record-режим). */
  cancelTurn?(): void;
  /** Закончить запись и отправить её на распознавание (record-режим). */
  stopTurn(): void;
  /** После ошибки начать заново, не перезагружая страницу. */
  retry(): void;
  /** Запросить доступ к микрофону (getUserMedia, поток сразу освобождается). */
  requestPermission(): Promise<MicPermission>;
};
