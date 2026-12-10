import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

/**
 * transcribeTurn — единственное сетевое место record-режима звонка: движок
 * отдаёт запись, страница шлёт её на `POST /api/v1/ai/transcribe` и возвращает
 * текст. Ошибки — русским текстом, чтобы экран звонка не показывал английский
 * ответ платформы (docs/VOICE-CALL-MOBILE.md, раздел «Сервер»).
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

const client = vi.hoisted(() => ({ api: vi.fn() }));

vi.mock("@/lib/features-api", () => api);
vi.mock("@/lib/api", () => ({ listSubjectsCatalog: vi.fn(async () => ({ ok: true, data: { items: [] } })) }));
vi.mock("@/lib/api/client", () => client);
vi.mock("@/lib/api/myLectures", () => ({ createMyLecture: vi.fn() }));

import { AUDIO_TRANSCRIBE_TIMEOUT_MS, TRANSCRIBE_LIMIT_B64, useTutorChat } from "../useTutorChat";

const at = "2026-12-04T10:00:00.000Z";
const CONV = { id: "c1", title: "ЦНС", provider: "auto", model: null, subject_slug: null, created_at: at, updated_at: at };

beforeEach(() => {
  vi.clearAllMocks();
  api.aiConversations.mockResolvedValue({ ok: true, data: { items: [CONV] } });
  api.aiProviders.mockResolvedValue({ ok: true, data: { region: "ru", providers: {}, default: "auto" } });
  api.aiGetConversation.mockResolvedValue({
    ok: true,
    data: { conversation: CONV, messages: [{ id: "a1", role: "assistant", content: "Привет", created_at: at }] },
  });
});

/** Промис, который обязан упасть: возвращает ошибку для проверки текста. */
async function failure(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error("ожидали ошибку, а запрос прошёл");
}

async function booted() {
  const hook = renderHook(() => useTutorChat());
  await waitFor(() => expect(hook.result.current.booting).toBe(false));
  return hook;
}

describe("transcribeTurn", () => {
  it("шлёт base64, mime и длительность на /ai/transcribe и возвращает текст", async () => {
    client.api.mockResolvedValue({ ok: true, data: { text: "  что такое ЦНС  " } });
    const { result } = await booted();

    let text = "";
    await act(async () => {
      text = await result.current.transcribeTurn("QUJD", "audio/webm", 4200);
    });

    expect(client.api).toHaveBeenCalledTimes(1);
    const [path, options] = client.api.mock.calls[0];
    expect(path).toBe("/ai/transcribe");
    expect(options.method).toBe("POST");
    // Аудио-распознавание не ждём дольше 45 с (аудит звонка 10.12).
    expect(options.timeoutMs).toBe(AUDIO_TRANSCRIBE_TIMEOUT_MS);
    expect(AUDIO_TRANSCRIBE_TIMEOUT_MS).toBeLessThanOrEqual(45000);
    expect(JSON.parse(options.body)).toEqual({
      audio_base64: "QUJD",
      mime: "audio/webm",
      duration_ms: 4200,
    });
    // Ответ сервера обрезается: лишние пробелы в реплике ломают озвучку.
    expect(text).toBe("что такое ЦНС");
  });

  it("снимает data-URL, если движок прислал запись целиком", async () => {
    client.api.mockResolvedValue({ ok: true, data: { text: "ответ" } });
    const { result } = await booted();

    await act(async () => {
      await result.current.transcribeTurn("data:audio/webm;base64,QUJD", "audio/webm", 1000);
    });

    expect(JSON.parse(client.api.mock.calls[0][1].body).audio_base64).toBe("QUJD");
  });

  it("ошибку сервера объясняет по-русски и не возвращает пустоту", async () => {
    client.api.mockResolvedValue({ ok: false, error: { code: "RATE_LIMITED", message: "quota exceeded" } });
    const { result } = await booted();

    // Латиница платформы («quota exceeded») до студента доходить не должна.
    const error = await failure(result.current.transcribeTurn("QUJD", "audio/webm", 4200));
    expect(error.message).toMatch(/[А-Яа-я]/);
  });

  it("пустой ответ распознавания — понятная ошибка, а не тишина", async () => {
    client.api.mockResolvedValue({ ok: true, data: { text: "   " } });
    const { result } = await booted();

    const error = await failure(result.current.transcribeTurn("QUJD", "audio/webm", 4200));
    expect(error.message).toMatch(/Речь не распознана/);
  });

  it("не отправляет пустую или слишком большую запись", async () => {
    const { result } = await booted();

    expect((await failure(result.current.transcribeTurn("", "audio/webm", 0))).message)
      .toMatch(/Запись пустая/);
    expect((await failure(result.current.transcribeTurn("A".repeat(TRANSCRIBE_LIMIT_B64 + 1), "audio/webm", 30000))).message)
      .toMatch(/слишком длинная/);

    expect(client.api).not.toHaveBeenCalled();
  });
});
