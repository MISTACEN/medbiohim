import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * Сквозная проверка звонка: настоящий движок (useVoiceCall) + настоящий экран
 * и страница тьютора, подменены только браузерные API (микрофон и синтез) и
 * сеть. Проверяем полный круг: «Позвонить» → распознанная реплика уходит в
 * тьютора → ответ показывается и читается вслух → перебивание обрывает чтение.
 */

const api = vi.hoisted(() => ({
  aiConversations: vi.fn(),
  aiProviders: vi.fn(),
  aiGetConversation: vi.fn(),
  aiCreateConversation: vi.fn(),
  aiDeleteConversation: vi.fn(),
  aiSendMessage: vi.fn(),
  aiNotesFromFile: vi.fn(),
}));

// askVoice шлёт реплику через транспортный api() напрямую (потолок таймаута в
// зоне tutor), поэтому сеть звонка подменяется здесь, а не в features-api.
const client = vi.hoisted(() => ({ api: vi.fn() }));

vi.mock("@/lib/features-api", () => api);
vi.mock("@/lib/api/client", () => client);
vi.mock("@/lib/api", () => ({
  listSubjectsCatalog: vi.fn(async () => ({ ok: true, data: { items: [] } })),
  getTrainerFeedCard: vi.fn(),
  getTrainerImageUrl: vi.fn(),
}));
vi.mock("@/lib/api/myLectures", () => ({ createMyLecture: vi.fn() }));
vi.mock("@/components/ai/TutorMarkdown", () => ({
  TutorMarkdown: ({ content }: { content: string }) => <span>{content}</span>,
}));
// Материалы сайта в этом тесте не ищем: проверяем голосовую петлю. Мост
// `tutor/knowledge` остаётся настоящим, пустой становится только библиотека.
vi.mock("@/lib/knowledge", () => ({
  searchKnowledge: vi.fn(async () => []),
  buildContextBlock: vi.fn(() => ""),
  citationsOf: vi.fn(() => []),
}));

type FakeRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: unknown) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  abort: ReturnType<typeof vi.fn>;
};

const recognition: { instances: FakeRecognition[]; ctor: unknown } = { instances: [], ctor: null };
const synth = {
  spoken: [] as string[],
  cancels: 0,
  current: null as null | { text: string; onend: (() => void) | null },
  speak(u: { text: string; onend: (() => void) | null }) {
    synth.spoken.push(u.text);
    synth.current = u;
  },
  cancel() {
    synth.cancels += 1;
    synth.current = null;
  },
  getVoices() {
    return [{ lang: "ru-RU", name: "Russian" }];
  },
};

function makeRecognition(): FakeRecognition {
  const instance: FakeRecognition = {
    lang: "",
    continuous: false,
    interimResults: false,
    onresult: null,
    onerror: null,
    onend: null,
    start: vi.fn(),
    stop: vi.fn(),
    abort: vi.fn(),
  };
  recognition.instances.push(instance);
  return instance;
}

function say(text: string, isFinal: boolean) {
  const instance = recognition.instances.at(-1);
  act(() => {
    instance?.onresult?.({ resultIndex: 0, results: [{ isFinal, 0: { transcript: text } }] });
  });
}

import { TutorWorkspace } from "../TutorWorkspace";

const at = "2026-12-04T10:00:00.000Z";
const CONV = { id: "c1", title: "ЦНС", provider: "auto", model: null, subject_slug: null, created_at: at, updated_at: at };
const USER = { id: "u2", role: "user", content: "Что такое ЦНС?", created_at: at };
const ANSWER = { id: "a2", role: "assistant", content: "ЦНС — головной и спинной мозг.", created_at: at };

beforeEach(() => {
  vi.clearAllMocks();
  recognition.instances = [];
  synth.spoken = [];
  synth.cancels = 0;
  synth.current = null;
  Element.prototype.scrollIntoView = vi.fn();
  (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = function () {
    return makeRecognition();
  };
  (window as unknown as { speechSynthesis: unknown }).speechSynthesis = synth;
  (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = function (text: string) {
    return { text, lang: "", rate: 1, voice: null, onend: null, onerror: null };
  };
  api.aiConversations.mockResolvedValue({ ok: true, data: { items: [CONV] } });
  api.aiProviders.mockResolvedValue({ ok: true, data: { region: "ru", providers: {}, default: "auto" } });
  api.aiGetConversation.mockResolvedValue({
    ok: true,
    data: { conversation: CONV, messages: [{ id: "a1", role: "assistant", content: "Привет", created_at: at }] },
  });
  api.aiSendMessage.mockResolvedValue({
    ok: true,
    data: { conversation: CONV, user_message: USER, assistant_message: ANSWER },
  });
  client.api.mockResolvedValue({
    ok: true,
    data: { conversation: CONV, user_message: USER, assistant_message: ANSWER },
  });
});

afterEach(() => {
  delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis;
  delete (window as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
});

async function openCall() {
  render(<TutorWorkspace />);
  const trigger = await screen.findByRole("button", { name: "Позвонить" });
  fireEvent.click(trigger);
  return trigger;
}

describe("звонок с тьютором — полный круг", () => {
  it("начинает слушать сразу после открытия", async () => {
    await openCall();
    await waitFor(() => expect(recognition.instances.length).toBe(1));
    expect(recognition.instances[0].start).toHaveBeenCalled();
    expect(recognition.instances[0].lang).toBe("ru-RU");
    expect(await screen.findByText("Слушаю")).toBeTruthy();
  });

  it("распознанная реплика уходит в чат и ответ читается вслух", async () => {
    await openCall();
    await waitFor(() => expect(recognition.instances.length).toBe(1));

    say("Что такое ЦНС?", true);

    await waitFor(() => expect(client.api).toHaveBeenCalledTimes(1));
    const sent = String(JSON.parse(client.api.mock.calls[0][1].body).content);
    expect(sent).toContain("Что такое ЦНС?");
    // Разговорный стиль просим у модели явно — иначе ответ придёт простынёй.
    expect(sent.length).toBeGreaterThan("Что такое ЦНС?".length);

    await waitFor(() => expect(synth.spoken.join(" ")).toContain("ЦНС — головной и спинной мозг"));
  });

  it("перебивание обрывает чтение и слушает дальше", async () => {
    await openCall();
    await waitFor(() => expect(recognition.instances.length).toBe(1));
    say("Что такое ЦНС?", true);
    await waitFor(() => expect(synth.spoken.length).toBe(1));

    // Студент заговорил, пока тьютор читал: чтение должно замолчать.
    const before = synth.cancels;
    say("стоп", false);
    await waitFor(() => expect(synth.cancels).toBeGreaterThan(before));
  });

  it("запрет микрофона объясняет, что делать, и не крутит перезапуски", async () => {
    await openCall();
    await waitFor(() => expect(recognition.instances.length).toBe(1));
    act(() => {
      recognition.instances[0].onerror?.({ error: "not-allowed" });
    });
    expect(await screen.findByText(/Доступ к микрофону запрещён/)).toBeTruthy();
    // Ни одного нового экземпляра распознавания после отказа.
    await new Promise((r) => setTimeout(r, 400));
    expect(recognition.instances.length).toBe(1);
  });
});
