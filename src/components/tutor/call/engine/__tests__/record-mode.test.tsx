import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TranscribeInput } from "../types";
import { useVoiceCall } from "../useVoiceCall";

import {
  FakeMediaRecorder,
  FakeRecognition,
  FakeUtterance,
  advance,
  flush,
  installMatchMedia,
  installMediaDevices,
  installSpeech,
  removeMediaDevices,
  removeWakeLock,
} from "./fakes";

/**
 * Record-режим: там, где SpeechRecognition нет (iOS Safari, Firefox) — запись
 * по кнопке, лимит 30 секунд, распознавание через `onTranscribe`.
 */

function setup(overrides: { onTranscribe?: (input: TranscribeInput) => Promise<string> } = {}) {
  const onUtterance = vi.fn(async () => "Ответ тьютора");
  const onTranscribe = vi.fn<(input: TranscribeInput) => Promise<string>>(
    overrides.onTranscribe ?? (async () => "что такое ЦНС"),
  );
  const view = renderHook(() => useVoiceCall({ onUtterance, onTranscribe }));
  return { ...view, onUtterance, onTranscribe };
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeRecognition.instances = [];
  FakeUtterance.instances = [];
  FakeMediaRecorder.instances = [];
  FakeMediaRecorder.isTypeSupported.mockClear();
  vi.stubGlobal("SpeechRecognition", undefined);
  vi.stubGlobal("webkitSpeechRecognition", undefined);
  vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  installSpeech();
  installMatchMedia(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  removeMediaDevices();
  removeWakeLock();
});

describe("выбор режима", () => {
  it("без SpeechRecognition и с MediaRecorder включает record", () => {
    installMediaDevices();
    const { result } = setup();
    expect(result.current.mode).toBe("record");
    expect(result.current.supported).toBe(true);

    act(() => result.current.start());

    expect(result.current.status).toBe("listening");
    expect(FakeRecognition.instances).toHaveLength(0);
    expect(result.current.recording).toBe(false);
  });

  it("без onTranscribe record недоступен — звонок не открывается", () => {
    const onUtterance = vi.fn(async () => "ответ");
    const { result } = renderHook(() => useVoiceCall({ onUtterance }));

    expect(result.current.supported).toBe(false);
    expect(result.current.status).toBe("unsupported");

    act(() => result.current.start());
    expect(result.current.status).toBe("unsupported");
  });
});

