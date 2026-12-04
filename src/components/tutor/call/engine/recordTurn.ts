"use client";

/**
 * Реплика в record-режиме: тап → запись (лимит 30 с) → `onTranscribe` →
 * обычная отправка тьютору. Автоотправки по тишине нет: на телефоне студент
 * сам решает, когда закончил (`docs/VOICE-CALL-MOBILE.md`).
 */

import { MAX_RECORD_MS, startRecording } from "./recorder";
import type { RecordingHandle } from "./recorder";
import { clean } from "./speech";
import type { CallStatus, MicPermission, TranscribeInput } from "./types";

export type RecordTurnDeps = {
  isActive: () => boolean;
  isMuted: () => boolean;
  getPermission: () => MicPermission;
  /** Спросить микрофон и вернуть итог (реализация — в движке). */
  requestPermission: () => Promise<MicPermission>;
  getOnTranscribe: () => ((input: TranscribeInput) => Promise<string>) | undefined;
  setStatus: (status: CallStatus) => void;
  setError: (message: string | null) => void;
  setRecording: (recording: boolean) => void;
  submit: (text: string) => void;
  /** Чтение ответа обрывается, когда студент начинает говорить. */
  cancelSpeech: () => void;
};

export type RecordTurn = {
  start(): Promise<void>;
  stop(): void;
  cancel(): void;
};

export function createRecordTurn(deps: RecordTurnDeps): RecordTurn {
  let handle: RecordingHandle | null = null;
  let starting = false;

  const stop = (): void => {
    const current = handle;
    if (!current) return;
    handle = null;
    deps.setRecording(false);
    deps.setStatus("thinking");
    void (async () => {
      const clip = await current.stop();
      if (!deps.isActive()) return;
      if (!clip?.audioBase64) {
        deps.setError("Запись не удалась — попробуйте ещё раз.");
        deps.setStatus("listening");
        return;
      }
      const transcribe = deps.getOnTranscribe();
      if (!transcribe) {
        deps.setError("Распознавание записи недоступно — продолжайте текстом.");
        deps.setStatus("listening");
        return;
      }
      let reply = "";
      try {
        reply = String(
          (await transcribe({
            audioBase64: clip.audioBase64,
            mime: clip.mime,
            durationMs: clip.durationMs,
          })) ?? "",
        );
      } catch {
        if (!deps.isActive()) return;
        deps.setError("Не удалось распознать запись — проверьте соединение и попробуйте ещё раз.");
        deps.setStatus("listening");
        return;
      }
      if (!deps.isActive()) return;
      const said = clean(reply);
      if (!said) {
        deps.setError("Не расслышал — попробуйте ещё раз.");
        deps.setStatus("listening");
        return;
      }
      deps.setError(null);
      deps.submit(said);
    })();
  };

  const start = async (): Promise<void> => {
    if (starting || handle) return;
    if (!deps.isActive() || deps.isMuted()) return;
    if (!deps.getOnTranscribe()) return;
    starting = true;
    try {
      if (deps.getPermission() !== "granted") {
        const permission = await deps.requestPermission();
        if (permission === "denied" || !deps.isActive()) return;
      }
      deps.cancelSpeech();
      const next = await startRecording({ maxMs: MAX_RECORD_MS, onLimit: () => stop() });
      if (!deps.isActive()) {
        next.cancel();
        return;
      }
      handle = next;
      deps.setRecording(true);
      deps.setError(null);
      deps.setStatus("listening");
    } catch {
      if (!deps.isActive()) return;
      deps.setError("Микрофон недоступен — разрешите доступ в настройках браузера.");
      deps.setStatus("error");
    } finally {
      starting = false;
    }
  };

  const cancel = (): void => {
    handle?.cancel();
    handle = null;
    deps.setRecording(false);
  };

  return { start, stop, cancel };
}
