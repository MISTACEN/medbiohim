import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

import type { VoiceCall } from "@/components/tutor/call/engine/types";

import { CallScreen } from "../CallScreen";

/**
 * Мобильный экран звонка (docs/VOICE-CALL-MOBILE.md): record-режим с большой
 * кнопкой «Говорить», перебивание кнопкой на тач-устройстве, отказ в
 * микрофоне, safe-area и ландшафт.
 *
 * Браузерные датчики (matchMedia, speechSynthesis) подменяются точечно: сам
 * экран получает фейковый движок и проверяется как обычный React-компонент.
 */

/** Поля, которых пока нет в контракте движка (см. `ui/mode.ts`). */
type CallExtraFields = { cancelTurn?: () => void; voiceRu?: boolean };

function makeCall(overrides: Partial<VoiceCall> & CallExtraFields = {}): VoiceCall & CallExtraFields {
  return {
    supported: true,
    mode: "stream",
    recording: false,
    permission: "granted",
    status: "listening",
    turns: [],
    interim: "",
    muted: false,
    seconds: 0,
    error: null,
    start: vi.fn(),
    stop: vi.fn(),
    toggleMute: vi.fn(),
    interrupt: vi.fn(),
    startTurn: vi.fn(async () => {}),
    stopTurn: vi.fn(),
    retry: vi.fn(),
    requestPermission: vi.fn(async () => "granted" as const),
    ...overrides,
  };
}

type MediaQueryStub = {
  matches: boolean;
  media: string;
  onchange: null;
  addEventListener: () => void;
  removeEventListener: () => void;
  addListener: () => void;
  removeListener: () => void;
  dispatchEvent: () => boolean;
};

function stubMatchMedia(coarse: boolean) {
  const factory = (query: string): MediaQueryStub => ({
    matches: coarse && query.includes("pointer: coarse"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  });
  Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: vi.fn(factory) });
}

function renderScreen(call: VoiceCall, onClose = vi.fn()) {
  return { call, onClose, ...render(<CallScreen call={call} title="Звонок с тьютером" onClose={onClose} />) };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  stubMatchMedia(false);
  delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis;
});

describe("CallScreen: record-режим", () => {
  it("рисует большую кнопку «Говорить» и начинает запись по тапу", () => {
    const call = makeCall({ mode: "record", status: "idle" });
    renderScreen(call);

    const talk = screen.getByRole("button", { name: "Говорить" });
    // Кнопка в зоне большого пальца: 76 px, не меньше 44 px на любом экране.
    expect(talk.className).toContain("h-[76px]");
    expect(talk.className).toContain("w-[76px]");
    expect(talk).toBeEnabled();

    fireEvent.click(talk);
    expect(call.startTurn).toHaveBeenCalledTimes(1);
    // Пометка режима объясняет, что говорить нужно по кнопке.
    expect(screen.getByTestId("call-mode-note")).toHaveTextContent("Нажмите и говорите");
  });

  it("второй тап отправляет запись", () => {
    const call = makeCall({ mode: "record", recording: true });
    renderScreen(call);

    fireEvent.click(screen.getByRole("button", { name: "Отправить" }));
    expect(call.stopTurn).toHaveBeenCalledTimes(1);
    expect(call.startTurn).not.toHaveBeenCalled();
  });

  it("во время записи показывает таймер реплики и «Отменить»", () => {
    vi.useFakeTimers();
      const cancelTurn = vi.fn();
    const call = makeCall({ mode: "record", recording: true, cancelTurn });
    renderScreen(call);

    expect(screen.getByTestId("call-record-timer")).toHaveTextContent("00:00");
    expect(screen.getByTestId("call-record-timer")).toHaveTextContent("до 30 с");
    expect(screen.getByTestId("call-recording-pulse").className).toContain("animate-ping");

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByTestId("call-record-timer")).toHaveTextContent("00:05");

    fireEvent.click(screen.getByRole("button", { name: "Отменить" }));
    expect(cancelTurn).toHaveBeenCalledTimes(1);
    expect(call.stopTurn).not.toHaveBeenCalled();
  });

  it("«Отменить» без cancelTurn не отправляет реплику молча в пустоту", () => {
    // Движок без отмены (старая сборка): «Отменить» завершает запись через
    // stopTurn — тест фиксирует запасной путь, основной путь проверен выше.
    const call = makeCall({ mode: "record", recording: true });
    renderScreen(call);
    fireEvent.click(screen.getByRole("button", { name: "Отменить" }));
    expect(call.stopTurn).toHaveBeenCalledTimes(1);
  });

  it("пока идёт запрос — «Думаю», пока читает — «Говорю» и «Перебить»", () => {
    const thinking = makeCall({ mode: "record", status: "thinking" });
    const first = renderScreen(thinking);
    const busy = screen.getByRole("button", { name: "Думаю" });
    expect(busy).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Думаю");
    first.unmount();

    const speaking = makeCall({ mode: "record", status: "speaking" });
    renderScreen(speaking);
    expect(screen.getByRole("status")).toHaveTextContent("Говорю");
    fireEvent.click(screen.getByRole("button", { name: "Перебить" }));
    expect(speaking.interrupt).toHaveBeenCalledTimes(1);
  });
});