describe("record: реплика", () => {
  it("startTurn пишет, stopTurn отправляет base64 в onTranscribe и озвучивает ответ", async () => {
    const media = installMediaDevices();
    const onTranscribe = vi.fn(async () => "что такое ЦНС");
    const { result, onUtterance } = setup({ onTranscribe });

    act(() => result.current.start());
    await act(async () => {
      await result.current.startTurn();
    });

    expect(result.current.recording).toBe(true);
    expect(result.current.permission).toBe("granted");
    expect(media.getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(FakeMediaRecorder.instances).toHaveLength(1);

    await advance(4200);
    act(() => result.current.stopTurn());

    expect(result.current.recording).toBe(false);
    expect(result.current.status).toBe("thinking");

    await advance(50);
    await flush();

    expect(onTranscribe).toHaveBeenCalledTimes(1);
    expect(onTranscribe).toHaveBeenCalledWith(
      expect.objectContaining({
        audioBase64: "YXVkaW8tYnl0ZXM=",
        mime: "audio/webm",
        durationMs: 4200,
      }),
    );

    expect(onUtterance).toHaveBeenCalledWith("что такое ЦНС");
    expect(result.current.turns[0]).toMatchObject({ role: "user", text: "что такое ЦНС" });
    expect(FakeUtterance.instances.at(-1)?.text).toBe("Ответ тьютора");
    expect(result.current.status).toBe("speaking");
  });

  it("через 30 секунд запись останавливается сама и уходит на распознавание", async () => {
    installMediaDevices();
    const onTranscribe = vi.fn(async () => "длинная реплика");
    const { result } = setup({ onTranscribe });

    act(() => result.current.start());
    await act(async () => {
      await result.current.startTurn();
    });
    expect(result.current.recording).toBe(true);

    await advance(30_000);
    await advance(50);

    expect(result.current.recording).toBe(false);
    expect(onTranscribe).toHaveBeenCalledTimes(1);
    expect(onTranscribe).toHaveBeenCalledWith(expect.objectContaining({ durationMs: 30_000 }));
  });

  it("cancelTurn бросает запись без отправки на распознавание", async () => {
    installMediaDevices();
    const onTranscribe = vi.fn(async () => "не должно уйти");
    const { result, onUtterance } = setup({ onTranscribe });

    act(() => result.current.start());
    await act(async () => {
      await result.current.startTurn();
    });
    expect(result.current.recording).toBe(true);

    act(() => result.current.cancelTurn?.());
    await advance(50);

    expect(result.current.recording).toBe(false);
    expect(result.current.status).toBe("listening");
    expect(onTranscribe).not.toHaveBeenCalled();
    expect(onUtterance).not.toHaveBeenCalled();
    expect(result.current.turns).toHaveLength(0);
  });

  it("пустая расшифровка — понятная ошибка и режим снова готов к записи", async () => {
    installMediaDevices();
    const onTranscribe = vi.fn(async () => "   ");
    const { result } = setup({ onTranscribe });

    act(() => result.current.start());
    await act(async () => {
      await result.current.startTurn();
    });
    act(() => result.current.stopTurn());
    await advance(50);
    await flush();

    expect(result.current.error).toMatch(/Не расслышал/);
    expect(result.current.status).toBe("listening");
    expect(result.current.turns).toHaveLength(0);
  });

  it("ошибка распознавания не рвёт звонок", async () => {
    installMediaDevices();
    const onTranscribe = vi.fn(async () => {
      throw new Error("offline");
    });
    const { result } = setup({ onTranscribe });

    act(() => result.current.start());
    await act(async () => {
      await result.current.startTurn();
    });
    act(() => result.current.stopTurn());
    await advance(50);
    await flush();

    expect(result.current.error).toMatch(/Не удалось распознать запись/);
    expect(result.current.status).toBe("listening");
    expect(result.current.turns).toHaveLength(0);
  });
});

describe("record: разрешение на микрофон", () => {
  it("отказ getUserMedia → permission denied и ошибка без цикла ретраев", async () => {
    const media = installMediaDevices({ failWith: new Error("NotAllowedError") });
    const { result } = setup();

    act(() => result.current.start());

    let permission: string | undefined;
    await act(async () => {
      permission = await result.current.requestPermission();
    });

    expect(permission).toBe("denied");
    expect(result.current.permission).toBe("denied");
    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/Доступ к микрофону/);
    expect(media.getUserMedia).toHaveBeenCalledTimes(1);

    await advance(10_000);
    expect(media.getUserMedia).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("error");
  });

  it("startTurn без разрешения не открывает запись", async () => {
    const media = installMediaDevices({ failWith: new Error("NotAllowedError") });
    const { result } = setup();

    act(() => result.current.start());
    await act(async () => {
      await result.current.startTurn();
    });

    expect(media.getUserMedia).toHaveBeenCalledTimes(1);
    expect(result.current.recording).toBe(false);
    expect(FakeMediaRecorder.instances).toHaveLength(0);
    expect(result.current.error).toMatch(/Доступ к микрофону/);
  });

  it("разрешение спрашивается один раз и помнится между репликами", async () => {
    const media = installMediaDevices();
    const { result } = setup();

    act(() => result.current.start());
    await act(async () => {
      await result.current.startTurn();
    });
    act(() => result.current.stopTurn());
    await advance(50);
    await flush();

    await act(async () => {
      await result.current.startTurn();
    });
    act(() => result.current.stopTurn());
    await advance(50);
    await flush();

    // Первая реплика: разрешение + запись. Вторая: только запись.
    expect(media.getUserMedia).toHaveBeenCalledTimes(3);
    expect(result.current.permission).toBe("granted");
    expect(FakeMediaRecorder.instances).toHaveLength(2);
  });

  it("mute в record-режиме не даёт начать запись", async () => {
    installMediaDevices();
    const { result } = setup();

    act(() => result.current.start());
    act(() => result.current.toggleMute());
    await act(async () => {
      await result.current.startTurn();
    });

    expect(result.current.muted).toBe(true);
    expect(result.current.recording).toBe(false);
    expect(FakeMediaRecorder.instances).toHaveLength(0);
  });
});

describe("отказ распознавания → запись", () => {
  it("когда служба распознавания сдаётся, звонок продолжается в record-режиме", async () => {
    // Аудит звонка 09.12: раньше единственным исходом отказа stream было
    // «Звонок прервался» + «Повторить», хотя микрофон и запись исправны.
    vi.stubGlobal("SpeechRecognition", FakeRecognition);
    installMediaDevices();
    const { result } = setup();
    expect(result.current.mode).toBe("stream");

    act(() => result.current.start());
    expect(result.current.status).toBe("listening");

    // Браузер закрывает сессию распознавания без единого слова: движок
    // перезапускает её, пока не исчерпает лимит попыток.
    for (let attempt = 0; attempt < 8 && result.current.mode === "stream"; attempt += 1) {
      act(() => FakeRecognition.instances[FakeRecognition.instances.length - 1].stop());
      await advance(300);
      await flush();
    }

    expect(result.current.mode).toBe("record");
    expect(result.current.status).toBe("listening");
    expect(result.current.error).toMatch(/записи/);
    // Звонок не оборван: кнопка записи работает.
    await act(async () => {
      await result.current.startTurn();
    });
    expect(FakeMediaRecorder.instances.length).toBeGreaterThan(0);
  });
});
