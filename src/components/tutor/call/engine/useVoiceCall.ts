"use client";

/**
 * Движок режима «звонок с ИИ»: непрерывное распознавание речи (stream) или
 * запись по кнопке (record), автоотправка реплики, чтение ответа и barge-in.
 *
 * Сеть здесь не трогаем: текст реплики уходит в `onUtterance`, запись — в
 * `onTranscribe`. Требования — docs/VOICE-CALL.md и docs/VOICE-CALL-MOBILE.md.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import { isMobilePointer } from "./device";
import { requestMicPermission } from "./permission";
import { hasRecorderSupport } from "./recorder";
import { createRecordTurn } from "./recordTurn";
import type { RecordTurn } from "./recordTurn";
import { clean, getRecognitionCtor, pickRussianVoice, synthScope } from "./speech";
import { createStreamRecognition } from "./streamRecognition";
import type { StreamRecognition } from "./streamRecognition";
import { createSpeaker, TTS_FALLBACK_MESSAGE } from "./tts";
import type { Speaker } from "./tts";
import type {
  CallMode,
  CallStatus,
  CallTurn,
  MicPermission,
  VoiceCall,
  VoiceCallOptions,
} from "./types";
import { createWakeLock } from "./wakeLock";
import type { WakeLockController } from "./wakeLock";

export type { CallStatus, CallTurn } from "./types";

/** Опции совпадают с общим контрактом `engine/types.ts`. */
export type UseVoiceCallOptions = VoiceCallOptions;

export const DEFAULT_SILENCE_MS = 800;

const MIC_DENIED_MESSAGE =
  "Доступ к микрофону запрещён. Разрешите его в настройках браузера и нажмите «Повторить».";

/**
 * Режим выбирается один раз при старте: есть SpeechRecognition — stream,
 * иначе MediaRecorder + onTranscribe — record, иначе звонок невозможен.
 */
function resolveMode(hasTranscribe: boolean): CallMode | null {
  if (getRecognitionCtor()) return "stream";
  if (hasTranscribe && hasRecorderSupport()) return "record";
  return null;
}

