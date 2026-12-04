"use client";

/**
 * Запись одной реплики для record-режима (iOS Safari, Firefox): MediaRecorder
 * → base64 для `POST /api/v1/ai/transcribe`. Сеть здесь не трогаем, лимит
 * 30 секунд (`docs/VOICE-CALL-MOBILE.md`).
 */

export const MAX_RECORD_MS = 30_000;

const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"] as const;

export type RecordedClip = {
  audioBase64: string;
  mime: string;
  durationMs: number;
};

export type RecordingHandle = {
  /** Остановить запись и дождаться base64 (null — запись пустая/сломалась). */
  stop(): Promise<RecordedClip | null>;
  /** Бросить запись, ничего не отправляя. */
  cancel(): void;
};

export type StartRecordingOptions = {
  /** Потолок записи, мс: по нему движок сам заканчивает реплику. */
  maxMs?: number;
  /** Вызывается на потолке: движок отправляет запись как обычно. */
  onLimit?: () => void;
};

type MediaRecorderCtor = typeof MediaRecorder;

export function getMediaRecorderCtor(): MediaRecorderCtor | null {
  if (typeof window === "undefined") return null;
  const ctor = (window as unknown as { MediaRecorder?: MediaRecorderCtor }).MediaRecorder;
  return typeof ctor === "function" ? ctor : null;
}

/** MediaRecorder + getUserMedia: без любого из них record-режим невозможен. */
export function hasRecorderSupport(): boolean {
  if (!getMediaRecorderCtor()) return false;
  if (typeof navigator === "undefined") return false;
  return typeof navigator.mediaDevices?.getUserMedia === "function";
}

function pickMime(ctor: MediaRecorderCtor): string {
  for (const mime of MIME_CANDIDATES) {
    try {
      if (typeof ctor.isTypeSupported !== "function" || ctor.isTypeSupported(mime)) return mime;
    } catch {
      /* браузер не любит вопрос — пробуем следующий */
    }
  }
  return "";
}

function stopStream(stream: MediaStream): void {
  for (const track of stream.getTracks?.() ?? []) {
    try {
      track.stop?.();
    } catch {
      /* дорожка уже закрыта */
    }
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result ?? "");
        const comma = result.indexOf(",");
        resolve(comma >= 0 ? result.slice(comma + 1) : "");
      };
      reader.onerror = () => resolve("");
      reader.readAsDataURL(blob);
    } catch {
      resolve("");
    }
  });
}

/**
 * Открыть микрофон и начать запись. Бросает, если доступа нет: движок
 * показывает понятную ошибку, а не молчит.
 */
export async function startRecording(options: StartRecordingOptions = {}): Promise<RecordingHandle> {
  const ctor = getMediaRecorderCtor();
  const mediaDevices = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
  if (!ctor || !mediaDevices?.getUserMedia) throw new Error("recorder-unavailable");

  const stream = await mediaDevices.getUserMedia({ audio: true });
  const mime = pickMime(ctor);
  let recorder: MediaRecorder;
  try {
    recorder = mime ? new ctor(stream, { mimeType: mime }) : new ctor(stream);
  } catch (error) {
    stopStream(stream);
    throw error;
  }

  const maxMs = options.maxMs ?? MAX_RECORD_MS;
  const startedAt = Date.now();
  const chunks: Blob[] = [];
  let resolveClip: (clip: RecordedClip | null) => void = () => {};
  const clip = new Promise<RecordedClip | null>((resolve) => {
    resolveClip = resolve;
  });
  let closed = false;
  let stoppedAt = startedAt;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  recorder.ondataavailable = (event: BlobEvent) => {
    if (event.data) chunks.push(event.data);
  };
  recorder.onstop = () => {
    // Длительность фиксируем в момент остановки: base64 читается асинхронно.
    stoppedAt = Date.now();
    clearTimer();
    stopStream(stream);
    const blob = new Blob(chunks, { type: mime || "audio/webm" });
    void blobToBase64(blob).then((audioBase64) => {
      resolveClip(
        audioBase64
          ? {
              audioBase64,
              mime: (blob.type || "audio/webm").split(";")[0],
              durationMs: Math.max(0, stoppedAt - startedAt),
            }
          : null,
      );
    });
  };

  const stop = (): Promise<RecordedClip | null> => {
    if (!closed) {
      closed = true;
      clearTimer();
      try {
        recorder.stop();
      } catch {
        stopStream(stream);
        resolveClip(null);
      }
    }
    return clip;
  };

  const cancel = () => {
    clearTimer();
    if (!closed) {
      closed = true;
      recorder.ondataavailable = null;
      try {
        recorder.stop();
      } catch {
        /* запись уже остановлена */
      }
    }
    stopStream(stream);
    chunks.length = 0;
    resolveClip(null);
  };

  try {
    recorder.start();
  } catch (error) {
    closed = true;
    stopStream(stream);
    resolveClip(null);
    throw error;
  }
  if (maxMs > 0) {
    timer = setTimeout(() => {
      if (!closed) options.onLimit?.();
    }, maxMs);
  }

  return { stop, cancel };
}
