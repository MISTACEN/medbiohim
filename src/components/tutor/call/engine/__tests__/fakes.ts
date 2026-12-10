import { act } from "@testing-library/react";
import { vi } from "vitest";

/**
 * Общие браузерные подмены для тестов движка звонка: в jsdom нет ни
 * SpeechRecognition, ни MediaRecorder, ни speechSynthesis, ни wakeLock.
 */

export const RU_VOICE = {
  lang: "ru-RU",
  name: "Milena",
  default: true,
  localService: true,
  voiceURI: "Milena",
} as unknown as SpeechSynthesisVoice;

export type FakeChunk = { text: string; final: boolean };

export class FakeRecognition {
  static instances: FakeRecognition[] = [];

  lang = "";
  continuous = false;
  interimResults = false;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error?: string }) => void) | null = null;
  onend: (() => void) | null = null;

  start = vi.fn();
  stop = vi.fn(() => {
    this.onend?.();
  });
  abort = vi.fn(() => {
    this.onend?.();
  });

  constructor() {
    FakeRecognition.instances.push(this);
  }

  emit(chunks: FakeChunk[], resultIndex = 0) {
    const results = chunks.map((chunk) =>
      Object.assign([{ transcript: chunk.text }], { isFinal: chunk.final }),
    );
    this.onresult?.({ resultIndex, results });
  }

  emitError(error: string) {
    this.onerror?.({ error });
  }
}

export class FakeUtterance {
  static instances: FakeUtterance[] = [];

  text: string;
  lang = "";
  rate = 1;
  voice: unknown = null;
  onend: (() => void) | null = null;
  onerror: ((event?: unknown) => void) | null = null;

  constructor(text: string) {
    this.text = text;
    FakeUtterance.instances.push(this);
  }
}

export class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  static isTypeSupported = vi.fn(() => true);

  state = "inactive";
  mimeType = "";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;

  constructor(
    readonly stream: unknown,
    options?: { mimeType?: string },
  ) {
    this.mimeType = options?.mimeType ?? "";
    FakeMediaRecorder.instances.push(this);
  }

  start() {
    this.state = "recording";
  }

  stop() {
    this.state = "inactive";
    this.ondataavailable?.({
      data: new Blob(["audio-bytes"], { type: this.mimeType || "audio/webm" }),
    });
    this.onstop?.();
  }
}

export function installSpeech(initialVoices: SpeechSynthesisVoice[] = [RU_VOICE]) {
  const listeners = new Set<() => void>();
  let voices = initialVoices;
  const synth = {
    spoken: [] as FakeUtterance[],
    cancel: vi.fn(),
    speak: vi.fn((utterance: FakeUtterance) => {
      synth.spoken.push(utterance);
    }),
    getVoices: vi.fn(() => voices),
    addEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === "voiceschanged") listeners.add(listener);
    }),
    removeEventListener: vi.fn((_type: string, listener: () => void) => {
      listeners.delete(listener);
    }),
    speaking: false,
    paused: false,
    pending: false,
    onvoiceschanged: null,
  };
  vi.stubGlobal("speechSynthesis", synth);
  return {
    synth,
    emitVoicesChanged(next: SpeechSynthesisVoice[]) {
      voices = next;
      for (const listener of [...listeners]) listener();
    },
    listeners,
  };
}

export function installMatchMedia(matches: boolean) {
  const matchMedia = vi.fn((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  }));
  vi.stubGlobal("matchMedia", matchMedia);
  return matchMedia;
}

export function installMediaDevices(options: { failWith?: Error } = {}) {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] };
  const getUserMedia = vi.fn(async () => {
    if (options.failWith) throw options.failWith;
    return stream;
  });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  return { getUserMedia, track, stream };
}

export function removeMediaDevices() {
  delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
}

export function installWakeLock() {
  const release = vi.fn(async () => {});
  // Браузер выдаёт новый sentinel на каждый запрос: после перевыдачи прежний
  // объект не должен считаться «тем же держащимся» lock.
  let latest = { released: false, release };
  const request = vi.fn(async () => {
    latest = { released: false, release };
    return latest;
  });
  Object.defineProperty(navigator, "wakeLock", {
    configurable: true,
    value: { request },
  });
  return {
    request,
    release,
    /** Последний выданный sentinel — тест помечает его `released` вручную. */
    get sentinel() {
      return latest;
    },
  };
}

export function removeWakeLock() {
  delete (navigator as unknown as { wakeLock?: unknown }).wakeLock;
}

/** Дать отработать микрозадачам (промисы ответа и транскрипции). */
export async function flush() {
  await act(async () => {
    for (let index = 0; index < 8; index += 1) await Promise.resolve();
  });
}

/**
 * Прокрутить таймеры и дать отработать промисам. jsdom-овый FileReader
 * (base64 записи) ставит свой таймер из микрозадачи, поэтому сначала
 * прокручиваем микрозадачи, потом таймеры — и снова микрозадачи.
 */
export async function advance(ms: number) {
  await act(async () => {
    for (let index = 0; index < 4; index += 1) await Promise.resolve();
    vi.advanceTimersByTime(ms);
    for (let index = 0; index < 8; index += 1) await Promise.resolve();
  });
}