export function useVoiceCall({
  onUtterance,
  onTranscribe,
  lang = "ru-RU",
  silenceMs = DEFAULT_SILENCE_MS,
}: UseVoiceCallOptions): VoiceCall {
  const [mode, setMode] = useState<CallMode>(() => resolveMode(Boolean(onTranscribe)) ?? "stream");
  const [supported, setSupported] = useState(() => resolveMode(Boolean(onTranscribe)) !== null);
  const [status, setStatus] = useState<CallStatus>(() =>
    resolveMode(Boolean(onTranscribe)) ? "idle" : "unsupported",
  );
  const [turns, setTurns] = useState<CallTurn[]>([]);
  const [interim, setInterim] = useState("");
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [permission, setPermission] = useState<MicPermission>("unknown");
  /**
   * Русский голос синтеза. Список голосов в браузере приходит асинхронно,
   * поэтому: есть голоса — отвечаем точно, пусто — оставляем `undefined`,
   * и экран проверяет сам (`useRussianVoice`).
   */
  const [voiceRu, setVoiceRu] = useState<boolean | undefined>(undefined);

  const onUtteranceRef = useRef(onUtterance);
  onUtteranceRef.current = onUtterance;
  const onTranscribeRef = useRef(onTranscribe);
  onTranscribeRef.current = onTranscribe;
  const langRef = useRef(lang);
  langRef.current = lang;
  const silenceRef = useRef(silenceMs);
  silenceRef.current = silenceMs;

  const mountedRef = useRef(true);
  const activeRef = useRef(false);
  const mutedRef = useRef(false);
  const deniedRef = useRef(false);
  const statusRef = useRef<CallStatus>("idle");
  const turnIdRef = useRef(0);
  const requestSeqRef = useRef(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const speakerRef = useRef<Speaker | null>(null);
  const streamRef = useRef<StreamRecognition | null>(null);
  const recordTurnRef = useRef<RecordTurn | null>(null);
  const wakeRef = useRef<WakeLockController | null>(null);
  const modeRef = useRef<CallMode>(mode);
  const mobileRef = useRef(false);
  const permissionRef = useRef<MicPermission>("unknown");
  const permissionRequestRef = useRef<Promise<MicPermission> | null>(null);
  const recordingRef = useRef(false);
  const submitRef = useRef<(text: string) => void>(() => {});

  const applyStatus = useCallback((next: CallStatus) => {
    statusRef.current = next;
    if (mountedRef.current) setStatus(next);
  }, []);

  const applyInterim = useCallback((next: string) => {
    if (mountedRef.current) setInterim(next);
  }, []);

  const stopTick = useCallback(() => {
    if (tickRef.current !== null) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
  }, []);

  const startTick = useCallback(() => {
    stopTick();
    tickRef.current = setInterval(() => {
      if (mountedRef.current) setSeconds((value) => value + 1);
    }, 1000);
  }, [stopTick]);

  /** Отменить чтение: очередь чистится, barge-in и stop идут сюда. */
  const cancelSpeech = useCallback(() => {
    const speaker = speakerRef.current;
    if (speaker) {
      speaker.cancel();
      return;
    }
    try {
      synthScope()?.cancel();
    } catch {
      /* старый браузер */
    }
  }, []);

  const failMic = useCallback(
    (message: string, fallback?: "record") => {
      // Распознавание отвалилось, а микрофон и запись живы: не хороним звонок,
      // а переводим его в record-режим (запись → серверное распознавание).
      // Раньше единственным исходом было «Звонок прервался» + «Повторить»,
      // хотя студент мог просто нажать и говорить.
      if (
        fallback === "record"
        && modeRef.current !== "record"
        && onTranscribeRef.current
        && hasRecorderSupport()
      ) {
        streamRef.current?.reset();
        recordTurnRef.current?.cancel();
        stopTick();
        applyInterim("");
        modeRef.current = "record";
        setMode("record");
        deniedRef.current = false;
        activeRef.current = true;
        setError("Распознавание речи недоступно — включён режим записи. Нажмите и говорите.");
        applyStatus("listening");
        return;
      }
      deniedRef.current = true;
      activeRef.current = false;
      requestSeqRef.current += 1;
      stopTick();
      streamRef.current?.stop();
      cancelSpeech();
      recordTurnRef.current?.cancel();
      applyInterim("");
      setError(message);
      applyStatus("error");
    },
    [applyInterim, applyStatus, cancelSpeech, stopTick],
  );

  const ensureStream = useCallback((): StreamRecognition => {
    if (streamRef.current) return streamRef.current;
    streamRef.current = createStreamRecognition({
      getLang: () => langRef.current,
      getSilenceMs: () => silenceRef.current,
      isActive: () => activeRef.current,
      isMuted: () => mutedRef.current,
      isDenied: () => deniedRef.current,
      isMobile: () => mobileRef.current,
      getStatus: () => statusRef.current,
      setStatus: applyStatus,
      setInterim: applyInterim,
      setError: (message) => {
        if (mountedRef.current) setError(message);
      },
      submit: (text) => submitRef.current(text),
      cancelSpeech,
      onFatal: failMic,
      onUnsupported: () => {
        setSupported(false);
        applyStatus("unsupported");
      },
    });
    return streamRef.current;
  }, [applyInterim, applyStatus, cancelSpeech, failMic]);

  const ensureSpeaker = useCallback((): Speaker => {
    if (speakerRef.current) return speakerRef.current;
    const speaker = createSpeaker({
      synth: synthScope(),
      lang: () => langRef.current,
      createUtterance: (text) => {
        try {
          return new SpeechSynthesisUtterance(text);
        } catch {
          return null;
        }
      },
      onSpeakingChange: (speaking) => {
        if (!mountedRef.current || !activeRef.current) return;
        if (speaking) {
          applyStatus("speaking");
          // Телефон: микрофон эксклюзивен, пока читаем — не слушаем.
          if (mobileRef.current) ensureStream().pause();
          return;
        }
        if (statusRef.current === "speaking") applyStatus("listening");
        ensureStream().resume();
      },
      // Синтез сорвался на фразе: очередь дойдёт до конца, но экран обязан
      // сказать, что часть ответа осталась только текстом.
      onSpeechError: () => {
        if (mountedRef.current) setError(TTS_FALLBACK_MESSAGE);
      },
    });
    speakerRef.current = speaker;
    return speaker;
  }, [applyStatus, ensureStream]);

  /** Поставить ответ в очередь чтения; false — читать нечем. */
  const speakAnswer = useCallback(
    (text: string) => {
      const accepted = ensureSpeaker().speak(text);
      if (!accepted) {
        // Синтеза в браузере нет (или не удалось создать utterance): ответ уже
        // добавлен в ленту и виден текстом. Молчать нельзя — иначе студент
        // решит, что тьютор не ответил.
        if (mountedRef.current) setError(TTS_FALLBACK_MESSAGE);
        applyStatus("listening");
        return;
      }
      applyStatus("speaking");
      if (mobileRef.current) ensureStream().pause();
    },
    [applyStatus, ensureSpeaker, ensureStream],
  );

  const submit = useCallback(
    async (raw: string) => {
      const text = clean(raw);
      if (!text || !activeRef.current || mutedRef.current) return;
      applyInterim("");
      turnIdRef.current += 1;
      const userTurn: CallTurn = {
        id: `turn-${turnIdRef.current}`,
        role: "user",
        text,
        at: Date.now(),
      };
      setTurns((prev) => [...prev, userTurn]);
      requestSeqRef.current += 1;
      const seq = requestSeqRef.current;
      applyStatus("thinking");

      let reply = "";
      try {
        reply = String((await onUtteranceRef.current(text)) ?? "");
      } catch {
        if (!mountedRef.current || seq !== requestSeqRef.current) return;
        setError("Не удалось получить ответ тьютора — попробуйте ещё раз.");
        applyStatus(activeRef.current ? "listening" : "idle");
        return;
      }
      if (!mountedRef.current || seq !== requestSeqRef.current || !activeRef.current) return;

      const answer = reply.trim();
      if (!answer) {
        // Модель вернула пустоту: не оставляем экран молчащим «Слушаю».
        if (mountedRef.current) {
          setError("Тьютор не ответил — скажите ещё раз или продолжите текстом.");
        }
        applyStatus("listening");
        return;
      }
      turnIdRef.current += 1;
      setTurns((prev) => [
        ...prev,
        { id: `turn-${turnIdRef.current}`, role: "assistant", text: answer, at: Date.now() },
      ]);
      setError(null);
      speakAnswer(answer);
      // Ответ получен: если браузер успел снять Wake Lock в фоне — вернём.
      void wakeRef.current?.ensure();
    },
    [applyInterim, applyStatus, speakAnswer],
  );
  submitRef.current = submit;

  const requestPermission = useCallback(async (): Promise<MicPermission> => {
    if (permissionRequestRef.current) return permissionRequestRef.current;
    const pending = (async (): Promise<MicPermission> => {
      const result = await requestMicPermission();
      if (result === "unknown") return result;
      permissionRef.current = result;
      if (!mountedRef.current) return result;
      setPermission(result);
      if (result === "denied") {
        setError(MIC_DENIED_MESSAGE);
        if (activeRef.current) applyStatus("error");
      }
      return result;
    })();
    permissionRequestRef.current = pending;
    try {
      return await pending;
    } finally {
      permissionRequestRef.current = null;
    }
  }, [applyStatus]);

  const ensureRecordTurn = useCallback((): RecordTurn => {
    if (recordTurnRef.current) return recordTurnRef.current;
    recordTurnRef.current = createRecordTurn({
      isActive: () => activeRef.current,
      isMuted: () => mutedRef.current,
      getPermission: () => permissionRef.current,
      requestPermission,
      getOnTranscribe: () => onTranscribeRef.current,
      setStatus: applyStatus,
      setError: (message) => {
        if (mountedRef.current) setError(message);
      },
      setRecording: (value) => {
        recordingRef.current = value;
        if (mountedRef.current) setRecording(value);
      },
      submit: (text) => submitRef.current(text),
      cancelSpeech,
    });
    return recordTurnRef.current;
  }, [applyStatus, cancelSpeech, requestPermission]);

  /** Общий запуск: `start()` — с новым разговором, `retry()` — поверх ошибки. */
  const begin = useCallback(
    (resetTurns: boolean) => {
      const nextMode = resolveMode(Boolean(onTranscribeRef.current));
      if (!nextMode) {
        setSupported(false);
        applyStatus("unsupported");
        return;
      }

      // Сначала гасим прошлую сессию, чтобы её обработчики не ожили.
      activeRef.current = false;
      stopTick();
      streamRef.current?.reset();
      recordTurnRef.current?.cancel();
      cancelSpeech();
      void wakeRef.current?.stop();
      wakeRef.current = null;

      modeRef.current = nextMode;
      setMode(nextMode);
      setSupported(true);
      activeRef.current = true;
      deniedRef.current = false;
      mutedRef.current = false;
      setMuted(false);
      permissionRequestRef.current = null;
      requestSeqRef.current += 1;
      speakerRef.current = null;
      mobileRef.current = isMobilePointer();

      if (resetTurns) {
        turnIdRef.current = 0;
        setTurns([]);
        setSeconds(0);
      }
      applyInterim("");
      setError(null);
      applyStatus(nextMode === "stream" ? "connecting" : "listening");
      startTick();

      // Голосовой набор проверяем на старте звонка: экран показывает пометку
      // «нет русского голоса» по факту, а не по догадке.
      const voices = synthScope()?.getVoices?.() ?? [];
      if (voices.length) setVoiceRu(pickRussianVoice(voices, langRef.current) !== null);

      if (nextMode === "stream") ensureStream().start();
      else ensureRecordTurn();

      // Wake Lock держится весь звонок: контроллер сам перевыдаёт блокировку,
      // если браузер снял её в фоне (visibilitychange / release sentinel).
      wakeRef.current = createWakeLock();
    },
    [
      applyInterim,
      applyStatus,
      cancelSpeech,
      ensureRecordTurn,
      ensureStream,
      startTick,
      stopTick,
    ],
  );

  const start = useCallback(() => {
    if (activeRef.current) return;
    begin(true);
  }, [begin]);

  const retry = useCallback(() => {
    if (recordingRef.current) recordTurnRef.current?.cancel();
    begin(false);
  }, [begin]);

  const stop = useCallback(() => {
    activeRef.current = false;
    requestSeqRef.current += 1;
    stopTick();
    streamRef.current?.stop();
    recordTurnRef.current?.cancel();
    cancelSpeech();
    applyInterim("");
    applyStatus("idle");
    void wakeRef.current?.stop();
    wakeRef.current = null;
  }, [applyInterim, applyStatus, cancelSpeech, stopTick]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (!activeRef.current) return;
    if (modeRef.current === "record") {
      if (next) recordTurnRef.current?.cancel();
      return;
    }
    if (next) {
      streamRef.current?.stop();
      if (statusRef.current !== "thinking" && statusRef.current !== "speaking") {
        applyStatus("listening");
      }
      return;
    }
    ensureStream().start();
  }, [applyStatus, ensureStream]);

  const interrupt = useCallback(() => {
    cancelSpeech();
    if (!activeRef.current) {
      applyStatus("idle");
      return;
    }
    if (modeRef.current === "record") {
      if (!recordingRef.current) applyStatus("listening");
      return;
    }
    applyInterim("");
    applyStatus("listening");
    ensureStream().start();
  }, [applyInterim, applyStatus, cancelSpeech, ensureStream]);

  const startTurn = useCallback(async () => {
    if (modeRef.current !== "record" || !activeRef.current) return;
    await ensureRecordTurn().start();
  }, [ensureRecordTurn]);

  const stopTurn = useCallback(() => {
    if (modeRef.current !== "record") return;
    recordTurnRef.current?.stop();
  }, []);

  const cancelTurn = useCallback(() => {
    if (modeRef.current !== "record") return;
    recordTurnRef.current?.cancel();
    if (activeRef.current) applyStatus("listening");
  }, [applyStatus]);

  useEffect(() => {
    mountedRef.current = true;
    const available = resolveMode(Boolean(onTranscribeRef.current));
    setSupported(available !== null);
    if (!available) applyStatus("unsupported");
    return () => {
      mountedRef.current = false;
      activeRef.current = false;
      requestSeqRef.current += 1;
      stopTick();
      streamRef.current?.stop();
      recordTurnRef.current?.cancel();
      cancelSpeech();
      void wakeRef.current?.stop();
      wakeRef.current = null;
    };
  }, [applyStatus, cancelSpeech, stopTick]);

  return {
    supported,
    mode,
    status,
    turns,
    interim,
    muted,
    seconds,
    error,
    recording,
    permission,
    voiceRu,
    start,
    stop,
    toggleMute,
    interrupt,
    startTurn,
    stopTurn,
    cancelTurn,
    retry,
    requestPermission,
  };
}
