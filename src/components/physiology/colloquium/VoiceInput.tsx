"use client";

import { Mic, Square } from "lucide-react";
import { useSpeechRecognition } from "./useSpeechRecognition";

/** Кнопка микрофона: скрыта целиком, если браузер не умеет SpeechRecognition. */
export default function VoiceInput({ onText }: { onText: (text: string) => void }) {
  const { supported, listening, error, toggle } = useSpeechRecognition(onText);

  if (!supported) {
    return (
      <p className="text-xs leading-5 text-[var(--muted)]">
        Браузер не поддерживает голосовой ввод — отвечайте текстом.
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={toggle}
        aria-pressed={listening}
        aria-label={listening ? "Остановить запись ответа" : "Записать ответ голосом"}
        className={
          "inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-bold transition " +
          (listening
            ? "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]"
            : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:border-[var(--primary)]")
        }
      >
        {listening ? <Square className="h-4 w-4" aria-hidden /> : <Mic className="h-4 w-4" aria-hidden />}
        {listening ? "Остановить" : "Голосом"}
      </button>
      {listening && (
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--status-critical-fg)]" role="status">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[var(--status-critical-fg)]" aria-hidden />
          Идёт запись, не дольше 90 с
        </span>
      )}
      {error && <span className="text-xs text-[var(--status-warn-fg)]">{error}</span>}
    </div>
  );
}
