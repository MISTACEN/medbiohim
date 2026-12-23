import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAttemptRunner } from "@/components/test-prep/useAttemptRunner";
import { usePreparation } from "@/components/test-prep/usePreparation";

/**
 * SELF-CHECK-UI-MODE (pack-300): клик «Контрольный»/«Экзамен» и старт «Попытки»
 * должны слать выбранный режим. До фикса:
 * - `startExperience` вызывал `begin` в том же такте, что и `setExperience`,
 *   поэтому в запрос уходил старый `experience` («prepare» на свежей странице);
 * - `useAttemptRunner` постил `/tests/<id>/attempts` без `mode`, строгий guard
 *   `NO_GRADABLE_QUESTIONS` не срабатывал и самопроверки уходили как контроль.
 */

const state = vi.hoisted(() => ({ search: "" }));

const prepApi = vi.hoisted(() => ({
  startPreparation: vi.fn(),
  getPreparation: vi.fn(),
  getTest: vi.fn(),
  getSubject: vi.fn(),
  savePreparation: vi.fn(),
  finishPreparation: vi.fn(),
  getBankProgress: vi.fn(),
  preparationAiReview: vi.fn(),
  retryPreparationGrading: vi.fn(),
}));

const client = vi.hoisted(() => ({ api: vi.fn() }));

vi.mock("@/lib/api", () => prepApi);
vi.mock("@/lib/api/client", () => client);
vi.mock("@/lib/api/tests", () => ({ createCardsFromAttempt: vi.fn() }));
vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { groupId: null }, loading: false }),
}));
vi.mock("@/components/ui/ConfirmDialog", () => ({
  useConfirm: () => ({ confirm: vi.fn(async () => true), dialog: null }),
}));
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "test-1" }),
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(state.search),
}));

function resetPrepApi() {
  Object.values(prepApi).forEach((fn) => fn.mockReset());
}

beforeEach(() => {
  state.search = "";
  resetPrepApi();
  client.api.mockReset();
  prepApi.startPreparation.mockResolvedValue({
    ok: true,
    data: { session: { id: "s1", mode: "count" } },
  });
  prepApi.getPreparation.mockResolvedValue({
    ok: true,
    data: {
      session: { id: "s1", mode: "count", current_index: 0 },
      questions: [{ id: "q1", text: "1", options: [] }],
      answers: [],
    },
  });
  prepApi.getTest.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND", message: "нет" } });
});

afterEach(() => {
  window.history.replaceState({}, "", "/");
});

describe("SELF-CHECK-UI-MODE: startExperience шлёт выбранный опыт", () => {
  /** `startPreparation(testId, mode, limit, groupId, experience, …)` — опыт 5-й аргумент. */
  const EXPERIENCE_ARG = 4;

  it("«Контрольный» на свежей странице уходит с experience=control, а не prepare", async () => {
    const { result } = renderHook(() => usePreparation());
    expect(result.current.experience).toBe("prepare");
    expect(prepApi.startPreparation).not.toHaveBeenCalled();

    await act(async () => {
      result.current.startExperience("control");
    });

    expect(prepApi.startPreparation).toHaveBeenCalled();
    expect(prepApi.startPreparation.mock.calls[0][EXPERIENCE_ARG]).toBe("control");
    await waitFor(() => expect(result.current.experience).toBe("control"));
  });

  it("«Экзамен» уходит с experience=exam", async () => {
    const { result } = renderHook(() => usePreparation());

    await act(async () => {
      result.current.startExperience("exam");
    });

    expect(prepApi.startPreparation.mock.calls[0][EXPERIENCE_ARG]).toBe("exam");
    await waitFor(() => expect(result.current.experience).toBe("exam"));
  });

  it("режим «Весь банк подряд» не подменяет опыт на prepare", async () => {
    const { result } = renderHook(() => usePreparation());

    await act(async () => {
      result.current.startExperience("control", "sequential");
    });

    const call = prepApi.startPreparation.mock.calls[0];
    expect(call[1]).toBe("sequential");
    expect(call[EXPERIENCE_ARG]).toBe("control");
  });

  it("глубокая ссылка ?mode=control сразу шлёт experience=control", async () => {
    state.search = "mode=control&count=10";
    const { result } = renderHook(() => usePreparation());

    await waitFor(() => expect(result.current.questions).toHaveLength(1));
    expect(prepApi.startPreparation.mock.calls[0][EXPERIENCE_ARG]).toBe("control");
  });
});

describe("SELF-CHECK-UI-MODE: useAttemptRunner передаёт mode", () => {
  const SERVER_MESSAGE = "Тест состоит только из вопросов-самопроверок — откройте его в режиме решения";

  it("старт попытки постит /tests/<id>/attempts?mode=control и показывает отказ guard", async () => {
    window.history.replaceState({}, "", "/tests/attempt/test-1");
    client.api.mockResolvedValue({
      ok: false,
      error: { code: "NO_GRADABLE_QUESTIONS", message: SERVER_MESSAGE },
    });

    const { result } = renderHook(() => useAttemptRunner("test-1"));

    await waitFor(() => expect(client.api).toHaveBeenCalled());
    const [url, options] = client.api.mock.calls[0];
    expect(url).toBe("/tests/test-1/attempts?mode=control");
    expect(options.method).toBe("POST");
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.errorCode).toBe("NO_GRADABLE_QUESTIONS");
    expect(result.current.error).toContain("самопроверок");
  });

  it("?mode=exam в ссылке — попытка стартует как экзамен", async () => {
    window.history.replaceState({}, "", "/tests/attempt/test-1?mode=exam");
    client.api.mockResolvedValue({ ok: false, error: { code: "NO_GRADABLE_QUESTIONS", message: SERVER_MESSAGE } });

    renderHook(() => useAttemptRunner("test-1"));

    await waitFor(() => expect(client.api).toHaveBeenCalled());
    expect(client.api.mock.calls[0][0]).toBe("/tests/test-1/attempts?mode=exam");
  });

  it("вопросы теста читаются с тем же mode, что и попытка", async () => {
    window.history.replaceState({}, "", "/tests/attempt/test-1");
    client.api.mockImplementation(async (url: string) => {
      if (url.includes("/attempts")) {
        return { ok: true, data: { attempt: { id: "a1", started_at: "2026-12-23T10:00:00.000Z" } } };
      }
      return {
        ok: true,
        data: {
          test: { title: "Тест" },
          questions: [{ id: "q1", text: "Вопрос", options: [], is_published: true }],
        },
      };
    });

    const { result } = renderHook(() => useAttemptRunner("test-1"));

    await waitFor(() => expect(result.current.questions).toHaveLength(1));
    expect(client.api.mock.calls.map((call) => call[0])).toEqual([
      "/tests/test-1/attempts?mode=control",
      "/tests/test-1?mode=control",
    ]);
    expect(result.current.attemptId).toBe("a1");
  });
});
