import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePreparation } from "@/components/test-prep/usePreparation";

const state = vi.hoisted(() => ({ search: "mode=prepare&count=all" }));

const api = vi.hoisted(() => ({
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

vi.mock("@/lib/api", () => api);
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

const questions = [
  { id: "q1", topic_title: "Строение атома", text: "1", options: ["а", "б"] },
  { id: "q2", topic_title: "Строение атома", text: "2", options: ["а", "б"] },
  { id: "q3", topic_title: "Химическая связь", text: "3", options: ["а", "б"] },
];

beforeEach(() => {
  state.search = "mode=prepare&count=all";
  api.startPreparation.mockResolvedValue({ ok: true, data: { session: { id: "s1", mode: "full" } } });
  api.getPreparation.mockResolvedValue({
    ok: true,
    data: {
      session: { id: "s1", mode: "count", current_index: 0 },
      questions,
      answers: [],
      // Сервер уже сгруппировал вопросы по темам — клиент берёт его порядок.
      groups: [
        { topic_id: "t1", title: "Химическая связь", question_ids: ["q3"] },
        { topic_id: "t2", title: "Строение атома", question_ids: ["q1", "q2"] },
      ],
    },
  });
  api.getTest.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND", message: "нет" } });
  // У-818: экран запуска спрашивает у банка, сколько вопросов ждёт повтора.
  api.getBankProgress.mockResolvedValue({ ok: true, data: { total: 3, answered: 1, correct: 0, wrong: 1, wrong_ids: ["q1"] } });
});

afterEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
});

describe("usePreparation: count=all — полный проход, а не случайные 30", () => {
  it("запускает mode=full без числового лимита и отдаёт темы для навигации", async () => {
    const { result } = renderHook(() => usePreparation());

    await waitFor(() => expect(result.current.questions).toHaveLength(3));

    // Серверу не уходит question_limit: «all» — не число.
    // Аргументы проверяем по позициям: хвост вызова (scope=bank) может расширяться.
    const call = api.startPreparation.mock.calls[0];
    expect(call[0]).toBe("test-1");
    expect(call[1]).toBe("full");
    expect(call[2]).toBeUndefined();
    expect(call[6]).toBe("all");
    expect(result.current.fullPass).toBe(true);
    // Порядок тем — серверный (groups), а не порядок вопросов в списке.
    expect(result.current.topicGroups.map((group) => group.title)).toEqual([
      "Химическая связь",
      "Строение атома",
    ]);
    expect(result.current.topicGroups[1].indexes).toEqual([0, 1]);
    // Первый вопрос (q1) принадлежит второй серверной теме — так и показываем.
    expect(result.current.topicAt).toMatchObject({ index: 1, total: 2 });
  });

  it("при count=30 остаётся прежний срез: mode=count и лимит 30", async () => {
    state.search = "mode=prepare&count=30";
    api.getPreparation.mockResolvedValue({
      ok: true,
      data: { session: { id: "s1", mode: "count", current_index: 0 }, questions, answers: [] },
    });

    const { result } = renderHook(() => usePreparation());

    await waitFor(() => expect(result.current.questions).toHaveLength(3));
    const slice = api.startPreparation.mock.calls[0];
    expect(slice[0]).toBe("test-1");
    expect(slice[1]).toBe("count");
    expect(slice[2]).toBe(30);
    expect(slice[6]).toBeUndefined();
    expect(result.current.fullPass).toBe(false);
    expect(result.current.topicAt).toBeNull();
  });

  it("не падает, если сервер вернул пустой список вопросов", async () => {
    api.getPreparation.mockResolvedValue({
      ok: true,
      data: { session: { id: "s1", mode: "full", current_index: 0 }, questions: [], answers: [] },
    });

    const { result } = renderHook(() => usePreparation());

    await waitFor(() => expect(result.current.session).not.toBeNull());
    expect(result.current.fullPass).toBe(true);
    expect(result.current.topicGroups).toEqual([]);
    expect(result.current.topicAt).toEqual({ index: -1, total: 0, group: null });
  });
});
