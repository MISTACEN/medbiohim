import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useExamCountdown } from "@/components/trainers/useExamCountdown";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-28T10:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useExamCountdown: дедлайн вместо декремента (P-129, P-138)", () => {
  it("тикает по реальному времени", () => {
    const { result } = renderHook(() => useExamCountdown({ running: true, seconds: 90 }));
    act(() => result.current.setTimeLeft(90));

    act(() => {
      vi.setSystemTime(new Date("2026-11-28T10:00:05Z"));
      vi.advanceTimersByTime(500);
    });

    expect(result.current.timeLeft).toBe(85);
  });

  it("клики по варианту (перерисовки) не перезапускают отсчёт", () => {
    const { result, rerender } = renderHook(() => useExamCountdown({ running: true, seconds: 90 }));
    act(() => result.current.setTimeLeft(90));

    // Клик по варианту — это перерисовка без вызова setTimeLeft.
    for (let i = 0; i < 10; i += 1) {
      act(() => {
        vi.setSystemTime(Date.now() + 300);
        rerender();
      });
    }
    act(() => vi.advanceTimersByTime(500));

    // Прошло ~3 с реального времени — остаток должен уменьшиться, а не стоять.
    expect(result.current.timeLeft).toBe(87);
  });

  it("после фоновой вкладки остаток считается от реального времени", () => {
    const { result } = renderHook(() => useExamCountdown({ running: true, seconds: 90 }));
    act(() => result.current.setTimeLeft(90));

    // Браузер душил таймеры 60 секунд; при возврате приходит visibilitychange.
    act(() => {
      vi.setSystemTime(new Date("2026-11-28T10:01:00Z"));
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(result.current.timeLeft).toBe(30);
  });

  it("setTimeLeft(0) показывает ноль", () => {
    const { result } = renderHook(() => useExamCountdown({ running: true, seconds: 90 }));
    act(() => result.current.setTimeLeft(0));
    expect(result.current.timeLeft).toBe(0);
  });
});
