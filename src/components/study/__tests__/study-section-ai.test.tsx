import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Ф6-02: ИИ плана подготовки не запускается сам.
 *
 * До правки `StudySection` через 900 мс после монтирования звал `aiChat` без
 * действия студента — то есть тратил запрос на каждое открытие /study. Теперь
 * запрос уходит только по кнопке «Собрать с ИИ»; тест держит это поведение.
 */

const aiChat = vi.hoisted(() => vi.fn());

vi.mock("@/lib/features-api", () => ({ aiChat: (...args: unknown[]) => aiChat(...args) }));

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", groupId: "g1" }, loading: false }),
}));

vi.mock("@/lib/api", () => ({
  saveMyAssignments: vi.fn(),
  updateMyAssignment: vi.fn(),
}));

vi.mock("@/lib/study/study-data", () => ({
  useStudySources: () => ({
    academic: null,
    planner: null,
    assignments: [],
    loading: false,
    error: null,
    fetchedAt: Date.now(),
    refresh: () => {},
  }),
}));

// Электронограммы тянутся с /content/study/*.json — в тесте отдаём пустые массивы.
const fetchMock = vi.fn(async () => ({ json: async () => [] }));
vi.stubGlobal("fetch", fetchMock);

import { StudySection } from "@/components/learning/StudySection";

beforeEach(() => {
  vi.clearAllMocks();
  aiChat.mockResolvedValue({ ok: true, data: { message: { content: "{}" } }, requestId: "test" });
});

describe("StudySection: ИИ только по кнопке", () => {
  it("бездействие не запускает ИИ — ни сразу, ни через секунду", async () => {
    vi.useFakeTimers();
    try {
      render(<StudySection />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      expect(aiChat).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("кнопка «Собрать с ИИ» запускает ровно один запрос", async () => {
    render(<StudySection />);
    await screen.findByRole("button", { name: /Собрать с ИИ/ });

    fireEvent.click(screen.getByRole("button", { name: /Собрать с ИИ/ }));

    await waitFor(() => expect(aiChat).toHaveBeenCalledTimes(1));
  });
});
