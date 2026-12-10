import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useVoiceCall } from "../useVoiceCall";
import { MAX_NETWORK_RETRIES, NETWORK_RETRY_MS } from "../streamRecognition";

type FakeChunk = { text: string; final: boolean };

/**
 * SpeechRecognition в jsdom нет — подменяем минимальным фейком, который умеет
 * отдавать результаты и ошибки так же, как браузер.
 */
class FakeRecognition {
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
  abort = vi.fn();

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

class FakeUtterance {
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

const speech = {
  spoken: [] as FakeUtterance[],
  speak: vi.fn((utterance: FakeUtterance) => {
    speech.spoken.push(utterance);
  }),
  cancel: vi.fn(),
  getVoices: vi.fn(
    () =>
      [
        { lang: "en-US", name: "Samantha" },
        { lang: "ru-RU", name: "Milena" },
      ] as unknown as SpeechSynthesisVoice[],
  ),
  speaking: false,
  paused: false,
};

const lastRecognition = () => FakeRecognition.instances[FakeRecognition.instances.length - 1];

async function flushPromises() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function setup(
  onUtterance = vi.fn<(text: string) => Promise<string>>(async () => "Ответ тьютора"),
) {
  const view = renderHook(() => useVoiceCall({ onUtterance }));
  return { ...view, onUtterance };
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeRecognition.instances = [];
  FakeUtterance.instances = [];
  speech.spoken = [];
  speech.speak.mockClear();
  speech.cancel.mockClear();
  speech.getVoices.mockClear();
  vi.stubGlobal("SpeechRecognition", FakeRecognition);
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  vi.stubGlobal("speechSynthesis", speech);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useVoiceCall: запуск", () => {
  it("без SpeechRecognition отдаёт unsupported и не запускается", () => {
    vi.stubGlobal("SpeechRecognition", undefined);
    vi.stubGlobal("webkitSpeechRecognition", undefined);
    const { result } = setup();

    expect(result.current.supported).toBe(false);
    expect(result.current.status).toBe("unsupported");

    act(() => result.current.start());

    expect(result.current.status).toBe("unsupported");
    expect(FakeRecognition.instances).toHaveLength(0);
  });

  it("start открывает непрерывное распознавание на нужном языке", () => {
    const { result } = setup();
    expect(result.current.supported).toBe(true);
    expect(result.current.status).toBe("idle");

    act(() => result.current.start());

    const recognition = lastRecognition();
    expect(result.current.status).toBe("listening");
    expect(recognition.continuous).toBe(true);
    expect(recognition.interimResults).toBe(true);
    expect(recognition.lang).toBe("ru-RU");
    expect(recognition.start).toHaveBeenCalledTimes(1);
  });

  it("тикает таймер звонка раз в секунду", () => {
    const { result } = setup();
    act(() => result.current.start());

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(result.current.seconds).toBe(3);
  });
});

describe("useVoiceCall: распознавание и отправка", () => {
  it("показывает промежуточный текст", () => {
    const { result } = setup();
    act(() => result.current.start());

    act(() => lastRecognition().emit([{ text: "привет", final: false }]));

    expect(result.current.interim).toBe("привет");
  });

  it("отправляет реплику по паузе silenceMs и только один раз", async () => {
    const onUtterance = vi.fn(async () => "Здравствуйте");
    const { result } = setup(onUtterance);
    act(() => result.current.start());

    act(() => lastRecognition().emit([{ text: "привет", final: false }]));
    act(() => {
      vi.advanceTimersByTime(799);
    });
    expect(onUtterance).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    await flushPromises();

    expect(onUtterance).toHaveBeenCalledTimes(1);
    expect(onUtterance).toHaveBeenCalledWith("привет");
    expect(result.current.turns[0]).toMatchObject({ role: "user", text: "привет" });
    expect(result.current.interim).toBe("");
  });

  it("финальный результат отправляет сразу, без ожидания паузы", async () => {
    const onUtterance = vi.fn(async () => "ответ");
    const { result } = setup(onUtterance);
    act(() => result.current.start());

    act(() => lastRecognition().emit([{ text: "как дела", final: true }]));
    await flushPromises();

    expect(onUtterance).toHaveBeenCalledWith("как дела");
    expect(result.current.status).toBe("speaking");
  });

  it("не дублирует реплику, если финал пришёл после отправки по паузе", async () => {
    const onUtterance = vi.fn(async () => "ответ");
    const { result } = setup(onUtterance);
    act(() => result.current.start());

    act(() => lastRecognition().emit([{ text: "привет", final: false }]));
    act(() => {
      vi.advanceTimersByTime(800);
    });
    await flushPromises();

    // Уже началось чтение ответа — эмулируем финал того же куска от браузера.
    act(() => lastRecognition().emit([{ text: "привет", final: true }]));
    await flushPromises();

    expect(onUtterance).toHaveBeenCalledTimes(1);
  });

  it("пустой ответ модели объясняет, что делать, и не запускает озвучку", async () => {
    // Аудит звонка 10.12: пустой ответ раньше молча возвращал статус listening —
    // студент не понимал, ответил ли тьютор.
    const onUtterance = vi.fn(async () => "   ");
    const { result } = setup(onUtterance);
    act(() => result.current.start());

    act(() => lastRecognition().emit([{ text: "вопрос", final: true }]));
    await flushPromises();

    expect(result.current.status).toBe("listening");
    expect(result.current.error).toMatch(/не ответил|текстом/i);
    expect(result.current.turns.filter((turn) => turn.role === "assistant")).toHaveLength(0);
    expect(speech.speak).not.toHaveBeenCalled();
  });
});

describe("useVoiceCall: синтез речи", () => {
  it("читает ответ русским голосом с rate 1.0 и возвращается в listening", async () => {
    const onUtterance = vi.fn(async () => "Разбор темы");
    const { result } = setup(onUtterance);
    act(() => result.current.start());

    act(() => lastRecognition().emit([{ text: "расскажи", final: true }]));
    await flushPromises();

    expect(result.current.status).toBe("speaking");
    expect(result.current.turns.at(-1)).toMatchObject({ role: "assistant", text: "Разбор темы" });

    const utterance = FakeUtterance.instances.at(-1);
    expect(utterance?.text).toBe("Разбор темы");
    expect(utterance?.lang).toBe("ru-RU");
    expect(utterance?.rate).toBe(1);
    expect((utterance?.voice as { lang?: string } | null)?.lang).toBe("ru-RU");

    act(() => utterance?.onend?.());
    expect(result.current.status).toBe("listening");
  });

  it("barge-in отменяет чтение и уходит в thinking", async () => {
    const onUtterance = vi.fn(async (text: string) => `ответ на ${text}`);
    const { result } = setup(onUtterance);
    act(() => result.current.start());

    act(() => lastRecognition().emit([{ text: "первый", final: true }]));
    await flushPromises();
    expect(result.current.status).toBe("speaking");

    const cancelsBefore = speech.cancel.mock.calls.length;
    act(() => lastRecognition().emit([{ text: "стоп", final: false }]));

    expect(speech.cancel.mock.calls.length).toBeGreaterThan(cancelsBefore);
    expect(result.current.status).toBe("thinking");

    act(() => {
      vi.advanceTimersByTime(800);
    });
    await flushPromises();

    expect(onUtterance).toHaveBeenLastCalledWith("стоп");
  });

  it("interrupt останавливает чтение и продолжает слушать", async () => {
    const { result } = setup();
    act(() => result.current.start());
    act(() => lastRecognition().emit([{ text: "вопрос", final: true }]));
    await flushPromises();
    expect(result.current.status).toBe("speaking");

    act(() => result.current.interrupt());

    expect(result.current.status).toBe("listening");
    expect(speech.cancel).toHaveBeenCalled();
  });
});

describe("useVoiceCall: микрофон", () => {
  it("mute закрывает распознавание и не отправляет реплики", async () => {
    const onUtterance = vi.fn(async () => "ответ");
    const { result } = setup(onUtterance);
    act(() => result.current.start());
    const recognition = lastRecognition();

    act(() => result.current.toggleMute());

    expect(result.current.muted).toBe(true);
    expect(recognition.abort).toHaveBeenCalled();
    expect(result.current.interim).toBe("");

    act(() => recognition.emit([{ text: "не должно уйти", final: false }]));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    await flushPromises();

    expect(onUtterance).not.toHaveBeenCalled();
    expect(result.current.turns).toHaveLength(0);
  });

  it("unmute снова открывает микрофон", () => {
    const { result } = setup();
    act(() => result.current.start());
    act(() => result.current.toggleMute());
    act(() => result.current.toggleMute());

    expect(result.current.muted).toBe(false);
    expect(result.current.status).toBe("listening");
    expect(lastRecognition().start).toHaveBeenCalled();
    expect(FakeRecognition.instances).toHaveLength(2);
  });

  it("not-allowed даёт русскую ошибку и не перезапускает микрофон циклично", () => {
    const { result } = setup();
    act(() => result.current.start());

    act(() => lastRecognition().emitError("not-allowed"));

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/Доступ к микрофону/);

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(FakeRecognition.instances).toHaveLength(1);
    expect(result.current.status).toBe("error");
  });

  it("service-not-allowed обрабатывается так же", () => {
    const { result } = setup();
    act(() => result.current.start());
    act(() => lastRecognition().emitError("service-not-allowed"));

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/Доступ к микрофону/);
  });

