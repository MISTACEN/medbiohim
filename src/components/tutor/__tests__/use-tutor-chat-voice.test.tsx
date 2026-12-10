import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

/**
 * askVoice — реплика звонка тем же путём, что и обычная отправка: тот же чат,
 * провайдер и модель, но с разговорным стилем в конце текста. Обычная
 * отправка при этом не меняется.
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

// Звонок шлёт реплику напрямую через транспортный `api()`, чтобы держать свой
// потолок таймаута в зоне tutor (аудит звонка 10.12).
const client = vi.hoisted(() => ({ api: vi.fn() }));

vi.mock("@/lib/features-api", () => api);
vi.mock("@/lib/api", () => ({ listSubjectsCatalog: vi.fn(async () => ({ ok: true, data: { items: [] } })) }));
vi.mock("@/lib/api/client", () => client);
vi.mock("@/lib/api/myLectures", () => ({ createMyLecture: vi.fn() }));

import { useTutorChat, stripVoiceStyle, VOICE_STYLE_SUFFIX, CALL_CHAT_TIMEOUT_MS } from "../useTutorChat";

const at = "2026-12-04T10:00:00.000Z";
const CONV = { id: "c1", title: "ЦНС", provider: "auto", model: null, subject_slug: null, created_at: at, updated_at: at };
const ASKED = { id: "u2", role: "user", content: "Что такое ЦНС?", created_at: at };
const ANSWER = { id: "a2", role: "assistant", content: "ЦНС — это головной и спинной мозг.", created_at: at };

beforeEach(() => {
  vi.clearAllMocks();
  api.aiConversations.mockResolvedValue({ ok: true, data: { items: [CONV] } });
  api.aiProviders.mockResolvedValue({ ok: true, data: { region: "ru", providers: {}, default: "auto" } });
  api.aiGetConversation.mockResolvedValue({
    ok: true,
    data: { conversation: CONV, messages: [{ id: "a1", role: "assistant", content: "Привет", created_at: at }] },
  });
  api.aiSendMessage.mockResolvedValue({ ok: true, data: { conversation: CONV, user_message: ASKED, assistant_message: ANSWER } });
  client.api.mockResolvedValue({ ok: true, data: { conversation: CONV, user_message: ASKED, assistant_message: ANSWER } });
});

async function booted() {
  const hook = renderHook(() => useTutorChat());
  await waitFor(() => expect(hook.result.current.booting).toBe(false));
  return hook;
}

describe("askVoice", () => {
  it("отправляет реплику в тот же чат с разговорным стилем и возвращает ответ", async () => {
    const { result } = await booted();

    let reply = "";
    await act(async () => {
      reply = await result.current.askVoice("  Что такое ЦНС?  ");
    });

    expect(client.api).toHaveBeenCalledTimes(1);
    const [path, options] = client.api.mock.calls[0];
    // Провайдер/модель/режим — те же, что у текстовой отправки; стиль — суффиксом.
    expect(path).toBe("/ai/conversations/c1/messages");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toMatchObject({
      content: "Что такое ЦНС?" + VOICE_STYLE_SUFFIX,
      provider: "auto",
      mode: "precise",
    });
    // Потолок звонка: ответ тьютора не ждём дольше 60 с (аудит 10.12).
    expect(options.timeoutMs).toBe(CALL_CHAT_TIMEOUT_MS);
    expect(CALL_CHAT_TIMEOUT_MS).toBeLessThanOrEqual(60000);
    expect(reply).toBe(ANSWER.content);
  });

  it("дописывает пару «вопрос—ответ» звонка в историю переписки", async () => {
    const { result } = await booted();

    await act(async () => {
      await result.current.askVoice("Что такое ЦНС?");
    });

    expect(result.current.messages.map((m) => m.id)).toEqual(["a1", "u2", "a2"]);
    expect(result.current.messages.at(-1)?.content).toBe(ANSWER.content);
  });

  it("не трогает обычную отправку: в текстовый вопрос стиль не добавляется", async () => {
    const { result } = await booted();

    await act(async () => {
      result.current.setInput("Обычный вопрос");
    });
    await act(async () => {
      await result.current.send();
    });

    expect(api.aiSendMessage.mock.calls.at(-1)?.[1]).toBe("Обычный вопрос");
    expect(result.current.messages.map((m) => m.id)).toEqual(["a1", "u2", "a2"]);
  });

  it("на ошибке убирает локальную реплику и отклоняет promise — движок звонка покажет отказ, а не озвучит его", async () => {
    client.api.mockResolvedValue({ ok: false, error: { code: "AI_DAILY_LIMIT", message: "Лимит на сегодня" } });
    const { result } = await booted();

    let failure: unknown = null;
    await act(async () => {
      await result.current.askVoice("Что такое ЦНС?").catch((err) => { failure = err; });
    });

    expect(String(failure)).toMatch(/Лимит/);
    expect(result.current.messages.map((m) => m.id)).toEqual(["a1"]);
    expect(result.current.error).toContain("Лимит");
  });

  it("в истории, загруженной с сервера, суффикс стиля не показывается", async () => {
    api.aiGetConversation.mockResolvedValue({
      ok: true,
      data: {
        conversation: CONV,
        messages: [{ id: "u1", role: "user", content: "Что такое ЦНС?" + VOICE_STYLE_SUFFIX, created_at: at }],
      },
    });
    const { result } = await booted();

    expect(result.current.messages[0].content).toBe("Что такое ЦНС?");
    expect(stripVoiceStyle("Что такое ЦНС?" + VOICE_STYLE_SUFFIX)).toBe("Что такое ЦНС?");
    expect(stripVoiceStyle("без суффикса")).toBe("без суффикса");
  });
});
