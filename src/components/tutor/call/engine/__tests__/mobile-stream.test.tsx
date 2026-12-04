import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useVoiceCall } from "../useVoiceCall";

import {
  FakeRecognition,
  FakeUtterance,
  advance,
  flush,
  installMatchMedia,
  installSpeech,
  removeMediaDevices,
  removeWakeLock,
} from "./fakes";

/**
 * Мобильный stream-режим: на телефоне микрофон эксклюзивен, поэтому во время
 * чтения ответа распознавание стоит, а после — возвращается. Ошибка
 * audio-capture после TTS — гонка за микрофон, а не поломка.
 */

const tick = () => FakeRecognition.instances.at(-1) as FakeRecognition;

function setup() {
  const onUtterance = vi.fn(async () => "Ответ тьютора");
  const view = renderHook(() => useVoiceCall({ onUtterance }));
  return { ...view, onUtterance };
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeRecognition.instances = [];
  FakeUtterance.instances = [];
  vi.stubGlobal("SpeechRecognition", FakeRecognition);
  vi.stubGlobal("webkitSpeechRecognition", undefined);
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  installSpeech();
  installMatchMedia(true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  removeMediaDevices();
  removeWakeLock();
});

describe("мобильный stream: микрофон и чтение", () => {
  it("на время speaking распознавание останавливается и не перезапускается", async () => {
    const { result } = setup();
    act(() => result.current.start());

    const first = tick();
    expect(first.start).toHaveBeenCalledTimes(1);

    act(() => first.emit([{ text: "расскажи про ЦНС", final: true }]));
    await flush();

    expect(result.current.status).toBe("speaking");
    expect(first.abort).toHaveBeenCalled();
    // Обработчики сняты: голос студента в паузе не перебивает чтение.
    expect(first.onresult).toBeNull();

    await advance(1000);
    expect(FakeRecognition.instances).toHaveLength(1);
    expect(result.current.status).toBe("speaking");
  });

  it("после чтения распознавание включается снова", async () => {
    const { result } = setup();
    act(() => result.current.start());

    act(() => tick().emit([{ text: "вопрос", final: true }]));
    await flush();
    expect(result.current.status).toBe("speaking");

    act(() => FakeUtterance.instances.at(-1)?.onend?.());
    await flush();

    expect(result.current.status).toBe("listening");
    expect(FakeRecognition.instances).toHaveLength(2);
    expect(tick().start).toHaveBeenCalledTimes(1);
  });

  it("interrupt возвращает микрофон, даже если чтение не начиналось", async () => {
    const { result } = setup();
    act(() => result.current.start());
    act(() => tick().emit([{ text: "вопрос", final: true }]));
    await flush();

    act(() => result.current.interrupt());
    await flush();

    expect(result.current.status).toBe("listening");
    expect(FakeRecognition.instances).toHaveLength(2);
  });
});

describe("мобильный stream: audio-capture после TTS", () => {
  it("одна повторная попытка через 300 мс спасает звонок", async () => {
    const { result } = setup();
    act(() => result.current.start());

    const first = tick();
    act(() => first.emitError("audio-capture"));

    expect(result.current.status).toBe("listening");
    expect(result.current.error).toBeNull();

    await advance(299);
    expect(FakeRecognition.instances).toHaveLength(1);

    await advance(1);
    expect(FakeRecognition.instances).toHaveLength(2);
  });

  it("вторая подряд audio-capture — уже фатальная ошибка", async () => {
    const { result } = setup();
    act(() => result.current.start());

    act(() => tick().emitError("audio-capture"));
    await advance(300);
    expect(FakeRecognition.instances).toHaveLength(2);

    act(() => tick().emitError("audio-capture"));

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/Микрофон не найден/);
  });

  it("успешное распознавание сбрасывает счётчик повторов", async () => {
    const { result } = setup();
    act(() => result.current.start());

    act(() => tick().emitError("audio-capture"));
    await advance(300);
    const second = tick();

    act(() => second.emit([{ text: "вопрос", final: true }]));
    await flush();
    act(() => FakeUtterance.instances.at(-1)?.onend?.());
    await flush();

    // Новый цикл: снова одна попытка, а не сразу failMic.
    act(() => tick().emitError("audio-capture"));
    expect(result.current.status).toBe("listening");
    expect(result.current.error).toBeNull();
  });
});
