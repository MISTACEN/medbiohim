/**
 * Разрешение на микрофон до старта звонка: `getUserMedia({audio:true})`,
 * поток сразу освобождаем. Нужно, чтобы Android показал системный диалог один
 * раз, а не в середине разговора.
 */

import type { MicPermission } from "./types";

function stopTracks(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks?.() ?? []) {
    try {
      track.stop?.();
    } catch {
      /* поток уже закрыт */
    }
  }
}

/** `unknown` — API нет; `denied` — пользователь или система не разрешили. */
export async function requestMicPermission(): Promise<MicPermission> {
  if (typeof navigator === "undefined") return "unknown";
  const mediaDevices = navigator.mediaDevices;
  if (!mediaDevices || typeof mediaDevices.getUserMedia !== "function") return "unknown";

  let stream: MediaStream | null = null;
  try {
    stream = await mediaDevices.getUserMedia({ audio: true });
    return "granted";
  } catch {
    return "denied";
  } finally {
    stopTracks(stream);
  }
}
