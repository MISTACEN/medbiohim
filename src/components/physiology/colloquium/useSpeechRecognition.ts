"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Web Speech API: распознавание русской речи с потолком 90 секунд. */

type RecognitionResultEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type RecognitionCtor = new () => Recognition;

export const MAX_RECORDING_MS = 90_000;

export function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function useSpeechRecognition(onText: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const recognitionRef = useRef<Recognition | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deliveredRef = useRef(0);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  useEffect(() => {
    setSupported(getRecognitionCtor() !== null);
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    clearTimer();
    setListening(false);
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      try {
        recognition.stop();
      } catch {
        /* уже остановлен */
      }
    }
  }, [clearTimer]);

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setSupported(false);
      return;
    }
    const recognition = new Ctor();
    recognition.lang = "ru-RU";
    recognition.continuous = true;
    recognition.interimResults = true;
    deliveredRef.current = 0;
    recognition.onresult = (event) => {
      const chunks: string[] = [];
      for (let index = deliveredRef.current; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result?.isFinal) {
          chunks.push(result[0].transcript);
          deliveredRef.current = index + 1;
        }
      }
      const text = chunks.join(" ").trim();
      if (text) onTextRef.current(text);
    };
    recognition.onerror = (event) => {
      setError(event.error === "not-allowed" ? "Нет доступа к микрофону." : "Не удалось распознать речь.");
      clearTimer();
      setListening(false);
    };
    recognition.onend = () => {
      clearTimer();
      setListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    setError("");
    try {
      recognition.start();
      setListening(true);
      timerRef.current = setTimeout(() => {
        stop();
        setError("Запись остановлена автоматически через 90 секунд.");
      }, MAX_RECORDING_MS);
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setError("Не удалось запустить микрофон.");
    }
  }, [clearTimer, stop]);

  const toggle = useCallback(() => {
    if (listening) stop();
    else start();
  }, [listening, start, stop]);

  useEffect(() => () => {
    clearTimer();
    recognitionRef.current?.abort();
    recognitionRef.current = null;
  }, [clearTimer]);

  return { supported, listening, error, start, stop, toggle };
}