  it("no-speech не считается ошибкой, звонок продолжается", () => {
    const { result } = setup();
    act(() => result.current.start());

    act(() => lastRecognition().emitError("no-speech"));

    expect(result.current.status).toBe("listening");
    expect(result.current.error).toBeNull();

    // Браузер закрыл сессию — движок перезапускает её.
    act(() => lastRecognition().onend?.());
    act(() => {
      vi.advanceTimersByTime(250);
    });

    expect(FakeRecognition.instances).toHaveLength(2);
    expect(result.current.status).toBe("listening");
  });

  it("долгая тишина не исчерпывает лимит перезапусков", () => {
    const { result } = setup();
    act(() => result.current.start());

    for (let cycle = 0; cycle < 7; cycle += 1) {
      act(() => lastRecognition().emitError("no-speech"));
      act(() => lastRecognition().onend?.());
      act(() => {
        vi.advanceTimersByTime(250);
      });
    }

    expect(result.current.status).toBe("listening");
    expect(result.current.error).toBeNull();
    expect(FakeRecognition.instances).toHaveLength(8);
  });

  it("ошибка сети в onUtterance показывается, но звонок слушает дальше", async () => {
    const onUtterance = vi.fn(async () => {
      throw new Error("offline");
    });
    const { result } = setup(onUtterance);
    act(() => result.current.start());

    act(() => lastRecognition().emit([{ text: "вопрос", final: true }]));
    await flushPromises();

    expect(result.current.error).toMatch(/Не удалось получить ответ/);
    expect(result.current.status).toBe("listening");
    expect(result.current.turns.filter((turn) => turn.role === "assistant")).toHaveLength(0);
  });
});

