import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPendingAnswers, readPendingAnswers, savePreparation } from "@/lib/api/tests";

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

const forbidden = () => jsonResponse({ ok: false, error: { code: "FORBIDDEN", message: "нет прав" } }, 403);

describe("сохранение ответа не теряется при сбое", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("повторяет отправку и сохраняет, если сервер ожил", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(forbidden()).mockResolvedValue(jsonResponse({ ok: true, data: {} }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await savePreparation("sess-0", { question_id: "q-1", answer_text: "4" });
    expect(result.ok).toBe(true);
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
    expect(readPendingAnswers()).toHaveLength(0);
  });

  it("откладывает ответ, если сервер отказывал все попытки, и досылает позже", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => forbidden()));
    const result = await savePreparation("sess-1", { question_id: "q-1", answer_text: "4" });
    expect(result.ok).toBe(false);
    const pending = readPendingAnswers();
    expect(pending).toHaveLength(1);
    expect(pending[0].payload.answer_text).toBe("4");

    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => jsonResponse({ ok: true, data: {} })));
    expect(await flushPendingAnswers()).toBe(1);
    expect(readPendingAnswers()).toHaveLength(0);
  }, 20000);

  it("не копит дубли по одному и тому же вопросу", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => forbidden()));
    await savePreparation("sess-2", { question_id: "q-1", answer_text: "1" });
    await savePreparation("sess-2", { question_id: "q-1", answer_text: "2" });
    const pending = readPendingAnswers();
    expect(pending).toHaveLength(1);
    expect(pending[0].payload.answer_text).toBe("2");
  }, 20000);
});
