"use client";

/**
 * Движок режима «звонок с ИИ»: непрерывное распознавание речи, автоотправка
 * реплики по паузе, чтение ответа и barge-in.
 *
 * Сеть здесь не трогаем: текст реплики уходит в `onUtterance`, интегратор
 * возвращает готовый ответ, который движок озвучивает. Требования — docs/VOICE-CALL.md.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import { clean, getRecognitionCtor, pickRussianVoice, synthScope } from "./speech";
import type { Recognition, RecognitionResultEvent } from "./speech";
import type { CallStatus, CallTurn, VoiceCall, VoiceCallOptions } from "./types";

export type { CallStatus, CallTurn } from "./types";

/** Опции совпадают с общим контрактом `engine/types.ts`. */
export type UseVoiceCallOptions = VoiceCallOptions;

export const DEFAULT_SILENCE_MS = 800;

/** Chrome закрывает сессию распознавания после тишины — перезапускаем с паузой. */
const RESTART_DELAY_MS = 250;
/** Потолок подряд идущих перезапусков без единого распознанного слова. */
const MAX_RESTARTS = 5;

export function useVoiceCall({
  onUtterance,
  lang = "ru-RU",
  silenceMs = DEFAULT_SILENCE_MS,
}: UseVoiceCallOptions): VoiceCall {
  const [supported, setSupported] = useState(() => getRecognitionCtor() !== null);
  const [status, setStatus] = useState<CallStatus>("idle");
  const [turns, setTurns] = useState<CallTurn[]>([]);
  const [interim, setInterim] = useState("");
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const onUtteranceRef = useRef(onUtterance);
  onUtteranceRef.current = onUtterance;
  const langRef = useRef(lang);
  langRef.current = lang;
  const silenceRef = useRef(silenceMs);
  silenceRef.current = silenceMs;

  const mountedRef = useRef(true);
  const activeRef = useRef(false);
  const mutedRef = useRef(false);
  const deniedRef = useRef(false);
  const statusRef = useRef<CallStatus>("idle");
  const interimRef = useRef("");
  const restartsRef = useRef(0);
  const turnIdRef = useRef(0);
  const requestSeqRef = useRef(0);
  const speechSeqRef = useRef(0);
  const queueRef = useRef<string[]>([]);
  const speakingNowRef = useRef(false);
  /** Текст, уже отправленный по паузе: его же финальный результат не шлём второй раз. */
  const pendingInterimSentRef = useRef("");
  const recognitionRef = useRef<Recognition | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const speakNextRef = useRef<() => void>(() => {});
  const startRecognitionRef = useRef<() => void>(() => {});
  const scheduleRestartRef = useRef<() => void>(() => {});
  const submitRef = useRef<(text: string) => void>(() => {});
  const handleResultRef = useRef<(event: RecognitionResultEvent) => void>(() => {});
  const handleErrorRef = useRef<(event: { error?: string }) => void>(() => {});

  const applyStatus = useCallback((next: CallStatus) => {
    statusRef.current = next;
    if (mountedRef.current) setStatus(next);
  }, []);

  const applyInterim = useCallback((next: string) => {
    interimRef.current = next;
    if (mountedRef.current) setInterim(next);
  }, []);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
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

  /** Снять все обработчики, чтобы abort не вызвал onend с перезапуском. */
  const detachRecognition = useCallback((recognition: Recognition | null) => {
    if (!recognition) return;
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    try {
      recognition.abort();
    } catch {
      /* сессия уже закрыта */
    }
  }, []);

  const cancelSpeech = useCallback(() => {
    speechSeqRef.current += 1;
    queueRef.current = [];
    speakingNowRef.current = false;
    const synth = synthScope();
    if (!synth) return;
    try {
      synth.cancel();
    } catch {
      /* старый браузер */
    }
  }, []);

  const speakNext = useCallback(() => {
    if (!activeRef.current) {
      queueRef.current = [];
      return;
    }
    const next = queueRef.current.shift();
    const synth = synthScope();
    if (next === undefined || !synth) {
      queueRef.current = [];
      speakingNowRef.current = false;
      if (statusRef.current === "speaking") {
        applyStatus("listening");
      }
      return;
    }
    const seq = speechSeqRef.current;
    let utterance: SpeechSynthesisUtterance | null = null;
    try {
      utterance = new SpeechSynthesisUtterance(next);
    } catch {
      utterance = null;
    }
    if (!utterance) {
      queueRef.current = [];
      speakingNowRef.current = false;
      applyStatus("listening");
      return;
    }
    utterance.lang = langRef.current;
    utterance.rate = 1;
    const voice = pickRussianVoice(synth.getVoices?.() ?? [], langRef.current);
    if (voice) utterance.voice = voice;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      // Отменили (barge-in/stop) — очередь уже очищена, состояние не трогаем.
      if (seq !== speechSeqRef.current) return;
      if (!mountedRef.current || !activeRef.current) return;
      speakNextRef.current();
    };
    utterance.onend = finish;
    utterance.onerror = finish;

    speakingNowRef.current = true;
    applyStatus("speaking");
    try {
      synth.speak(utterance);
    } catch {
      finish();
    }
  }, [applyStatus]);
  speakNextRef.current = speakNext;

  const enqueueSpeech = useCallback((text: string) => {
    const cleanText = text.trim();
    if (!cleanText || !activeRef.current) return;
    queueRef.current.push(cleanText);
    if (!speakingNowRef.current) speakNextRef.current();
  }, []);

  const submit = useCallback(
    async (raw: string) => {
      const text = clean(raw);
      if (!text || !activeRef.current || mutedRef.current) return;
      clearSilenceTimer();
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
        applyStatus("listening");
        return;
      }
      turnIdRef.current += 1;
      setTurns((prev) => [
        ...prev,
        { id: `turn-${turnIdRef.current}`, role: "assistant", text: answer, at: Date.now() },
      ]);
      setError(null);
      enqueueSpeech(answer);
    },
    [applyInterim, applyStatus, clearSilenceTimer, enqueueSpeech],
  );
  submitRef.current = submit;

  const flush = useCallback((raw: string) => {
    const text = clean(raw);
    if (text) void submitRef.current(text);
  }, []);

  const scheduleSilence = useCallback(
    (text: string) => {
      clearSilenceTimer();
      if (!text || mutedRef.current) return;
      silenceTimerRef.current = setTimeout(() => {
        silenceTimerRef.current = null;
        if (!activeRef.current || mutedRef.current) return;
        const pending = interimRef.current;
        if (!pending) return;
        pendingInterimSentRef.current = pending;
        applyInterim("");
        flush(pending);
      }, Math.max(0, silenceRef.current));
    },
    [applyInterim, clearSilenceTimer, flush],
  );

  const handleResult = useCallback(
    (event: RecognitionResultEvent) => {
      if (!activeRef.current) return;
      restartsRef.current = 0;

      let finalText = "";
      let interimText = "";
      const results = event?.results;
      const from = event?.resultIndex ?? 0;
      if (results) {
        for (let index = from; index < results.length; index += 1) {
          const result = results[index];
          if (!result) continue;
          const chunk = String(result[0]?.transcript ?? "");
          if (!chunk) continue;
          if (result.isFinal) finalText += `${chunk} `;
          else interimText += chunk;
        }
      }
      const finalClean = clean(finalText);
      const interimClean = clean(interimText);

      // Barge-in: студент заговорил, пока читали ответ — режем чтение сразу.
      if ((finalClean || interimClean) && statusRef.current === "speaking") {
        cancelSpeech();
        applyStatus("thinking");
      }

      if (interimClean) {
        if (interimClean !== pendingInterimSentRef.current) pendingInterimSentRef.current = "";
        applyInterim(interimClean);
        scheduleSilence(interimClean);
      }

      if (finalClean) {
        clearSilenceTimer();
        applyInterim("");
        const alreadySent = finalClean === pendingInterimSentRef.current;
        pendingInterimSentRef.current = "";
        if (!alreadySent) flush(finalClean);
      }
    },
    [applyInterim, applyStatus, cancelSpeech, clearSilenceTimer, flush, scheduleSilence],
  );
  handleResultRef.current = handleResult;

  const failMic = useCallback(
    (message: string) => {
      deniedRef.current = true;
      activeRef.current = false;
      requestSeqRef.current += 1;
      clearSilenceTimer();
      clearRestartTimer();
      stopTick();
      cancelSpeech();
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      detachRecognition(recognition);
      applyInterim("");
      setError(message);
      applyStatus("error");
    },
    [
      applyInterim,
      applyStatus,
      cancelSpeech,
      clearRestartTimer,
      clearSilenceTimer,
      detachRecognition,
      stopTick,
    ],
  );

  const handleError = useCallback(
    (event: { error?: string }) => {
      if (!activeRef.current) return;
      const code = String(event?.error ?? "");
      if (code === "aborted") return;
      // Тишина — не ошибка: продолжаем слушать и не считаем это сбоем,
      // иначе долгая пауза в разговоре исчерпает лимит перезапусков.
      if (code === "no-speech") {
        restartsRef.current = 0;
        return;
      }
      if (code === "not-allowed" || code === "service-not-allowed") {
        failMic(
          "Доступ к микрофону запрещён. Разрешите его в настройках браузера и нажмите «Повторить».",
        );
        return;
      }
      if (code === "audio-capture") {
        failMic("Микрофон не найден. Подключите его или продолжайте текстом.");
        return;
      }
      if (code === "network") {
        setError("Проблемы с распознаванием речи — проверьте соединение.");
        return;
      }
      setError("Не удалось распознать речь — попробуйте ещё раз.");
    },
    [failMic],
  );
  handleErrorRef.current = handleError;

  const scheduleRestart = useCallback(() => {
    if (!activeRef.current || mutedRef.current || deniedRef.current) return;
    if (restartTimerRef.current !== null) return;
    if (restartsRef.current >= MAX_RESTARTS) {
      failMic("Распознавание речи остановилось. Нажмите «Повторить».");
      return;
    }
    restartsRef.current += 1;
    restartTimerRef.current = setTimeout(() => {
      restartTimerRef.current = null;
      startRecognitionRef.current();
    }, RESTART_DELAY_MS);
  }, [failMic]);
  scheduleRestartRef.current = scheduleRestart;

  const startRecognition = useCallback(() => {
    if (!activeRef.current || mutedRef.current || deniedRef.current) return;
    if (recognitionRef.current) return;
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setSupported(false);
      applyStatus("unsupported");
      return;
    }
    let recognition: Recognition;
    try {
      recognition = new Ctor();
    } catch {
      failMic("Не удалось запустить микрофон. Разрешите доступ и нажмите «Повторить».");
      return;
    }
    recognition.lang = langRef.current;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => handleResultRef.current(event);
    recognition.onerror = (event) => handleErrorRef.current(event);
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      if (!activeRef.current || deniedRef.current || mutedRef.current) return;
      if (statusRef.current === "error") return;
      scheduleRestartRef.current();
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      scheduleRestartRef.current();
      return;
    }
    if (statusRef.current === "connecting") applyStatus("listening");
  }, [applyStatus, failMic]);
  startRecognitionRef.current = startRecognition;

  const start = useCallback(() => {
    if (activeRef.current) return;
    if (!getRecognitionCtor()) {
      setSupported(false);
      applyStatus("unsupported");
      return;
    }
    cancelSpeech();
    clearSilenceTimer();
    clearRestartTimer();
    requestSeqRef.current += 1;
    turnIdRef.current = 0;
    deniedRef.current = false;
    restartsRef.current = 0;
    pendingInterimSentRef.current = "";
    mutedRef.current = false;
    setMuted(false);
    activeRef.current = true;
    setSupported(true);
    setTurns([]);
    setError(null);
    setSeconds(0);
    applyInterim("");
    applyStatus("connecting");
    startTick();
    startRecognitionRef.current();
  }, [
    applyInterim,
    applyStatus,
    cancelSpeech,
    clearRestartTimer,
    clearSilenceTimer,
    startTick,
  ]);

  const stop = useCallback(() => {
    activeRef.current = false;
    requestSeqRef.current += 1;
    clearSilenceTimer();
    clearRestartTimer();
    stopTick();
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    detachRecognition(recognition);
    cancelSpeech();
    applyInterim("");
    applyStatus("idle");
  }, [applyInterim, applyStatus, cancelSpeech, clearRestartTimer, clearSilenceTimer, detachRecognition, stopTick]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (!activeRef.current) return;
    if (next) {
      clearSilenceTimer();
      clearRestartTimer();
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      detachRecognition(recognition);
      applyInterim("");
      if (statusRef.current !== "thinking" && statusRef.current !== "speaking") {
        applyStatus("listening");
      }
      return;
    }
    startRecognitionRef.current();
  }, [applyInterim, applyStatus, clearRestartTimer, clearSilenceTimer, detachRecognition]);

  const interrupt = useCallback(() => {
    cancelSpeech();
    if (!activeRef.current) {
      applyStatus("idle");
      return;
    }
    applyInterim("");
    applyStatus("listening");
    startRecognitionRef.current();
  }, [applyInterim, applyStatus, cancelSpeech]);

  useEffect(() => {
    mountedRef.current = true;
    const Ctor = getRecognitionCtor();
    setSupported(Boolean(Ctor));
    if (!Ctor) applyStatus("unsupported");
    return () => {
      mountedRef.current = false;
      activeRef.current = false;
      requestSeqRef.current += 1;
      clearSilenceTimer();
      clearRestartTimer();
      stopTick();
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      detachRecognition(recognition);
      cancelSpeech();
    };
  }, [applyStatus, cancelSpeech, clearRestartTimer, clearSilenceTimer, detachRecognition, stopTick]);

  return {
    supported,
    status,
    turns,
    interim,
    muted,
    seconds,
    error,
    start,
    stop,
    toggleMute,
    interrupt,
  };
}