describe("CallScreen: ошибки в record-режиме", () => {
  it("ошибка распознавания даёт «Повторить» вместо кнопки записи", () => {
    const call = makeCall({ mode: "record", status: "error", error: "Сервис распознавания недоступен" });
    renderScreen(call);

    expect(screen.getByRole("alert")).toHaveTextContent("Сервис распознавания недоступен");
    expect(screen.queryByRole("button", { name: "Говорить" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(call.retry).toHaveBeenCalledTimes(1);
  });
});

describe("CallScreen: stream-режим на телефоне", () => {
  it("на pointer: coarse добавляет кнопку «Перебить»", () => {
    stubMatchMedia(true);
    const call = makeCall({ mode: "stream", status: "speaking" });
    renderScreen(call);

    fireEvent.click(screen.getByRole("button", { name: "Перебить" }));
    expect(call.interrupt).toHaveBeenCalledTimes(1);
    // Текущие кнопки остаются.
    expect(screen.getByRole("button", { name: "Прервать чтение" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Завершить" })).toBeInTheDocument();
  });

  it("на мыши и десктопе «Перебить» не нужна — перебивают голосом", () => {
    stubMatchMedia(false);
    renderScreen(makeCall({ mode: "stream", status: "speaking" }));
    expect(screen.queryByRole("button", { name: "Перебить" })).toBeNull();
  });

  it("помечает непрерывное слушание", () => {
    stubMatchMedia(false);
    renderScreen(makeCall({ mode: "stream" }));
    expect(screen.getByTestId("call-mode-note")).toHaveTextContent("Слушаю непрерывно");
  });
});

describe("CallScreen: разрешение на микрофон", () => {
  it("при permission=denied объясняет настройки браузера и даёт «Повторить»", () => {
    const call = makeCall({ mode: "record", status: "idle", permission: "denied" });
    renderScreen(call);

    const panel = screen.getByTestId("call-denied");
    expect(panel).toHaveTextContent(/разрешите микрофон в настройках браузера/i);
    // В record-режиме главная кнопка не работает, пока микрофон запрещён.
    expect(screen.getByRole("button", { name: "Говорить" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(call.retry).toHaveBeenCalledTimes(1);
    expect(call.start).not.toHaveBeenCalled();
  });

  it("«Повторить» работает и без движкового retry", () => {
    const call = makeCall({ mode: "stream", status: "error", retry: undefined });
    renderScreen(call);
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(call.start).toHaveBeenCalledTimes(1);
  });
});

describe("CallScreen: голос системы", () => {
  it("без русского голоса предупреждает, что звучание будет непривычным", async () => {
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      writable: true,
      value: {
        getVoices: () => [{ lang: "en-US", name: "English" }],
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    });
    renderScreen(makeCall({ mode: "stream" }));

    expect(await screen.findByTestId("call-voice-note")).toHaveTextContent(
      "голос системы может звучать непривычно",
    );
  });

  it("с русским голосом пометки нет", () => {
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      writable: true,
      value: {
        getVoices: () => [{ lang: "ru-RU", name: "Russian" }],
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    });
    renderScreen(makeCall({ mode: "stream" }));
    expect(screen.queryByTestId("call-voice-note")).toBeNull();
  });

  it("движок важнее браузера: voiceRu=false включает пометку", () => {
    renderScreen(makeCall({ mode: "stream", voiceRu: false }));
    expect(screen.getByTestId("call-voice-note")).toBeInTheDocument();
  });
});

describe("CallScreen: мобильная вёрстка", () => {
  it("держит safe-area сверху и снизу и не даёт странице прокручиваться под экраном", () => {
    renderScreen(makeCall({ mode: "record", status: "idle" }));

    const dialog = screen.getByRole("dialog");
    // Внутри карточки — обёртка с env()-отступами, снаружи — оверлей.
    const safeArea = dialog.firstElementChild as HTMLElement;
    expect(safeArea.className).toContain("env(safe-area-inset-bottom)");
    expect(safeArea.className).toContain("env(safe-area-inset-top)");

    const overlay = dialog.parentElement!;
    expect(overlay.className).toContain("overscroll-contain");
    expect(overlay.className).toContain("fixed inset-0");
  });

  it("в ландшафте лента короче и кнопки остаются в один ряд", () => {
    renderScreen(makeCall({ mode: "record", status: "idle" }));

    const feed = screen.getByTestId("call-feed");
    // Ужимаем только НИЗКИЕ экраны: десктоп 1440×900 тоже «landscape», и
    // landscape:-правила ставили футер посередине карточки.
    expect(feed.className).toContain("[@media(max-height:520px)]:max-h-[11dvh]");
    expect(feed.className).toContain("overscroll-contain");

    const talk = screen.getByRole("button", { name: "Говорить" });
    expect(talk.className).toContain("[@media(max-height:520px)]:h-[72px]");
  });

  it("место под interim-текст зарезервировано — экран не прыгает", () => {
    renderScreen(makeCall({ mode: "stream", interim: "" }));
    expect(screen.getByTestId("call-interim").className).toContain("min-h-[2.5rem]");
  });
});
