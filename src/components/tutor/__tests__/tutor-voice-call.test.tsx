import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

/**
 * Кнопка «Позвонить» открывает экран звонка, реплики звонка уходят в тот же
 * чат (askVoice), закрытие возвращает фокус на кнопку. Экран звонка берётся
 * настоящий, движок подменён: микрофон и speechSynthesis в jsdom всё равно
 * отсутствуют, а проверяем мы связку движка со страницей тьютора.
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

const voice = vi.hoisted(() => ({
  onUtterance: null as null | ((text: string) => Promise<string>),
  onTranscribe: null as null | ((input: { audioBase64: string; mime: string; durationMs: number }) => Promise<string>),
  start: vi.fn(),
  stop: vi.fn(),
  startTurn: vi.fn(),
  stopTurn: vi.fn(),
  mode: "stream" as "stream" | "record",
  status: "listening" as "listening" | "unsupported",
  supported: true,
}));

// transcribeTurn ходит в API напрямую — сеть подменяем, чтобы проверить путь.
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
vi.mock("@/components/tutor/call/engine/useVoiceCall", () => ({
  useVoiceCall: (options: {
    onUtterance: (text: string) => Promise<string>;
    onTranscribe?: (input: { audioBase64: string; mime: string; durationMs: number }) => Promise<string>;
  }) => {
    voice.onUtterance = options.onUtterance;
    voice.onTranscribe = options.onTranscribe ?? null;
    return {
      supported: voice.supported,
      mode: voice.mode,
      status: voice.status,
      turns: [],
      interim: "",
      muted: false,
      seconds: 3,
      error: null,
      recording: false,
      permission: "granted",
      start: voice.start,
      stop: voice.stop,
      toggleMute: vi.fn(),
      interrupt: vi.fn(),
      startTurn: voice.startTurn,
      stopTurn: voice.stopTurn,
      retry: vi.fn(),
      requestPermission: vi.fn(async () => "granted"),
    };
  },
}));

import { TutorWorkspace } from "../TutorWorkspace";

const at = "2026-12-04T10:00:00.000Z";
const CONV = { id: "c1", title: "ЦНС", provider: "auto", model: null, subject_slug: null, created_at: at, updated_at: at };
const ASKED = { id: "u2", role: "user", content: "Что такое ЦНС?", created_at: at };
const ANSWER = { id: "a2", role: "assistant", content: "ЦНС — это головной и спинной мозг.", created_at: at };

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom не умеет scrollIntoView — тьютор прокручивает ленту после каждого ответа.
  Element.prototype.scrollIntoView = vi.fn();
  voice.onUtterance = null;
  voice.onTranscribe = null;
  voice.mode = "stream";
  voice.status = "listening";
  voice.supported = true;
  api.aiConversations.mockResolvedValue({ ok: true, data: { items: [CONV] } });
  api.aiProviders.mockResolvedValue({ ok: true, data: { region: "ru", providers: {}, default: "auto" } });
  api.aiGetConversation.mockResolvedValue({
    ok: true,
    data: { conversation: CONV, messages: [{ id: "a1", role: "assistant", content: "Привет", created_at: at }] },
  });
  api.aiSendMessage.mockResolvedValue({ ok: true, data: { conversation: CONV, user_message: ASKED, assistant_message: ANSWER } });
  // askVoice и transcribeTurn ходят напрямую через транспортный api().
  client.api.mockResolvedValue({ ok: true, data: { conversation: CONV, user_message: ASKED, assistant_message: ANSWER } });
});

async function openCall() {
  render(<TutorWorkspace />);
  const callButton = await screen.findByRole("button", { name: "Позвонить" });
  fireEvent.click(callButton);
  return callButton;
}

describe("Звонок в тьюторе", () => {
  it("кнопка «Позвонить» открывает экран звонка", async () => {
    await openCall();

    expect(await screen.findByRole("heading", { name: "Звонок с тьютором" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Слушаю");
    expect(voice.start).toHaveBeenCalledTimes(1);
    expect(voice.onUtterance).toBeTypeOf("function");
  });

  it("реплики звонка попадают в переписку чата", async () => {
    await openCall();
    await screen.findByRole("heading", { name: "Звонок с тьютором" });

    let reply = "";
    await act(async () => {
      reply = await voice.onUtterance!("Что такое ЦНС?");
    });

    // Стиль разговора — суффиксом к реплике, тот же чат и режим; потолок звонка.
    expect(client.api).toHaveBeenCalledTimes(1);
    const [path, options] = client.api.mock.calls[0];
    expect(path).toBe("/ai/conversations/c1/messages");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body).content).toContain("Что такое ЦНС?");
    expect(reply).toBe(ANSWER.content);

    // И сказанное, и ответ остались в истории переписки под экраном звонка.
    expect(await screen.findByText(/головной и спинной мозг/)).toBeInTheDocument();
    expect(screen.getByText("Что такое ЦНС?")).toBeInTheDocument();
  });

  it("закрытие возвращает фокус на кнопку «Позвонить»", async () => {
    const callButton = await openCall();
    await screen.findByRole("heading", { name: "Звонок с тьютором" });

    fireEvent.click(screen.getByRole("button", { name: "Завершить" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(voice.stop).toHaveBeenCalled();
    expect(document.activeElement).toBe(callButton);
  });

  it("record-режим: большая кнопка «Говорить» и распознавание через страницу", async () => {
    voice.mode = "record";
    client.api.mockResolvedValue({ ok: true, data: { text: "что такое ЦНС" } });
    await openCall();

    await screen.findByRole("heading", { name: "Звонок с тьютором" });
    expect(screen.getByTestId("call-mode-note")).toHaveTextContent("Нажмите и говорите");

    fireEvent.click(screen.getByRole("button", { name: "Говорить" }));
    expect(voice.startTurn).toHaveBeenCalledTimes(1);

    // Страница прокинула движку onTranscribe: запись уходит на сервер.
    expect(voice.onTranscribe).toBeTypeOf("function");
    let text = "";
    await act(async () => {
      text = await voice.onTranscribe!({ audioBase64: "QUJD", mime: "audio/webm", durationMs: 1200 });
    });
    expect(text).toBe("что такое ЦНС");
    expect(client.api).toHaveBeenCalledWith(
      "/ai/transcribe",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("без поддержки речи показывает плашку и не открывает экран", async () => {
    voice.status = "unsupported";
    voice.supported = false;
    await openCall();

    expect(await screen.findByText(/Браузер не поддерживает голосовой звонок/)).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Продолжить текстом" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
