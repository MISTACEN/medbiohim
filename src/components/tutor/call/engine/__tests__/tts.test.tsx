import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MAX_UTTERANCE_CHARS, splitForSpeech, TTS_FALLBACK_MESSAGE } from "../tts";
import { useVoiceCall } from "../useVoiceCall";

import {
  FakeRecognition,
  FakeUtterance,
  RU_VOICE,
  advance,
  flush,
  installMatchMedia,
  installSpeech,
  removeMediaDevices,
  removeWakeLock,
} from "./fakes";

/**
 * Синтез: голоса грузятся асинхронно (`voiceschanged` до 2 с), а длинный
 * ответ режется на предложения ≤180 знаков и читается очередью — Android
 * обрывает одну длинную utterance.
 */

const LONG_ANSWER = [
  "Первое предложение про ЦНС.",
  "Второе предложение про рефлексы и проводящие пути.",
  "Третье предложение про торможение.",
].join(" ");

function setup(answer = "Ответ тьютора") {
  const onUtterance = vi.fn(async () => answer);
  const view = renderHook(() => useVoiceCall({ onUtterance }));
  return { ...view, onUtterance };
}

type Voice = { voice: SpeechSynthesisVoice | null };

const voiceOf = (utterance: FakeUtterance | undefined): Voice =>
  ({ voice: (utterance?.voice as SpeechSynthesisVoice | null) ?? null });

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

describe("splitForSpeech", () => {
  it("короткий текст не режет", () => {
    expect(splitForSpeech("Короткий ответ.")).toEqual(["Короткий ответ."]);
  });

  it("пустой текст не даёт кусков", () => {
    expect(splitForSpeech("   \n  ")).toEqual([]);
  });

  it("режет по предложениям и сохраняет порядок", () => {
    const chunks = splitForSpeech(LONG_ANSWER);
    expect(chunks).toEqual([
      "Первое предложение про ЦНС.",
      "Второе предложение про рефлексы и проводящие пути.",
      "Третье предложение про торможение.",
    ]);
  });

  it("длинное предложение режется до 180 знаков по запятым, без потери порядка", () => {
    const long = `${"альфа, ".repeat(25)}омега.`;
    const chunks = splitForSpeech(long);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(MAX_UTTERANCE_CHARS);
    expect(chunks[0].startsWith("альфа")).toBe(true);
    expect(chunks.at(-1)?.endsWith("омега.")).toBe(true);
  });

  it("слово длиннее лимита всё равно укладывается в кусок", () => {
    const chunks = splitForSpeech("я".repeat(400));
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(MAX_UTTERANCE_CHARS);
    expect(chunks.join("")).toBe("я".repeat(400));
  });
});

describe("чтение ответа очередью", () => {
  it("читает предложения по порядку, не склеивая их в одну utterance", async () => {
    const { result } = setup(LONG_ANSWER);
    act(() => result.current.start());

    act(() => FakeRecognition.instances.at(-1)?.emit([{ text: "вопрос", final: true }]));
    await flush();

    expect(result.current.status).toBe("speaking");
    expect(FakeUtterance.instances).toHaveLength(1);
    expect(FakeUtterance.instances[0].text).toBe("Первое предложение про ЦНС.");

    act(() => FakeUtterance.instances[0].onend?.());
    expect(FakeUtterance.instances).toHaveLength(2);
    expect(FakeUtterance.instances[1].text).toBe("Второе предложение про рефлексы и проводящие пути.");

    act(() => FakeUtterance.instances[1].onend?.());
    expect(FakeUtterance.instances).toHaveLength(3);
    // Порядок держится: между кусками статус не падает в listening.
    expect(result.current.status).toBe("speaking");

    act(() => FakeUtterance.instances[2].onend?.());
    await flush();
    expect(result.current.status).toBe("listening");
  });

  it("читает русским голосом с rate 1", async () => {
    const { result } = setup();
    act(() => result.current.start());
    act(() => FakeRecognition.instances.at(-1)?.emit([{ text: "вопрос", final: true }]));
    await flush();

    const utterance = FakeUtterance.instances.at(-1);
    expect(utterance?.lang).toBe("ru-RU");
    expect(utterance?.rate).toBe(1);
    expect(voiceOf(utterance).voice?.lang).toBe("ru-RU");
  });
});

describe("асинхронные голоса", () => {
  it("ждёт voiceschanged и подхватывает русский голос", async () => {
    const speech = installSpeech([]);
    const { result } = setup();
    act(() => result.current.start());
    act(() => FakeRecognition.instances.at(-1)?.emit([{ text: "вопрос", final: true }]));
    await flush();

    // Список пуст — ещё не читаем, но экран уже «Говорю».
    expect(result.current.status).toBe("speaking");
    expect(FakeUtterance.instances).toHaveLength(0);

    act(() => speech.emitVoicesChanged([{ ...RU_VOICE, lang: "ru-RU" }]));
    await flush();

    expect(FakeUtterance.instances).toHaveLength(1);
    expect(voiceOf(FakeUtterance.instances[0]).voice?.lang).toBe("ru-RU");
  });

  it("если голоса не появились за 2 с — читает системным", async () => {
    installSpeech([]);
    const { result } = setup();
    act(() => result.current.start());
    act(() => FakeRecognition.instances.at(-1)?.emit([{ text: "вопрос", final: true }]));
    await flush();
    expect(FakeUtterance.instances).toHaveLength(0);

    await advance(2000);

    expect(FakeUtterance.instances).toHaveLength(1);
    expect(voiceOf(FakeUtterance.instances[0]).voice).toBeNull();
  });
});

describe("синтез недоступен", () => {
  // Аудит звонка 10.12: без speechSynthesis ответ оставался в ленте текстом,
  // но экран молчал — студент думал, что тьютор не ответил.
  it("ответ остаётся текстом, а экран называет причину тишины", async () => {
    vi.stubGlobal("speechSynthesis", undefined);
    const { result } = setup("Разбор темы");
    act(() => result.current.start());

    act(() => FakeRecognition.instances.at(-1)?.emit([{ text: "вопрос", final: true }]));
    await flush();

    expect(result.current.status).toBe("listening");
    expect(result.current.turns.at(-1)).toMatchObject({ role: "assistant", text: "Разбор темы" });
    expect(result.current.error).toBe(TTS_FALLBACK_MESSAGE);
    expect(FakeUtterance.instances).toHaveLength(0);
  });

  it("сорвавшийся utterance тоже сообщает, что озвучка недоступна", async () => {
    const { result } = setup("Разбор темы");
    act(() => result.current.start());
    act(() => FakeRecognition.instances.at(-1)?.emit([{ text: "вопрос", final: true }]));
    await flush();

    expect(result.current.status).toBe("speaking");
    act(() => FakeUtterance.instances.at(-1)?.onerror?.());
    await flush();

    expect(result.current.error).toBe(TTS_FALLBACK_MESSAGE);
  });
});
