"use client";

/**
 * Машина stream-режима: непрерывное распознавание, автоотправка по паузе,
 * перезапуск после тишины, barge-in и мобильная пауза на время чтения ответа.
 *
 * React здесь нет: модуль получает состояние через геттеры и сообщает об
 * изменениях колбеками движка (`useVoiceCall`).
 */

import { clean, getRecognitionCtor } from "./speech";
import type { Recognition, RecognitionResultEvent } from "./speech";
import type { CallStatus } from "./types";

/** Chrome закрывает сессию распознавания после тишины — перезапускаем с паузой. */
export const RESTART_DELAY_MS = 250;
/** Потолок подряд идущих перезапусков без единого распознанного слова. */
export const MAX_RESTARTS = 5;
/** audio-capture сразу после TTS — обычно гонка за микрофон, а не поломка. */
export const AUDIO_CAPTURE_RETRY_MS = 300;
export const MAX_AUDIO_CAPTURE_RETRIES = 1;
/** Сеть распознавания мигнула (network): повтор с паузой, прежде чем сдаться. */
export const NETWORK_RETRY_MS = 1500;
export const MAX_NETWORK_RETRIES = 3;
export const NETWORK_RETRY_MESSAGE =
  "Проблемы с распознаванием речи — проверьте соединение, пробую снова…";
export const NETWORK_FATAL_MESSAGE =
  "Соединение с распознаванием речи пропало. Проверьте интернет и нажмите «Повторить».";

export const MIC_DENIED_MESSAGE =
  "Доступ к микрофону запрещён. Разрешите его в настройках браузера и нажмите «Повторить».";

export type StreamRecognitionDeps = {
  getLang: () => string;
  getSilenceMs: () => number;
  isActive: () => boolean;
  isMuted: () => boolean;
  isDenied: () => boolean;
  isMobile: () => boolean;
  getStatus: () => CallStatus;
  setStatus: (status: CallStatus) => void;
  setInterim: (text: string) => void;
  setError: (message: string | null) => void;
  submit: (text: string) => void;
  cancelSpeech: () => void;
  /**
   * Фатальная ошибка: звонок останавливается, экран показывает «Повторить».
   * Второй аргумент `fallback` = "record" значит, что микрофон и запись живы, а
   * сломалось только распознавание: движок может переключиться на запись с
   * отправкой на сервер вместо того, чтобы хоронить звонок.
   */
  onFatal: (message: string, fallback?: "record") => void;
  onUnsupported: () => void;
};

export type StreamRecognition = {
  start(): void;
  stop(): void;
  /** Пауза на время чтения (телефон: микрофон эксклюзивен). */
  pause(): void;
  resume(): void;
  /** Сброс между звонками: таймеры, счётчики, промежуточный текст. */
  reset(): void;
  isPaused(): boolean;
};

