/**
 * Слова и цвета состояний звонка — чистые функции, без DOM.
 *
 * Экран (`CallScreen`) показывает статус словами, а не только иконкой:
 * студент смотрит на телефон сбоку, и «Слушаю»/«Думаю»/«Говорю» должны
 * читаться с одного взгляда. Цвет берётся из темовых токенов `--status-*`,
 * поэтому работает во всех темах, включая тёмные.
 */
import type { CallStatus, CallTurn } from "@/components/tutor/call/engine/types";

export type CallTone = "ok" | "warn" | "critical" | "info" | "neutral" | "pending";

export type CallStatusView = {
  label: string;
  tone: CallTone;
};

/** С этого размера ответ в ленте помечается как «длинный». */
export const LONG_TURN_CHARS = 700;

export const TONE_TEXT: Record<CallTone, string> = {
  ok: "text-[var(--status-ok-fg)]",
  warn: "text-[var(--status-warn-fg)]",
  critical: "text-[var(--status-critical-fg)]",
  info: "text-[var(--status-info-fg)]",
  neutral: "text-[var(--text)]",
  pending: "text-[var(--status-pending-fg)]",
};

export const TONE_DOT: Record<CallTone, string> = {
  ok: "bg-[var(--status-ok-fg)]",
  warn: "bg-[var(--status-warn-fg)]",
  critical: "bg-[var(--status-critical-fg)]",
  info: "bg-[var(--status-info-fg)]",
  neutral: "bg-[var(--status-neutral-fg)]",
  pending: "bg-[var(--status-pending-fg)]",
};

/**
 * Состояние → подпись и тон.
 *
 * «Микрофон выключен» перекрывает пассивные состояния: пока студент молчит,
 * он должен видеть, что его не слышат, а не решать, что связь пропала.
 * В `thinking`/`speaking` заглушка микрофона не мешает — там важен прогресс.
 */
export function statusView(status: CallStatus, muted: boolean): CallStatusView {
  if (status === "unsupported") return { label: "Не поддерживается", tone: "neutral" };
  if (status === "error") return { label: "Ошибка", tone: "critical" };

  if (muted && (status === "idle" || status === "connecting" || status === "listening")) {
    return { label: "Микрофон выключен", tone: "warn" };
  }

  switch (status) {
    case "connecting":
      return { label: "Подключаюсь…", tone: "pending" };
    case "listening":
      return { label: "Слушаю", tone: "ok" };
    case "thinking":
      return { label: "Думаю", tone: "warn" };
    case "speaking":
      return { label: "Говорю", tone: "info" };
    case "idle":
    default:
      return { label: "Готов", tone: "neutral" };
  }
}

/** `MM:SS`; часы не нужны — звонок учебный и короткий. */
export function formatDuration(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
}

/** Длинный ответ читается целиком, но в ленте помечается (docs/VOICE-CALL.md). */
export function isLongTurn(turn: Pick<CallTurn, "role" | "text">): boolean {
  return turn.role === "assistant" && turn.text.length > LONG_TURN_CHARS;
}
