import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useVoiceCall } from "../useVoiceCall";

import {
  FakeRecognition,
  FakeUtterance,
  advance,
  flush,
  installMatchMedia,
  installMediaDevices,
  installSpeech,
  installWakeLock,
  removeMediaDevices,
  removeWakeLock,
} from "./fakes";

/**
 * Жизненный цикл звонка на телефоне: wake lock, разрешение на микрофон и
 * «Повторить» после ошибки — без перезагрузки страницы.
 */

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

describe("wake lock", () => {
  it("берётся при start и отпускается при stop", async () => {
    const wake = installWakeLock();
    const { result } = setup();

    act(() => result.current.start());
    await flush();

    expect(wake.request).toHaveBeenCalledWith("screen");

    act(() => result.current.stop());
    await flush();

    expect(wake.release).toHaveBeenCalledTimes(1);
  });

  it("отпускается при unmount", async () => {
    const wake = installWakeLock();
    const { result, unmount } = setup();

    act(() => result.current.start());
    await flush();

    unmount();
    await flush();

    expect(wake.release).toHaveBeenCalledTimes(1);
  });

  it("без Wake Lock API звонок работает молча", async () => {
    const { result } = setup();
    act(() => result.current.start());

    expect(result.current.status).toBe("listening");
    act(() => result.current.stop());
    expect(result.current.status).toBe("idle");
  });

  // Аудит звонка 10.12: браузер снимает sentinel в фоне, а раньше блокировка
  // больше не бралась — длинный звонок досматривали на погасшем экране.
  it("перевыдаётся, когда браузер снял блокировку, а вкладка снова видима", async () => {
    const wake = installWakeLock();
    const { result } = setup();
    act(() => result.current.start());
    await flush();
    expect(wake.request).toHaveBeenCalledTimes(1);

    // Браузер снял sentinel в фоне; студент вернулся во вкладку.
    wake.sentinel.released = true;
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });
    await flush();

    expect(wake.request).toHaveBeenCalledTimes(2);
    // Блокировка при возврате снова держится — повтор не нужен.
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });
    await flush();
    expect(wake.request).toHaveBeenCalledTimes(2);
  });

  it("после ответа возвращает блокировку, если браузер её потерял", async () => {
    const wake = installWakeLock();
    const { result } = setup();
    act(() => result.current.start());
    await flush();
    expect(wake.request).toHaveBeenCalledTimes(1);

    wake.sentinel.released = true;
    act(() => FakeRecognition.instances.at(-1)?.emit([{ text: "вопрос", final: true }]));
    await flush();

    expect(wake.request).toHaveBeenCalledTimes(2);
  });
});

describe("разрешение на микрофон", () => {
  it("granted запоминается и поток сразу освобождается", async () => {
    const media = installMediaDevices();
    const { result } = setup();

    let permission: string | undefined;
    await act(async () => {
      permission = await result.current.requestPermission();
    });

    expect(permission).toBe("granted");
    expect(result.current.permission).toBe("granted");
    expect(media.getUserMedia).toHaveBeenCalledTimes(1);
    expect(media.track.stop).toHaveBeenCalled();
  });

  it("без getUserMedia permission остаётся unknown и звонок не падает", async () => {
    const { result } = setup();
    let permission: string | undefined;
    await act(async () => {
      permission = await result.current.requestPermission();
    });

    expect(permission).toBe("unknown");
    expect(result.current.permission).toBe("unknown");
    expect(result.current.status).toBe("idle");
  });

  it("параллельные вызовы не дёргают getUserMedia дважды", async () => {
    const media = installMediaDevices();
    const { result } = setup();

    await act(async () => {
      await Promise.all([result.current.requestPermission(), result.current.requestPermission()]);
    });

    expect(media.getUserMedia).toHaveBeenCalledTimes(1);
  });
});

describe("retry", () => {
  it("после фатальной ошибки запускает распознавание заново", async () => {
    const { result } = setup();
    act(() => result.current.start());

    act(() => FakeRecognition.instances.at(-1)?.emitError("not-allowed"));
    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/Доступ к микрофону/);

    act(() => result.current.retry());

    expect(result.current.status).toBe("listening");
    expect(result.current.error).toBeNull();
    expect(FakeRecognition.instances).toHaveLength(2);
    expect(FakeRecognition.instances.at(-1)?.start).toHaveBeenCalledTimes(1);
  });

  it("сохраняет ленту реплик и таймер звонка", async () => {
    const { result } = setup();
    act(() => result.current.start());
    act(() => FakeRecognition.instances.at(-1)?.emit([{ text: "вопрос", final: true }]));
    await flush();
    await advance(3000);

    act(() => FakeRecognition.instances.at(-1)?.emitError("not-allowed"));
    act(() => result.current.retry());

    expect(result.current.turns).toHaveLength(2);
    expect(result.current.seconds).toBeGreaterThan(0);
  });

  it("после ошибки распознавания (audio-capture) звонок не зацикливается", async () => {
    const { result } = setup();
    act(() => result.current.start());

    act(() => FakeRecognition.instances.at(-1)?.emitError("audio-capture"));
    await advance(300);
    act(() => FakeRecognition.instances.at(-1)?.emitError("audio-capture"));

    expect(result.current.status).toBe("error");
    await advance(5000);
    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/Микрофон не найден/);
  });
});