export function createStreamRecognition(deps: StreamRecognitionDeps): StreamRecognition {
  let recognition: Recognition | null = null;
  let silenceTimer: ReturnType<typeof setTimeout> | null = null;
  let restartTimer: ReturnType<typeof setTimeout> | null = null;
  let restarts = 0;
  let audioCaptureRetries = 0;
  let networkRetries = 0;
  /** Текст, уже отправленный по паузе: его же финальный результат не шлём второй раз. */
  let pendingSent = "";
  let interim = "";
  let paused = false;

  const setInterim = (next: string) => {
    interim = next;
    deps.setInterim(next);
  };

  const clearSilence = () => {
    if (silenceTimer !== null) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  };

  const clearRestart = () => {
    if (restartTimer !== null) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
  };

  /** Снять обработчики, чтобы abort не вызвал onend с перезапуском. */
  const detach = (target: Recognition | null) => {
    if (!target) return;
    target.onresult = null;
    target.onerror = null;
    target.onend = null;
    try {
      target.abort();
    } catch {
      /* сессия уже закрыта */
    }
  };

  const release = () => {
    const current = recognition;
    recognition = null;
    detach(current);
  };

  function scheduleRestart(): void {
    if (!deps.isActive() || deps.isMuted() || deps.isDenied()) return;
    if (paused) return;
    if (restartTimer !== null) return;
    if (restarts >= MAX_RESTARTS) {
      // Служба распознавания молчит, но микрофон работает — предлагаем запись.
      deps.onFatal("Распознавание речи остановилось. Нажмите «Повторить».", "record");
      return;
    }
    restarts += 1;
    restartTimer = setTimeout(() => {
      restartTimer = null;
      start();
    }, RESTART_DELAY_MS);
  }

  function scheduleSilence(text: string): void {
    clearSilence();
    if (!text || deps.isMuted()) return;
    silenceTimer = setTimeout(() => {
      silenceTimer = null;
      if (!deps.isActive() || deps.isMuted()) return;
      const pending = interim;
      if (!pending) return;
      pendingSent = pending;
      setInterim("");
      deps.submit(pending);
    }, Math.max(0, deps.getSilenceMs()));
  }

  function handleResult(event: RecognitionResultEvent): void {
    if (!deps.isActive()) return;
    restarts = 0;
    audioCaptureRetries = 0;
    // Сеть восстановилась — снимаем плашку «пробую снова» и обнуляем счётчик.
    if (networkRetries > 0) {
      networkRetries = 0;
      deps.setError(null);
    }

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

    // Barge-in голосом — только там, где микрофон и динамик не конфликтуют:
    // на телефоне распознавание на время чтения уже остановлено.
    if ((finalClean || interimClean) && deps.getStatus() === "speaking" && !deps.isMobile()) {
      deps.cancelSpeech();
      deps.setStatus("thinking");
    }

    if (interimClean) {
      if (interimClean !== pendingSent) pendingSent = "";
      setInterim(interimClean);
      scheduleSilence(interimClean);
    }

    if (finalClean) {
      clearSilence();
      setInterim("");
      const alreadySent = finalClean === pendingSent;
      pendingSent = "";
      if (!alreadySent) deps.submit(finalClean);
    }
  }

  function handleError(event: { error?: string }): void {
    if (!deps.isActive()) return;
    const code = String(event?.error ?? "");
    if (code === "aborted") return;
    // Тишина — не ошибка: продолжаем слушать и не исчерпываем лимит перезапусков.
    if (code === "no-speech") {
      restarts = 0;
      return;
    }
    if (code === "not-allowed" || code === "service-not-allowed") {
      deps.onFatal(MIC_DENIED_MESSAGE);
      return;
    }
    if (code === "audio-capture") {
      // После TTS микрофон освобождается не мгновенно: одна повторная попытка.
      if (audioCaptureRetries < MAX_AUDIO_CAPTURE_RETRIES) {
        audioCaptureRetries += 1;
        clearRestart();
        release();
        restartTimer = setTimeout(() => {
          restartTimer = null;
          start();
        }, AUDIO_CAPTURE_RETRY_MS);
        return;
      }
      deps.onFatal("Микрофон не найден. Подключите его или продолжайте текстом.");
      return;
    }
    if (code === "network") {
      // Сеть у службы распознавания — не отказ микрофона и не конец звонка:
      // повторяем сессию с паузой, пока не исчерпаем попытки.
      if (networkRetries < MAX_NETWORK_RETRIES) {
        networkRetries += 1;
        deps.setError(NETWORK_RETRY_MESSAGE);
        clearRestart();
        release();
        restartTimer = setTimeout(() => {
          restartTimer = null;
          start();
        }, NETWORK_RETRY_MS);
        return;
      }
      // Попытки исчерпаны. Повтор через серверную запись тут не поможет — она
      // тоже требует сети, — поэтому отдаём понятную ошибку с «Повторить».
      deps.onFatal(NETWORK_FATAL_MESSAGE);
      return;
    }
    deps.setError("Не удалось распознать речь — попробуйте ещё раз.");
  }

  function start(): void {
    if (!deps.isActive() || deps.isMuted() || deps.isDenied() || paused) return;
    if (recognition) return;
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      deps.onUnsupported();
      return;
    }
    let next: Recognition;
    try {
      next = new Ctor();
    } catch {
      deps.onFatal("Не удалось запустить микрофон. Разрешите доступ и нажмите «Повторить».");
      return;
    }
    next.lang = deps.getLang();
    next.continuous = true;
    next.interimResults = true;
    next.onresult = (event) => handleResult(event);
    next.onerror = (event) => handleError(event);
    next.onend = () => {
      if (recognition === next) recognition = null;
      if (!deps.isActive() || deps.isDenied() || deps.isMuted() || paused) return;
      if (deps.getStatus() === "error") return;
      scheduleRestart();
    };
    recognition = next;
    try {
      next.start();
    } catch {
      recognition = null;
      scheduleRestart();
      return;
    }
    if (deps.getStatus() === "connecting") deps.setStatus("listening");
  }

  const stop = () => {
    clearSilence();
    clearRestart();
    release();
    pendingSent = "";
    setInterim("");
  };

  const pause = () => {
    paused = true;
    clearSilence();
    clearRestart();
    release();
    pendingSent = "";
    setInterim("");
  };

  const resume = () => {
    if (!paused) return;
    paused = false;
    if (!deps.isActive() || deps.isMuted()) return;
    if (deps.getStatus() === "speaking") return;
    start();
  };

  const reset = () => {
    stop();
    paused = false;
    restarts = 0;
    audioCaptureRetries = 0;
    networkRetries = 0;
  };

  return { start, stop, pause, resume, reset, isPaused: () => paused };
}