describe("useVoiceCall: сеть распознавания", () => {
  // Аудит звонка 10.12: раньше network-ошибка только записывала текст, звонок
  // продолжал «слушать» без перезапуска, а сообщение было без «пробую снова».
  it("сетевой сбой показывает «пробую снова» и перезапускает распознавание", () => {
    const { result } = setup();
    act(() => result.current.start());

    act(() => lastRecognition().emitError("network"));

    expect(result.current.status).toBe("listening");
    expect(result.current.error).toMatch(/соединение/i);
    expect(FakeRecognition.instances).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(NETWORK_RETRY_MS);
    });

    expect(FakeRecognition.instances).toHaveLength(2);
    expect(lastRecognition().start).toHaveBeenCalledTimes(1);
  });

  it("успешное распознавание снимает плашку о сети", () => {
    const { result } = setup();
    act(() => result.current.start());
    act(() => lastRecognition().emitError("network"));
    expect(result.current.error).toMatch(/соединение/i);

    act(() => {
      vi.advanceTimersByTime(NETWORK_RETRY_MS);
    });
    act(() => lastRecognition().emit([{ text: "привет", final: false }]));

    expect(result.current.error).toBeNull();
    expect(result.current.interim).toBe("привет");
  });

  it("после исчерпания попыток называет причину и не молчит", () => {
    const { result } = setup();
    act(() => result.current.start());

    for (let attempt = 0; attempt <= MAX_NETWORK_RETRIES; attempt += 1) {
      act(() => lastRecognition().emitError("network"));
      act(() => {
        vi.advanceTimersByTime(NETWORK_RETRY_MS);
      });
    }

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/интернет|соединение/i);
  });
});

describe("useVoiceCall: завершение и очистка", () => {
  it("stop освобождает распознавание, синтез и таймер", async () => {
    const { result } = setup();
    act(() => result.current.start());
    const recognition = lastRecognition();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    const seconds = result.current.seconds;

    act(() => result.current.stop());

    expect(result.current.status).toBe("idle");
    expect(result.current.interim).toBe("");
    expect(recognition.abort).toHaveBeenCalled();
    expect(speech.cancel).toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(result.current.seconds).toBe(seconds);
  });

  it("unmount снимает обработчики и таймеры", () => {
    const { result, unmount } = setup();
    act(() => result.current.start());
    const recognition = lastRecognition();

    unmount();

    expect(recognition.abort).toHaveBeenCalled();
    expect(recognition.onresult).toBeNull();
    expect(recognition.onerror).toBeNull();
    expect(recognition.onend).toBeNull();

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(FakeRecognition.instances).toHaveLength(1);
  });
});
